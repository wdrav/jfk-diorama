#!/usr/bin/env python3
"""Static server for demo/ with caching off (a refresh always picks up edits), plus a live-aircraft endpoint:

  GET /api/live  ->  adsb.fi + adsb.lol around JFK, merged by ICAO hex (the fresher position wins), in the same
                     format as data/jfk_planes.json. Neither feed sends CORS headers, so the page can't ask them
                     directly; on the website this job moves to a Cloudflare Worker. Cached for 2 s, so any number of
                     tabs stays inside adsb.fi's 1 request/second limit.

  GET /api/tracks -> {hex: [[t, x, z, alt_ft, ground], ...]}: the path of every plane heard in the last 15 minutes
                     since this server started tracking it (t = unix seconds, x/z = local metres, ground = 0/1).
                     A background thread samples the merged positions every ~5 s, so tracks keep growing with no page
                     open and a reloaded page gets the whole path back. In memory only. On the website: a Worker.

Relay for the website: the ADS-B feeds refuse Cloudflare's network, so with RELAY_URL (e.g.
https://jfkdiorama.com/api/ingest) and RELAY_KEY (the Worker's INGEST_KEY secret) set, every merge is also POSTed to
the Worker, which serves it to visitors. Run it on any always-on machine with a home connection. Without the variables
it's just the local dev server.

Ground traffic more than 5 km from JFK (LaGuardia, mostly) is dropped; everything airborne is kept.

Parked-plane memory: many aircraft switch their transponder off at the gate, so they vanish from the feeds the moment
they park. When a plane is heard stopped at a JFK stand, it's remembered; once it goes quiet it keeps being served
where it was last heard, flagged `remembered` with `age` = seconds since. It's forgotten when it's heard moving or
airborne, when another plane is heard on the same stand, or after 12 hours. Kept in cache/parked.json across restarts.
"""
import http.server, functools, os, sys, json, time, threading, urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_data import slim, proj, JFK  # noqa: E402

RADIUS_NM = 10
FEEDS = {
    "adsb.fi": "https://opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/{nm}",
    "adsb.lol": "https://api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/{nm}",
}
EVERY = {"adsb.fi": 2, "adsb.lol": 180}  # seconds between requests to each feed (adsb.lol now allows 500 a day per IP without a key)
BACKOFF, KEEP = 30, 60                    # after an error, wait 30 s; reuse a feed's last good reply for up to 60 s
GROUND_KM = 5                             # ground traffic beyond this is another airport
TRACK_CAP, TRACK_FORGET, TRACK_BEAT = 4000, 15 * 60, 60  # points kept per plane (~3 h at 5 s), forget a plane this long after it was last heard, heartbeat for a parked one (s)
REMEMBER_H, STAND_M, SAME_STAND_M = 12, 45, 30
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MEMORY_FILE = os.path.join(ROOT, "cache", "parked.json")
UA = {"User-Agent": "tiny-skyline (personal, non-commercial)"}


def stand_points():
    """Points along every OSM stand line (local metres): a stopped plane near one of these is parked."""
    feats = json.load(open(os.path.join(ROOT, "demo", "data", "jfk_airport.json")))["features"]
    return [tuple(p) for f in feats if f["k"] == "parking_position" for p in f["p"]]


STANDS = stand_points()
try:
    memory = json.load(open(MEMORY_FILE))  # hex -> {"a": last report, "t": unix time heard}
except Exception:
    memory = {}


def at_stand(x, z):
    return any((x - sx) ** 2 + (z - sz) ** 2 < STAND_M ** 2 for sx, sz in STANDS)


def remember(heard, now):
    """Update the parked-plane memory from this round's merged reports; return the remembered planes to add."""
    for h, a in heard.items():
        stopped = a["ground"] and (a.get("gs") or 0) < 3 and at_stand(a["x"], a["z"])
        if stopped:
            memory[h] = {"a": a, "t": now - a["age"]}
        elif h in memory:
            del memory[h]  # moving or airborne: it's not at its gate any more
    for h in list(memory):  # a plane heard parked on the same stand has replaced it; old memories expire
        m = memory[h]
        if h in heard:
            continue
        if now - m["t"] > REMEMBER_H * 3600 or any(
                b["ground"] and (b["x"] - m["a"]["x"]) ** 2 + (b["z"] - m["a"]["z"]) ** 2 < SAME_STAND_M ** 2 for b in heard.values()):
            del memory[h]
    try:
        os.makedirs(os.path.dirname(MEMORY_FILE), exist_ok=True)
        json.dump(memory, open(MEMORY_FILE, "w"))
    except OSError:
        pass
    return [m["a"] | {"remembered": True, "age": round(now - m["t"]), "feed": m["a"]["feed"]}
            for h, m in memory.items() if h not in heard]
tlock = threading.Lock()
tracks = {}  # hex -> {"heard": unix time, "pts": [[t, x, z, alt_ft, ground], ...]}


def track(heard, now):
    """Append this round's positions to each plane's track (only if it moved, changed ground state, or a minute passed)."""
    with tlock:
        _track(heard, now)


def _track(heard, now):
    for h, a in heard.items():
        tr = tracks.setdefault(h, {"heard": now, "pts": []})
        tr["heard"] = now
        pts, t = tr["pts"], round(now - a["age"])
        pt = [t, round(a["x"]), round(a["z"]), round(a["alt_ft"] or 0), int(a["ground"])]
        if pts:
            q = pts[-1]
            if t <= q[0] or (pt[4] == q[4] and (pt[1] - q[1]) ** 2 + (pt[2] - q[2]) ** 2 < 64 and t - q[0] < TRACK_BEAT):
                continue
        pts.append(pt)
        if len(pts) > TRACK_CAP:  # thin the older half (keeping the start and ground/air changes) rather than lose the start
            half = len(pts) // 2
            pts[:half] = [q for i, q in enumerate(pts[:half]) if i % 2 == 0 or q[4] != pts[i - 1][4] or q[4] != pts[i + 1][4]]
    for h in [h for h, tr in tracks.items() if now - tr["heard"] > TRACK_FORGET]:
        del tracks[h]


def tracks_body():
    with tlock:
        return json.dumps({h: tr["pts"] for h, tr in tracks.items() if len(tr["pts"]) > 1}, separators=(",", ":")).encode()


def sampler():
    while True:  # keeps tracks growing with no page open; live() is cached 2 s so this costs at most one fetch per feed interval
        try:
            live()
        except Exception as e:
            print(f"  sampler: {e}", file=sys.stderr)
        time.sleep(3)


cache = {"t": 0, "body": None}
feeds = {n: {"t": 0, "ac": None, "next": 0} for n in FEEDS}
lock = threading.Lock()


def feed(name):
    """This feed's aircraft: fresh if it's due, else its last good reply (aged), else None."""
    f, now = feeds[name], time.time()
    if now >= f["next"]:
        url = FEEDS[name].format(lat=JFK[0], lon=JFK[1], nm=RADIUS_NM)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=8) as r:
                f.update(t=now, ac=json.loads(r.read()).get("ac") or [], next=now + EVERY[name])
        except Exception as e:  # one feed down: carry on with the other
            print(f"  {name}: {e} (retry in {BACKOFF} s)", file=sys.stderr)
            f["next"] = now + BACKOFF
    if f["ac"] is None or now - f["t"] > KEEP:
        return name, None, 0
    return name, f["ac"], now - f["t"]


def live():
    with lock:
        if cache["body"] and time.time() - cache["t"] < 2:
            return cache["body"]
        with ThreadPoolExecutor(2) as ex:
            results = list(ex.map(feed, FEEDS))
        if all(ac is None for _, ac, _ in results):
            raise RuntimeError("both feeds failed")
        p, seen = proj(JFK), {}
        for name, ac, stale in results:
            for a in ac or []:
                if "lat" not in a:
                    continue
                age = (a.get("seen_pos", a.get("seen", 0)) or 0) + stale
                r = slim(a, p) | {"feed": name, "age": round(age, 1)}
                if r["ground"] and (r["x"] ** 2 + r["z"] ** 2) ** 0.5 > GROUND_KM * 1000:
                    continue  # on the ground at another airport
                if a["hex"] not in seen or age < seen[a["hex"]]["age"]:
                    seen[a["hex"]] = r
        track(seen, time.time())
        ghosts = remember(seen, time.time())
        body = json.dumps({"origin": JFK, "captured": time.time(), "live": True,
                           "feeds": [n for n, ac, _ in results if ac is not None],
                           "aircraft": list(seen.values()) + ghosts}).encode()
        cache.update(t=time.time(), body=body)
        if RELAY_URL and RELAY_KEY:  # hand the merge (not the parked ghosts: the Worker keeps its own memory) to the website
            push = json.dumps({"captured": time.time(), "feeds": [n for n, ac, _ in results if ac is not None],
                               "aircraft": list(seen.values())}).encode()
            threading.Thread(target=relay, args=(push,), daemon=True).start()
        return body


RELAY_URL, RELAY_KEY = os.environ.get("RELAY_URL"), os.environ.get("RELAY_KEY")
relay_state = {"fails": 0}


def relay(body):
    req = urllib.request.Request(RELAY_URL, data=body, method="POST", headers={
        **UA, "Content-Type": "application/json", "Authorization": f"Bearer {RELAY_KEY}"})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            r.read()
        if relay_state["fails"]:
            print("  relay: back", file=sys.stderr)
        relay_state["fails"] = 0
    except Exception as e:
        relay_state["fails"] += 1
        if relay_state["fails"] in (1, 10) or relay_state["fails"] % 100 == 0:  # don't flood the log
            print(f"  relay: {e} ({relay_state['fails']} failures)", file=sys.stderr)


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        path = self.path.split("?")[0]
        if path not in ("/api/live", "/api/tracks"):
            return super().do_GET()
        try:
            body, code = (live() if path == "/api/live" else tracks_body()), 200
        except Exception as e:
            body, code = json.dumps({"error": str(e)}).encode(), 502
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):  # keep the console quiet apart from errors
        if args and str(args[1]) not in ("200", "304"):
            super().log_message(fmt, *args)


threading.Thread(target=sampler, daemon=True).start()
d = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "demo")
http.server.ThreadingHTTPServer(("", 8765), functools.partial(Handler, directory=d)).serve_forever()

#!/usr/bin/env python3
"""Bake the JFK data for the demo (the Denver half lives in archive/denver/).

Outputs (in ../demo/data/):
  jfk_airport.json       OSM runways/taxiways/aprons/terminals/buildings at JFK
  jfk_extra.json         OSM multipolygon aprons/terminals, parking, roads, jet bridges, the tower
  jfk_water.json         Jamaica Bay water mask (AWS Terrain Tiles, elevation <= 0.5 m)
  jfk_planes.json        adsb.fi + adsb.lol snapshot around JFK (merged by hex): the fallback when /api/live is down

Everything is projected to local metres (x east, z south) around an origin.
"""
import io, json, math, os, time, urllib.parse, urllib.request

OUT = os.path.join(os.path.dirname(__file__), "..", "demo", "data")
os.makedirs(OUT, exist_ok=True)
UA = {"User-Agent": "tiny-skyline-research/0.1"}

JFK = (40.6413, -73.7781)


def get(url, data=None, timeout=120):
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]


def overpass(q):
    for attempt in range(6):
        url = OVERPASS[attempt % len(OVERPASS)]  # the main server is often at capacity: alternate with a mirror
        try:
            return json.loads(get(url, urllib.parse.urlencode({"data": q}).encode()))
        except Exception as e:
            print("  overpass retry", attempt, url, e)
            time.sleep(5 * 2 ** (attempt // 2))
    raise SystemExit("overpass failed")


def proj(origin):
    lat0, lon0 = origin
    kx = 111320 * math.cos(math.radians(lat0))
    return lambda lat, lon: (round((lon - lon0) * kx, 1), round(-(lat - lat0) * 110540, 1))


def height_of(tags):
    h = tags.get("height") or tags.get("building:height")
    if h:
        try:
            return float(h.replace("m", "").split()[0])
        except ValueError:
            pass
    lv = tags.get("building:levels")
    if lv:
        try:
            return float(lv) * 3.4 + 2
        except ValueError:
            pass
    return 7.0  # unknown: assume a 2-storey box


def water_mask(name, origin, lat_n, lat_s, lon_w, lon_e, W=512, H=512, z=14):
    """Water = elevation <= 0.5 m in AWS Terrain Tiles (sea level is flattened to ~0, land is 1 m+)."""
    from PIL import Image  # only needed here; keeps serve.py (which imports this module) free of Pillow
    print(f"{name} water mask (AWS Terrain Tiles z{z})…")
    def tile(lat, lon):
        n = 2 ** z
        return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    cache = {}
    def px(lat, lon):
        fx, fy = tile(lat, lon)
        k = (int(fx), int(fy))
        if k not in cache:
            cache[k] = Image.open(io.BytesIO(get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{k[0]}/{k[1]}.png"))).convert("RGB")
        r, g, b = cache[k].getpixel((min(255, int(fx % 1 * 256)), min(255, int(fy % 1 * 256))))
        return r * 256 + g + b / 256 - 32768
    rows = []
    for j in range(H):
        lat = lat_n + (lat_s - lat_n) * (j + 0.5) / H
        rows.append("".join("1" if px(lat, lon_w + (lon_e - lon_w) * (i + 0.5) / W) <= 0.5 else "0" for i in range(W)))
    p = proj(origin)
    x0, z0 = p(lat_n, lon_w); x1, z1 = p(lat_s, lon_e)
    json.dump({"w": W, "h": H, "x0": x0, "z0": z0, "x1": x1, "z1": z1, "rows": rows}, open(f"{OUT}/{name}_water.json", "w"))
    print(f"  {sum(r.count('1') for r in rows) / (W * H):.0%} water, {len(cache)} tiles")


def rings_of(rel):
    """A multipolygon relation's member ways stitched into closed rings: (outers, inners), lists of [lat, lon]."""
    def stitch(parts):
        parts = [list(p) for p in parts if len(p) > 1]
        rings = []
        while parts:
            ring = parts.pop(0)
            changed = True
            while ring[0] != ring[-1] and changed:
                changed = False
                for i, q in enumerate(parts):
                    if q[0] == ring[-1]: ring += q[1:]
                    elif q[-1] == ring[-1]: ring += q[::-1][1:]
                    elif q[-1] == ring[0]: ring = q[:-1] + ring
                    elif q[0] == ring[0]: ring = q[::-1][:-1] + ring
                    else: continue
                    parts.pop(i); changed = True; break
            if ring[0] == ring[-1] and len(ring) > 3:
                rings.append(ring)
        return rings
    geo = lambda m: [(pt["lat"], pt["lon"]) for pt in m.get("geometry", [])]
    outer = stitch([geo(m) for m in rel.get("members", []) if m["type"] == "way" and m.get("role") in ("outer", "")])
    inner = stitch([geo(m) for m in rel.get("members", []) if m["type"] == "way" and m.get("role") == "inner"])
    return outer, inner


def airport_boundary(name, origin, ref):
    """The aerodrome's outline (aeroway=aerodrome with this ICAO code): the island the miniature keeps."""
    print(f"{name} boundary…")
    d = overpass(f'[out:json][timeout:90];(relation["aeroway"="aerodrome"]["icao"="{ref}"];way["aeroway"="aerodrome"]["icao"="{ref}"];);out geom;')
    p = proj(origin)
    rings = []
    for el in d["elements"]:
        if el["type"] == "relation":
            rings += [r for r in rings_of(el)[0]]
        elif "geometry" in el:
            rings.append([(pt["lat"], pt["lon"]) for pt in el["geometry"]])
    rings = [[[round(c, 1) for c in p(la, lo)] for la, lo in r] for r in rings]
    json.dump({"origin": origin, "rings": rings}, open(f"{OUT}/{name}_boundary.json", "w"))
    print("  ", len(rings), "rings", [len(r) for r in rings])


def _int(v):
    try:
        return int(str(v).split(";")[0])
    except (TypeError, ValueError):
        return None


def road_feature(el, t, line):
    """One OSM highway way as {k:'road', id, nodes, hw, ...}; nodes[i] is the OSM node id of line[i], so ways that share a
    node id share the exact point (a graph: ways meet only at shared node ids)."""
    hw = t["highway"]
    cls = hw.split("_")[0]
    link = hw.endswith("_link")
    ow = t.get("oneway")
    ow = {"yes": 1, "true": 1, "1": 1, "-1": -1, "reverse": -1, "no": 0, "false": 0, "0": 0}.get(ow)
    if ow is None:  # unset: motorways, their links and roundabouts imply one-way
        ow = 1 if (cls == "motorway" or t.get("junction") in ("roundabout", "circular")) else 0
    nodes = el.get("nodes") or []
    line = [list(q) for q in line]
    if ow == -1:  # normalise: oneway ways always run in their direction of travel (reverse geometry + node ids)
        line.reverse(); nodes = nodes[::-1]; ow = 1
    lanes = _int(t.get("lanes"))
    lf, lb = _int(t.get("lanes:forward")), _int(t.get("lanes:backward"))
    if ow == 1 and lanes is None:
        lanes = lf
    if lanes is None and lf is not None and lb is not None:
        lanes = lf + lb
    n = lanes or {"motorway": 2 if ow else 4, "trunk": 2 if ow else 4, "primary": 2, "secondary": 2}.get(cls, 1 if ow else 2)
    if link:
        lw = 3.6 * n + (3.0 if cls in ("motorway", "trunk") else 0.6)  # ramps: one or two lanes, a bit of shoulder
    elif cls in ("motorway", "trunk"):
        lw = 3.6 * n + 3.7 + (3.0 if ow else 3.7)  # lanes + shoulders (wider on the median side's inner shoulder is ignored)
    else:
        lw = 3.4 * n + (2.4 if cls in ("primary", "secondary", "tertiary") else 1.2)  # + parking/kerb margin
    return {"k": "road", "id": el.get("id"), "hw": hw, "w": round(lw, 1), "nl": n, "lanes": lanes, "lf": lf, "lb": lb, "oneway": ow,
            "name": t.get("name"), "ref": t.get("ref"), "bridge": t.get("bridge") in ("yes", "viaduct", "movable"),
            "tunnel": t.get("tunnel") in ("yes", "building_passage"), "layer": _int(t.get("layer")) or 0,
            "line": line, "nodes": nodes}


def airport_extra(name, origin, bb):
    """What the plain way query missed: multipolygon aprons/terminals/hangars, parking lots, landside roads."""
    print(f"{name} extra layout (OSM relations, parking, roads)…")
    d = overpass(f'[out:json][timeout:150];(relation["aeroway"~"apron|terminal|hangar"]({bb});relation["building"]["aeroway"]({bb});'
                 f'way["amenity"="parking"]({bb});relation["amenity"="parking"]({bb});'
                 f'way["aeroway"="jet_bridge"]({bb});way["man_made"="tower"]["height"]({bb});'
                 f'way["highway"~"motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|service|unclassified"]({bb}););out geom;')
    p = proj(origin)
    P = lambda ring: [p(la, lo) for la, lo in ring]
    out = []
    for el in d["elements"]:
        t = el.get("tags", {})
        kind = (t.get("aeroway") if t.get("aeroway") in ("apron", "terminal", "hangar", "jet_bridge")
                else "tower" if t.get("man_made") == "tower" else "parking" if t.get("amenity") == "parking"
                else "road" if "highway" in t else None)
        if not kind:
            continue
        if el["type"] == "relation":
            outer, inner = rings_of(el)
            for r in outer:
                out.append({"k": kind, "h": round(height_of(t), 1), "n": t.get("name"), "ring": P(r), "holes": [P(h) for h in inner]})
        elif "geometry" in el:
            g = [(pt["lat"], pt["lon"]) for pt in el["geometry"]]
            if kind == "jet_bridge":
                out.append({"k": "jet_bridge", "line": P(g)})
            elif kind == "road":
                out.append(road_feature(el, t, P(g)))
            elif g[0] == g[-1]:
                out.append({"k": kind, "h": round(height_of(t), 1), "ring": P(g), "holes": []})
    json.dump({"origin": origin, "features": out}, open(f"{OUT}/{name}_extra.json", "w"))
    from collections import Counter
    print("  ", Counter(f["k"] for f in out))


def slim(a, p):
    alt = a.get("alt_baro")
    ground = alt == "ground"
    x, z = p(a["lat"], a["lon"])
    return {"hex": a["hex"], "cs": (a.get("flight") or "").strip(), "reg": a.get("r"),
            "type": a.get("t"), "desc": a.get("desc"), "cat": a.get("category"),
            "x": x, "z": z, "alt_ft": 0 if ground else (alt if isinstance(alt, (int, float)) else a.get("alt_geom") or 0),
            "ground": ground, "gs": a.get("gs"), "track": a.get("track", a.get("true_heading", 0)),
            "vs": 0 if ground else (a.get("baro_rate") if a.get("baro_rate") is not None else a.get("geom_rate") or 0),  # ft/min
            "src": a.get("type")}


def planes(name, origin, nm, also_lol=False):
    print(f"{name} planes…")
    p = proj(origin)
    lat, lon = origin
    seen = {}
    d = json.loads(get(f"https://opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/{nm}"))
    for a in d["ac"]:
        if "lat" in a:
            seen[a["hex"]] = slim(a, p) | {"feed": "adsb.fi"}
    if also_lol:
        time.sleep(1.2)
        d = json.loads(get(f"https://api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/{nm}"))
        for a in d["ac"]:
            if "lat" in a and a["hex"] not in seen:
                seen[a["hex"]] = slim(a, p) | {"feed": "adsb.lol"}
    ac = list(seen.values())
    json.dump({"origin": origin, "captured": int(time.time()), "aircraft": ac},
              open(f"{OUT}/{name}_planes.json", "w"))
    print(f"  {len(ac)} aircraft, {sum(a['ground'] for a in ac)} on ground")


# OSM land cover -> the demo's ground kinds. Unlisted tags are skipped (the plain ground shows instead).
LAND = {
    ("landuse", "grass"): "grass", ("landuse", "meadow"): "grass", ("landuse", "greenfield"): "grass",
    ("landuse", "village_green"): "grass", ("landuse", "recreation_ground"): "grass", ("natural", "grassland"): "grass",
    ("natural", "heath"): "scrub", ("natural", "scrub"): "scrub",
    ("leisure", "park"): "park", ("leisure", "golf_course"): "park", ("leisure", "pitch"): "park",
    ("leisure", "garden"): "park", ("leisure", "playground"): "park", ("landuse", "allotments"): "park",
    ("natural", "wood"): "trees", ("landuse", "forest"): "trees",
    ("natural", "wetland"): "marsh",
    ("natural", "sand"): "sand", ("natural", "beach"): "sand", ("natural", "shingle"): "sand", ("natural", "bare_rock"): "sand",
    ("landuse", "construction"): "sand", ("landuse", "brownfield"): "sand",
    ("natural", "water"): "water",
    ("landuse", "residential"): "urban", ("landuse", "retail"): "urban", ("landuse", "commercial"): "urban",
    ("landuse", "industrial"): "urban", ("landuse", "railway"): "urban", ("landuse", "depot"): "urban", ("landuse", "religious"): "urban",
}


def landcover(name, origin, bb):
    """Grass, scrub, parks, woods, marsh, sand, ponds and built-up land: what the ground is made of."""
    print(f"{name} land cover (OSM)…")
    keys = "|".join(sorted({v for k, v in LAND}))
    d = overpass(f'[out:json][timeout:150];(way["landuse"~"^({keys})$"]({bb});relation["landuse"~"^({keys})$"]({bb});'
                 f'way["natural"~"^({keys})$"]({bb});relation["natural"~"^({keys})$"]({bb});'
                 f'way["leisure"~"^({keys})$"]({bb});relation["leisure"~"^({keys})$"]({bb}););out geom;')
    p = proj(origin)
    P = lambda ring: [list(p(la, lo)) for la, lo in ring]
    out = []
    for el in d["elements"]:
        t = el.get("tags", {})
        kind = next((LAND[(k, t[k])] for k in ("natural", "leisure", "landuse") if (k, t.get(k)) in LAND), None)
        if not kind:
            continue
        if el["type"] == "relation":
            outer, inner = rings_of(el)
            out += [{"k": kind, "ring": P(r), "holes": [P(h) for h in inner]} for r in outer]
        elif "geometry" in el:
            g = [(pt["lat"], pt["lon"]) for pt in el["geometry"]]
            if g[0] == g[-1] and len(g) > 3:
                out.append({"k": kind, "ring": P(g), "holes": []})
    json.dump({"origin": origin, "features": out}, open(f"{OUT}/{name}_land.json", "w"))
    from collections import Counter
    print("  ", Counter(f["k"] for f in out))


def airport(name, origin, bb, buildings=True):
    print(f"{name} layout (OSM)…")
    d = overpass(f'[out:json][timeout:90];(way["aeroway"~"runway|taxiway|apron|terminal|hangar|parking_position|gate|tower"]({bb});'
                 + (f'way["building"]({bb});' if buildings else '') + ');out tags geom;')
    p = proj(origin)
    feats = []
    for el in d["elements"]:
        g = el.get("geometry")
        if not g:
            continue
        t = el.get("tags", {})
        kind = t.get("aeroway") or "building"
        feats.append({"k": kind, "id": el["id"], "ref": t.get("ref"), "n": t.get("name"),
                      "w": t.get("width"), "h": round(height_of(t), 1) if kind in ("building", "terminal", "hangar", "tower") else 0,
                      "bridge": t.get("bridge") in ("yes", "viaduct", "movable"), "layer": _int(t.get("layer")) or 0,
                      "closed": g[0] == g[-1], "p": [p(pt["lat"], pt["lon"]) for pt in g]})
    json.dump({"origin": origin, "features": feats}, open(f"{OUT}/{name}_airport.json", "w"))
    from collections import Counter
    print("  ", Counter(f["k"] for f in feats))


def aerobridges(name, origin, bb):
    """Patch id / bridge / layer onto the existing runway and taxiway features (matched by identical point lists), leaving the rest of the file as is."""
    print(f"{name} runway / taxiway bridges…")
    d = overpass(f'[out:json][timeout:90];way["aeroway"~"runway|taxiway"]({bb});out tags geom;')
    p = proj(origin)
    path = f"{OUT}/{name}_airport.json"
    ap = json.load(open(path))
    by = {}
    for f in ap["features"]:
        if f["k"] in ("runway", "taxiway"):
            by.setdefault(json.dumps(f["p"]), []).append(f)
    hit = br = 0
    for el in d["elements"]:
        g = el.get("geometry")
        if not g:
            continue
        t = el.get("tags", {})
        for f in by.get(json.dumps([list(p(pt["lat"], pt["lon"])) for pt in g]), []):
            if f["k"] != t.get("aeroway") or f.get("id"):
                continue
            f["id"] = el["id"]; f["bridge"] = t.get("bridge") in ("yes", "viaduct", "movable"); f["layer"] = _int(t.get("layer")) or 0
            hit += 1; br += f["bridge"]
    json.dump(ap, open(path, "w"))
    print("  matched", hit, "ways,", br, "bridges")


def tidy_roads(name="jfk"):
    """Landside/airside service-road clutter, patched into the saved JSON (no network). Run on its own with `fetch_data.py roads`.
    - one-lane service roads are drawn 3.6 m wide (OSM-derived 4.6 m made them read as wide unpainted strips next to the painted ramps);
    - short service stubs are dropped: a way under 20 m with a dangling end (no other way shares that node), or an isolated one under 40 m.
    Bridges and tunnels are never touched. Not idempotent for the dangling test (dropping a stub can expose another), so it runs once per fetch."""
    from collections import Counter
    ex = json.load(open(f"{OUT}/{name}_extra.json"))
    roads = [f for f in ex["features"] if f["k"] == "road"]
    uses = Counter(n for f in roads for n in f["nodes"])
    length = lambda f: sum(math.hypot(f["line"][i + 1][0] - f["line"][i][0], f["line"][i + 1][1] - f["line"][i][1]) for i in range(len(f["line"]) - 1))
    drop, thin = set(), 0
    for f in roads:
        if f["hw"] != "service" or f.get("bridge") or f.get("tunnel"):
            continue
        dang = (uses[f["nodes"][0]] == 1) + (uses[f["nodes"][-1]] == 1)
        if (dang == 1 and length(f) < 20) or (dang == 2 and length(f) < 40):
            drop.add(id(f)); continue
        if (f.get("nl") or 1) <= 1 and f["w"] > 3.6:
            f["w"] = 3.6; thin += 1
    ex["features"] = [f for f in ex["features"] if id(f) not in drop]
    json.dump(ex, open(f"{OUT}/{name}_extra.json", "w"))
    print(f"  service roads: {len(drop)} stubs dropped, {thin} one-lane roads narrowed to 3.6 m")


def fix_terminal_heights(name="jfk"):
    """Terminal heights, patched into the saved JSON (no network). OSM has no building:part data at JFK and NYC's height_roof is
    the whole bin's maximum (towers included: T4 reads 97 m), so heights come from OSM only:
    - a terminal relation with no height (T5's and T8's parts) takes the tallest height tagged on a same-named terminal;
    - terminals still under construction (no data anywhere) get a flat estimate, instead of leaning on the renderer's fallback.
    Run on its own with `fetch_data.py heights`; also runs after a full fetch."""
    import re
    ap, ex = (json.load(open(f"{OUT}/{name}_{k}.json")) for k in ("airport", "extra"))
    canon = lambda n: (re.sub(r"^Terminl", "Terminal", n or "").strip() or None)
    UNDER_CONSTRUCTION = {"New Terminal 1": 20.0, "Terminal 6": 20.0}
    known = {}
    for f in ap["features"] + ex["features"]:
        if f["k"] == "terminal" and f.get("h", 0) > 8 and canon(f.get("n")):
            known[canon(f["n"])] = max(known.get(canon(f["n"]), 0), f["h"])
    fixed = []
    for f in ap["features"] + ex["features"]:
        if f["k"] != "terminal" or f.get("h", 0) > 8:
            continue
        n = canon(f.get("n"))
        h = UNDER_CONSTRUCTION.get(n) or known.get(n)
        if h:
            fixed.append((n, f["h"], h)); f["h"] = h
    json.dump(ap, open(f"{OUT}/{name}_airport.json", "w")); json.dump(ex, open(f"{OUT}/{name}_extra.json", "w"))
    print("  terminal heights:", fixed)

RAIL_BOX = "40.600,-73.830,40.690,-73.740"


def airtrain(name, origin, bb):
    """The AirTrain's tracks, stop positions and platforms (OSM): {name}_rail.json, drawn by demo/airtrain.js."""
    print(f"{name} AirTrain...")
    data = overpass(f'[out:json][timeout:90];(way["railway"="light_rail"]["service"!="yard"]({bb});node["railway"="stop"]({bb});way["railway"="platform"]({bb}););out geom;')
    save_rail(data["elements"], name, origin)


def save_rail(elements, name, origin):
    xz = proj(origin)
    P = lambda q: list(xz(q["lat"], q["lon"]))
    out = {"tracks": [], "stops": [], "platforms": []}
    for e in elements:
        t = e["tags"]
        if e["type"] == "node":
            out["stops"].append(P(e))
        elif t["railway"] == "platform":
            out["platforms"].append([P(q) for q in e["geometry"]][:-1])
        else:
            out["tracks"].append({"id": e["id"], "nodes": e["nodes"], "line": [P(q) for q in e["geometry"]], "bridge": t.get("bridge") == "yes", "tunnel": "tunnel" in t})
    json.dump(out, open(f"{OUT}/{name}_rail.json", "w"))
    print("  ", len(out["tracks"]), "tracks,", len(out["stops"]), "stops,", len(out["platforms"]), "platforms")


def building_tags(name, origin, bb, ref="KJFK"):
    """What each building is, patched into the saved JSON: b = OSM's building type, c = 1 inside the airport's fence, n = its name (demo/buildings.js picks a design from these)."""
    print(f"{name} building types...")
    els = overpass(f'[out:json][timeout:120];(way["building"]({bb});relation["building"]({bb}););out tags bb;')["elements"]
    fence = overpass(f'[out:json][timeout:60];(way["aeroway"="aerodrome"]["icao"="{ref}"];relation["aeroway"="aerodrome"]["icao"="{ref}"];);out geom;')["elements"]
    tag_buildings(els, fence, name, origin)


def parking_aisles(name, bb):
    """Marks the roads that are car park aisles (pa = 1) in the saved JSON."""
    ids = {e["id"] for e in overpass(f'[out:json][timeout:90];way["highway"="service"]["service"="parking_aisle"]({bb});out ids;')["elements"]}
    d = json.load(open(f"{OUT}/{name}_extra.json"))
    n = 0
    for f in d["features"]:
        if f["k"] == "road":
            f.pop("pa", None)
            if f["id"] in ids:
                f["pa"] = 1; n += 1
    json.dump(d, open(f"{OUT}/{name}_extra.json", "w"))
    print("  ", n, "parking aisles")


def tag_buildings(els, fence, name, origin):
    P = proj(origin)
    segs = []
    for e in fence:
        for g in ([e["geometry"]] if "geometry" in e else [m["geometry"] for m in e.get("members", []) if m.get("role") != "inner" and "geometry" in m]):
            q = [P(p["lat"], p["lon"]) for p in g]
            segs += list(zip(q, q[1:]))
    inside = lambda x, z: sum((a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0] for a, b in segs) % 2 == 1
    at = {}
    for e in els:
        b = e["bounds"]
        (x0, z1), (x1, z0) = P(b["minlat"], b["minlon"]), P(b["maxlat"], b["maxlon"])
        at.setdefault((round((x0 + x1) / 2), round((z0 + z1) / 2)), []).append((x1 - x0, e["tags"]))
    hit = campus = 0
    for part in ("airport", "extra"):
        d = json.load(open(f"{OUT}/{name}_{part}.json"))
        for f in d["features"]:
            r = f.get("ring") or (f.get("p") if f.get("closed") else None)
            if not r or f["k"] not in ("building", "hangar", "office", "parking", "terminal"):
                continue
            xs, zs = [p[0] for p in r], [p[1] for p in r]
            cx, cz = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2
            f.pop("b", None); f.pop("c", None)
            if inside(cx, cz):
                f["c"] = 1; campus += 1
            t = next((t for i in (0, -1, 1) for j in (0, -1, 1) for w, t in at.get((round(cx) + i, round(cz) + j), []) if abs(w - (max(xs) - min(xs))) < 2), None)
            if t:
                hit += 1
                if t["building"] != "yes":
                    f["b"] = t["building"]
                if t.get("name") and not f.get("n"):
                    f["n"] = t["name"]
        json.dump(d, open(f"{OUT}/{name}_{part}.json", "w"))
    print(f"  {hit} matched, {campus} inside the fence ({len(segs)} fence segments)")


if __name__ == "__main__":
    import sys
    if sys.argv[1:] == ["buildings"]:  # just what each building is
        building_tags("jfk", JFK, "40.600,-73.850,40.690,-73.720"); parking_aisles("jfk", "40.615,-73.835,40.668,-73.738"); sys.exit()
    if sys.argv[1:] == ["rail"]:  # just the AirTrain: jfk_rail.json
        airtrain("jfk", JFK, RAIL_BOX); sys.exit()
    if sys.argv[1:] == ["heights"]:
        fix_terminal_heights(); sys.exit()
    if sys.argv[1:] == ["roads"]:
        tidy_roads(); sys.exit()
    if sys.argv[1:] == ["aerobridges"]:  # just id / bridge / layer on the runway and taxiway ways
        aerobridges("jfk", JFK, "40.615,-73.835,40.668,-73.738"); sys.exit()
    if sys.argv[1:] == ["planes"]:  # just refresh the fallback snapshot
        planes("jfk", JFK, 10, also_lol=True); sys.exit()
    if sys.argv[1:] == ["ground"]:  # just the land cover and the water mask
        landcover("jfk", JFK, "40.615,-73.835,40.668,-73.738")
        water_mask("jfk", JFK, 40.700, 40.575, -73.880, -73.675, W=1024, H=1024, z=15); sys.exit()
    if sys.argv[1:] == ["extra"]:  # just the extras (roads, parking, jet bridges, ...): jfk_extra.json
        airport_extra("jfk", JFK, "40.615,-73.835,40.668,-73.738"); fix_terminal_heights(); tidy_roads(); sys.exit()
    airport("jfk", JFK, "40.615,-73.835,40.668,-73.738"); time.sleep(1.5)
    planes("jfk", JFK, 10, also_lol=True)
    airport_extra("jfk", JFK, "40.615,-73.835,40.668,-73.738")
    fix_terminal_heights(); tidy_roads()
    airtrain("jfk", JFK, RAIL_BOX)
    building_tags("jfk", JFK, "40.600,-73.850,40.690,-73.720"); parking_aisles("jfk", "40.615,-73.835,40.668,-73.738")
    landcover("jfk", JFK, "40.615,-73.835,40.668,-73.738")
    water_mask("jfk", JFK, 40.700, 40.575, -73.880, -73.675, W=1024, H=1024, z=15)  # ~17 m per pixel

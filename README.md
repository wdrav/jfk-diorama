# JFK Diorama

![JFK Diorama: Terminal 5 at sunrise, tilt-shift style, with live aircraft](docs/images/hero.png)

**Live at [jfkdiorama.com](https://jfkdiorama.com).**

> **Inspired by [Tiny SFO](https://tinysfo.com) by [Eliot Hertenstein](https://eliot.sh).**
> This is an independent project. It shares no code, art or map tiles with Tiny SFO.

**JFK Diorama** is a miniature of New York's John F. Kennedy airport that runs in the browser. It is built with
[three.js](https://threejs.org). The terminals, runways, jet bridges and control tower come from OpenStreetMap. Real
aircraft move across it, taken from live ADS-B data and painted in their airlines' liveries. Drag, zoom and click
a plane to see where it is going.

The repository directory is called `tiny-skyline`. It began as a style lab for a Denver skyline, and the Denver
work is no longer part of the page.

| Night lights | Tiny pixel | A selected plane's route |
|---|---|---|
| ![Night lights style](docs/images/night.png) | ![Tiny pixel style](docs/images/pixel.png) | ![Route trail of an arriving plane](docs/images/route.png) |

## Features

- **Live aircraft.** The server merges [adsb.fi](https://adsb.fi) and [adsb.lol](https://adsb.lol) by ICAO hex,
  and the fresher position wins. The page polls every 3 s and dead-reckons between reports. A new report fades in
  over about 1 s instead of making the plane jump, and headings turn smoothly. Without a live endpoint the page
  plays a saved snapshot.
- **Real liveries.** Aircraft with a measured shape (by ICAO type) are painted with the airline's scheme from
  [Open Liveries](https://github.com/majonesmax/open-liveries). The scheme is chosen from the registration first
  (special schemes), then the callsign's operator, then the airline's default. Other aircraft (general aviation,
  helicopters, unknown types) use a simple procedural model.
- **Routes.** Clicking a plane shows its origin and destination, looked up by callsign on
  [adsbdb](https://www.adsbdb.com). adsbdb gives the *usual* route for a flight number, which can be out of date.
- **Parked-plane memory.** Many airlines' aircraft switch their transponder off at the gate. The server remembers
  any plane it heard stopped at an OSM stand and keeps showing it there, with a faded label such as "38 min ago".
  A memory is dropped when the plane is heard moving or airborne, when another plane is heard on the same stand,
  or after 12 hours. Parked planes snap to the stand's lead-in line.
- **Trails.** Every airborne plane has a faint trail. The selected plane's real track is drawn from the positions
  recorded while the page has been open. A dashed line continues toward its origin along the great circle.
- **Flight panel and minimap.** Details for the selected plane, with *Zoom to plane* and *Follow*, and a minimap.
- **Traffic.** Up to 1,200 cars (450 on phones) drive the OSM roads, in the lanes the road paint shows, on the right.
  Expressways (Van Wyck, JFK Expressway, the Belt Parkway) are busy, the terminal loops carry taxis and buses, and the
  airside service roads are sparse. Cars follow each other, turn at junctions, and fade out at dead ends and the data
  edge. There are eight vehicle types at real size (sedan, SUV, taxi, van, pickup, box truck, police car, bus). At
  night they have headlights and tail lights. Zoomed out, cars are drawn as small coloured boxes.
- **Aircraft lights at night.** In the Night style planes carry nav lights, flashing strobes, red beacons, landing and
  taxi lights, and lit cabin windows (parked planes at the gate glow too).
- **Art styles** that share one shader and palette system: Tilt-shift sunrise (the default), Tiny pixel with a
  pixel-size slider, Tilt-shift diorama, Low-poly sunrise, Night lights, and Blueprint.
- **Built from OpenStreetMap.** Runways, taxiways, aprons, terminals and hangars, 146 jet bridges, and the 84.9 m
  control tower. Window grids are drawn in the shader and light up at night. Terminal name signs are included.
- **A tidy road network.** `demo/roadnet.js` cleans up the OSM roads (prunes stubs, closes map gaps, rounds corners) and
  `demo/roads.js` draws them as one surface: kerbs, lane paint that stops at junctions, ramps that peel off side by side, and
  decks on piers whose parapets open where roads merge.
- **The AirTrain.** `demo/airtrain.js`: the real guideway and stations, with trains on the terminal loop and the Jamaica and Howard
  Beach lines. One simplification: the stretch past New Terminal One, a tunnel in OSM, is drawn in the open.
- **Real runway markings.** `demo/markings.js`: runways get
  FAA-style threshold stripes, block-glyph designators (facing the landing direction), aiming-point and touchdown-zone bars,
  side stripes and centreline dashes. Taxiways get mitred joins, double yellow edge lines, and hold-short markings where they
  meet a runway. The paint is geometry; the shader fades thin lines out by distance so nothing shimmers.
- **Taxiway overpasses.** Taxiways A and B rise on gentle ramps and cross the Van Wyck and JFK Expressways on concrete
  decks. Planes taxiing there rise and fall with the deck, and the expressway traffic drives underneath.
- **Ground and sky.** Land cover (grass, scrub, parks, trees, marsh, sand), a Jamaica Bay water mask built from
  terrain tiles, pixel-art turf, long cast shadows, and a cloud bank that hides the edge of the baked data.

## Quick start

You need Python 3 and a modern browser. The server uses only the standard library. three.js loads from a CDN, so
you need internet access.

```bash
git clone https://github.com/wdrav/jfk-diorama && cd jfk-diorama
scripts/setup.sh          # fetches Open Liveries (submodule) and applies our small patch
python3 scripts/serve.py
# open http://localhost:8765/
```

`scripts/serve.py` serves `demo/` on port 8765 with caching off. It also serves `GET /api/live`, which fetches
adsb.fi and adsb.lol, merges them and keeps the parked-plane memory. The memory is saved in `cache/parked.json` and
only fills while the server runs. Serving `demo/` with any other static server also works, but the page then plays
the saved snapshot.

### Controls

- Drag to rotate. Right-drag or Shift-drag to pan.
- Scroll to zoom toward the pointer. Double-click to fly in.
- `+` / `-` / `0` or the on-screen buttons to zoom and reset. Arrow keys pan. `Esc` closes the panel.
- Click a plane for its details.

### Re-baking the data

The map data in `demo/data/` is committed, so you only need this to refresh it. It needs Python 3 and Pillow, and
it queries Overpass and AWS terrain tiles.

```bash
python3 scripts/fetch_data.py          # everything: OSM airport features, extras, land cover, water mask, plane snapshot
python3 scripts/fetch_data.py planes   # just the fallback plane snapshot (jfk_planes.json)
python3 scripts/fetch_data.py extra    # just jfk_extra.json (roads with lanes/oneway/node ids, parking, jet bridges, tower)
python3 scripts/fetch_data.py buildings   # just what each building is, and which roads are car park aisles
python3 scripts/fetch_data.py rail     # just the AirTrain (jfk_rail.json)
python3 scripts/fetch_data.py aerobridges   # just the id / bridge / layer tags on runway and taxiway ways
python3 scripts/fetch_data.py ground   # just the land cover and the water mask
```

### Debug query parameters

Add these to the page URL, for example `http://localhost:8765/?style=night&off=clouds`.

| Parameter | Effect |
|---|---|
| `style=NAME` | Start in a style: `sunrise` (default), `pixel`, `diorama`, `lowpoly`, `night`, `blueprint` |
| `snapshot` | Skip live polling and play the saved snapshot |
| `live=URL` | Poll another endpoint instead of `./api/live` |
| `cam=x,y,z,tx,ty,tz` | Set the camera position and target, in local metres |
| `select=CALLSIGN` | Select the plane with this callsign once it loads |
| `off=a,b` | Hide parts of the scene: `clouds`, `sky`, `cast` (cast shadows) |
| `seedtrail[=seconds]` | Fake a past track so a trail shows right after load |
| `traffic=off` | Don't load or simulate the cars |
| `cars=N` | Number of cars (default 1200, 450 on phones; at most 2500) |
| `debug` | Show errors in the page title (for headless runs) |
| `probe` | Orbit the camera and log per-frame values (see `scripts/probe.sh`) |

`scripts/shot.sh NAME "query"` takes one headless-Chrome screenshot into `shots/` (which is git-ignored). It
needs a running server and Chrome on macOS.

## Project layout

```
demo/                  The web app (static files)
  index.html           UI shell and the three.js import map
  main.js              Scene, styles (STYLES), shaders, fleet, camera, controls
  aircraft.js          Procedural aircraft models (fallback)
  planelights.js       Night-mode aircraft lights (nav, strobes, beacons, windows)
  roadnet.js           Tidies the OSM road network (used by both roads.js and traffic.js)
  roads.js             Road heights, lanes and the drawn road surface; strips.js has the shared drawing helpers
  motion.js            How live planes move: 12 s behind the feed, along planned legs, so nothing jumps (also glide path and flare); spacing between taxiing planes
  buildings.js         The airport's other buildings by type (garages, hangars, cargo, offices, power plant, tanks) and car parks
  compact.js           Merges each aircraft into a few meshes, with a simple version for small sizes and one for shadows
  landing.js           Which plane lands next, where and when ("Watch next landing")
  ramp.js              Ground crews around parked planes, and baggage trains and trucks on the service lanes (all invented)
  heights.js           One height solver for elevated roads and the AirTrain (clearance at crossings, limited slopes)
  passages.js          Openings where a road or train runs through a building; walkways that stand over roads
  airtrain.js          The AirTrain: guideway, stations, trains
  nightlights.js       Street lamps, gate floodlights, taxiway and runway lights, and the light they throw on the ground
  traffic.js           Cars: road graph, errands (a terminal kerb, then out), lane following, instanced rendering
  models/cars/         Baked car models (cars.bin + cars.json, about 210 KB) and Kenney's licence
  liveries.js          Open Liveries loader and model builder
  clouds.js            Cloud bank and drifting clouds
  minimap.js           Minimap
  data/                Baked OSM, land cover, water and snapshot JSON
  ol -> ../vendor/open-liveries   (symlink)
scripts/
  check/               Checks: roads.mjs, landmarks.mjs (data only); motion.mjs (replays traffic recorded by record_live.py); traffic.mjs, airtrain.mjs, overlaps.mjs, ramp.mjs, phone.mjs (cost of a frame at iPhone settings), fps.mjs, flyover.mjs (dev server + Chrome)
  serve.py             Static server + /api/live + parked-plane memory
  fetch_data.py        Data baking (OSM, terrain, plane snapshot)
  bake_cars.py         Bakes Kenney's Car Kit into models/cars/ (palette colours become vertex colours)
  setup.sh             Fetches Open Liveries and applies patches/open-liveries.patch
  shot.sh, probe.sh   Headless-Chrome helpers
vendor/open-liveries/  Open Liveries as a git submodule, pinned to upstream commit bba46d6 (see Credits)
patches/               Our two small changes to Open Liveries (faster outline lookups, lower-detail fuselage)
docs/images/           README images
```

## How it works

- **Baked data.** `fetch_data.py` takes OSM features around JFK from Overpass and projects them to local metres
  (x east, z south). It also builds a land-cover layer and a water mask from AWS terrain tiles (water is
  elevation of 0.5 m or less). Buildings are clipped to a 4.2 km circle. A cloud bank covers everything past it.
- **Rendering.** One three.js scene with a custom ground and building shader. Each art style is a palette plus
  post-processing settings (pixelation, tilt-shift blur, posterize, saturation, vignette).
- **Aircraft.** `/api/live` returns planes as local metres plus type, registration and callsign. The page
  dead-reckons them, snaps parked planes to the nearest OSM stand, and builds each model once per
  (scheme, shape) and clones it per aircraft. Models are painted one plane at a time, nearest first, to keep
  start-up smooth.
- **Traffic.** `traffic.js` builds a directed graph from the road ways' shared OSM node ids (a way is cut at every
  junction), with one polyline per lane from `laneOffsets()` and `offsetLine()` in `roads.js`, so cars sit in
  the painted lanes. Each car follows the one ahead with the Intelligent Driver Model (so cars in a lane never
  overlap), slows for sharp turns, and picks the next road at a junction by how straight it is and how well the class
  matches. Cars are kept in typed arrays and in one linked list per lane. The simulation runs at 30 Hz; cars
  that nobody can see are recycled from the thinly used outskirts to where the traffic is meant to be. There are no
  traffic lights, so cars cross each other at junctions without stopping.
- **Taxiway overpasses.** `demo/overpass.js` finds the OSM taxiway ways tagged `bridge=yes` and chains the same-ref ways on
  either side into one ramp, deck and ramp polyline with a height per point (ramps fall at a 3 percent grade). `markings.js`
  draws it like a road bridge, `ground.js` lifts planes by its `heightAt`, and `traffic.js` treats the ground under it as
  not pavement. `node demo/overpass.js --check` prints a summary.
- **No build step.** The browser loads the ES modules directly.

## Deploying (Cloudflare Workers)

The site runs on Cloudflare Workers: the page is served as static assets, and `worker/index.js` ports `serve.py`'s
`/api/live` and `/api/tracks` (neither ADS-B feed sends CORS headers, so the browser can't ask them directly).

- **Static assets:** `scripts/build_site.sh` builds `dist/` from `demo/`, replacing the `demo/ol` symlink with only
  the parts of Open Liveries the page loads (about 630 files, 18 MB), plus `_headers` for caching.
- **One Durable Object (`Feed`)** handles all API calls, so every visitor shares one feed poll (cached 2 s, inside
  adsb.fi's 1 request/second limit), one parked-plane memory and one set of tracks. Both are saved to its storage.
- **Tracks:** while anyone has visited in the last 15 minutes, an alarm samples the feeds every 5 s, so paths keep
  growing between page loads. With no visitors it stops polling.
- **The relay (required today):** the ADS-B feeds refuse Cloudflare's network. adsb.fi and adsb.one return 403
  (bot protection), adsb.lol returns 429 on Cloudflare's shared IPs, and airplanes.live needs an API key. So
  `scripts/serve.py` runs on an always-on machine with a home connection and POSTs each merge to `/api/ingest`
  every ~3 s, authenticated with the `INGEST_KEY` Worker secret. When pushes stop for 20 s, the Worker falls back to
  polling the feeds itself (which works if you add a feed API key).

```bash
# once: a random key, stored as a Worker secret and in a private env file
KEY=$(python3 -c "import secrets; print(secrets.token_urlsafe(32))")
printf '%s' "$KEY" | npx wrangler secret put INGEST_KEY
printf 'RELAY_URL=https://YOUR-DOMAIN/api/ingest\nRELAY_KEY=%s\n' "$KEY" > ~/.config/jfk-diorama/relay.env
# run the relay (also the local dev server on :8765)
set -a; . ~/.config/jfk-diorama/relay.env; set +a; python3 scripts/serve.py
```

**Where the relay runs:** a Hetzner Cloud server (cx23, Helsinki, ~EUR 6.50/month) as the `jfk-relay` systemd
service (`relay/jfk-relay.service`: unprivileged user, read-only system, restarts on failure and at boot). Update or
reinstall it with `relay/deploy.sh` (it copies only the relay's files; the secret goes once, over SSH, into
`/etc/jfk-relay.env`). Logs: `ssh root@SERVER journalctl -u jfk-relay -f`. Datacenter IPs work with both feeds (tested
from Azure and Hetzner); only Cloudflare's network is refused. `relay/Dockerfile` and the macOS LaunchAgent are
alternatives.

adsb.lol without a key allows 500 requests a day per IP, so the relay asks it every 3 minutes; adsb.fi carries the
live data (one request every 2 s).

```bash
scripts/build_site.sh                 # build dist/ and worker/stands.json
npx wrangler dev                      # local test on http://localhost:8787 (Cloudflare's runtime, no login needed)
npx wrangler login                    # once
npx wrangler deploy                   # publish to https://jfk-diorama.<your-subdomain>.workers.dev
```

For your own domain: add it to your Cloudflare account (or buy it through Cloudflare Registrar), then uncomment the
`routes` line in `wrangler.jsonc` with your domain and run `npx wrangler deploy` again.

**Outage alert:** every 5 minutes the Worker checks that the relay is delivering (`GET /api/health` shows the same check). After two
failed checks it sends one message to `ALERT_URL`, a Worker secret holding an [ntfy.sh](https://ntfy.sh) topic URL, and another when data is
back. Set it with `npx wrangler secret put ALERT_URL`, and subscribe to the topic in the ntfy app. Keep the topic name private.

**Costs:** each open tab polls `/api/live` every 3 s, about 1,200 requests an hour, and the relay adds ~29k pushes a day. The Workers free plan allows
100,000 requests a day (roughly 60 viewer-hours); the $5/month paid plan allows 10 million a month.
`serve.py` stays the local development server; keep the two in step.

## Roadmap

These are ideas from research. None of them is built.

- A high-resolution baked ground texture with real markings from OSM, instead of flat polygons.
- Apron vehicles (tugs, fuel trucks, buses).
- Gate and schedule data for planes whose transponders are off at the gate. FlightAware AeroAPI is too expensive
  to poll often. AeroDataBox's free plan (400 units a month, one call covers 12 hours of arrivals and departures with
  gates) could refresh it when the page opens.

## Credits and licences

**Inspired by [Tiny SFO](https://tinysfo.com) by [Eliot Hertenstein](https://eliot.sh)**
([GitHub](https://github.com/eiiot), [X/Twitter](https://twitter.com/eiioth)). Tiny SFO is not open source. This
project does not use its code, art, liveries or tiles.

**The project's own licence has not been chosen yet. Until one is added, all rights are reserved.**
The third-party data and code below keep their own licences.

| What | Source | Licence / terms |
|---|---|---|
| Map data | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, via Overpass | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). The baked files in `demo/data/` are derived from it, so keep the attribution "Map data © OpenStreetMap contributors". |
| Liveries and aircraft shapes | [Open Liveries](https://github.com/majonesmax/open-liveries) by Matt Jones, a git submodule in `vendor/open-liveries/` pinned to commit `bba46d6` | Data: CC0 1.0 (`LICENSE-DATA`). Code: MIT (`LICENSE`). Our two local changes are in `patches/open-liveries.patch` (applied by `scripts/setup.sh`) and are marked `tiny-skyline patch` in `examples/svg-viewer/js/three/measured-model.js`. Airline names, logos and liveries may still be trademarks of their owners. |
| Live aircraft positions | [adsb.fi](https://adsb.fi) open data | Personal, non-commercial use only. The rate limit is 1 request per second. Cite and link adsb.fi. |
| Live aircraft positions | [adsb.lol](https://www.adsb.lol) | ODbL 1.0. Attribute adsb.lol. |
| Routes | [adsbdb.com](https://www.adsbdb.com) | Free API. Check their terms before heavy use. |
| Terrain and water mask | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Terrarium format, from Mapzen) | Built from several sources, including USGS NED and SRTM. Follow the [attribution list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) when the data is shown. |
| Car models | [Car Kit](https://kenney.nl/assets/car-kit) by [Kenney](https://kenney.nl) (sedan, SUV, taxi, van, pickup, delivery truck, police car) | CC0 1.0. Credit is not required but is given. `scripts/bake_cars.py` bakes the palette texture into vertex colours, stretches the models to real size and swaps the wheels for simple prisms; the bus is built in that script. Licence: `demo/models/cars/License.txt`. |
| 3D engine | [three.js](https://threejs.org) 0.170, loaded from jsDelivr | MIT |

Aircraft positions come from volunteer ADS-B receivers. Do not use this project for navigation or safety
decisions.

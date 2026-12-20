# TWA Flight Center (Saarinen, 1962) + TWA Hotel wings (2019) — landmark spec

Module: `demo/landmarks/twa.js` (helpers: `demo/landmarks/kit.js`). Not wired into `demo/main.js` yet.
Render loop: `python3 ~/.agents/skills/three-js-architectural-modelling/scripts/render_landmark.py ~/Code/tiny-skyline demo/landmarks/twa.js --out /tmp/lm --budget 6000`
(head house only: add `--opts '{"hotel":false}'`).

## Sources and what they gave
Research was done with `curl` on 2026-12-20. Reachable: Wikipedia API (plain-text extracts of *TWA Flight Center* and *TWA Hotel*; both cite the
NYC LPC 1994 designation report, the NRHP 2005 nomination and press articles). **Not reachable**: Library of Congress / HABS (HTTP 403, Cloudflare
challenge), s-media.nyc.gov LPC report PDF (404), twahotel.com/about (404). So no HABS drawings were read; dimensions below are secondary-source
(Wikipedia) figures, not checked against drawings.

| Fact | Value | Source | Status |
|---|---|---|---|
| Architect / opened | Eero Saarinen & Assoc.; dedicated 28 May 1962 | Wikipedia *TWA Flight Center* | verified (secondary) |
| Roof | thin reinforced-concrete shell: **two upward-slanting wing shells** (edges) + **two smaller downward-slanting shells** (front/back), converging at the centre, each supporting the others; skylights in the gaps | Wikipedia | verified (secondary) |
| Four Y-shaped piers | yes, "facing the front and back" | Wikipedia | verified (secondary) |
| Wing-edge height | up to **75 ft (23 m)** above ground | Wikipedia | verified (secondary) |
| Pier size | "51 ft (16 m) tall by 315 ft (96 m) long" (the 315 ft is almost certainly the overall shell length, not one pier) | Wikipedia | partly verified; I read 96 m as the shell span |
| Roof area / weight | ~1.5 acres (0.61 ha ≈ 6,070 m²), 6,000 short tons | Wikipedia | verified (secondary) |
| Shell thickness | 7 in (180 mm) at the edges → 40 in (1.0 m) where the four shells meet | Wikipedia | verified (secondary) |
| Cantilever | up to 80 ft (24 m) | Wikipedia | verified (secondary) |
| Headhouse at ground level | 152 ft (46 m) wide × 230 ft (70 m) long; two full storeys + intermediate level | Wikipedia | verified (secondary) |
| Glass walls | green-tinted ¼-in glass, 3,500 sq ft (330 m²), 236 pieces, on the airside; roof overhangs the landside sidewalk | Wikipedia | verified (secondary) |
| Annexes | single-storey annexes extend N and S from the headhouse with doors in concave walls | Wikipedia | verified; **height 5.6 m is my estimate** |
| Flight tubes | two enclosed elliptical concrete tubes, Tube 1 (NE) ≈ 232 ft (71 m), Tube 2 (SE) ≈ 272 ft (83 m); leading to the flight wings (now the hotel wings) | Wikipedia | verified; tube cross-section (5.6 m wide × 3.8 m tall, floor ~2.7 m up) is an **estimate**; tube plan width/position is **measured from OSM** |
| Hotel wings | two curved glass buildings (Saarinen Wing N, Hughes Wing S), 7 storeys, 512 rooms total, by Lubrano Ciavarra, opened 15 May 2019; curtain wall panels 4⅓ × 9⅔ ft | Wikipedia *TWA Hotel* | storeys/rooms verified; **22 m height (7 × 3.15 m) is an estimate** |
| Flight wings | demolished in the 2000s (T5 construction); tubes truncated | Wikipedia | verified; not modelled |
| Control tower / heliport | TWA had its own small control tower; heliport never regularly used | Wikipedia | verified; **not modelled** (no dimensions found) |

Sanity checks that agree with each other: 96 m shell span ⊂ OSM ring (151 m tip to tip); tube roots 62 m apart ≈ the 70 m headhouse length;
roof area 6,070 m² vs OSM ring 7,076 m² (ring includes annexes + canopy); OSM tube lengths 71 m and 57 m (the real 71 m / 83 m minus the part now
inside T5).

## Measured from OSM (data/jfk_airport.json)
- `Eero Saarinen TWA Terminal Building` (way 284907419): 92-vertex ring, area **7,076 m²**, centroid **[24.1, −494.7]**, extents x −43.9…46.1, z −76.1…76.9
  (relative to O = [24, −495]), OSM `h` 13.6 m (unreliable, ignore). Plan = a crescent "bird": convex **east arc, R ≈ 44 m about (25.4, −497.5)**
  (this is the airside glass arc, chord ≈ 58 m, between the two tube roots), concave jagged **west side** (landside, doors/annex steps), two
  horns curving west (N tip z=−76, S tip z=+77).
- Axes: scene +x = east, **+z = south** (z = −north), so the airside faces +x. The principal axis of the ring is 83° off x (≈ N–S, tilted 5°);
  I did not rotate the model (no yaw needed).
- Two 9-vertex OSM buildings = flight tubes (5.4–5.7 m wide, 71 m and 57 m long). Two curved OSM buildings (27 and 22 vertices, h=7 default)
  = the hotel wings; they are *not* tagged, I identified them by shape/position (concentric with T5's arc, attached to the tube ends).
- Positions in the module are relative to **O = [24, −495]** (`ORIGIN` export). OSM rings are embedded rounded to 0.1 m.

## Placement in the scene
The module is origin-centred (ground level at the centre of the footprint) and **already in scene orientation**. Translate by `[24, 0, −495]`
(x, y, z), no rotation. Options: `build(b, { at: [24, -495] })` applies the translation itself (`yaw` optional); or wrap the builder with
`placed(b, 24, -495)` from `kit.js`. `opts.hotel=false`, `opts.tubes=false`, `opts.skip=['fascia','seams','glass','annex','piers','tubes','hotel']`
drop parts (useful for LOD and for rendering the head house alone). Because the module draws the hotel wings and tubes itself, the scene must
not extrude the OSM `building` rings at these positions (TWA ring, the two tube rings, the two wing rings; the T5 terminal ring is separate).

## Decomposition (all kinds are palette slots)
| Part | Description | Kind | Tris (budget / actual) |
|---|---|---|---|
| Shell top + underside | 4 wedge lofts (N/E/S/W shells), crown → OSM outline, saddle height field `14.5 + 9·(|z|/48)^2.6 − 5·((x−10)/44)² − valley`; 1.3 m creases along the seams; outline = ring clipped to |z| ≤ 48 (96 m span); underside = same grid 1.1 m (crown) → 0.35 m (edges) lower | 13 / 1 | 2,800 / 2,640 |
| Fascia | closed edge strip around the shell outline | 1 | 200 / 176 |
| Skylight seams | X of four 1–3 m wide strips crown → plan corners, lying in the creases | 6 | 100 / 80 |
| Glass perimeter | one strip per wall run under the shell: airside arc, landside, two gables set back 5 m so the wings overhang; base 0 in the pavilion (\|z\|<32), 5.6 m above the annex roofs elsewhere; ~16 mullion boxes | 6, 10 | 500 / 396 |
| Annexes | flat roofs at 5.6 m for 32 < \|z\| < 73.5 following the OSM outline, concrete walls | 13, 1 | 150 / 104 |
| Y piers | 4 × (tapered stem to 6 m + two splayed arms into the underside) at (28 or 0, ±20) | 1 | 120 / 96 |
| Flight tubes | 2 × 10-sided tubes at y = 4.6 m with 2 support posts each | 1 | 150 / 112 |
| Hotel wings | 2 × OSM ring extruded 22 m, flat roof, spandrel bands at 3.15/9.45/15.75 m | 9, 13, 10 | 500 / 365 |
| **Total** | | | **6,000 / 3,969** (3,604 without hotel; the 448 kind-10 tris are mostly hotel bands + mullions) |

## Simplifications and estimates (be honest in review)
- Shell height field is a **designed saddle**, not the true Saarinen doubly-curved surface (no HABS drawings). Only the published numbers (23 m wing edge,
  96 m span, 1.0 → 0.18 m thickness ratio, 4 shells + skylights, Y-piers 16 m) are real; crown height 14.5 m and the valley depth are guesses.
  Thickness at the edges is 0.35 m (real 0.18 m) so it reads.
- **Where the shell stops**: I clipped the shell at |z| = 48 (to match the 96 m figure) and treated the OSM horn tips beyond it as single-storey annexes at
  5.6 m. If the real roof extends further into the horns, the horns would be a wing continuing up to 23 m; check against aerial imagery before trusting
  the horn silhouettes. The 5 m gable set-back and the glazed gables are my invention.
- Glass is fully opaque dark slabs (kind 6) with 0.4 m mullions every ~4 m, no spandrels/ceramic tile; Y piers sit behind the glass.
- The L-shaped notch of the ring at the south wing root (z 35–46, x 26–41) would fold the radial loft, so the shell's SE corner is pulled in to x = 31 m
  (the annex roof shows through there).
- Tubes are straight 10-gons on posts (the real ones are ellipses bridging an access road; the floor is 6 ft higher at the far end — ignored).
- Not modelled: canopy over the landside entrance, the TWA control tower, helipad, interior floors, the hotel's rooftop pool, T5.
- Hotel wing height is 22 m from "7 storeys"; heights of the real wings may differ (no source with metres found).

## Checks
- Triangles: 3,969 total (budget 6,000). bbox x −43.7…94.5, y 0…23.5, z −102.3…100.6 (hotel wings and tube ends set the x/z extremes).
- Wing-edge height in the model 23.5 m vs 23 m published (+2%). Shell span 96 m, as published.
- Winding: `sameDirEdges` 16 (the open pier-arm ends, harmless), magenta ≤ 16 px at grazing views (side) and 0 elsewhere.
- Not done (per task): in-scene check with `scripts/shot.sh` (module not wired); z-fighting vs ground/apron untested. The module keeps every
  surface off y=0 except wall bases; the scene's apron polygons must be below ~0.05 m.

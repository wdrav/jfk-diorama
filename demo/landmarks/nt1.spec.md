# New Terminal One (JFK) — landmark spec

Module `demo/landmarks/nt1.js`. Not wired into `demo/main.js`. Render:
`python3 ~/.agents/skills/three-js-architectural-modelling/scripts/render_landmark.py ~/Code/tiny-skyline demo/landmarks/nt1.js --out /tmp/lm-nt1 --budget 6000` (contact sheet `/tmp/lm-nt1/nt1-sheet.png`).

## Real status (checked on Wikipedia, article *John F. Kennedy International Airport*, section "New Terminal 1")
- $9.5 bn terminal, developer New Terminal One consortium (Munich Airport Group, Lufthansa, Air France, Korean Air, Japan Airlines). Construction began 8 Sep 2022.
- It is built on the site of the demolished Terminal 2 (and vacant Terminal 3), i.e. EAST of the old Terminal 1. Phase 1 (14 gates on the east side + departures/arrivals hall) was scheduled to open in 2026.
  Then the old Terminal 1 is demolished and its site receives phases 2 (+5 gates, 2028) and 3 (+4 gates, 2030). The final building is ~2.8 M sq ft, 23 gates.
- Roof: "bowtie-shaped roof supported by 90-ft (27 m) tree-shaped columns" with solar panels (Wikipedia + the architect rendering). Inspired by LaGuardia Terminal B.
- Photos (2024-25, CC0) show the hall glazing + roof edge and the concourse structurally complete but unclad in places: the OSM ring is clearly the intended/under-construction building.
- I did NOT find a source for the exact 2026 opening state; the Wikipedia text still says "scheduled" for NT1 (while it states T6 opened 3 Dec 2026). Status of NT1 opening is therefore UNVERIFIED.
- Choice: model the OSM ring as the built-out phase-1 + head house building (the ring covers x −950…−622, z −278…384; the western part would be phases 2/3, not yet built; flagged in QUESTIONS).

## OSM rings
| Ring | Verdict |
|---|---|
| jfk_airport.json #14252 `terminal` "New Terminal 1", 20 vertices, mean [−758.3, −3.4] | modelled (REPLACES) |
Measured: bbox 328 × 662 m; head-house body is a sheared quad about 235 m (along 27° ESE) × 209 m; east wing ~100 m; south concourse ~330 m long × 45–80 m wide. OSM `h`=20 m.

## Parts (scene = ORIGIN [−758,−3] + local; plan taken from the ring, heights ESTIMATED from photos)
| Part | What | Height | Tris (≈) |
|---|---|---|---|
| Hall | glass walls under saw-tooth (6 folds) bow-tie roof, alternating panel shades = solar fields, valley skylight strips, mullions | edge 17 m, crown ≤ 30 m (est. from 27 m tree columns) | ~600 |
| Airside block | 3-storey cladding block with glass bands, solar roof field | 20 m (est.) | ~120 |
| Landside canopy | flat translucent roof with skylights on slender posts (front of the rendering) | 11 m (est.) | ~100 |
| East wing | gate block, bands, solar field | 16 m (est.) | ~120 |
| South concourse | slab on pilotis 4 m up, alternating cladding/glass bays, ribbon windows, clerestory strip | 18 m + 4 m clerestory | ~700 |
Total 1,669 triangles (budget 6,000). Rendered: 0 magenta pixels, 0 degenerate triangles, sameDirEdges 210 (open boxes/pilotis only).

## Matched / not matched
Matched: footprint (ring-exact for wing/tail, body corners pulled in), saw-tooth roof with solar shading, tall glass hall, low canopy on the landside, concourse on pilotis with alternating blocks and clerestory (photo 04).
Not matched: tree-shaped columns, interior, jet bridges and gate pods on the apron side, the sloping roof-edge geometry of photo 03, the AirTrain link. The hall roof is a heightfield (folds run across the hall) rather than the true bow-tie X ridge pattern.
Simplification: body end near vertex 0 is a chord up to ~15 m east of the ring's concave corner (overshoot into the notch).

## Reference photos (in /tmp/refs/nt1, not in repo)
JFK Terminal One.jpg (CC0); New Terminal One (NTO) … 54742642851 / 54742871129 / 54742871154 (CC0); JFK Terminal One inside.jpg (CC BY 4.0).

## Refinement (v2)
- REPLACES fixed: the scene matches rings by vertex count and centroid of the 19 distinct vertices, `[[19, [-760, 1.1]]]` (was `[20, [-758.3, -3.4]]`, 4.8 m off the 3 m tolerance, so the plain OSM extrusion was still drawn under the module: that was the "flat pale slab").
- Hall: ONE folded bowtie roof over the whole head house (no airside block, no flat canopy). 6 folds per long side: eave nodes alternate 13 / 21 m (opposite phase on the two sides, so the creases form an X), spine at 29 +- 1.5 m; triangular facets from a zipper triangulation of eave polyline vs spine; each facet in 4 solar rows (shade 0.22 / 0.78). Glazed strips (kind 6) along the spine and along the creases between the folds. Glass wall inset 3 m under the eaves (roof height sampled exactly), white fascia 1.1 m, soffit, eave columns, mullions every ~9 m.
- Plan: the roof outline is the ring itself (P2-P1 and P7-P8 exact, west end bends at ring vertices 4/6, east end at vertex 0), inset 0.6 m. Max overshoot of any module vertex outside the OSM ring: 0.15 m (the 0.15 m proud ribbon windows of the concourse; deliberate). Fixed also the wing/tail junction (6.8 m outside the ring at vertices 9-11), solar-panel corners and pilotis at concave vertices.
- Matched with the architect rendering: whole hall under one folded roof, X creases, glazed strips between folds, glass wall under overhanging eaves. Not matched: tree columns (interior, hidden), the grey airside block east of the hall (the gate wing stands there), the pink-lit clerestory is a plain kind-6 strip.
- Total 3,082 triangles (budget 6,000); 0 degenerate, sameDirEdges 5, magenta 2 px in the side view.

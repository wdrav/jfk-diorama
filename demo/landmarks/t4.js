// JFK Terminal 4 (SOM, opened 2001): glazed headhouse with undulating vault roof + curbside canopy, and the two long
// concourses (A to the east-south-east, B to the south) built from the OSM footprint. See t4.spec.md for sources/estimates.
// Origin = ground level at O = scene coords [-228, 45] (vertex centroid of OSM ring jfk_extra.json #3982). Axes: +x east, +z south, +y up.
import { ringArea, UP, DOWN, away, prng, sub, add, mul, dot, cross, earClip } from './kit.js'

export const ORIGIN = [-228, 45]

// ---- footprint pieces (metres relative to ORIGIN): the OSM ring MINUS the headhouse hall rectangle and the east lobe rectangle.
// Flat triples x,z,f: f=1 when the edge from this vertex to the next lies on the real outer boundary (gets a wall), 0 for the interior cut.
const FRAME_RAW = [-208.2,-313.2,1,-209.1,-315.1,1,-70.8,-392.7,1,-69.1,-389.9,0,-205,-313.9,0,-143.5,-204,0,-6.5,-280.6,0,-61.6,-379.1,1,-57.8,-381.4,1,-54.4,-375.1,1,-57.7,-373.5,1,-55.3,-369.6,1,11.6,-406.4,1,42.7,-350.5,1,36.3,-347.5,0,7.3,-399.4,0,-52.1,-366.2,0,-3.3,-278.9,0,56.1,-312.1,0,53.4,-316.9,1,57.3,-314.7,1,58.8,-317,1,65,-313.2,1,64.1,-310.9,1,74.5,-304.7,1,88.4,-327.9,1,90.4,-326.7,1,92.4,-330,1,93,-331,1,95.2,-329.6,1,92.6,-325.4,1,94.9,-323.9,1,80.9,-300.6,1,83.5,-299.1,1,85.5,-301.6,1,88.6,-299.4,1,87.2,-297.3,1,119,-278.2,1,132.8,-301.6,1,134.9,-300.6,1,136.8,-303.6,1,137.5,-304.7,1,139.8,-303.4,1,137.2,-299.1,1,139.3,-297.7,1,125.5,-274.2,1,140.8,-265.3,1,142.4,-267.8,1,145.5,-266.1,1,143.8,-263.3,1,181.6,-241.4,1,183.5,-244.6,1,182.8,-245.3,1,202.3,-264.4,1,203.8,-262.7,1,205.4,-264.3,1,207.1,-266,1,209.1,-264.2,1,210.5,-262.3,1,206.5,-258.2,1,187.8,-240.3,1,186.3,-238.4,1,187.4,-237.4,1,210.8,-225.1,1,250.8,-152.1,1,258.9,-156.4,1,276.5,-179.1,1,269.3,-191.9,1,270.7,-192.6,1,272,-193.3,1,274.9,-187.9,1,278.4,-189.8,1,279.1,-188.6,1,279.7,-187.5,1,277.9,-186.5,1,282.2,-178.8,1,261.9,-152.6,1,253.4,-147.8,1,259.5,-137.2,1,267.5,-141.4,1,301.9,-129.6,1,303.1,-129.2,1,301.2,-124.5,1,299.7,-120.5,1,299.1,-119,1,297.6,-119.5,1,275.5,-128.1,1,266.7,-123.4,1,269.5,-118.2,1,243.6,-103.7,1,241,-108.2,1,237.4,-106.1,1,237.1,-83.1,1,251,-90.7,1,251.9,-89.3,1,252.7,-88,1,234.7,-78.1,1,219.4,-69.5,1,217,-68.3,1,216,-70.2,1,204.9,-64,1,203.2,-65.4,1,203.6,-66.9,1,227.5,-80.1,1,228.4,-117.9,1,233.9,-121,1,219.4,-146.9,1,205.2,-139.1,1,204.2,-141,1,203,-143.2,1,212.2,-148.2,1,196.5,-176.7,1,200.5,-178.8,1,185.2,-206.6,1,172.9,-213.8,1,159.2,-190.5,1,156.9,-191.8,1,155.4,-189.1,1,154.4,-187.5,1,152.5,-188.6,1,152,-188,1,151,-177.1,1,152.4,-177,1,152.1,-174.1,1,151.9,-170.9,1,150.8,-171,1,150.3,-171,1,147.6,-171.3,1,149.3,-189,1,166.5,-217.9,1,111.4,-250.4,1,97.4,-227,1,95.3,-228,1,93.5,-224.8,1,92.9,-223.6,1,90.4,-225.2,1,93,-229.4,1,90.8,-230.7,1,104.7,-254.2,1,38.7,-291.4,1,25.5,-269,1,23.9,-269.8,1,21.4,-266.5,1,18.9,-267.3,1,21.1,-271.2,1,18.1,-273.5,1,31.5,-296.5,1,31,-297.8,0,-7.8,-276.4,1,-2.9,-268.1,1,-41.7,-246.9,1,-45.9,-255.1,1,-73.9,-239.4,1,-77.7,-237.3,1,-120.5,-213.3,1,-118,-209,1,-124.7,-205.2,1,-127.2,-209.6,1,-203.1,-167,1,-185.3,-135.5,1,-163.5,-147.7,1,-172.6,-163.7,1,-162.5,-169.4,1,-155.7,-157.3,1,-145.3,-138.9,1,-155.9,-133,1,-159.3,-139,1,-180.2,-128.1,1,-152.8,-78.5,1,-128.7,-91.6,1,-127.6,-89.4,1,-123.4,-91.8,1,-122.2,-89.9,1,-120.9,-87.5,1,-148.8,-71.6,1,-104.7,6.9,1,-81.7,-6.3,1,-79.8,-2.8,1,-77.9,0.7,1,-100.6,14.3,1,-72,65.8,1,-48.4,52.6,1,-46.5,56,1,-44.6,59.6,1,-68.2,72.7,1,-39.3,124.9,1,-35.8,123.1,1,-35.8,121.9,1,-9.6,115.3,1,-9,117.6,1,-7.1,116.9,1,-4.3,116.4,1,-3,121.5,1,-34.2,128.9,1,-36,130.1,1,-30.2,141.7,1,-29.3,148.2,1,-28.9,153.2,1,-21,152.1,1,-17,183.7,1,8.2,180.6,1,9.9,180.3,1,10.9,188.1,1,-16.1,190.9,1,-14,207,1,-21.3,208,1,-17.8,236,1,7,233.2,1,9.3,232.9,1,10.1,240.5,1,-16.7,243.9,1,-8,315.5,1,16.5,312.7,1,19,312.4,1,19.9,320.1,1,-6.9,323.3,1,-0.1,381.8,1,24.3,379,1,27.1,378.6,1,28.1,386.1,1,0.7,389.4,1,1.6,398.7,1,8.9,449.7,1,33.2,446.8,1,35.7,446.7,1,37,454.6,1,12.1,456.9,1,12.3,459.1,1,1.2,459.9,1,5.5,488.1,1,11.6,540.4,1,12.3,542.9,1,18.7,542.5,1,21.4,565.6,1,13.4,566.9,1,16.2,590.7,1,22.8,589.6,1,23.4,593.9,1,24.6,603.8,1,32.3,603.3,1,32.5,607.3,1,35.2,629.8,1,37,642.5,1,35.3,642.6,1,33.4,642.8,1,31.6,630.3,1,7.2,634.5,1,8.2,642.3,1,1.1,643.2,1,-2.1,620.2,1,-3.9,608.2,1,2.1,607.7,1,1.6,605.9,1,-1.6,606.6,1,-2.5,600.1,1,0.9,599.5,1,-2,577.4,1,-3.2,568.6,1,-10.6,569.3,1,-13.3,545.5,1,-7.8,544.6,1,-8.2,541.9,1,-11.5,516.6,1,-14.9,489.9,1,-17.7,463.8,1,-24.9,462.6,1,-28.1,435.2,1,-29.2,435.2,1,-29.7,432.4,1,-32,432.4,1,-32.5,428.7,1,-28.9,428.2,1,-30.1,419.1,1,-52.7,422.7,1,-54.1,422.9,1,-54.8,415.5,1,-27.2,412.2,1,-28.5,402.5,1,-32.3,371.5,1,-37.5,372.2,1,-39,359.8,1,-33.9,359.2,1,-34.6,353.7,1,-59.2,356.9,1,-62.8,357.1,1,-63.7,349.3,1,-35.7,345.9,1,-42.8,287.3,1,-68.7,290.6,1,-70.9,290.9,1,-71.9,283.1,1,-43.7,279.5,1,-45.8,262.3,1,-51,263,1,-52.4,250.6,1,-47.6,250,1,-51,221,1,-77.2,223.7,1,-79.2,224.1,1,-79.7,216.7,1,-51.8,213.6,1,-52.1,211.3,1,-59.4,212.3,1,-61.6,195.8,1,-66.5,157.9,1,-59,157,1,-59.7,152.3,1,-60.3,143.8,1,-68.8,128.7,1,-92.7,141.7,1,-94.8,138.2,1,-96.7,135,1,-72.7,121.7,1,-84.4,100.8,1,-87.5,102,1,-89.2,98.8,1,-86.3,97.4,1,-107.1,60,1,-131.2,73,1,-133.3,69.5,1,-135.1,66.6,1,-111.2,53.1,1,-123.5,30.8,1,-126.5,32.2,1,-128.3,28.8,1,-125.4,27.3,1,-140.1,1.5,1,-164.2,14.6,1,-166,11.2,1,-167.7,8,1,-143.9,-4.8,1,-164.2,-41.6,1,-166.7,-40.2,1,-168.4,-43.2,1,-165.7,-44.7,1,-179.3,-68.6,1,-203.1,-55.3,1,-204.9,-58.8,1,-206.8,-61.8,1,-183.2,-75,1,-195.2,-97,1,-197.6,-95.7,1,-199.3,-98.7,1,-196.6,-100.2,1,-211.9,-126.6,1,-235.8,-113.5,1,-237.7,-116.9,1,-239.5,-120.1,1,-215.6,-133.1,1,-221.2,-143.8,1,-223.8,-142.4,1,-225.4,-145.3,1,-222.6,-146.8,1,-246.5,-189.7,1,-253.9,-185.6,1,-270.8,-176.2,1,-272.9,-179.7,1,-275,-183.1,1,-250.3,-195.9,1,-251.3,-198.1,1,-256.1,-195.3,1,-270.1,-192.7,1,-281.3,-190.4,1,-294.9,-182.7,1,-307.5,-175.6,1,-317.9,-194.6,1,-304.5,-201.8,1,-285.7,-211.9,1,-279.3,-200.6,1,-266.5,-203.1,1,-258.1,-204.6,1,-254.7,-203.7,1,-259.7,-212.3,1,-262,-216,1,-249.8,-223,1,-245.9,-216.4,1,-233.3,-223.5,1,-231.8,-220.6,1,-195.7,-241.3,1,-211.6,-269.5,1,-204.2,-273.6,1,-209.9,-283.7,1,-195.8,-291.6,1,-198.1,-295.6,1,-203.1,-292.8,1,-206.1,-298.3,1,-201.2,-301.1,1]
const FRAME = []
for (let i = 0; i < FRAME_RAW.length; i += 3) FRAME.push([FRAME_RAW[i], FRAME_RAW[i + 1], FRAME_RAW[i + 2]])

// ---- headhouse frame: axis U runs ENE (-29.2 deg), V runs SSE-ward across the hall from the landside (NW) to the airside (SW)
const ANG = (-29.2 * Math.PI) / 180, UX = Math.cos(ANG), UZ = Math.sin(ANG), VX = -UZ, VZ = UX
const H0 = [-437.1 + 3 * UX + 3 * VX - ORIGIN[0], -270.1 + 3 * UZ + 3 * VZ - ORIGIN[1]] // hall corner (a=0,b=0)
const HU = 157, HV = 126 // hall length along U, depth along V
const Wd = (a, b, y) => [H0[0] + UX * a + VX * b, y, H0[1] + UZ * a + VZ * b]
const OUT_L = [-VX, 0, -VZ], OUT_A = [VX, 0, VZ], OUT_W = [-UX, 0, -UZ], OUT_E = [UX, 0, UZ]

const HP = 12.5 // concourse roof height
const H_LOBE = 18

// concourse centre lines (scene coords, shifted to ORIGIN below) for rooftop plant
const CL_A = [[-165, -247], [-110, -218], [-60, -182], [-10, -134], [10, -92]].map(([x, z]) => [x - ORIGIN[0], z - ORIGIN[1]])
const CL_B = [[-406, -50], [-372, 10], [-339, 70], [-305, 130], [-273, 190], [-262, 250], [-256, 310], [-250, 370], [-244, 430], [-238, 490], [-232, 550], [-225, 610], [-214, 665]].map(([x, z]) => [x - ORIGIN[0], z - ORIGIN[1]])

// face wound towards dir (vector or fn(centroid)); passes the optional shade
function fc(b, pts, kind, dir, shade) {
  const n = pts.length === 3 ? cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])) : cross(sub(pts[2], pts[0]), sub(pts[3], pts[1]))
  let d = dir
  if (typeof dir === 'function') { const c = pts.reduce((s, p) => add(s, p), [0, 0, 0]); d = dir(mul(c, 1 / pts.length)) }
  const p = dot(n, d) >= 0 ? pts : [...pts].reverse()
  p.length === 3 ? b.tri(p[0], p[1], p[2], kind, shade) : b.quad(p[0], p[1], p[2], p[3], kind, shade)
}
// closed solid from a bottom quad and a top quad (4 points each, same order); no underside
function slab(b, B, T, kind, shade, under = false) {
  const c = [0, 1, 2, 3].reduce((s, i) => add(add(s, B[i]), T[i]), [0, 0, 0]).map((v) => v / 8)
  const o = away(c)
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; fc(b, [B[i], B[j], T[j], T[i]], kind, o, shade) }
  fc(b, T, kind, UP, shade)
  if (under) fc(b, B, kind, DOWN, shade)
}
// box oriented along direction d = (dx,dz) (unit), centre (cx,cz), length L along d, width W across
function obox(b, cx, cz, dx, dz, L, W, y0, y1, kind, shade) {
  const nx = -dz, nz = dx, q = (s, t, y) => [cx + dx * s * L / 2 + nx * t * W / 2, y, cz + dz * s * L / 2 + nz * t * W / 2]
  const R = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  slab(b, R.map(([s, t]) => q(s, t, y0)), R.map(([s, t]) => q(s, t, y1)), kind, shade)
}

export default function build(b, opts = {}) {
  if (opts.yaw) { // debug: view from another side (rotates about the origin, keeps shade)
    const c = Math.cos(opts.yaw), sn = Math.sin(opts.yaw), P = ([x, y, z]) => [x * c + z * sn, y, -x * sn + z * c], b0 = b
    b = { tri: (p, q, r, k, sh) => b0.tri(P(p), P(q), P(r), k, sh), quad: (p, q, r, t, k, sh) => b0.quad(P(p), P(q), P(r), P(t), k, sh) }
  }
  if (opts.clip) { // debug: keep only faces whose first vertex is within r metres (x,z) of (cx,cz)
    const [cx, cz, r] = opts.clip, b0 = b, ok = (p) => Math.hypot(p[0] - cx, p[2] - cz) < r
    b = { tri: (p, q, r2, k, sh) => ok(p) && b0.tri(p, q, r2, k, sh), quad: (p, q, r2, t, k, sh) => ok(p) && b0.quad(p, q, r2, t, k, sh) }
  }
  const skip = opts.skip || [] // 'hall','lobe','piers','plant'
  const rnd = prng(404)

  // ================================================================ HEADHOUSE
  if (!skip.includes('hall')) {
    // roof section across the hall (b = distance from the landside wall, along V): faceted rise to a glazed ridge, then fall to the airside eave
    const PB = [-3, 5, 16, 28, 40, 54, 72, 86, 100, 114, 129]
    const PY = [17.5, 20.5, 24, 27, 28.8, 29.7, 29.7, 28, 25.3, 22.5, 20.5]
    const WG = [1, 0.8, 0.6, 0.45, 0.3, 0.15, 0.15, 0.3, 0.5, 0.8, 1]
    const NA = 12, da = HU / NA
    const Y = (i, j) => PY[j] + 1.2 * (i % 2 ? -1 : 1) * WG[j] // scalloped: alternate bays rise/fall
    const Yb = (i, bb) => { let j = 0; while (j < PB.length - 2 && bb > PB[j + 1]) j++; const t = (bb - PB[j]) / (PB[j + 1] - PB[j]); return Y(i, j) + t * (Y(i, j + 1) - Y(i, j)) }
    // roof top
    for (let i = 0; i < NA; i++) for (let j = 0; j < PB.length - 1; j++) {
      const ridge = j === 5
      fc(b, [Wd(i * da, PB[j], Y(i, j)), Wd((i + 1) * da, PB[j], Y(i + 1, j)), Wd((i + 1) * da, PB[j + 1], Y(i + 1, j + 1)), Wd(i * da, PB[j + 1], Y(i, j + 1))], ridge ? 6 : 13, UP, i % 2 ? 0.3 : 0.7)
    }
    // skylight glazing bars across the ridge
    for (let i = 0; i <= NA; i++) {
      const y = Y(i, 5) + 0.05
      slab(b, [Wd(i * da - 0.25, 54, y), Wd(i * da + 0.25, 54, y), Wd(i * da + 0.25, 72, y), Wd(i * da - 0.25, 72, y)], [Wd(i * da - 0.25, 54, y + 0.5), Wd(i * da + 0.25, 54, y + 0.5), Wd(i * da + 0.25, 72, y + 0.5), Wd(i * da - 0.25, 72, y + 0.5)], 10)
    }
    // eave fascia (landside b=-3, airside b=129)
    for (let i = 0; i < NA; i++) {
      fc(b, [Wd(i * da, -3, Y(i, 0) - 1.1), Wd((i + 1) * da, -3, Y(i + 1, 0) - 1.1), Wd((i + 1) * da, -3, Y(i + 1, 0)), Wd(i * da, -3, Y(i, 0))], 10, OUT_L)
      fc(b, [Wd(i * da, 129, Y(i, 10) - 1.1), Wd((i + 1) * da, 129, Y(i + 1, 10) - 1.1), Wd((i + 1) * da, 129, Y(i + 1, 10)), Wd(i * da, 129, Y(i, 10))], 10, OUT_A)
      // eave undersides (overhang past the glass line)
      fc(b, [Wd(i * da, -3, Y(i, 0) - 1.1), Wd((i + 1) * da, -3, Y(i + 1, 0) - 1.1), Wd((i + 1) * da, -1, Yb(i + 1, -1) - 0.4), Wd(i * da, -1, Yb(i, -1) - 0.4)], 10, DOWN, 0.3)
      fc(b, [Wd(i * da, 129, Y(i, 10) - 1.1), Wd((i + 1) * da, 129, Y(i + 1, 10) - 1.1), Wd((i + 1) * da, 126, Yb(i + 1, 126) - 0.4), Wd(i * da, 126, Yb(i, 126) - 0.4)], 10, DOWN, 0.3)
    }
    // landside: canted glass curtain wall (leans outward 7.5 %), plinth, spandrel band, big canted fins, canopy over the kerb
    const lean = 0.075
    const topL = (i) => { let y = Yb(i, -1.5) - 0.3; y = Yb(i, -lean * y) - 0.3; return y }
    const WL = (a, y) => Wd(a, -lean * y, y)
    for (let i = 0; i < NA; i++) {
      const a0 = i * da, a1 = (i + 1) * da, t0 = topL(i), t1 = topL(i + 1), s = i % 2 ? 0.3 : 0.7
      fc(b, [WL(a0, 0), WL(a1, 0), WL(a1, 1.2), WL(a0, 1.2)], 1, OUT_L)
      fc(b, [WL(a0, 1.2), WL(a1, 1.2), WL(a1, 8.4), WL(a0, 8.4)], 6, OUT_L, s)
      fc(b, [WL(a0, 8.4), WL(a1, 8.4), WL(a1, 9.8), WL(a0, 9.8)], 10, OUT_L)
      fc(b, [WL(a0, 9.8), WL(a1, 9.8), WL(a1, t1), WL(a0, t0)], 6, OUT_L, 1 - s)
    }
    for (let i = 0; i <= NA; i++) { // fin = canted column, 0.6 wide, standing 1.6 m proud of the glass
      const t = topL(Math.min(i, NA - 1)), a = i * da
      const ta = Math.min(t, 21)
      slab(b, [Wd(a - 0.3, 0.1, 0), Wd(a + 0.3, 0.1, 0), Wd(a + 0.3, -1.5, 0), Wd(a - 0.3, -1.5, 0)], [Wd(a - 0.3, -lean * ta, ta), Wd(a + 0.3, -lean * ta, ta), Wd(a + 0.3, -lean * ta - 1.6, ta), Wd(a - 0.3, -lean * ta - 1.6, ta)], 10)
    }
    // curbside canopy: toothed plan, 7 m above the kerb, on slender posts
    const CY = 6.8, depth = (k) => 9 + 3.5 * (k % 2)
    for (let i = 0; i < NA; i++) {
      const a0 = i * da, a1 = (i + 1) * da, d0 = depth(i), d1 = depth(i + 1)
      const P = [Wd(a0, 0, CY), Wd(a1, 0, CY), Wd(a1, -d1, CY), Wd(a0, -d0, CY)]
      fc(b, P, 10, UP, 0.7)
      fc(b, P.map(([x, y, z]) => [x, y - 0.45, z]), 10, DOWN, 0.25)
      fc(b, [Wd(a0, -d0, CY - 0.45), Wd(a1, -d1, CY - 0.45), Wd(a1, -d1, CY), Wd(a0, -d0, CY)], 10, OUT_L)
    }
    fc(b, [Wd(0, 0, CY - 0.45), Wd(0, -depth(0), CY - 0.45), Wd(0, -depth(0), CY), Wd(0, 0, CY)], 10, OUT_W)
    fc(b, [Wd(HU, 0, CY - 0.45), Wd(HU, -depth(NA), CY - 0.45), Wd(HU, -depth(NA), CY), Wd(HU, 0, CY)], 10, OUT_E)
    for (let k = 1; k < NA; k += 2) { const p = Wd(k * da, -depth(k) + 1.2, 0); obox(b, p[0], p[2], UX, UZ, 0.7, 0.7, 0, CY - 0.45, 10) }

    // airside: vertical glass wall under the eave, mullions on every bay line, base band, transom
    const topA = (i) => Yb(i, 126) - 0.3
    for (let i = 0; i < NA; i++) {
      const a0 = i * da, a1 = (i + 1) * da, s = i % 2 ? 0.3 : 0.7
      fc(b, [Wd(a0, HV, 0), Wd(a1, HV, 0), Wd(a1, HV, 3.2), Wd(a0, HV, 3.2)], 1, OUT_A)
      fc(b, [Wd(a0, HV, 3.2), Wd(a1, HV, 3.2), Wd(a1, HV, 10.6), Wd(a0, HV, 10.6)], 6, OUT_A, s)
      fc(b, [Wd(a0, HV, 10.6), Wd(a1, HV, 10.6), Wd(a1, HV, 11.9), Wd(a0, HV, 11.9)], 10, OUT_A)
      fc(b, [Wd(a0, HV, 11.9), Wd(a1, HV, 11.9), Wd(a1, HV, topA(i + 1)), Wd(a0, HV, topA(i))], 6, OUT_A, 1 - s)
    }
    for (let i = 0; i <= NA; i++) { const a = i * da, t = topA(Math.min(i, NA - 1)); const p = Wd(a, HV + 0.35, 0); obox(b, p[0], p[2], UX, UZ, 0.5, 0.9, 0, t, 10) }
    // gables (west / east): panel wall to 6 m, glass above, following the roof section
    const GB = [-1.5, 5, 16, 28, 40, 54, 72, 86, 100, 114, 126]
    for (const [a, i, dir] of [[0, 0, OUT_W], [HU, NA, OUT_E]]) for (let j = 0; j < GB.length - 1; j++) {
      const y0 = Yb(i, GB[j]), y1 = Yb(i, GB[j + 1])
      fc(b, [Wd(a, GB[j], 0), Wd(a, GB[j + 1], 0), Wd(a, GB[j + 1], 6), Wd(a, GB[j], 6)], 1, dir)
      fc(b, [Wd(a, GB[j], 6), Wd(a, GB[j + 1], 6), Wd(a, GB[j + 1], y1), Wd(a, GB[j], y0)], 6, dir, j % 2 ? 0.3 : 0.7)
    }
  }

  // ================================================================ EAST LOBE (arrivals / concourse A root)
  if (!skip.includes('lobe')) {
    const a0 = 159, a1 = 227, b0 = 29, b1 = 129, h = H_LOBE
    const C = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]
    const dirs = [OUT_L, OUT_E, OUT_A, OUT_W]
    for (let k = 0; k < 4; k++) {
      const [pa, pb] = C[k], [qa, qb] = C[(k + 1) % 4]
      const n = Math.max(1, Math.round(Math.hypot(qa - pa, qb - pb) / 17))
      for (let m = 0; m < n; m++) {
        const sa = pa + ((qa - pa) * m) / n, sb = pb + ((qb - pb) * m) / n, ea = pa + ((qa - pa) * (m + 1)) / n, eb = pb + ((qb - pb) * (m + 1)) / n, s = (m + k) % 2 ? 0.3 : 0.7
        for (const [y0, y1, kind, sh] of [[0, 1.2, 1], [1.2, 8, 6, s], [8, 9.2, 10], [9.2, 15.8, 6, 1 - s], [15.8, h, 10]]) fc(b, [Wd(sa, sb, y0), Wd(ea, eb, y0), Wd(ea, eb, y1), Wd(sa, sb, y1)], kind, dirs[k], sh)
      }
    }
    fc(b, C.map(([a, bb]) => Wd(a, bb, h)), 13, UP, 0.6)
    // clerestory monitor on the roof
    const my = h
    slab(b, [Wd(172, 55, my), Wd(214, 55, my), Wd(214, 103, my), Wd(172, 103, my)], [Wd(174, 58, my + 1.8), Wd(212, 58, my + 1.8), Wd(212, 100, my + 1.8), Wd(174, 100, my + 1.8)], 6, 0.5)
  }

  // ================================================================ CONCOURSES A + B (+ west wing), extruded from the OSM boundary
  if (!skip.includes('piers')) {
    let P = FRAME.map(([x, z]) => [x, z]), F = FRAME.map((p) => p[2])
    if (ringArea(P) < 0) { const n = P.length; P = [...P].reverse(); F = P.map((_, k) => FRAME[n - 2 - k < 0 ? n - 1 : n - 2 - k][2]) }
    const n = P.length
    for (let i = 0; i < n; i++) {
      if (!F[i]) continue
      const a = P[i], c = P[(i + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz)
      if (L < 0.3) continue
      const dir = [dz, 0, -dx], seg = L > 4.5 ? [[0, 1.2, 1], [1.2, 5.2, 6], [5.2, 6.6, 10], [6.6, 10.2, 6], [10.2, HP, 10]] : [[0, 1.2, 1], [1.2, 10.2, 6], [10.2, HP, 10]]
      const nb = L > 18 ? Math.round(L / 11) : 1
      for (let m = 0; m < nb; m++) {
        const t0 = m / nb, t1 = (m + 1) / nb, x0 = a[0] + dx * t0, z0 = a[1] + dz * t0, x1 = a[0] + dx * t1, z1 = a[1] + dz * t1, s = (m + i) % 2 ? 0.3 : 0.7
        for (const [y0, y1, kind] of seg) fc(b, [[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]], kind, dir, kind === 6 ? s : undefined)
      }
    }
    for (const [i, j, k] of earClip(P)) fc(b, [[P[i][0], HP, P[i][1]], [P[j][0], HP, P[j][1]], [P[k][0], HP, P[k][1]]], 13, UP)
  }

  // ================================================================ rooftop plant along the concourse centre lines
  if (!skip.includes('plant')) for (const CL of [CL_A, CL_B]) {
    let acc = 0
    for (let s = 0; s < CL.length - 1; s++) {
      const [x0, z0] = CL[s], [x1, z1] = CL[s + 1], L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L
      for (let t = 12 - (acc % 12); t < L; t += 22 + rnd() * 20) {
        const cx = x0 + dx * t, cz = z0 + dz * t, ln = 8 + rnd() * 10, h = 1.6 + rnd() * 1.6
        obox(b, cx, cz, dx, dz, ln, 5.5, HP, HP + h, 12, rnd() * 0.6 + 0.2)
        if (rnd() < 0.5) obox(b, cx + dx * ln * 0.8, cz + dz * ln * 0.8, dx, dz, 3, 3, HP, HP + h + 1.2, 12, 0.5)
      }
      acc += L
    }
  }
}

// OSM ring replaced by this module (jfk_extra.json index 3982, k:'terminal', n:'Terminal 4'): [vertex count, vertex centroid in SCENE coords]
export const REPLACES = [[387, [-228, 45]]]
export const SOURCES = [{ file: 'jfk_extra.json', index: 3982, k: 'terminal', n: 'Terminal 4', vertices: 387 }]

// footprints (scene coords) + heights for shadows / roof marking: concourse + wing + podium frame, the hall rectangle, the east lobe
export const PRISMS = () => {
  const at = (p) => [p[0] + ORIGIN[0], p[1] + ORIGIN[1]]
  const w = (a, bb) => { const p = Wd(a, bb, 0); return [p[0] + ORIGIN[0], p[2] + ORIGIN[1]] }
  return [
    [FRAME.map((p) => at(p)), HP],
    [[w(0, 0), w(HU, 0), w(HU, HV), w(0, HV)], 29.7],
    [[w(159, 29), w(227, 29), w(227, 129), w(159, 129)], H_LOBE],
  ]
}

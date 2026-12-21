// TWA Flight Center (Eero Saarinen, 1962) + TWA Hotel wings (2019), JFK. See twa.spec.md for sources, measurements and estimates.
// Origin = ground level at O = scene coords [24, -495] (centre of OSM way 284907419). World axes: +x east, +z south, +y up.
// To place in the scene without rotation: translate by [24, -495] (opts.at = [24, -495]), or call build(placed(b, 24, -495)).
import { placed, face, loft, strip, box, frustum, tube, extrudeRing, scanX, ringOut, smooth, UP, DOWN, away } from './kit.js'

export const ORIGIN = [24, -495]
export const FOOTPRINT = () => TWA.map((p) => [...p]) // the OSM ring relative to ORIGIN

// OSM footprints relative to ORIGIN (metres, [x, z]); rounded to 0.1 m. way 284907419 and the two hotel-wing / two tube buildings.
const TWA = [[33.1,-32.8],[36.2,-28.6],[39.4,-23.6],[41.9,-18.7],[44.3,-12.8],[45.8,-8.1],[46.1,-4.1],[45.1,1.1],[43.9,7.3],[42.0,13.2],[39.9,17.7],[38.0,21.8],[36.8,23.8],[35.1,26.3],[31.6,29.3],[28.0,32.9],[26.0,34.9],[40.6,45.9],[37.0,50.4],[31.9,55.9],[26.8,60.5],[21.5,64.1],[17.6,66.5],[12.2,64.1],[10.0,68.8],[6.3,67.5],[2.4,74.9],[-2.9,72.8],[-3.8,75.0],[-10.6,72.0],[-12.1,73.5],[-15.3,75.0],[-19.2,76.1],[-22.3,76.8],[-26.0,76.9],[-30.2,76.2],[-30.4,74.7],[-28.8,73.0],[-25.3,67.7],[-21.8,60.8],[-18.8,53.6],[-15.9,45.9],[-14.0,39.4],[-12.4,32.1],[-11.2,25.5],[-10.7,22.6],[-9.2,19.8],[-8.1,18.4],[-8.9,14.0],[-12.0,10.8],[-15.5,7.0],[-18.6,3.0],[-21.3,-0.4],[-19.1,-5.5],[-16.1,-10.2],[-14.2,-13.4],[-11.7,-16.3],[-11.8,-22.2],[-13.7,-23.4],[-15.3,-25.6],[-16.4,-28.2],[-18.7,-34.5],[-21.5,-41.3],[-25.3,-48.4],[-28.4,-53.8],[-31.6,-58.6],[-35.0,-63.3],[-38.6,-67.8],[-42.4,-72.2],[-43.0,-72.3],[-43.9,-73.9],[-41.5,-75.1],[-37.4,-76.0],[-33.0,-76.1],[-28.2,-75.5],[-23.7,-74.6],[-18.4,-72.7],[-13.3,-70.5],[-8.7,-67.8],[-3.9,-64.4],[0.6,-60.5],[5.9,-55.8],[10.7,-50.9],[14.0,-47.0],[16.4,-45.3],[18.8,-43.7],[21.8,-42.1],[24.6,-40.1],[27.3,-38.4],[29.3,-36.9],[31.6,-34.9]]
const WING_N = [[-9.8,-100.8],[-18.5,-102.0],[-23.0,-102.1],[-33.5,-102.2],[-32.5,-85.8],[-24.2,-86.3],[-16.1,-85.7],[-7.5,-84.2],[1.3,-81.6],[9.4,-78.4],[17.8,-73.8],[25.4,-68.8],[31.9,-63.1],[38.0,-56.9],[42.8,-51.7],[50.3,-56.8],[52.4,-53.9],[55.4,-56.1],[53.3,-58.9],[56.1,-60.9],[49.1,-69.0],[42.1,-75.9],[33.3,-83.3],[23.5,-89.5],[13.4,-94.4],[2.9,-98.1]]
const WING_S = [[-2.3,84.8],[1.4,100.5],[9.7,98.8],[18.6,96.0],[28.2,91.1],[37.2,85.4],[46.5,78.3],[55.2,69.8],[61.1,62.5],[67.0,54.3],[64.2,52.2],[65.8,49.9],[63.0,47.7],[61.3,50.0],[53.7,44.2],[47.8,53.0],[41.5,60.4],[33.9,67.5],[26.0,73.4],[17.0,78.2],[7.6,81.8]]
// Flight-tube axes (centre of the OSM tube rectangles' end edges), [x, z] from -> to; ~5.6 m wide in plan.
const TUBES = [[[31.2, -34.85], [76.4, -68.15]], [[36.55, 24.05], [92.8, 67.15]]]

// ---- measured / estimated dimensions (metres), see spec
const ZS = 48 // half span of the thin shell along the wing axis (real: ~315 ft = 96 m)  [Wikipedia]
const ZP = 32 // half length of the glazed pavilion; beyond it the single-storey annexes run out to the wing-tip footprint [estimate]
const ZT = 73.5 // annex tip
const HA = 5.6 // annex roof height [estimate]
const HC = 14.5, WING_LIFT = 9, EDGE_DROP = 5 // shell: crown height, wing rise (=> 23 m = 75 ft at the outer edges), drop at airside/landside edges
const VALLEY = 1.3 // depth of the creases between the four shells [estimate]
const CX = 10 // plan centre of the shell (x)
const GABLE_SET = 5 // the wing ends overhang the glass gables by this much
const SIDE_E = 4.5, SIDE_W = 5 // roof overhang beyond the glass line, airside / landside

const XEr = (z) => { const s = scanX(TWA, Math.max(-76, Math.min(76.5, z))); return s[s.length - 1] } // ring east edge
const XW = (z) => { const s = scanX(TWA, Math.max(-76, Math.min(76.5, z))); return s[0] }
// shell east edge: the ring has an L-notch at the south wing root (z 35..46) that would fold the radial loft, so the shell corner is pulled in to x=31
const XE = (z) => (z > 33 ? XEr(33) + ((31 - XEr(33)) * (z - 33)) / (ZS - 33) : XEr(z))
// seams between the four shells: crown -> the four plan corners (valleys with skylights)
const SEAMS = () => [[XE(-ZS), -ZS], [XW(-ZS), -ZS], [XE(ZS), ZS], [XW(ZS), ZS]]
let _seams = null
const segDist = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * t, z - az - dz * t) }
const valley = (x, z) => { _seams ??= SEAMS(); let d = 1e9; for (const c of _seams) d = Math.min(d, segDist(x, z, [CX, 0], c)); return VALLEY * (1 - smooth(d / 7)) }
const top = (x, z) => HC + WING_LIFT * Math.pow(Math.min(1, Math.abs(z) / ZS), 2.6) - EDGE_DROP * Math.pow((x - CX) / 44, 2) - valley(x, z)
const thick = (x, z) => 1.1 - 0.75 * Math.min(1, Math.hypot(x - CX, z) / 40) // 1.1 m at the crown (real 40 in) -> 0.35 m at the edges (real 7 in, thickened for visibility)
const under = (x, z) => top(x, z) - thick(x, z)

export default function build(b, opts = {}) {
  if (opts.at) b = placed(b, opts.at[0], opts.at[1], opts.yaw || 0)
  const skip = opts.skip || [] // debug / LOD: any of 'fascia','seams','glass','annex','piers','tubes','hotel'
  const NZ = 32, NV = 12
  const P3 = (x, z, y) => [x, y, z]

  // ---------------------------------------------------------------- the shell: one saddle-shaped surface (wings up, airside/landside edges down)
  // four wedge-shaped lofts (one per shell), radiating from the crown to the outline, so the seams are grid lines and creases stay crisp
  const line = (A, B, n) => Array.from({ length: n + 1 }, (_, i) => [A[0] + ((B[0] - A[0]) * i) / n, A[1] + ((B[1] - A[1]) * i) / n])
  const zl = (f, z0, z1, n) => Array.from({ length: n + 1 }, (_, i) => { const z = z0 + ((z1 - z0) * i) / n; return [f(z), z] })
  const wedges = [zl(XE, -ZS, ZS, NZ), line([XE(ZS), ZS], [XW(ZS), ZS], NV), zl(XW, ZS, -ZS, NZ), line([XW(-ZS), -ZS], [XE(-ZS), -ZS], NV)]
  for (const B of wedges) for (const [h, kind, dir] of [[top, 13, UP], [under, 1, DOWN]]) {
    const NR = 8, P = B.map(([bx, bz]) => Array.from({ length: NR + 1 }, (_, j) => { const t = j / NR, x = CX + (bx - CX) * t, z = bz * t; return P3(x, z, h(x, z)) }))
    for (let i = 0; i < B.length - 1; i++) for (let j = 0; j < NR; j++) {
      if (j === 0) face(b, [P[i][0], P[i + 1][1], P[i][1]], kind, dir) // crown: a triangle fan
      else face(b, [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]], kind, dir)
    }
  }
  if (!skip.includes('fascia')) { // edge fascia: walk the shell outline, wind each quad outward
    const o = []
    for (let i = 0; i <= NZ; i++) { const z = -ZS + (2 * ZS * i) / NZ; o.push([XE(z), z]) }
    for (let j = 1; j < NV; j++) { const x = XE(ZS) + ((XW(ZS) - XE(ZS)) * j) / NV; o.push([x, ZS]) }
    for (let i = NZ; i >= 0; i--) { const z = -ZS + (2 * ZS * i) / NZ; o.push([XW(z), z]) }
    for (let j = 1; j < NV; j++) { const x = XW(-ZS) + ((XE(-ZS) - XW(-ZS)) * j) / NV; o.push([x, -ZS]) }
    const r = ringOut(o)
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length]
      face(b, [[a[0], top(a[0], a[1]), a[1]], [c[0], top(c[0], c[1]), c[1]], [c[0], under(c[0], c[1]), c[1]], [a[0], under(a[0], a[1]), a[1]]], 1, [c[1] - a[1], 0, -(c[0] - a[0])])
    }
  }
  if (!skip.includes('seams')) { // skylight seams between the four shells: an X from the crown to the four plan corners
    const c0 = [CX, 0], corners = SEAMS()
    for (const [cx, cz] of corners) {
      const dx = cx - c0[0], dz = cz - c0[1], L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, A = [], B = []
      for (let i = 0; i <= 10; i++) { const t = (i / 10) * 0.94, x = c0[0] + dx * t, z = c0[1] + dz * t, w = 0.5 + 0.8 * t, y = top(x, z) + 0.22; A.push([x + nx * w, y, z + nz * w]); B.push([x - nx * w, y, z - nz * w]) }
      strip(b, A, B, 6, UP)
    }
  }

  // ---------------------------------------------------------------- glass perimeter under the shell (inset from the roof edge => overhang)
  if (!skip.includes('glass')) {
    const G = ZS - GABLE_SET, zz = (i) => -G + (2 * G * i) / NZ, pts = []
    for (let i = 0; i <= NZ; i++) pts.push([XE(zz(i)) - SIDE_E, zz(i)]) // airside, north -> south
    for (let j = 1; j < NV; j++) { const z = G, x = XE(z) - SIDE_E + ((XW(z) + SIDE_W - (XE(z) - SIDE_E)) * j) / NV; pts.push([x, z]) } // south gable
    for (let i = NZ; i >= 0; i--) pts.push([XW(zz(i)) + SIDE_W, zz(i)]) // landside, south -> north
    for (let j = 1; j < NV; j++) { const z = -G, x = XW(z) + SIDE_W + ((XE(z) - SIDE_E - (XW(z) + SIDE_W)) * j) / NV; pts.push([x, z]) } // north gable
    const r = ringOut(pts)
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length], zm = (a[1] + c[1]) / 2, y0 = Math.abs(zm) >= ZP ? HA : 0
      face(b, [[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], under(c[0], c[1]) + 0.2, c[1]], [a[0], under(a[0], a[1]) + 0.2, a[1]]], 6, [c[1] - a[1], 0, -(c[0] - a[0])])
    }
    // mullions on the airside and landside walls of the pavilion, every second sample; kerb band on the airside
    for (let i = 0; i <= NZ; i += 2) {
      const z = -ZS + (2 * ZS * i) / NZ; if (Math.abs(z) >= ZP + 1) continue
      for (const [x, s] of [[XE(z) - SIDE_E, 1], [XW(z) + SIDE_W, -1]]) box(b, s > 0 ? x : x - 0.4, 0, z - 0.2, s > 0 ? x + 0.4 : x, under(x, z), z + 0.2, 10)
    }
  }

  // ---------------------------------------------------------------- single-storey annexes at the wing tips (flat roof, concrete walls)
  if (!skip.includes('annex')) for (const sg of [-1, 1]) {
    const NA = 8, zs = (i) => sg * (ZP + ((ZT - ZP) * i) / NA)
    loft(b, (u, v) => { const z = zs(u * NA), x0 = XW(z), x1 = XEr(z); return [x0 + (x1 - x0) * v, HA, z] }, NA, 1, 13, UP)
    const E0 = [], E1 = [], W0 = [], W1 = []
    for (let i = 0; i <= NA; i++) { const z = zs(i); E0.push([XEr(z), 0, z]); E1.push([XEr(z), HA, z]); W0.push([XW(z), 0, z]); W1.push([XW(z), HA, z]) }
    for (let i = 0; i < NA; i++) { // outward normals of the slanted boundaries
      const a = E0[i], c = E0[i + 1], dxe = c[0] - a[0], dz = c[2] - a[2]
      face(b, [E0[i], E0[i + 1], E1[i + 1], E1[i]], 1, [dz * Math.sign(dz), 0, -dxe * Math.sign(dz)])
      const aw = W0[i], cw = W0[i + 1], dxw = cw[0] - aw[0]
      face(b, [W0[i], W0[i + 1], W1[i + 1], W1[i]], 1, [-dz * Math.sign(dz), 0, dxw * Math.sign(dz)])
    }
    const zt = zs(NA), zi = zs(0)
    face(b, [[XW(zt), 0, zt], [XEr(zt), 0, zt], [XEr(zt), HA, zt], [XW(zt), HA, zt]], 1, [0, 0, sg])
    face(b, [[XW(zi), 0, zi], [XEr(zi), 0, zi], [XEr(zi), HA, zi], [XW(zi), HA, zi]], 1, [0, 0, -sg])
  }

  // ---------------------------------------------------------------- four Y-shaped piers: stem to 6 m, two arms splaying north/south into the shell
  if (!skip.includes('piers')) for (const px of [28, 0]) for (const pz of [-20, 20]) {
    const y1 = 6
    frustum(b, [px, 0, pz], 1.0, 1.0, [px, y1, pz], 0.8, 0.8, 1)
    for (const sg of [-1, 1]) {
      const tz = pz + sg * 12, ty = under(px, tz) + 0.3
      frustum(b, [px, y1, pz], 0.8, 0.7, [px, ty, tz], 0.55, 0.4, 1)
    }
  }

  // ---------------------------------------------------------------- flight tubes (elliptical concrete tubes, raised over the access road)
  if (opts.tubes !== false && !skip.includes('tubes')) for (const [[x0, z0], [x1, z1]] of TUBES) {
    tube(b, [x0, 4.6, z0], [x1, 4.6, z1], 2.8, 1.9, 10, 1)
    for (const t of [0.45, 0.8]) { const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; box(b, x - 0.7, 0, z - 0.7, x + 0.7, 3, z + 0.7, 1) }
  }

  // ---------------------------------------------------------------- hotel wings (Saarinen Wing N, Hughes Wing S): 7 storeys of curtain wall
  if (opts.hotel !== false && !skip.includes('hotel')) for (const ring of [WING_N, WING_S]) {
    extrudeRing(b, ring, 0, 22, 9, 13)
    const r = ringOut(ring) // a spandrel band every 2 storeys (floor height ~3.15 m), 0.1 m proud of the glass
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); if (L < 6) continue
      const n = [dz / L * 0.1, 0, -dx / L * 0.1]
      for (const y of [3.15, 9.45, 15.75]) face(b, [[a[0] + n[0], y, a[1] + n[2]], [c[0] + n[0], y, c[1] + n[2]], [c[0] + n[0], y + 0.7, c[1] + n[2]], [a[0] + n[0], y + 0.7, a[1] + n[2]]], 10, [n[0], 0, n[2]])
    }
  }
}

// For the scene (demo/main.js): the OSM outlines this module replaces ([vertex count, centroid] in scene metres: the TWA head house way 284907419,
// the two hotel wings and the two flight tubes, which have no tags), and footprints (scene metres) + heights for cast shadows and roof marking.
export const REPLACES = [[92, [24, -495]], [27, [40, -574]], [22, [60, -424]], [9, [77.8, -547.4]], [9, [88.6, -448.6]]]
export const PRISMS = () => [[TWA, 14.5], [WING_N, 22], [WING_S, 22]].map(([r, h]) => [r.map(([x, z]) => [x + ORIGIN[0], z + ORIGIN[1]]), h])

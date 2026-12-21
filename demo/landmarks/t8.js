// JFK Terminal 8 (American Airlines; SOM / HOK, opened 2007). See t8.spec.md for sources, measurements and estimates.
// Origin = ground level at O = scene coords [-1171, -714] (centroid of the headhouse + south concourse ring, OSM way index 10110).
// World axes: +x east, +z south, +y up. Three OSM rings are replaced: the north concourse (ex-Terminal 9 gates), the headhouse + south
// concourse, and a small low building east of the headhouse. Jet bridges are NOT drawn here: the scene already draws them from the
// aeroway=jet_bridge features (jfk_extra.json); the concourse "fingers" keep the OSM outline so those bridges still start inside them.
import { ringOut, earClip, sub, cross, dot, add, mul, UP, DOWN, prng } from './kit.js'

export const ORIGIN = [-1171, -714]
export const SOURCES = [
  { file: 'jfk_airport.json', index: 10109, k: 'terminal', n: 'Terminl 8', vertices: 80 },
  { file: 'jfk_airport.json', index: 10110, k: 'terminal', n: 'Terminal 8', vertices: 154 },
  { file: 'jfk_airport.json', index: 14344, k: 'building', n: 'Terminal 8', vertices: 5 },
  { file: 'jfk_extra.json', index: 3979, k: 'terminal', n: 'Terminal 8', vertices: 80 },
  { file: 'jfk_extra.json', index: 3980, k: 'terminal', n: 'Terminal 8', vertices: 154 },
]
export const REPLACES = [[80, [-1279.8, -934.3]], [154, [-1171.2, -714.1]], [4, [-903.9, -603.6]]]

// OSM footprints relative to ORIGIN (metres, [x, z]); closing vertex dropped, rounded to 0.1 m.
const RING_N = [[6,-283.2],[0.4,-264.8],[15.7,-237.6],[9.7,-234.1],[18.2,-219.4],[15.4,-217.9],[8.3,-214],[4.8,-212.1],[-3.4,-226.8],[-9.4,-223.6],[-24.5,-250.6],[-42.2,-255.4],[-45.8,-256.6],[-79,-238.2],[-75,-230.5],[-66.7,-214.7],[-74.5,-210.6],[-87.3,-233.5],[-127.3,-211.3],[-123.2,-204],[-114.1,-188],[-122.3,-183.8],[-135.2,-207.1],[-169.7,-187.5],[-165.7,-180.4],[-157,-164.9],[-165.1,-160.3],[-178,-182.8],[-217.1,-161],[-213.1,-153.3],[-205.2,-138.1],[-212.8,-133.7],[-225.5,-156.2],[-237.2,-149.3],[-238.4,-151.4],[-267.8,-135.2],[-285.4,-125.7],[-286.8,-128.3],[-289.6,-126.7],[-295.9,-137.4],[-316,-126.2],[-317.2,-128.2],[-318.1,-129.8],[-294.3,-142.7],[-288,-132.5],[-286.2,-133.5],[-296.5,-152.4],[-295.1,-153.3],[-300.8,-163.7],[-298.9,-164.7],[-296.2,-166.1],[-290.7,-155.8],[-252.7,-176.8],[-253.7,-178.6],[-229.6,-192.2],[-182,-218.4],[-138.9,-242.4],[-86.1,-272],[-43.5,-295.8],[4.3,-322.3],[43.9,-344.4],[44.9,-343.1],[52.8,-347.5],[77.7,-361.4],[89.2,-341],[91.9,-336.3],[59,-317.8],[60,-315.8],[58.7,-315.1],[62.8,-307.8],[71.5,-292.3],[63.6,-287.8],[51,-311],[16.1,-291.2],[20.3,-283.7],[28.9,-268.3],[21,-264],[8.3,-287],[6.6,-285.9]]
const RING_S = [[59.4,-65.7],[60.8,-63.2],[70.1,-68.2],[69.3,-69.2],[78.9,-74.4],[66.9,-95.8],[69.5,-97.2],[51.3,-129.6],[55,-131.9],[50.1,-133.3],[48.5,-136],[46.8,-135],[44.9,-139.1],[46.8,-145.6],[53.5,-149.3],[60,-147.5],[62.3,-143.6],[60.4,-142.5],[61.6,-140],[60.2,-135.2],[60.7,-134.5],[64.4,-136.9],[94.5,-83.3],[106.6,-90],[107.1,-89.2],[141.2,-108.4],[142.2,-112.5],[164,-124.8],[160.2,-131.6],[149.9,-149.7],[157.2,-153.9],[167.7,-135.2],[173.5,-124.9],[161.9,-118.1],[178,-89.7],[205.3,-104.8],[208,-100],[197.2,-93.9],[190.4,-90.1],[210.6,-55.1],[206.6,-52.8],[205,-52],[186.3,-84.5],[182.2,-82.2],[184,-79],[169.9,-71.1],[172,-67.4],[161.4,-61.6],[159.4,-65.2],[129,-48.7],[124.9,-46.4],[187.3,64],[189.8,68.4],[187.8,69.6],[188.1,70.4],[179.5,75.2],[176.6,76.8],[148.1,92.9],[144.8,94.8],[118.8,109.4],[112.5,112.9],[86.2,127.7],[56.2,144.6],[52.5,146.7],[50.9,152],[40.3,157.7],[37.2,159.4],[56.8,90],[10.4,7.3],[2.8,11.7],[2.2,10.5],[-35.8,31.9],[-34.3,34.8],[-25.7,50.1],[-25.3,50.2],[-24.6,51.3],[-23.9,52.3],[-27.3,54],[-29.3,50.2],[-33.9,52.9],[-38.2,45.3],[-33.7,42.7],[-37.3,36.4],[-38.9,33.4],[-89.1,61.2],[-87.3,64.3],[-83,72],[-76.9,83.2],[-84.8,87.9],[-91.3,76.3],[-95.4,68.9],[-97.3,65.7],[-136.1,87.4],[-137,85.8],[-143.2,89.3],[-140.6,93.9],[-136.5,101.4],[-130.2,112.8],[-138.2,117.2],[-148.7,98.6],[-151.4,93.8],[-158.3,97.8],[-158.7,96.9],[-180.3,109],[-191.9,88.6],[-195.2,90.4],[-200.8,80.3],[-203.1,76.2],[-226.1,88.9],[-226.9,87.3],[-227.9,85.5],[-215.7,79.1],[-216.2,77.9],[-216.8,76.5],[-206.4,70.5],[-211.4,61.3],[-203.4,56.7],[-192.8,75.7],[-189.8,81],[-173.1,71.7],[-173.5,70.6],[-152.2,58.7],[-153.1,57.1],[-135.6,47.3],[-137.1,44.7],[-141.5,36.8],[-147.6,25.7],[-139.7,21.3],[-128.9,40.2],[-127.5,43],[-78.6,15.5],[-77.3,14.3],[-78.5,12],[-83,4],[-89.2,-7],[-81.3,-11.3],[-70.6,7.6],[-69.3,10.1],[-24,-15.1],[-25.3,-17.5],[-29.9,-25.6],[-36.4,-36.9],[-28.3,-41.5],[-22,-30.1],[-17.4,-21.9],[-16.2,-19.7],[-15.1,-20.2],[-15.4,-20.6],[52.8,-58.7],[51,-62],[47.4,-68.3],[40.9,-79.8],[49.2,-84.3]]
const RING_B = [[238.6,134.8],[230.9,120.7],[295.7,86],[303.4,100.1]]

export const PRISMS = () => {
  const sh = (r) => r.map(([x, z]) => [x + ORIGIN[0], z + ORIGIN[1]])
  const hh = [[-668, -1190], [-668, -1088], [-719, -1037], [-542, -1041], [-542, -1190]].map(([u, v]) => { const [x, , z] = W(u, v, 0); return [x + ORIGIN[0], z + ORIGIN[1]] })
  return [[sh(RING_N), 12], [sh(RING_S), 14], [hh, 29], [sh(RING_B), 7]]
}

// ---- plan frame: the concourses run along u (bearing ~ -29 deg from +x), v is perpendicular (towards the landside / south-east)
const ANG = (-29.2 * Math.PI) / 180, C = Math.cos(ANG), S = Math.sin(ANG)
const W = (u, v, y) => [u * C - v * S - ORIGIN[0], y, u * S + v * C - ORIGIN[1]]
const UV = ([x, z]) => { const X = x + ORIGIN[0], Z = z + ORIGIN[1]; return [X * C + Z * S, -X * S + Z * C] }
const DU = [C, 0, S], DV = [-S, 0, C], NU = [-C, 0, -S], NV = [S, 0, -C] // world directions of +u, +v, -u, -v

// ---- heights (m) [estimates: OSM gives 11.7 for the north ring and 30.1 for the headhouse ring; concourses were not tagged]
const HS_N = 9, HM_N = 12 // north concourse: eaves, monitor top
const HS_S = 10, HM_S = 13.5 // south concourse
const HB = 7 // small building

export default function build(b, opts = {}) {
  const skip = opts.skip || [] // 'north','south','head','bldg'
  const F = (pts, kind, dir, shade) => { // wind towards dir (vector or fn(centroid))
    const n = pts.length === 3 ? cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])) : cross(sub(pts[2], pts[0]), sub(pts[3], pts[1]))
    let d = dir
    if (typeof dir === 'function') d = dir(mul(pts.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / pts.length))
    const p = dot(n, d) >= 0 ? pts : [...pts].reverse()
    p.length === 3 ? b.tri(p[0], p[1], p[2], kind, shade) : b.quad(p[0], p[1], p[2], p[3], kind, shade)
  }
  const R = prng(808)

  // roof cap of a ring (collinear vertices dropped so the ear clipper never stalls)
  const simplify = (r) => r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length]; return Math.abs((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) > 0.3 })
  const capRing = (r, y, kind, shade) => { const s = simplify(r); for (const [i, j, k] of earClip(s)) F([[s[i][0], y, s[i][1]], [s[j][0], y, s[j][1]], [s[k][0], y, s[k][1]]], kind, UP, shade) }

  // outer walls of a footprint: plinth band, glass band, fascia, mullion fins; edges for which skipEdge(midUV) is true are left to the caller
  function walls(ring, H, skipEdge = () => false) {
    const r = ringOut(ring), yb = 1.1, yt = H - 1.3
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length]
      if (skipEdge(UV([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]))) continue
      const out = [c[1] - a[1], 0, -(c[0] - a[0])], L = Math.hypot(c[0] - a[0], c[1] - a[1]), P = (p, y) => [p[0], y, p[1]]
      F([P(a, 0), P(c, 0), P(c, yb), P(a, yb)], 1, out, 0.4)
      F([P(a, yb), P(c, yb), P(c, yt), P(a, yt)], 6, out, 0.5 + 0.3 * (R() - 0.5))
      F([P(a, yt), P(c, yt), P(c, H), P(a, H)], 10, out, 0.6)
      if (L >= 12) {
        const n = Math.round(L / 9), nx = out[0] / L, nz = out[2] / L, d = [(c[0] - a[0]) / L, (c[1] - a[1]) / L]
        for (let k = 1; k < n; k++) {
          const t = k / n, px = a[0] + (c[0] - a[0]) * t + nx * 0.12, pz = a[1] + (c[1] - a[1]) * t + nz * 0.12
          F([[px - d[0] * 0.2, yb, pz - d[1] * 0.2], [px + d[0] * 0.2, yb, pz + d[1] * 0.2], [px + d[0] * 0.2, yt, pz + d[1] * 0.2], [px - d[0] * 0.2, yt, pz - d[1] * 0.2]], 10, out, 0.7)
        }
      }
    }
    capRing(r, H, 13, 0.45)
  }

  // raised roof monitor over a concourse spine: glazed clerestory walls + shallow double-pitch roof in panels of ~12 m
  function monitor(u0, u1, v0, v1, y0, y1) {
    const rise = 1.5, vm = (v0 + v1) / 2, n = Math.max(1, Math.round((u1 - u0) / 12)), P = (u, v, y) => W(u, v, y)
    const wall = (ua, ub, v, dir) => F([P(ua, v, y0), P(ub, v, y0), P(ub, v, y1), P(ua, v, y1)], 6, dir, 0.5)
    wall(u0, u1, v0, NV); wall(u0, u1, v1, DV)
    F([P(u0, v0, y0), P(u0, v1, y0), P(u0, v1, y1), P(u0, v0, y1)], 6, NU, 0.5)
    F([P(u1, v0, y0), P(u1, v1, y0), P(u1, v1, y1), P(u1, v0, y1)], 6, DU, 0.5)
    for (let i = 0; i < n; i++) {
      const ua = u0 + ((u1 - u0) * i) / n, ub = u0 + ((u1 - u0) * (i + 1)) / n, sh = 0.3 + 0.4 * ((i * 7 + 3) % 5) / 4
      F([P(ua, v0 - 0.6, y1), P(ub, v0 - 0.6, y1), P(ub, vm, y1 + rise), P(ua, vm, y1 + rise)], 13, UP, sh)
      F([P(ua, v1 + 0.6, y1), P(ub, v1 + 0.6, y1), P(ub, vm, y1 + rise), P(ua, vm, y1 + rise)], 13, UP, 1 - sh)
    }
    for (const [u, dir] of [[u0, NU], [u1, DU]]) F([P(u, v0 - 0.6, y1), P(u, v1 + 0.6, y1), P(u, vm, y1 + rise)], 10, dir, 0.6)
  }

  // rooftop plant: boxes sunk into the flat eave strip beside a monitor (u,v = centre in the plan frame)
  const plant = (u, v, wu, wv, y, h, kind = 12) => {
    const c = W(u, v, y + h / 2), P = (du, dv, yy) => W(u + du, v + dv, yy), y0 = y - 0.3, y1 = y + h
    const f = (pts) => F(pts, kind, (q) => sub(q, c), 0.5)
    f([P(-wu / 2, -wv / 2, y1), P(wu / 2, -wv / 2, y1), P(wu / 2, wv / 2, y1), P(-wu / 2, wv / 2, y1)])
    for (const [a, c2] of [[[-wu / 2, -wv / 2], [wu / 2, -wv / 2]], [[wu / 2, -wv / 2], [wu / 2, wv / 2]], [[wu / 2, wv / 2], [-wu / 2, wv / 2]], [[-wu / 2, wv / 2], [-wu / 2, -wv / 2]]]) f([P(a[0], a[1], y0), P(c2[0], c2[1], y0), P(c2[0], c2[1], y1), P(a[0], a[1], y1)])
  }

  // ------------------------------------------------------------------ north concourse (OSM 10109): a 33 m wide spine with 9 m gate fingers on the south side
  if (!skip.includes('north')) {
    walls(RING_N, HS_N)
    monitor(-855, -436, -1470, -1445, HS_N - 0.2, HM_N)
    for (let k = 0; k < 9; k++) plant(-800 + k * 42 + R() * 12, -1443.2, 2.5 + R() * 2, 2.2, HS_N, 1.2 + R() * 1.2)
  }

  // ------------------------------------------------------------------ headhouse + south concourse (OSM 10110)
  const HU0 = -668, HU1 = -542, VS = -1041, VN = -1190
  const inHead = ([u, v]) => u > -719.5 && u < -541 && v > -1181 && v < -1035
  if (!skip.includes('south')) {
    walls(RING_S, HS_S, inHead)
    monitor(-876, -672, -1216, -1189, HS_S - 0.2, HM_S)
    monitor(-672, -476, -1218, -1193, HS_S - 0.2, HM_S)
    for (let k = 0; k < 6; k++) plant(-850 + k * 27 + R() * 8, -1187.1, 2.5 + R() * 2, 2.2, HS_S, 1.2 + R() * 1.2)
    for (let k = 0; k < 4; k++) plant(-520 + k * 14 + R() * 5, -1176.5, 2.5 + R() * 2, 2.2, HS_S, 1.2 + R() * 1.2)
  }
  if (!skip.includes('head')) {
    const prof = (s) => 17 + 12 * Math.sin(Math.PI * Math.pow(s, 0.85)) + 3 * s // barrel vault, crest ~ 30 m, a third of the way to the airside
    const S0 = 4 / (VS - VN), V = (s) => VS - s * (VS - VN)
    const SL = [S0, 0.08, 0.16, 0.24, 0.3154, 0.39, 0.46, 0.54, 0.61, 0.69, 0.77, 0.85, 0.93, 1]
    const NUS = 16, uu = (i) => HU0 + ((HU1 - HU0) * i) / NUS
    const TIP_H = 12
    // roof: vault panels with a long skylight along the crest
    for (let i = 0; i < NUS; i++) for (let j = 0; j < SL.length - 1; j++) {
      const sky = SL[j] >= 0.46 && SL[j + 1] <= 0.54
      const sh = sky ? 0.5 : 0.25 + 0.5 * (((i * 5 + j * 3) % 7) / 6)
      F([W(uu(i), V(SL[j]), prof(SL[j])), W(uu(i + 1), V(SL[j]), prof(SL[j])), W(uu(i + 1), V(SL[j + 1]), prof(SL[j + 1])), W(uu(i), V(SL[j + 1]), prof(SL[j + 1]))], sky ? 6 : 13, UP, sh)
    }
    for (let i = 1; i < NUS; i += 2) for (let j = 0; j < SL.length - 1; j++) { // standing ribs between the roof bays
      const sky = SL[j] >= 0.46 && SL[j + 1] <= 0.54
      F([W(uu(i) - 0.3, V(SL[j]), prof(SL[j]) + 0.25), W(uu(i) + 0.3, V(SL[j]), prof(SL[j]) + 0.25), W(uu(i) + 0.3, V(SL[j + 1]), prof(SL[j + 1]) + 0.25), W(uu(i) - 0.3, V(SL[j + 1]), prof(SL[j + 1]) + 0.25)], sky ? 10 : 10, UP, 0.7)
    }
    // gable walls (cladding) + arch rib plates along the end arches
    const ys = (u, s) => (u <= HU0 + 0.1 && V(s) > -1088 ? TIP_H : 0)
    for (let j = 0; j < SL.length - 1; j++) {
      const a = SL[j], c = SL[j + 1]
      F([W(HU1, V(a), 0), W(HU1, V(c), 0), W(HU1, V(c), prof(c)), W(HU1, V(a), prof(a))], 14, DU, 0.45)
      F([W(HU0, V(a), ys(HU0, (a + c) / 2)), W(HU0, V(c), ys(HU0, (a + c) / 2)), W(HU0, V(c), prof(c)), W(HU0, V(a), prof(a))], 14, NU, 0.45)
      for (const [u, d, dd] of [[HU1, DU, -1], [HU0, NU, 1]]) F([W(u, V(a), prof(a) + 0.15), W(u, V(c), prof(c) + 0.15), W(u + dd * 1.4, V(c), prof(c) + 0.15), W(u + dd * 1.4, V(a), prof(a) + 0.15)], 10, UP, 0.75)
    }
    F([W(HU1, VS, 0), W(HU1, VS - 4, 0), W(HU1, VS - 4, prof(S0)), W(HU1, VS, 8)], 14, DU, 0.45)
    F([W(HU0, VS, TIP_H), W(HU0, VS - 4, TIP_H), W(HU0, VS - 4, prof(S0)), W(HU0, VS, 8)], 14, NU, 0.45)
    for (let i = 0; i < NUS; i++) F([W(uu(i), VN, HS_S - 0.3), W(uu(i + 1), VN, HS_S - 0.3), W(uu(i + 1), VN, prof(1)), W(uu(i), VN, prof(1))], 14, NV, 0.4 + 0.1 * (i % 2)) // airside gable, rises out of the concourse roof
    // landside: glass curtain wall under a canopy, then the sloping upper glass up into the vault; fins every bay
    const yc = 7.2
    for (let i = 0; i < NUS; i++) {
      const u0 = uu(i), u1 = uu(i + 1)
      F([W(u0, VS, 0), W(u1, VS, 0), W(u1, VS, 1), W(u0, VS, 1)], 1, DV, 0.4)
      F([W(u0, VS, 1), W(u1, VS, 1), W(u1, VS, yc), W(u0, VS, yc)], 6, DV, 0.45 + 0.25 * R())
      F([W(u0, VS, 8), W(u1, VS, 8), W(u1, VS - 1.8, 13), W(u0, VS - 1.8, 13)], 6, [-S, 1.5, C], 0.55 + 0.3 * R())
      F([W(u0, VS - 1.8, 13), W(u1, VS - 1.8, 13), W(u1, VS - 2.0, 14), W(u0, VS - 2.0, 14)], 1, [-S, 1, C], 0.6)
      F([W(u0, VS - 2.0, 14), W(u1, VS - 2.0, 14), W(u1, VS - 4, prof(S0)), W(u0, VS - 4, prof(S0))], 6, [-S, 1.5, C], 0.5 + 0.3 * R())
      F([W(u0, VS, 0), W(u0 + 0.4, VS, 0), W(u0 + 0.4, VS, yc), W(u0, VS, yc)].map((p) => add(p, mul(DV, 0.1))), 10, DV, 0.7)
    }
    const cu0 = -704, cu1 = -546 // canopy over the curb: slab with soffit and fascia (it overhangs the footprint by 5 m)
    F([W(cu0, VS, yc + 0.7), W(cu1, VS, yc + 0.7), W(cu1, VS + 5, yc + 0.3), W(cu0, VS + 5, yc + 0.3)], 12, UP, 0.4)
    F([W(cu0, VS, yc), W(cu1, VS, yc), W(cu1, VS + 5, yc - 0.1), W(cu0, VS + 5, yc - 0.1)], 1, DOWN, 0.3)
    F([W(cu0, VS + 5, yc - 0.1), W(cu1, VS + 5, yc - 0.1), W(cu1, VS + 5, yc + 0.3), W(cu0, VS + 5, yc + 0.3)], 10, DV, 0.7)
    F([W(cu0, VS, yc), W(cu0, VS + 5, yc - 0.1), W(cu0, VS + 5, yc + 0.3), W(cu0, VS, yc + 0.7)], 10, NU, 0.5)
    F([W(cu1, VS, yc), W(cu1, VS + 5, yc - 0.1), W(cu1, VS + 5, yc + 0.3), W(cu1, VS, yc + 0.7)], 10, DU, 0.5)
    for (let i = 0; i <= NUS; i += 2) { // canopy columns
      const u = uu(i); if (u < cu0 + 4 || u > cu1) continue
      const [x, , z] = W(u, VS + 4.2, 0), h = 0.4
      F([[x - h, 0, z - h], [x + h, 0, z - h], [x + h, yc, z - h], [x - h, yc, z - h]], 1, [0, 0, -1], 0.5)
      F([[x - h, 0, z + h], [x + h, 0, z + h], [x + h, yc, z + h], [x - h, yc, z + h]], 1, [0, 0, 1], 0.5)
      F([[x - h, 0, z - h], [x - h, 0, z + h], [x - h, yc, z + h], [x - h, yc, z - h]], 1, [-1, 0, 0], 0.5)
      F([[x + h, 0, z - h], [x + h, 0, z + h], [x + h, yc, z + h], [x + h, yc, z - h]], 1, [1, 0, 0], 0.5)
    }
    // east wall (landside facade turns the corner): glass up to the canopy line; the cladding gable above is drawn above
    // tip: the pointed south-west corner of the footprint, a glazed lobby
    const tipA = [-719, -1037], tipB = [-668, -1088], tipC = [-668, VS]
    F([W(tipA[0], tipA[1], 0), W(tipB[0], tipB[1], 0), W(tipB[0], tipB[1], TIP_H), W(tipA[0], tipA[1], TIP_H)], 6, add(NU, NV), 0.5) // diagonal glass wall (faces SW)
    F([W(tipA[0], tipA[1], 0), W(tipC[0], tipC[1], 0), W(tipC[0], tipC[1], TIP_H), W(tipA[0], tipA[1], TIP_H)], 6, DV, 0.45)
    F([W(tipA[0], tipA[1], TIP_H), W(tipC[0], tipC[1], TIP_H), W(tipB[0], tipB[1], TIP_H)], 13, UP, 0.4)
    // east end of the landside: wall of the footprint (u = -542) as glass with its own fins
    F([W(HU1, VS, 0), W(HU1, -1174, 0), W(HU1, -1174, 10), W(HU1, VS, 10)], 6, DU, 0.5)
  }

  // ------------------------------------------------------------------ small building east of the headhouse (OSM 14344, 7 m)
  if (!skip.includes('bldg')) walls(RING_B, HB)
}

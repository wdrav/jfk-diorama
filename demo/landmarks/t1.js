// JFK Terminal 1 (opened 1998, Bodouva + Associates), simplified. See t1.spec.md for sources, measurements and estimates.
// Origin = ground level at O = scene coords [-1134, -152] (vertex mean of the 134-vertex OSM ring "Terminal 1"). +x east, +z south, +y up.
// Plan from OSM: a big head house (vaulted glass hall, NE) + a ~220 m long pier running SW + a small NW stub; plus the thin annex "Terminal 1" way (29 vertices).
import { placed, face, box, cap, earClip, extrudeRing, ringOut, ringArea, scanX, UP } from './kit.js'

export const ORIGIN = [-1134, -152]

// OSM ways (scene metres): index 10107 (k:'terminal', 134 vertices) and index 11788 (k:'building', 29 vertices)
const T1 = [[-1102.3,-293.5],[-1058.0,-292.1],[-1052.0,-295.2],[-1049.7,-296.5],[-1047.3,-292.5],[-1044.7,-287.9],[-1037.5,-275.5],[-1027.9,-258.9],[-1017.5,-241.0],[-1007.0,-222.9],[-1006.3,-221.8],[-1005.2,-219.9],[-1004.4,-218.6],[-1002.8,-215.8],[-989.6,-193.1],[-984.1,-183.6],[-970.6,-160.1],[-966.0,-152.2],[-960.3,-142.4],[-968.5,-137.7],[-976.0,-123.6],[-989.1,-99.3],[-998.8,-105.9],[-1006.6,-112.1],[-1008.6,-109.7],[-1007.5,-108.7],[-1016.7,-92.8],[-1023.9,-98.1],[-1030.6,-104.1],[-1037.1,-110.4],[-1043.5,-116.8],[-1049.6,-123.4],[-1050.2,-124.1],[-1055.5,-130.2],[-1061.3,-137.2],[-1066.8,-144.3],[-1091.6,-125.8],[-1097.1,-132.1],[-1106.7,-122.4],[-1102.0,-117.4],[-1108.3,-110.6],[-1113.2,-115.4],[-1114.5,-114.1],[-1116.7,-111.9],[-1117.6,-112.8],[-1179.0,-49.2],[-1180.4,-47.8],[-1177.4,-44.8],[-1183.6,-38.6],[-1186.8,-41.4],[-1206.6,-21.0],[-1223.6,-4.1],[-1221.1,-1.9],[-1220.6,-2.5],[-1219.2,-1.2],[-1228.4,7.5],[-1237.7,16.1],[-1241.0,19.2],[-1247.4,13.1],[-1255.0,20.5],[-1259.8,15.8],[-1243.6,-0.9],[-1244.4,-2.1],[-1238.1,-8.6],[-1244.7,-15.4],[-1256.7,-3.2],[-1261.8,-8.1],[-1272.6,3.4],[-1274.9,1.0],[-1277.6,-1.5],[-1246.7,-33.1],[-1244.5,-30.8],[-1220.4,-55.6],[-1226.1,-61.2],[-1226.0,-64.6],[-1225.9,-65.2],[-1225.9,-67.6],[-1223.2,-70.2],[-1218.5,-75.0],[-1209.6,-66.6],[-1181.2,-95.9],[-1187.1,-101.3],[-1186.8,-105.1],[-1186.7,-107.8],[-1181.7,-112.9],[-1178.6,-116.2],[-1170.8,-108.6],[-1172.2,-107.0],[-1171.1,-106.2],[-1159.6,-118.1],[-1138.5,-140.0],[-1141.4,-143.2],[-1135.4,-149.6],[-1132.1,-146.5],[-1123.4,-155.2],[-1126.6,-163.1],[-1124.6,-164.0],[-1131.0,-177.0],[-1137.7,-191.2],[-1145.7,-211.4],[-1147.8,-210.5],[-1146.8,-207.8],[-1156.0,-204.3],[-1160.0,-215.9],[-1152.9,-218.4],[-1157.3,-232.5],[-1127.2,-241.0],[-1129.4,-249.4],[-1131.4,-257.8],[-1132.3,-262.1],[-1133.8,-270.6],[-1134.5,-274.9],[-1136.1,-284.3],[-1147.6,-283.0],[-1147.3,-280.3],[-1159.0,-279.0],[-1159.3,-281.8],[-1161.4,-281.6],[-1163.0,-281.3],[-1163.4,-284.8],[-1166.3,-308.8],[-1182.7,-307.2],[-1184.3,-307.0],[-1184.9,-312.0],[-1185.1,-313.9],[-1160.1,-316.6],[-1158.2,-299.3],[-1149.6,-300.0],[-1149.0,-294.6],[-1137.2,-295.9],[-1138.2,-307.7],[-1138.5,-320.4],[-1104.0,-308.3]]
const ANNEX = [[-964.6,-277.4],[-961.2,-271.6],[-960.2,-272.2],[-954.3,-262.1],[-951.5,-263.7],[-947.3,-256.8],[-943.3,-249.8],[-914.2,-201.1],[-918.7,-198.4],[-917.2,-195.8],[-918.0,-195.4],[-914.1,-188.8],[-917.1,-187.1],[-920.8,-193.3],[-921.2,-193.0],[-922.9,-195.8],[-927.0,-193.4],[-956.6,-243.0],[-959.0,-246.9],[-959.9,-248.4],[-960.9,-250.0],[-961.6,-251.4],[-960.7,-251.9],[-963.1,-255.9],[-959.3,-258.1],[-965.1,-267.8],[-964.3,-268.2],[-968.4,-275.2]]
const L = ([x, z]) => [x - ORIGIN[0], z - ORIGIN[1]]
const RING = T1.map(L), ANN = ANNEX.map(L)

// Sutherland-Hodgman clip of a ring by the half-plane f(p) >= 0
function clip(poly, f) {
  const out = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], c = poly[(i + 1) % poly.length], fa = f(a), fc = f(c)
    if (fa >= 0) out.push(a)
    if ((fa >= 0) !== (fc >= 0)) { const t = fa / (fa - fc); out.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]) }
  }
  return out
}
const R2 = Math.SQRT1_2
// cut lines (local coords of O). Pier | head house along x - z = -990 (scene)  =>  x - z = -990 - (O.x - O.z)
const K = -990 - (ORIGIN[0] - ORIGIN[1])
const KQ = -1410 - (ORIGIN[0] + ORIGIN[1])
const PIER = clip(RING, ([x, z]) => K - (x - z)) // x - z < K
const REST = clip(RING, ([x, z]) => (x - z) - K)
const HEAD = clip(REST, ([x, z]) => (x + z) - KQ) // x + z >= -1410 (scene): drops the NW stub
const STUB = clip(REST, ([x, z]) => KQ - (x + z))

const H_EDGE = 14, H_CROWN = 23 // head house: wall height at the long sides, vault crown (OSM h = 23.1 m)
const H_PIER = 10, H_PIER_C = 13

const sh = (b, d) => ({ tri: (a, c, e, k) => b.tri(a, c, e, k, d), quad: (a, c, e, g, k) => b.quad(a, c, e, g, k, d) })
const flat = (b, pts, kind, d, dir = UP) => face(sh(b, d), pts, kind, dir)

// Barrel-vault roof over a ring that is roughly an interval in q for every p. Slices at constant p (across the vault), the roof is a strip per slice pair
// running along q. Walls follow the slice end points (so roof and walls meet exactly). frame: p = swap ? (x+z) R2 : (x-z) R2, q = the other one.
function vault(b, poly, swap, n, yEdge, yCrown, opt = {}) {
  const P = ([x, z]) => (swap ? (x + z) : (x - z)) * R2, Q = ([x, z]) => (swap ? (x - z) : (x + z)) * R2
  const inv = (p, q) => swap ? [(q + p) * R2, (p - q) * R2] : [(p + q) * R2, (q - p) * R2]
  const rr = poly.map((pt) => [Q(pt), P(pt)]) // [q, p] so that scanX(rr, p) gives the q-values
  const ps = rr.map((r) => r[1]), pa = Math.min(...ps), pb = Math.max(...ps)
  const longest = (p) => { const xs = scanX(rr, p); let m = 0; for (let i = 0; i + 1 < xs.length; i += 2) m = Math.max(m, xs[i + 1] - xs[i]); return m }
  const samp = Array.from({ length: 80 }, (_, i) => pa + 0.01 + ((pb - pa - 0.02) * i) / 79), lens = samp.map(longest), lmax = Math.max(...lens)
  const ok = samp.filter((_, i) => lens[i] >= (opt.thr ?? 0.5) * lmax) // vault only where the building is wide: gate fingers and tapering tips stay under the skirt
  const p0 = Math.min(...ok), p1 = Math.max(...ok)
  const prof = (p) => { const v = (2 * (p - p0)) / (p1 - p0) - 1; return yEdge + (yCrown - yEdge) * (1 - v * v) }
  const S = []
  for (let k = 0; k <= n; k++) {
    const p = p0 + 0.01 + ((p1 - p0 - 0.02) * k) / n, xs = scanX(rr, p)
    if (xs.length < 2) { S.push(null); continue }
    let bi = 0 // the longest inside interval: notches and gate fingers stay out of the vault (the skirt below follows the exact outline)
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > xs[bi + 1] - xs[bi]) bi = i
    S.push({ p, y: prof(p), a: inv(p, xs[bi] + (opt.inset ?? 0.6)), c: inv(p, xs[bi + 1] - (opt.inset ?? 0.6)) })
  }
  const cen = poly.reduce((s, q) => [s[0] + q[0] / poly.length, s[1] + q[1] / poly.length], [0, 0])
  const V = (pt, y) => [pt[0], y, pt[1]]
  const inside = ([x, z]) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c } return c }
  const qh = swap ? [R2, -R2] : [R2, R2]
  const outward = (A, B, sgn) => { const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], n = [B[1] - A[1], A[0] - B[0]], l = Math.hypot(...n) || 1
    let f = (n[0] * qh[0] + n[1] * qh[1]) * sgn // sgn: -1 for the low-q end ('a'), +1 for the high-q end ('c')
    if (Math.abs(f) < 0.25 * l) f = inside([m[0] + (n[0] / l) * 1.5, m[1] + (n[1] / l) * 1.5]) ? -1 : 1
    f = f >= 0 ? 1 : -1; return [n[0] * f, 0, n[1] * f] }
  for (let k = 0; k < n; k++) {
    const A = S[k], B = S[k + 1]; if (!A || !B) continue
    { const sd = k % 2 ? 0.3 : 0.7; flat(b, [V(A.a, A.y), V(A.c, A.y), V(B.c, B.y)], opt.roof ?? 13, sd); flat(b, [V(A.a, A.y), V(B.c, B.y), V(B.a, B.y)], opt.roof ?? 13, sd) }
  }
  // walls: walk the outline of the slice end points (CCW from above) so every wall is wound outward by construction
  const O = [], Y = [], KS = []
  for (let k = 0; k <= n; k++) if (S[k]) { O.push(S[k].a); Y.push(S[k].y); KS.push(k) }
  for (let k = n; k >= 0; k--) if (S[k]) { O.push(S[k].c); Y.push(S[k].y); KS.push(k) }
  const ctr = (k) => [(S[k].a[0] + S[k].c[0]) / 2, (S[k].a[1] + S[k].c[1]) / 2]
  const valid = KS.filter((k, i) => i < KS.length / 2)
  for (let i = 0; i < O.length; i++) {
    const j = (i + 1) % O.length, a = O[i], c = O[j]; if (opt.open && i > n && i < O.length - 1 && Math.abs(a[0] - a[1] - K) < 3 && Math.abs(c[0] - c[1] - K) < 3) continue // pier: no wall across the junction with the head house
    if (Math.hypot(c[0] - a[0], c[1] - a[1]) < 0.05) continue
    { // mullions every ~7 m along the wall, plus a spandrel plinth
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]), m = Math.floor(L / 7)
      for (let q = 1; q <= m; q++) { const t = q / (m + 1), x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t, y = Y[i] + (Y[j] - Y[i]) * t; box(b, x - 0.3, 0, z - 0.3, x + 0.3, y, z + 0.3, 10) }
    }
    // outward = away from the centre line of the neighbouring slices (robust when the outline of the slice ends zig-zags)
    const ki = KS[i], kj = KS[j]
    let M
    if (ki !== kj) { const c1 = ctr(ki), c2 = ctr(kj); M = [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2] }
    else { const kk = valid.includes(ki + 1) ? ki + 1 : ki - 1; M = ctr(kk) }
    const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]
    flat(b, [V(a, 0), V(c, 0), V(c, Y[j]), V(a, Y[i])], (ki === kj) ? (opt.side ?? 14) : 6, 0.5, [mid[0] - M[0], 0, mid[1] - M[1]])
  }
  { // skylight strip along the crown (q direction), 2 slices wide
    const m = Math.floor(n / 2), A = S[m], B = S[m + 1]
    if (A && B) { const w = (X, Y2) => [(X[0] * 2 + Y2[0]) / 3, (X[1] * 2 + Y2[1]) / 3]
      flat(b, [V(w(A.a, A.c), A.y + 0.2), V(w(A.c, A.a), A.y + 0.2), V(w(B.c, B.a), B.y + 0.2), V(w(B.a, B.c), B.y + 0.2)], 6, 0.8) }
  }
  if (opt.posts) for (let k = 0; k <= n; k++) for (const side of (opt.open ? ['a'] : ['a', 'c'])) { // mullion posts on the end walls
    const A = S[k]; if (!A) continue
    const [x, z] = A[side]; box(b, x - 0.45, 0, z - 0.45, x + 0.45, A.y, z + 0.45, 10)
  }
}

const H_SKIRT = 8 // exact OSM outline (gate fingers, notches) at this height; the vaults rise from it
const BRIDGES = [[-1149.7, -188.6], [-1167, -35.8], [-1106.4, -104.7], [-1088.6, -113.3]] // jet-bridge roots that float 6-14 m off the OSM ring (data): bridged by gate pods

// Exact-outline walls (glass, mullions every ~6 m) and a flat roof of a ring at height H. Edges that are internal cuts are not needed: the whole ring is done at once.
function skirt(b, ring, H) {
  const r = ringOut(ring)
  for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.05) continue
    face(sh(b, 0.5), [[a[0], 0, a[1]], [c[0], 0, c[1]], [c[0], H, c[1]], [a[0], H, a[1]]], 6, [c[1] - a[1], 0, -(c[0] - a[0])])
    const m = Math.floor(L / 6)
    for (let q = 1; q <= m && L > 8; q++) { const t = q / (m + 1), n = [(c[1] - a[1]) / L * 0.12, (a[0] - c[0]) / L * 0.12], x = a[0] + (c[0] - a[0]) * t + n[0], z = a[1] + (c[1] - a[1]) * t + n[1]
      face(b, [[x - (c[0] - a[0]) / L * 0.25, 0, z - (c[1] - a[1]) / L * 0.25], [x + (c[0] - a[0]) / L * 0.25, 0, z + (c[1] - a[1]) / L * 0.25], [x + (c[0] - a[0]) / L * 0.25, H, z + (c[1] - a[1]) / L * 0.25], [x - (c[0] - a[0]) / L * 0.25, H, z - (c[1] - a[1]) / L * 0.25]], 10, [n[0], 0, n[1]]) }
  }
  const s = r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length]; return Math.abs((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) > 0.05 })
  for (const [i, j, k] of earClip(s)) face(sh(b, 0.45), [[s[i][0], H, s[i][1]], [s[j][0], H, s[j][1]], [s[k][0], H, s[k][1]]], 13, UP)
}
// a small gate pod joining the OSM wall to a jet-bridge root that the data leaves floating in the air
function pod(b, root, ring) {
  let best = null
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], c = ring[(i + 1) % ring.length], dx = c[0] - a[0], dz = c[1] - a[1], u = Math.max(0, Math.min(1, ((root[0] - a[0]) * dx + (root[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)))
    const q = [a[0] + dx * u, a[1] + dz * u], d = Math.hypot(root[0] - q[0], root[1] - q[1]); if (!best || d < best.d) best = { d, q }
  }
  const dx = (root[0] - best.q[0]) / best.d, dz = (root[1] - best.q[1]) / best.d, nx = -dz * 3.5, nz = dx * 3.5
  const e = [best.q[0] - dx * 1, best.q[1] - dz * 1] // starts 1 m inside the building
  const P = [[e[0] + nx, e[1] + nz], [root[0] + nx + dx * 0.3, root[1] + nz + dz * 0.3], [root[0] - nx + dx * 0.3, root[1] - nz + dz * 0.3], [e[0] - nx, e[1] - nz]]
  extrudeRing(b, P, 0, 7.5, 6, 13)
}

export default function build(b, opts = {}) {
  if (opts.at) b = placed(b, opts.at[0], opts.at[1], opts.yaw || 0)
  const skip = opts.skip || []
  if (!skip.includes('skirt')) { skirt(b, RING, H_SKIRT); for (const r of BRIDGES) pod(b, L(r), RING) }
  if (!skip.includes('head')) vault(b, HEAD, false, 14, H_EDGE, H_CROWN, { posts: true, thr: 0.4 })
  if (!skip.includes('pier')) vault(b, PIER, true, 6, H_PIER, H_PIER_C, { posts: true, open: true, side: 6 })
  if (!skip.includes('annex')) {
    extrudeRing(b, ANN, 0, 7, 14, 13)
  }
}

// the OSM rings this module replaces ([vertex count, centroid] in scene metres: vertex means of the closed rings)
export const REPLACES = [[134, [-1133.9, -152.2]], [29, [-945.4, -237.6]]]
export const SOURCES = [
  { file: 'jfk_airport.json', index: 10107, k: 'terminal', n: 'Terminal 1', vertices: 134 },
  { file: 'jfk_airport.json', index: 11788, k: 'building', n: 'Terminal 1', vertices: 29 },
]
export const PRISMS = () => [[T1, 23], [ANNEX, 7]]

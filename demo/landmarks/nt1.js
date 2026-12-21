// New Terminal One (JFK), under construction, phase 1 due 2026. See nt1.spec.md for sources, measurements and estimates.
// Origin = ground level at O = scene coords [-758, -3] (vertex mean of the OSM ring "New Terminal 1"). +x east, +z south, +y up.
// To place in the scene without rotation: translate by ORIGIN (opts.at = ORIGIN), or build(placed(b, ...ORIGIN)).
import { placed, face, box, cap, extrudeRing, ringOut, scanX, UP, away } from './kit.js'

export const ORIGIN = [-758, -3]

// OSM way "New Terminal 1" (k:'terminal', index 14252 in jfk_airport.json), scene metres, 20 vertices
const OSM = [[-725.7,-88.7],[-679.7,-166.5],[-876.2,-277.9],[-913.2,-215.5],[-891.5,-186.4],[-899.6,-172.9],[-906.6,-161.4],[-950.1,-81.3],[-742.5,27.5],[-719.4,42.0],[-725.0,51.6],[-722.3,55.3],[-702.1,83.1],[-678.3,277.4],[-708.2,337.9],[-621.8,383.9],[-661.1,92.2],[-684.2,55.6],[-632.3,-34.6],[-725.7,-88.7]]
const L = ([x, z]) => [x - ORIGIN[0], z - ORIGIN[1]]
const RING = OSM.slice(0, 19).map(L)
const [P0, P1, P2, , , , , P7, P8, , , , P12, P13, P14, P15, P16, P17, P18] = RING

// ---- the three parts of the plan (all inside the ring, local metres)
// BODY: head house + hall, a sheared quad in (s along the long axis NW->SE, t across NE(airside)->SW(landside)). Corners pulled slightly inside the ring.
const C00 = P2, C10 = L([-687, -154]), C11 = L([-745, 20]), C01 = P7
const S = (s, t) => [(1 - s) * (1 - t) * C00[0] + s * (1 - t) * C10[0] + s * t * C11[0] + (1 - s) * t * C01[0],
  (1 - s) * (1 - t) * C00[1] + s * (1 - t) * C10[1] + s * t * C11[1] + (1 - s) * t * C01[1]]
// WING: low gate block on the east side of the body (ring vertices 18, 17 and the junction)
const WING = [P0, P18, P17, L([-722, 52]), P8]
// TAIL: the long south concourse (ring vertices 17..12)
const TAIL = [P17, P16, P15, P14, P13, P12, L([-722, 52])]

const T_AIR = 0.3, T_HALL = 0.78 // airside block | great hall | landside canopy
const H_AIR = 20, H_WING = 16, H_CAN = 11, H_TAIL = 18, PIL = 4
const NF = 6 // saw-tooth folds along the hall
const HALL_BASE = 17, HALL_BOW = 8, FOLD = 5 // roof height at the hall edge, extra at mid-hall (bow-tie), fold amplitude

// roof height of the hall at (s,t): bow-tie profile across t, saw-tooth (triangle wave) along s
const bow = (t) => { const u = (t - T_AIR) / (T_HALL - T_AIR); return HALL_BOW * (1 - Math.abs(2 * u - 1)) }
const tooth = (s) => { const f = s * NF - Math.floor(s * NF - 1e-9); return FOLD * (1 - Math.abs(2 * (s >= 1 ? 1 : f) - 1)) }
const hallY = (s, t) => HALL_BASE + bow(t) + tooth(s)
const P3 = ([x, z], y) => [x, y, z]
const outN = ([a, c]) => [c[1] - a[1], 0, -(c[0] - a[0])] // outward normal of a CCW-from-above ring edge (see kit.extrudeRing)

const flat = (b, pts, kind, shade) => face({ tri: (a, c, d, k) => b.tri(a, c, d, k, shade), quad: (a, c, d, e, k) => b.quad(a, c, d, e, k, shade) }, pts, kind, UP)
// facade bands on a ring: glass strips (kind 6) 0.15 m proud of the wall, split in bays
function bands(b, ring, ys, kind = 6, minLen = 10, bay = 24) {
  const r = ringOut(ring)
  for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz)
    if (len < minLen) continue
    const n = [dz / len * 0.15, 0, -dx / len * 0.15], nb = Math.max(1, Math.round(len / bay))
    for (let k = 0; k < nb; k++) {
      const u0 = (k / nb) + 0.04 / nb * (bay / 3), u1 = ((k + 1) / nb) - 0.04 / nb * (bay / 3)
      const A = [a[0] + dx * u0, a[1] + dz * u0], B = [a[0] + dx * u1, a[1] + dz * u1]
      for (const [y0, y1] of ys) face(b, [[A[0] + n[0], y0, A[1] + n[2]], [B[0] + n[0], y0, B[1] + n[2]], [B[0] + n[0], y1, B[1] + n[2]], [A[0] + n[0], y1, A[1] + n[2]]], kind, n)
    }
  }
}
// rooftop solar field: a grid of slightly lighter/darker panels just above a flat roof inside a ring (scan-lines in x)
function solar(b, ring, y, z0, z1, inset, nz, kind = 13) {
  for (let i = 0; i < nz; i++) {
    const za = z0 + ((z1 - z0) * i) / nz, zb = za + ((z1 - z0) / nz) * 0.78, zm = (za + zb) / 2
    const xs = scanX(ring, zm); if (xs.length < 2) continue
    const xa = xs[0] + inset, xb = xs[xs.length - 1] - inset; if (xb - xa < 6) continue
    const sh = i % 2 ? 0.2 : 0.8
    flat(b, [[xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb]], kind, sh)
  }
}

export default function build(b, opts = {}) {
  if (opts.at) b = placed(b, opts.at[0], opts.at[1], opts.yaw || 0)
  const skip = opts.skip || []
  const sh = (k, sd) => ({ tri: (a, c, d, kd) => b.tri(a, c, d, kd, sd), quad: (a, c, d, e, kd) => b.quad(a, c, d, e, kd, sd) })

  // ---------------------------------------------------------------- great hall: glass walls under a saw-tooth folded roof (solar panels)
  if (!skip.includes('hall')) {
    const NS = NF * 2, NT = 8
    const Y = (s, t) => P3(S(s, t), hallY(s, t))
    for (let i = 0; i < NS; i++) for (let j = 0; j < NT; j++) {
      const t0 = T_AIR + ((T_HALL - T_AIR) * j) / NT, t1 = T_AIR + ((T_HALL - T_AIR) * (j + 1)) / NT
      const s0 = i / NS, s1 = (i + 1) / NS
      const up = (i % 2 ? 0.15 : 0.85) * (j % 2 ? 0.8 : 1) + (j % 2 ? 0.1 : 0) // alternating panel shade per fold face, solar-field rows
      face(sh(b, up), [Y(s0, t0), Y(s1, t0), Y(s1, t1), Y(s0, t1)], 13, UP)
    }
    // skylight strip along each valley (the pink-lit folds of the rendering)
    for (let k = 0; k <= NF; k++) {
      const s = k / NF, ds = 0.012
      for (const [a, c] of [[0, 3], [4, 7]]) {
        const ta = T_AIR + ((T_HALL - T_AIR) * a) / NT + 0.01, tc = T_AIR + ((T_HALL - T_AIR) * (c + 1)) / NT - 0.01
        const s0 = Math.max(0, s - ds), s1 = Math.min(1, s + ds)
        flat(b, [P3(S(s0, ta), hallY(s0, ta) + 0.15), P3(S(s1, ta), hallY(s1, ta) + 0.15), P3(S(s1, tc), hallY(s1, tc) + 0.15), P3(S(s0, tc), hallY(s0, tc) + 0.15)], 6, 0.8)
      }
    }
    // glass walls on the four sides, up to the roof line; ridge piers on the two long sides
    const wall = (pts) => { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], c = pts[i + 1]; face(sh(b, 0.5), [[a[0], 0, a[2]], [c[0], 0, c[2]], c, a], 6, (q) => [q[0] - hc[0], 0, q[2] - hc[1]]) } }
    const hc = S(0.5, (T_AIR + T_HALL) / 2)
    const long = (t) => Array.from({ length: NS * 2 + 1 }, (_, i) => Y(i / (NS * 2), t))
    const along = (s) => Array.from({ length: NT + 1 }, (_, j) => Y(s, T_AIR + ((T_HALL - T_AIR) * j) / NT))
    wall(long(T_AIR)); wall(long(T_HALL)); wall(along(0)); wall(along(1))
    for (let k = 0; k <= NF; k++) for (const t of [T_AIR, T_HALL]) {
      const [x, , z] = Y(k / NF, t); const y = hallY(k / NF, t)
      box(b, x - 0.5, 0, z - 0.5, x + 0.5, y, z + 0.5, 10)
      if (k < NF) { const [x2, , z2] = Y((k + 0.5) / NF, t); box(b, x2 - 0.35, 0, z2 - 0.35, x2 + 0.35, hallY((k + 0.5) / NF, t), z2 + 0.35, 10) }
    }
  }

  // ---------------------------------------------------------------- airside block (processing / security): grey cladding, glass bands, solar roof
  if (!skip.includes('air')) {
    const ring = [S(0, 0), S(1, 0), S(1, T_AIR), S(0, T_AIR)]
    extrudeRing(b, ring, 0, H_AIR, 14, 13)
    bands(b, ring, [[4, 8], [11, 15]], 6, 10, 30)
    // roof solar arrays: tilted strips as flat panels in the ring's own frame (body is sheared, so use quads between S() points)
    for (let i = 0; i < 6; i++) {
      const s0 = 0.06 + i * 0.15, s1 = s0 + 0.11
      flat(b, [P3(S(s0, 0.06), H_AIR + 0.2), P3(S(s1, 0.06), H_AIR + 0.2), P3(S(s1, 0.24), H_AIR + 0.2), P3(S(s0, 0.24), H_AIR + 0.2)], 13, i % 2 ? 0.15 : 0.85)
    }
  }

  // ---------------------------------------------------------------- landside canopy (departures roadway front): flat translucent roof with skylight strips
  if (!skip.includes('canopy')) {
    const ring = [S(0, T_HALL), S(1, T_HALL), S(1, 1), S(0, 1)]
    extrudeRing(b, ring, 0, H_CAN, 6, 13)
    for (let i = 0; i < 4; i++) {
      const s0 = 0.05 + i * 0.24, s1 = s0 + 0.18
      flat(b, [P3(S(s0, 0.84), H_CAN + 0.25), P3(S(s1, 0.84), H_CAN + 0.25), P3(S(s1, 0.94), H_CAN + 0.25), P3(S(s0, 0.94), H_CAN + 0.25)], 6, 0.7)
    }
    for (let i = 0; i <= 8; i++) { const [x, z] = S(i / 8, 0.985); box(b, x - 0.4, 0, z - 0.4, x + 0.4, H_CAN, z + 0.4, 10) }
  }

  // ---------------------------------------------------------------- east gate wing
  if (!skip.includes('wing')) {
    extrudeRing(b, WING, 0, H_WING, 14, 13)
    bands(b, WING, [[3.5, 7], [9.5, 13]], 6, 8, 24)
    solar(b, ringOut(WING), H_WING + 0.2, -60, 30, 5, 8)
  }

  // ---------------------------------------------------------------- south concourse on pilotis: alternating glass / cladding bays, clerestory strip
  if (!skip.includes('tail')) {
    const r = ringOut(TAIL)
    // slab
    for (let i = 0; i < r.length; i++) { // facade bays
      const a = r[i], c = r[(i + 1) % r.length], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz)
      const n = [dz, 0, -dx], nb = Math.max(1, Math.round(len / 30))
      for (let k = 0; k < nb; k++) {
        const A = [a[0] + dx * (k / nb), a[1] + dz * (k / nb)], B = [a[0] + dx * ((k + 1) / nb), a[1] + dz * ((k + 1) / nb)]
        const glass = (k + i) % 2 === 1
        face(sh(b, glass ? 0.5 : 0.35), [[A[0], PIL, A[1]], [B[0], PIL, B[1]], [B[0], H_TAIL, B[1]], [A[0], H_TAIL, A[1]]], glass ? 6 : 14, n)
        if (!glass) { // ribbon window in the cladding bay
          const m = [dz / len * 0.15, 0, -dx / len * 0.15], p = (u, y) => [A[0] + (B[0] - A[0]) * u + m[0], y, A[1] + (B[1] - A[1]) * u + m[2]]
          face(b, [p(0.1, 8), p(0.9, 8), p(0.9, 13), p(0.1, 13)], 6, m)
        }
      }
      if (len > 8) { const nn = Math.max(1, Math.round(len / 15)); for (let k = 0; k <= nn; k++) { const x = a[0] + dx * k / nn, z = a[1] + dz * k / nn; box(b, x - 0.6, 0, z - 0.6, x + 0.6, PIL, z + 0.6, 1) } }
    }
    // underside + roof
    cap(b, r, H_TAIL, 13, true); cap(b, r, PIL, 1, false)
    // clerestory strip along the middle of the concourse
    const zA = 100, zB = 330
    const W = (z) => { const xs = scanX(r, z); return [xs[0] + 12, xs[xs.length - 1] - 12] }
    const N = 8
    for (let i = 0; i < N; i++) {
      const za = zA + ((zB - zA) * i) / N, zb = zA + ((zB - zA) * (i + 0.85)) / N, [xa0, xb0] = W(za), [xa1, xb1] = W(zb)
      const y0 = H_TAIL, y1 = H_TAIL + 4
      face(b, [[xb0, y0, za], [xb1, y0, zb], [xb1, y1, zb], [xb0, y1, za]], 6, [1, 0, 0])
      face(b, [[xa0, y0, za], [xa1, y0, zb], [xa1, y1, zb], [xa0, y1, za]], 6, [-1, 0, 0])
      face(b, [[xa0, y1, za], [xb0, y1, za], [xb1, y1, zb], [xa1, y1, zb]], 13, UP)
      face(b, [[xa0, y0, za], [xb0, y0, za], [xb0, y1, za], [xa0, y1, za]], 6, [0, 0, -1])
      face(b, [[xa1, y0, zb], [xb1, y0, zb], [xb1, y1, zb], [xa1, y1, zb]], 6, [0, 0, 1])
    }
  }
}

// OSM ring replaced by this module ([vertex count, centroid] in scene metres: vertex mean of the 20-vertex closed ring)
export const REPLACES = [[20, [-758.3, -3.4]]]
export const SOURCES = [{ file: 'jfk_airport.json', index: 14252, k: 'terminal', n: 'New Terminal 1', vertices: 20 }]
export const PRISMS = () => [[OSM.slice(0, 19).map(([x, z]) => [x, z]), 21]]

// New Terminal One (JFK), under construction, phase 1 due 2026. See nt1.spec.md for sources, measurements and estimates.
// Origin = ground level at O = scene coords [-758, -3] (vertex mean of the OSM ring "New Terminal 1"). +x east, +z south, +y up.
// To place in the scene without rotation: translate by ORIGIN (opts.at = ORIGIN), or build(placed(b, ...ORIGIN)).
import { placed, face, box, cap, extrudeRing, ringOut, ringArea, scanX, UP, DOWN, away } from './kit.js'

export const ORIGIN = [-758, -3]

// OSM way "New Terminal 1" (k:'terminal', index 14252 in jfk_airport.json), scene metres, 20 vertices
const OSM = [[-725.7,-88.7],[-679.7,-166.5],[-876.2,-277.9],[-913.2,-215.5],[-891.5,-186.4],[-899.6,-172.9],[-906.6,-161.4],[-950.1,-81.3],[-742.5,27.5],[-719.4,42.0],[-725.0,51.6],[-722.3,55.3],[-702.1,83.1],[-678.3,277.4],[-708.2,337.9],[-621.8,383.9],[-661.1,92.2],[-684.2,55.6],[-632.3,-34.6],[-725.7,-88.7]]
const L = ([x, z]) => [x - ORIGIN[0], z - ORIGIN[1]]
const RING = OSM.slice(0, 19).map(L)
const [P0, P1, P2, , , , , P7, P8, , , , P12, P13, P14, P15, P16, P17, P18] = RING

// ---- plan: HALL = one folded roof over the whole head house (ring-exact edges P2-P1 (airside), P7-P8 (landside); east end bends at P0, west end at P4/P6 so the roof never leaves the ring)
// WING: low gate block on the east side of the body (ring vertices 18, 17 and the junction)
const WING = [P0, P18, P17, RING[11], RING[10], RING[9], P8]
// TAIL: the long south concourse (ring vertices 17..12)
const TAIL = [P17, P16, P15, P14, P13, P12, RING[11]]

const P4 = RING[4], P6 = RING[6]
const H_WING = 16, H_TAIL = 18, PIL = 4
const NF = 6 // folds per long side
const LO = 13, HI = 21, SPINE = 29, SP_AMP = 1.5 // eave heights (alternating) and ridge height of the bowtie roof
const OVER = 3 // eave overhang beyond the glass wall (m)
const INSET = 0.6 // keep the roof edge this far inside the OSM ring

const plen = (pts) => { const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return d.map((v) => v / d[d.length - 1]) }
const Wp = [P2, P4, P6, P7], We = plen(Wp), Ep = [P1, P0, P8], Ee = plen(Ep)
const PL = (pts, br, t) => { let i = 0; while (i < pts.length - 2 && t > br[i + 1]) i++; const u = (t - br[i]) / (br[i + 1] - br[i]); return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u] }
const S = (s, t) => { const w = PL(Wp, We, t), e = PL(Ep, Ee, t); return [w[0] + (e[0] - w[0]) * s, w[1] + (e[1] - w[1]) * s] }
const P3 = ([x, z], y) => [x, y, z]

// polygon offset (miter) of a closed loop of [x,z]; d > 0 moves inwards
function inset(poly, d) {
  const area = ringArea(poly), sg = area > 0 ? 1 : -1, n = poly.length
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n], c = poly[(i + 1) % n]
    const nrm = (u, v) => { const dx = v[0] - u[0], dz = v[1] - u[1], l = Math.hypot(dx, dz) || 1; return [-dz / l * sg, dx / l * sg] }
    const n1 = nrm(a, p), n2 = nrm(p, c), k = d / (1 + n1[0] * n2[0] + n1[1] * n2[1])
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k]
  })
}

// the roof: eave polylines on both long sides (alternating heights), a spine along the middle, triangular facets between them
function roofNodes() {
  const ySp = (j) => SPINE + (j % 2 ? SP_AMP : -SP_AMP)
  const t4 = We[1], t6 = We[2], t0 = Ee[1]
  // boundary loop in plan: spine W end, A-side west extra, A eave nodes, A east extra, spine E end, B corner ... B eave nodes ..., B west extra
  const A = [], B = [], Sp = []
  const eA = (i) => (i % 2 ? HI : LO), eB = (i) => (i % 2 ? LO : HI)
  const yS0 = SPINE - SP_AMP, yS1 = SPINE - SP_AMP
  A.push({ s: 0, p: S(0, t4), y: LO + (yS0 - LO) * (t4 / 0.5), ext: 1 })
  for (let i = 0; i <= NF; i++) A.push({ s: i / NF, p: S(i / NF, 0), y: eA(i), eave: 1 })
  A.push({ s: 1, p: S(1, t0), y: eA(NF) + (yS1 - eA(NF)) * (t0 / 0.5), ext: 1 })
  B.push({ s: 0, p: S(0, t6), y: eB(0) + (yS0 - eB(0)) * ((1 - t6) / 0.5), ext: 1 })
  for (let i = 0; i <= NF; i++) B.push({ s: i / NF, p: S(i / NF, 1), y: eB(i), eave: 1 })
  Sp.push({ s: 0, p: S(0, 0.5), y: yS0, end: 1 })
  for (let j = 0; j < NF; j++) Sp.push({ s: (j + 0.5) / NF, p: S((j + 0.5) / NF, 0.5), y: ySp(j) })
  Sp.push({ s: 1, p: S(1, 0.5), y: yS1, end: 1 })
  // inset the boundary nodes by INSET (spine ends are boundary nodes too)
  const loop = [Sp[0], ...A, Sp[Sp.length - 1], ...[...B].reverse()]
  const ins = inset(loop.map((n) => n.p), INSET)
  loop.forEach((n, i) => { n.p = ins[i] })
  return { A, B, Sp, loop }
}
// merge-triangulate the strip between an eave polyline E and the spine Sp: returns [{pts:[3 nodes], apex}]
function zipper(E, Sp) {
  const out = []; let i = 0, j = 0
  while (i < E.length - 1 || j < Sp.length - 1) {
    const ne = i < E.length - 1 ? E[i + 1].s : 9, ns = j < Sp.length - 1 ? Sp[j + 1].s : 9
    if (ne <= ns) { out.push({ t: [E[i], E[i + 1], Sp[j]], apex: Sp[j] }); i++ } else { out.push({ t: [E[i], Sp[j + 1], Sp[j]], apex: E[i] }); j++ }
  }
  return out
}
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
    const rows = [za, zm, zb].map((z) => scanX(ring, z)); if (rows.some((xs) => xs.length < 2)) continue
    const xa = Math.max(...rows.map((xs) => xs[0])) + inset, xb = Math.min(...rows.map((xs) => xs[xs.length - 1])) - inset; if (xb - xa < 6) continue
    const sh = i % 2 ? 0.2 : 0.8
    flat(b, [[xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb]], kind, sh)
  }
}

export default function build(b, opts = {}) {
  if (opts.at) b = placed(b, opts.at[0], opts.at[1], opts.yaw || 0)
  const skip = opts.skip || []
  const sh = (k, sd) => ({ tri: (a, c, d, kd) => b.tri(a, c, d, kd, sd), quad: (a, c, d, e, kd) => b.quad(a, c, d, e, kd, sd) })

  // ---------------------------------------------------------------- great hall: ONE folded bowtie roof (triangular facets, solar rows, glazed creases) over a glass wall
  if (!skip.includes('hall')) {
    const { A, B, Sp, loop } = roofNodes()
    const tris = [...zipper(A, Sp), ...zipper(B, Sp)]
    const flatT = tris.map((f) => f.t.map((n) => [n.p[0], n.y, n.p[1]]))
    // roof height at plan point (for wall tops and skylight ribbons)
    const hAt = (x, z) => {
      for (const [a, c, d] of flatT) {
        const den = (c[2] - d[2]) * (a[0] - d[0]) + (d[0] - c[0]) * (a[2] - d[2]); if (Math.abs(den) < 1e-9) continue
        const u = ((c[2] - d[2]) * (x - d[0]) + (d[0] - c[0]) * (z - d[2])) / den, v = ((d[2] - a[2]) * (x - d[0]) + (a[0] - d[0]) * (z - d[2])) / den
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return u * a[1] + v * c[1] + (1 - u - v) * d[1]
      }
      return null
    }
    const NR = 4 // solar rows per facet
    tris.forEach((f, k) => {
      const ap = f.apex, o = f.t.filter((n) => n !== ap), P = (n) => [n.p[0], n.y, n.p[1]]
      const a = P(ap), c = P(o[0]), d = P(o[1]), at = (r, u) => [a[0] + (c[0] - a[0]) * r + (d[0] - c[0]) * r * u, a[1] + (c[1] - a[1]) * r + (d[1] - c[1]) * r * u, a[2] + (c[2] - a[2]) * r + (d[2] - c[2]) * r * u]
      for (let r = 0; r < NR; r++) {
        const r0 = r / NR, r1 = (r + 1) / NR, shd = ((r + k) % 2 ? 0.22 : 0.78) + (k % 3) * 0.03
        if (r === 0) face(sh(b, shd), [a, at(r1, 0), at(r1, 1)], 13, UP)
        else face(sh(b, shd), [at(r0, 0), at(r1, 0), at(r1, 1), at(r0, 1)], 13, UP)
      }
    })
    // glazed strips: along the spine and along the creases from eave peaks to the spine (clerestory lights between the folds)
    const ribbon = (p, q, w) => {
      const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2, M = Math.max(2, Math.round(l / 12))
      for (let m = 0; m < M; m++) {
        const u0 = m / M, u1 = (m + 1) / M, pt = (u, sg) => { const x = p[0] + dx * u + nx * sg, z = p[1] + dz * u + nz * sg; return [x, (hAt(x, z) ?? NaN) + 0.25, z] }
        const q = [pt(u0, -1), pt(u1, -1), pt(u1, 1), pt(u0, 1)]
        if (q.every((v) => v[1] === v[1])) face(sh(b, 0.85), q, 6, UP)
      }
    }
    for (let j = 1; j < Sp.length - 2; j++) ribbon(Sp[j].p, Sp[j + 1].p, 2.4)
    for (const E of [A, B]) for (const f of zipper(E, Sp)) if (f.apex.eave) { const e = f.apex; for (const n of f.t) if (n !== e && !n.end) ribbon(e.p, n.p, 1.6) }

    // glass wall: inset OVER from the roof edge, topped by the roof surface; white fascia on the roof edge; mullions and eave columns
    const wallLoop = inset(loop.map((n) => n.p), OVER)
    const sg = ringArea(wallLoop) > 0 ? 1 : -1
    for (let i = 0; i < wallLoop.length; i++) {
      const a = wallLoop[i], c = wallLoop[(i + 1) % wallLoop.length], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz)
      if (len < 0.5) continue
      const out = [dz * sg, 0, -dx * sg], on = [out[0] / len * 0.12, 0, out[2] / len * 0.12]
      const M = Math.max(1, Math.round(len / 9))
      const top = (u) => (hAt(a[0] + dx * u, a[1] + dz * u) ?? 18) - 0.4
      const SUB = 6
      for (let m = 0; m < M * SUB; m++) {
        const u0 = m / (M * SUB), u1 = (m + 1) / (M * SUB), p = (u, y) => [a[0] + dx * u, y, a[1] + dz * u]
        face(sh(b, m % (2 * SUB) < SUB ? 0.4 : 0.6), [p(u0, 0), p(u1, 0), p(u1, top(u1)), p(u0, top(u0))], 6, out)
      }
      for (let m = 0; m <= M; m++) { // mullions: thin proud strips
        const u = m / M, w = 0.35 / len, ua = Math.max(0, u - w), ub = Math.min(1, u + w), p = (uu, y) => [a[0] + dx * uu + on[0], y, a[1] + dz * uu + on[2]]
        face(b, [p(ua, 0), p(ub, 0), p(ub, top(ub)), p(ua, top(ua))], 10, out)
      }
    }
    // fascia + eave columns
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], c = loop[(i + 1) % loop.length], dx = c.p[0] - a.p[0], dz = c.p[1] - a.p[1], out = [dz * sg, 0, -dx * sg]
      face(b, [[a.p[0], a.y - 1.1, a.p[1]], [c.p[0], c.y - 1.1, c.p[1]], [c.p[0], c.y, c.p[1]], [a.p[0], a.y, a.p[1]]], 10, out)
      const wa = wallLoop[i], wc = wallLoop[(i + 1) % wallLoop.length], ya = (hAt(wa[0], wa[1]) ?? a.y) - 0.4, yc = (hAt(wc[0], wc[1]) ?? c.y) - 0.4
      face(b, [[a.p[0], a.y - 1.1, a.p[1]], [c.p[0], c.y - 1.1, c.p[1]], [wc[0], yc, wc[1]], [wa[0], ya, wa[1]]], 10, DOWN) // soffit under the overhang
      if (a.eave && c.eave) { const x = (a.p[0] + c.p[0]) / 2, z = (a.p[1] + c.p[1]) / 2, y = (a.y + c.y) / 2 - 1.1; box(b, x - 0.4, 0, z - 0.4, x + 0.4, y, z + 0.4, 10) }
      if (a.eave) box(b, a.p[0] - 0.45, 0, a.p[1] - 0.45, a.p[0] + 0.45, a.y - 1.1, a.p[1] + 0.45, 10)
    }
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
      if (len > 8) { // pilotis, pulled 0.8 m inwards (miter at the vertex so concave corners stay inside the ring)
        const q = r[(i + r.length - 1) % r.length], l0 = Math.hypot(a[0] - q[0], a[1] - q[1]) || 1, n0 = [-(a[1] - q[1]) / l0, (a[0] - q[0]) / l0], n1 = [-dz / len, dx / len]
        const nn = Math.max(1, Math.round(len / 15)); for (let k = 0; k < nn; k++) {
          const px = a[0] + dx * k / nn, pz = a[1] + dz * k / nn
          const m = k ? n1 : [(n0[0] + n1[0]) / (1 + n0[0] * n1[0] + n0[1] * n1[1]), (n0[1] + n1[1]) / (1 + n0[0] * n1[0] + n0[1] * n1[1])]
          const x = px + m[0] * 0.9, z = pz + m[1] * 0.9; box(b, x - 0.6, 0, z - 0.6, x + 0.6, PIL, z + 0.6, 1)
        }
      }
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

// OSM ring replaced by this module ([vertex count, centroid] in scene metres: vertex mean of the 19 distinct vertices: main.js drops the closing duplicate before matching)
export const REPLACES = [[19, [-760, 1.1]]]
export const SOURCES = [{ file: 'jfk_airport.json', index: 14252, k: 'terminal', n: 'New Terminal 1', vertices: 20 }]
export const PRISMS = () => [[OSM.slice(0, 19).map(([x, z]) => [x, z]), 21]]

// JFK Terminal 6 (new, Corgan / JFK Millennium Partners, first phase opened Dec 2026). See t6.spec.md: no photos of the new building exist on
// Commons, so this is a PROVISIONAL massing model driven by the OSM ring (way 14306 in jfk_airport.json) and the owner's description
// (pale folded "floating" roof over a glazed headhouse and concourse).
// Origin = ground level at ORIGIN = [-150, -760] (ring centroid). World axes: +x east, +z south, +y up.
// Plan frame used inside the module: u runs along the concourse axis (NW -> SE, 38.75 deg south of east), v is perpendicular
// (v > 0 = landside / south-west, v < 0 = airside / north-east). Plan points below are [u, v] metres from the ring's NW corner P0.
import { face, earClip, ringOut, UP, DOWN } from './kit.js'

export const ORIGIN = [-150, -760]
const P0 = [-284.3, -782.5]
const U = [0.7798667, 0.6259456], V = [-0.6259456, 0.7798667] // proper rotation: (u,v) -> (x,z)
const toScene = ([u, v]) => [P0[0] + u * U[0] + v * V[0], P0[1] + u * U[1] + v * V[1]]
const pt = (u, v, y) => { const [x, z] = toScene([u, v]); return [x - ORIGIN[0], y, z - ORIGIN[1]] }
const dirW = (du, dv) => [du * U[0] + dv * V[0], 0, du * U[1] + dv * V[1]] // plan vector -> world vector

// Main body outline [u,v]: the OSM ring without the NE gate pier (drawn separately) and without the thin NW tab / SE kerb tab / the small notch at the NW end.
const MAIN = [[0, 0], [239, 1], [246, -37], [230, -82], [225, -121], [194, -123], [181, -128], [150, -128], [139, -129], [138, -115], [9, -54], [-35, -69], [-66, -52], [-44, -6]]
const PIER = [150, 182, -177, -128] // u0,u1,v0(far),v1(root)

// ---- vertical design (metres; estimates, see spec)
const PERIOD = 24, FOLD = 2.6, THICK = 1.0, INSET = 2.0
const baseH = (u) => 16 + 6 * Math.min(1, Math.max(0, (u - 156) / 48)) // concourse crown 16 m, headhouse crown 22 m (ring says h=20)
const wave = (u) => { const m = ((u % PERIOD) + PERIOD) % PERIOD; return 1 - Math.abs(m / (PERIOD / 2) - 1) } // 0 at valleys (u = 24k), 1 at crests
const roofTop = (u) => baseH(u) + FOLD * wave(u)
const roofUnder = (u) => roofTop(u) - THICK

// ---- 2D helpers in (u,v)
function clipU(poly, u0, u1) { // Sutherland-Hodgman against u0 <= u <= u1
  const cut = (pl, keep, bound) => {
    const out = []
    for (let i = 0; i < pl.length; i++) {
      const a = pl[i], c = pl[(i + 1) % pl.length], ia = keep(a), ic = keep(c)
      const X = () => { const t = (bound - a[0]) / (c[0] - a[0]); return [bound, a[1] + (c[1] - a[1]) * t] }
      if (ia) out.push(a)
      if (ia !== ic) out.push(X())
    }
    return out
  }
  return cut(cut(poly, (p) => p[0] >= u0, u0), (p) => p[0] <= u1, u1)
}
const insetRing = (r, d) => { // ring in CCW orientation (kit convention); returns the ring pulled in by d (mitred)
  const n = r.length, nrm = (a, c) => { const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); return [dz / L, -dx / L] } // outward
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n], c = r[(i + 1) % n], n1 = nrm(a, p), n2 = nrm(p, c), k = d / (1 + n1[0] * n2[0] + n1[1] * n2[1])
    return [p[0] - (n1[0] + n2[0]) * k, p[1] - (n1[1] + n2[1]) * k]
  })
}
const tidy = (pl) => { // drop duplicate and collinear vertices (they stall ear clipping); the roof height is linear in u so nothing is lost
  let r = pl.filter((p, i) => Math.hypot(p[0] - pl[(i + 1) % pl.length][0], p[1] - pl[(i + 1) % pl.length][1]) > 0.05)
  for (let again = true; again;) {
    again = false
    for (let i = 0; i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], p = r[i], c = r[(i + 1) % r.length]
      if (Math.abs((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) < 0.02 * Math.hypot(c[0] - a[0], c[1] - a[1])) { r.splice(i, 1); again = true; break }
    }
  }
  return r
}
const vRange = (poly, u) => { // min / max v of the polygon at plan station u
  const vs = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], c = poly[(i + 1) % poly.length]
    if ((a[0] <= u) !== (c[0] <= u)) vs.push(a[1] + ((u - a[0]) / (c[0] - a[0])) * (c[1] - a[1]))
  }
  return [Math.min(...vs), Math.max(...vs)]
}

export default function build(b, opts = {}) {
  const skip = opts.skip || []
  const main = ringOut(MAIN) // CCW in the kit's convention
  const glassRing = insetRing(main, INSET)
  const knots = []
  for (let u = -72; u <= 252; u += PERIOD / 2) knots.push(u)

  // ---------------------------------------------------------------- folded roof: one slab per half period (a plane sloping along u)
  if (!skip.includes('roof')) {
    let s = 0
    for (let k = 0; k < knots.length - 1; k++) {
      const u0 = knots[k], u1 = knots[k + 1]
      if (opts.only && (u1 < opts.only[0] || u0 > opts.only[1])) continue
      const poly = tidy(clipU(main, u0, u1))
      if (poly.length < 3) continue
      const shade = (s++ & 1) ? 0.3 : 0.7
      const tris = earClip(poly)
      for (const [i, j, l] of tris) {
        const P = [i, j, l].map((x) => poly[x])
        face(b, P.map(([u, v]) => pt(u, v, roofTop(u))), 13, UP)
        if (!skip.includes('under')) face(b, P.map(([u, v]) => pt(u, v, roofUnder(u))), 10, DOWN)
      }
      void shade
      if (skip.includes('fascia')) continue
      // fascia on the real outline (skip the cut lines)
      const r = ringOut(poly)
      for (let i = 0; i < r.length; i++) {
        const a = r[i], c = r[(i + 1) % r.length]
        if ((Math.abs(a[0] - u0) < 1e-6 && Math.abs(c[0] - u0) < 1e-6) || (Math.abs(a[0] - u1) < 1e-6 && Math.abs(c[0] - u1) < 1e-6)) continue
        face(b, [pt(a[0], a[1], roofTop(a[0])), pt(c[0], c[1], roofTop(c[0])), pt(c[0], c[1], roofUnder(c[0])), pt(a[0], a[1], roofUnder(a[0]))], 10, dirW(c[1] - a[1], -(c[0] - a[0])))
      }
    }
  }

  // ---------------------------------------------------------------- crest skylights: a low ridge-cap along every crest, edge to edge
  if (!skip.includes('sky')) {
    for (let uc = 12; uc <= 240; uc += PERIOD) {
      const [v0, v1] = vRange(glassRing, uc), y = roofTop(uc)
      const yy = (u) => roofTop(u) + 0.12
      const A0 = pt(uc - 1.6, v0 + 1, yy(uc - 1.6)), A1 = pt(uc - 1.6, v1 - 1, yy(uc - 1.6))
      const C0 = pt(uc, v0 + 1, y + 0.5), C1 = pt(uc, v1 - 1, y + 0.5)
      const B0 = pt(uc + 1.6, v0 + 1, yy(uc + 1.6)), B1 = pt(uc + 1.6, v1 - 1, yy(uc + 1.6))
      face(b, [A0, A1, C1, C0], 6, UP); face(b, [C0, C1, B1, B0], 6, UP)
    }
  }

  // ---------------------------------------------------------------- glazed curtain wall, inset under the floating roof
  const wall = (a, c, h0, h1fn, outDir) => { // a,c are [u,v]; wall from ground to underside, split into bays of <= ~8 m and at roof knots
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]), cuts = new Set([0, 1])
    for (const kn of knots) { const t = (kn - a[0]) / (c[0] - a[0]); if (Math.abs(c[0] - a[0]) > 1e-6 && t > 0.001 && t < 0.999) cuts.add(t) }
    let ts = [...cuts].sort((p, q) => p - q), t2 = [ts[0]]
    for (let i = 1; i < ts.length; i++) { const n = Math.ceil((ts[i] - ts[i - 1]) * L / 8); for (let j = 1; j <= n; j++) t2.push(ts[i - 1] + ((ts[i] - ts[i - 1]) * j) / n) }
    const at = (t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]
    for (let i = 0; i < t2.length - 1; i++) {
      const p = at(t2[i]), q = at(t2[i + 1]), hp = h1fn(p[0]) - 0.2, hq = h1fn(q[0]) - 0.2, sp = 1.4
      face(b, [pt(p[0], p[1], 0), pt(q[0], q[1], 0), pt(q[0], q[1], sp), pt(p[0], p[1], sp)], 1, outDir) // spandrel / plinth
      face(b, [pt(p[0], p[1], sp), pt(q[0], q[1], sp), pt(q[0], q[1], hq), pt(p[0], p[1], hp)], 6, outDir, 0)
      if (i % 2 === 0) { /* glass shade variation is done by alternating the dedicated overlay below */ }
      // mullion at the bay start: thin white strip standing off the glass
      const nl = Math.hypot(outDir[0], outDir[2]), o = [(outDir[0] / nl) * 0.18, 0, (outDir[2] / nl) * 0.18], tw = 0.3
      const dx = (q[0] - p[0]) / Math.hypot(q[0] - p[0], q[1] - p[1]), dz = (q[1] - p[1]) / Math.hypot(q[0] - p[0], q[1] - p[1])
      const m0 = pt(p[0], p[1], sp), m1 = pt(p[0] + dx * tw, p[1] + dz * tw, sp), m2 = pt(p[0] + dx * tw, p[1] + dz * tw, hp), m3 = pt(p[0], p[1], hp)
      face(b, [m0, m1, m2, m3].map((P) => [P[0] + o[0], P[1], P[2] + o[2]]), 10, outDir)
    }
    // transom band at ~mid height (a thin horizontal strip across the whole wall piece)
    const ph = (t) => { const p = at(t); return Math.min(7.5, h1fn(p[0]) * 0.45) }
    const tA = at(0), tB = at(1), nl2 = Math.hypot(outDir[0], outDir[2]), o = [(outDir[0] / nl2) * 0.18, 0, (outDir[2] / nl2) * 0.18]
    face(b, [pt(tA[0], tA[1], ph(0)), pt(tB[0], tB[1], ph(1)), pt(tB[0], tB[1], ph(1) + 0.4), pt(tA[0], tA[1], ph(0) + 0.4)].map((P) => [P[0] + o[0], P[1], P[2] + o[2]]), 10, outDir)
  }
  if (!skip.includes('glass')) {
    const g = glassRing
    for (let i = 0; i < g.length; i++) {
      const a = g[i], c = g[(i + 1) % g.length]
      const dx = c[0] - a[0], dv = c[1] - a[1]
      wall(a, c, 0, roofUnder, dirW(dv, -dx))
    }
  }

  // ---------------------------------------------------------------- gate pier (NE stub): lower gabled roof on a glazed box
  if (!skip.includes('pier')) {
    const [pu0, pu1, pv0, pv1] = PIER, cu = (pu0 + pu1) / 2, hh = 12.5, rise = 1.8, th = 0.8
    const topP = (u) => hh + rise * (1 - Math.abs(u - cu) / ((pu1 - pu0) / 2)), und = (u) => topP(u) - th
    const vEnd = pv0, vRoot = pv1 + 2
    face(b, [pt(pu0, vEnd, topP(pu0)), pt(pu0, vRoot, topP(pu0)), pt(cu, vRoot, topP(cu)), pt(cu, vEnd, topP(cu))], 13, UP)
    face(b, [pt(cu, vEnd, topP(cu)), pt(cu, vRoot, topP(cu)), pt(pu1, vRoot, topP(pu1)), pt(pu1, vEnd, topP(pu1))], 13, UP)
    face(b, [pt(pu0, vEnd, und(pu0)), pt(pu0, vRoot, und(pu0)), pt(cu, vRoot, und(cu)), pt(cu, vEnd, und(cu))], 10, DOWN)
    face(b, [pt(cu, vEnd, und(cu)), pt(cu, vRoot, und(cu)), pt(pu1, vRoot, und(pu1)), pt(pu1, vEnd, und(pu1))], 10, DOWN)
    for (const [pa, pb, hd] of [[[pu0, vEnd], [pu1, vEnd], [0, -1]]]) { // end gable fascia
      face(b, [pt(pa[0], pa[1], topP(pa[0])), pt(cu, pa[1], topP(cu)), pt(cu, pa[1], und(cu)), pt(pa[0], pa[1], und(pa[0]))], 10, dirW(0, -1))
      face(b, [pt(cu, pa[1], topP(cu)), pt(pb[0], pb[1], topP(pb[0])), pt(pb[0], pb[1], und(pb[0])), pt(cu, pa[1], und(cu))], 10, dirW(0, -1))
      void hd
    }
    for (const u of [pu0, pu1]) { // long edges
      const n = u === pu0 ? -1 : 1
      face(b, [pt(u, vEnd, topP(u)), pt(u, vRoot, topP(u)), pt(u, vRoot, und(u)), pt(u, vEnd, und(u))], 10, dirW(n, 0))
    }
    // glass walls, inset 1.6 m
    const w0 = pu0 + 1.6, w1 = pu1 - 1.6, ve = vEnd + 1.6, sp = 1.3
    const hT = (u) => und(u) + 0.2
    face(b, [pt(w0, ve, 0), pt(w1, ve, 0), pt(w1, ve, sp), pt(w0, ve, sp)], 1, dirW(0, -1))
    face(b, [pt(w0, ve, sp), pt(w1, ve, sp), pt(w1, ve, hT(w1)), pt(w0, ve, hT(w0))], 6, dirW(0, -1))
    face(b, [pt(w0, ve, hT(w0)), pt(w1, ve, hT(w1)), pt(cu, ve, und(cu) + 0.1)], 6, dirW(0, -1)) // gable triangle
    for (const [u, n] of [[w0, -1], [w1, 1]]) {
      face(b, [pt(u, ve, 0), pt(u, vRoot, 0), pt(u, vRoot, sp), pt(u, ve, sp)], 1, dirW(n, 0))
      face(b, [pt(u, ve, sp), pt(u, vRoot, sp), pt(u, vRoot, hT(u)), pt(u, ve, hT(u))], 6, dirW(n, 0))
      for (let v = ve + 8; v < vRoot - 1; v += 8) face(b, [pt(u, v, sp), pt(u, v + 0.3, sp), pt(u, v + 0.3, hT(u)), pt(u, v, hT(u))].map((P) => [P[0] + n * 0.0, P[1], P[2]]), 10, dirW(n, 0))
    }
    // end-wall mullions
    for (let u = w0 + 8; u < w1 - 1; u += 8) face(b, [pt(u, ve, sp), pt(u + 0.3, ve, sp), pt(u + 0.3, ve, hT(u)), pt(u, ve, hT(u))], 10, dirW(0, -1))
  }

  // ---------------------------------------------------------------- rooftop plant on the concourse crests (kind 12)
  if (!skip.includes('plant')) {
    const box = (u0, u1, v0, v1, y0, y1) => {
      const c = [(u0 + u1) / 2, (v0 + v1) / 2], Q = (u, v, y) => pt(u, v, y)
      face(b, [Q(u0, v0, y1), Q(u1, v0, y1), Q(u1, v1, y1), Q(u0, v1, y1)], 12, UP)
      face(b, [Q(u0, v0, y0), Q(u1, v0, y0), Q(u1, v0, y1), Q(u0, v0, y1)], 12, dirW(0, -1))
      face(b, [Q(u0, v1, y0), Q(u1, v1, y0), Q(u1, v1, y1), Q(u0, v1, y1)], 12, dirW(0, 1))
      face(b, [Q(u0, v0, y0), Q(u0, v1, y0), Q(u0, v1, y1), Q(u0, v0, y1)], 12, dirW(-1, 0))
      face(b, [Q(u1, v0, y0), Q(u1, v1, y0), Q(u1, v1, y1), Q(u1, v0, y1)], 12, dirW(1, 0))
      void c
    }
    for (const [uc, vc, w, d, h] of [[60, -22, 14, 9, 2.6], [108, -45, 12, 8, 2.4], [132, -30, 10, 7, 2.2], [216, -40, 12, 9, 2.6], [168, -90, 8, 6, 2.0]]) {
      const y = roofTop(uc - w / 2) // sits on the lower side of its fold
      box(uc - w / 2, uc + w / 2, vc - d / 2, vc + d / 2, Math.min(roofTop(uc - w / 2), roofTop(uc + w / 2)) - 0.6, Math.max(roofTop(uc - w / 2), roofTop(uc + w / 2)) + h)
      void y
    }
  }
}

// ---- For the scene (demo/main.js)
export const REPLACES = [[37, [-150, -760]]] // jfk_airport.json 14306 'Terminal 6' (the ring is closed: first vertex repeated)
export const SOURCES = [{ file: 'jfk_airport.json', index: 14306, k: 'terminal', n: 'Terminal 6', vertices: 37 }]
export const PRISMS = () => {
  const sc = (poly) => poly.map((p) => toScene(p))
  const body = ringOut(clipU(MAIN, -100, 196)), head = ringOut(clipU(MAIN, 196, 300))
  const [pu0, pu1, pv0, pv1] = PIER
  return [[sc(body), 18], [sc(head), 24], [sc([[pu0, pv0], [pu1, pv0], [pu1, pv1], [pu0, pv1]]), 14]]
}

// Shared helpers for procedural landmarks (demo/landmarks/*.js). Pure maths, no THREE, no DOM.
// Contract: a landmark draws only through b.tri(p0,p1,p2,kind) / b.quad(p0,p1,p2,p3,kind); p = [x,y,z] metres, +Y up;
// front face = counter-clockwise seen from outside. Most helpers here take a *direction hint* and wind the face so its
// normal points that way, so winding is right by construction (and the viewer's magenta check stays clean).

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/** Wraps a builder so every point is shifted by (dx, dy, dz) and optionally rotated about +Y by `yaw` radians first
 *  (rotation is applied before the shift). Use it to drop an origin-centred landmark into the scene. */
export function placed(b, dx = 0, dz = 0, yaw = 0, dy = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const P = ([x, y, z]) => [x * c + z * s + dx, y + dy, -x * s + z * c + dz]
  return { tri: (a, b2, c2, k) => b.tri(P(a), P(b2), P(c2), k), quad: (a, b2, c2, d, k) => b.quad(P(a), P(b2), P(c2), P(d), k) }
}

/** Draw a planar-ish polygon face (3 or 4 points), wound so the normal points along `dir` ([x,y,z] or fn(centroid)->[x,y,z]). */
export function face(b, pts, kind, dir) {
  const n = pts.length === 3 ? cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])) : cross(sub(pts[2], pts[0]), sub(pts[3], pts[1]))
  let d = dir
  if (typeof dir === 'function') { const c = pts.reduce((s, p) => add(s, p), [0, 0, 0]); d = dir(mul(c, 1 / pts.length)) }
  const p = dot(n, d) >= 0 ? pts : [...pts].reverse()
  pts.length === 3 ? b.tri(p[0], p[1], p[2], kind) : b.quad(p[0], p[1], p[2], p[3], kind)
}
export const UP = [0, 1, 0], DOWN = [0, -1, 0]
export const away = (c0) => (c) => sub(c, c0) // direction hint: away from the point c0

/** Surface patch f(u,v)->[x,y,z] sampled nu x nv; every quad is wound towards `dir` (vector or fn(centroid)). */
export function loft(b, f, nu, nv, kind, dir = UP) {
  const P = []
  for (let i = 0; i <= nu; i++) { P[i] = []; for (let j = 0; j <= nv; j++) P[i][j] = f(i / nu, j / nv) }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) face(b, [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]], kind, dir)
}

/** Quad strip between two polylines A and B of equal length (same direction), wound towards `dir`. */
export function strip(b, A, B, kind, dir) {
  for (let i = 0; i < A.length - 1; i++) face(b, [A[i], A[i + 1], B[i + 1], B[i]], kind, dir)
}

/** Axis-aligned box [x0,x1]x[y0,y1]x[z0,z1]; `skipBottom` drops the underside. 5 or 6 quads. */
export function box(b, x0, y0, z0, x1, y1, z1, kind, skipBottom = true) {
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]
  const v = (x, y, z) => [x, y, z]
  const f = (pts) => face(b, pts, kind, away(c))
  f([v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1)])
  f([v(x0, y0, z0), v(x1, y0, z0), v(x1, y1, z0), v(x0, y1, z0)]); f([v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)])
  f([v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0)]); f([v(x1, y0, z0), v(x1, y0, z1), v(x1, y1, z1), v(x1, y1, z0)])
  if (!skipBottom) f([v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)])
}

/** Tapered 4-sided prism between two rectangular sections (centres c0,c1; half widths hx,hz along world x/z); open ends. */
export function frustum(b, c0, hx0, hz0, c1, hx1, hz1, kind) {
  const S = (c, hx, hz) => [[c[0] - hx, c[1], c[2] - hz], [c[0] + hx, c[1], c[2] - hz], [c[0] + hx, c[1], c[2] + hz], [c[0] - hx, c[1], c[2] + hz]]
  const A = S(c0, hx0, hz0), B = S(c1, hx1, hz1), mid = lerp3(c0, c1, 0.5)
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(b, [A[i], A[j], B[j], B[i]], kind, (c) => [c[0] - mid[0], 0, c[2] - mid[2]]) }
}

// ---------------------------------------------------------------- 2D footprint rings: [x, z] points
export const ringArea = (r) => r.reduce((s, [x, z], i) => { const [x2, z2] = r[(i + 1) % r.length]; return s + x * z2 - x2 * z }, 0) / 2
/** CCW-from-above (area > 0 with the formula above), duplicates dropped. For consecutive a->b the outward normal is (bz-az... see wallOut). */
export function ringOut(r) {
  r = r.filter((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05 })
  return ringArea(r) < 0 ? [...r].reverse() : r
}
/** Intersections of the horizontal line z = z0 with ring r: sorted x values. */
export function scanX(r, z0) {
  const xs = []
  for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length]
    if ((a[1] <= z0) !== (c[1] <= z0)) xs.push(a[0] + ((z0 - a[1]) / (c[1] - a[1])) * (c[0] - a[0]))
  }
  return xs.sort((p, q) => p - q)
}

/** Ear-clipping triangulation of a simple polygon ring (any winding); returns index triples. */
export function earClip(r) {
  const idx = r.map((_, i) => i); if (ringArea(r) < 0) idx.reverse()
  const out = [], cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const inTri = (p, a, b, c) => cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0
  let guard = 0
  while (idx.length > 3 && guard++ < 5000) {
    let clipped = false
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length]
      const a = r[i0], c = r[i1], d = r[i2]
      if (cr(a, c, d) <= 1e-9) continue
      if (idx.some((j) => j !== i0 && j !== i1 && j !== i2 && inTri(r[j], a, c, d))) continue
      out.push([i0, i1, i2]); idx.splice(k, 1); clipped = true; break
    }
    if (!clipped) break
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]])
  return out
}
/** Flat cap of a ring at height y, facing up (or down). */
export function cap(b, ring, y, kind, up = true) {
  for (const [i, j, k] of earClip(ring)) face(b, [[ring[i][0], y, ring[i][1]], [ring[j][0], y, ring[j][1]], [ring[k][0], y, ring[k][1]]], kind, up ? UP : DOWN)
}
/** Walls of a ring between heights y0..y1 (outward-facing), optional roof cap. */
export function extrudeRing(b, ring, y0, y1, wallKind, roofKind = null) {
  const r = ringOut(ring)
  for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length]
    face(b, [[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]], wallKind, [c[1] - a[1], 0, -(c[0] - a[0])])
  }
  if (roofKind != null) cap(b, r, y1, roofKind, true)
}

/** Tube of elliptical section (half widths rw, rh) along a straight axis p0->p1 (3D), `sides` around, open ends closed with fans. */
export function tube(b, p0, p1, rw, rh, sides, kind) {
  const ax = sub(p1, p0), L = Math.hypot(...ax), d = mul(ax, 1 / L)
  let side = cross(d, [0, 1, 0]); const sl = Math.hypot(...side); side = mul(side, 1 / sl)
  const up = cross(side, d)
  const ring = (c) => Array.from({ length: sides }, (_, i) => { const t = (i / sides) * Math.PI * 2; return add(c, add(mul(side, Math.cos(t) * rw), mul(up, Math.sin(t) * rh))) })
  const A = ring(p0), B = ring(p1), mid = lerp3(p0, p1, 0.5)
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; face(b, [A[i], A[j], B[j], B[i]], kind, (c) => { const v = sub(c, mid); return sub(v, mul(d, dot(v, d))) }) }
  for (let i = 1; i < sides - 1; i++) { face(b, [A[0], A[i], A[i + 1]], kind, mul(d, -1)); face(b, [B[0], B[i], B[i + 1]], kind, d) }
}

/** Deterministic PRNG (mulberry32) for any scatter; never use Math.random in landmarks. */
export function prng(seed) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

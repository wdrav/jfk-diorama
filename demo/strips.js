// Flat strips, discs and painted lines along polylines: what roads.js and markings.js draw with.
// Everything draws into Builders (main.js) through b.quad(a, b, c, d, kind, shade) and b.pwv: the painted width in
// metres of whatever is drawn next (0 = pavement). The shader fades thin paint out by distance from pwv, so it neither
// shimmers nor costs anything when zoomed out. Points are [x, z] metres (x east, z south). "right" = right of travel.
const hyp = Math.hypot
export const WHITE = 10, YELLOW = 7 // palette kinds
export const LAMP = { street: [1, 0.74, 0.42], flood: [0.92, 0.96, 1], blue: [0.22, 0.42, 1], green: [0.2, 1, 0.45], red: [1, 0.16, 0.1], white: [1, 0.95, 0.82], amber: [1, 0.66, 0.2] } // lamp colours at night (nightlights.js)

// ---------------------------------------------------------------- polylines
export function clean(pts, min = 0.05) {
  const o = [pts[0]]
  for (let i = 1; i < pts.length; i++) if (hyp(pts[i][0] - o.at(-1)[0], pts[i][1] - o.at(-1)[1]) > min) o.push(pts[i])
  return o
}
export function cumLen(pts) {
  const c = [0]
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  return c
}
// The line pushed sideways by o (a number, or one per vertex; o > 0: right of travel), mitred at the bends (clamped, so sharp bends don't spike).
export function offsetLine(pts, o) {
  const n = pts.length, out = []
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = hyp(dx, dz) || 1; return [-dz / l, dx / l] }
  for (let i = 0; i < n; i++) {
    const n1 = i > 0 ? nrm(pts[i - 1], pts[i]) : nrm(pts[0], pts[1]), n2 = i < n - 1 ? nrm(pts[i], pts[i + 1]) : n1
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1]; const ml = hyp(mx, mz) || 1; mx /= ml; mz /= ml
    const k = Math.min(2.5, 1 / Math.max(0.2, mx * n1[0] + mz * n1[1]))
    const oi = typeof o === 'number' ? o : o[i]
    out.push([pts[i][0] + mx * oi * k, pts[i][1] + mz * oi * k])
  }
  return out
}
// A strip of width w along pts (mitred bends, squared ends), with optional per-vertex height array hy and offset dy.
// w may be an array (one width per vertex) for tapering strips.
export function strip(b, pts, w, kind, shade, pw = typeof w === 'number' ? w : 0, hy = null, dy = 0) {
  if (pts.length < 2) return
  const l = offsetLine(pts, sc(w, -0.5)), r = offsetLine(pts, sc(w, 0.5)), old = b.pwv
  b.pwv = pw
  for (let i = 0; i < pts.length - 1; i++) {
    const y0 = (hy ? hy[i] : 0) + dy, y1 = (hy ? hy[i + 1] : 0) + dy
    b.quad([l[i][0], y0, l[i][1]], [l[i + 1][0], y1, l[i + 1][1]], [r[i + 1][0], y1, r[i + 1][1]], [r[i][0], y0, r[i][1]], kind, shade)
  }
  b.pwv = old
}
export const sc = (o, k) => (typeof o === 'number' ? o * k : o.map((v) => v * k))
const P = (q) => [q[0], 0, q[1]]
export function disc(b, c, r, kind, shade, n = 12, y = 0) {
  const old = b.pwv; b.pwv = 0
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2
    b.tri([c[0], y, c[1]], [c[0] + Math.cos(a0) * r, y, c[1] + Math.sin(a0) * r], [c[0] + Math.cos(a1) * r, y, c[1] + Math.sin(a1) * r], kind, shade)
  }
  b.pwv = old
}
// The part of line O (same vertex count as the centreline whose cumulative lengths are cl) between arclengths a and c.
export function slice(O, cl, a, c, hy = null) {
  const out = [], outY = hy ? [] : null
  for (let i = 0; i < O.length - 1; i++) {
    const lo = Math.max(a, cl[i]), hi = Math.min(c, cl[i + 1]), d = cl[i + 1] - cl[i]
    if (hi <= lo || d <= 0) continue
    const at = (s) => { const t = (s - cl[i]) / d; return [O[i][0] + (O[i + 1][0] - O[i][0]) * t, O[i][1] + (O[i + 1][1] - O[i][1]) * t] }
    const atY = (s) => { const t = (s - cl[i]) / d; return hy[i] + (hy[i + 1] - hy[i]) * t }
    if (!out.length) { out.push(at(lo)); if (outY) outY.push(atY(lo)) }
    out.push(at(hi)); if (outY) outY.push(atY(hi))
  }
  return outY ? { pts: out, hy: outY } : out
}
export function pointAt(p, cl, s) {
  for (let i = 0; i < p.length - 1; i++) if (s <= cl[i + 1] || i === p.length - 2) { const t = Math.min(1, Math.max(0, (s - cl[i]) / ((cl[i + 1] - cl[i]) || 1))); return [p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t] }
}
// [0, len] minus the gaps -> visible ranges
export function visible(len, gaps) {
  const g = gaps.filter(([a, c]) => c > 0 && a < len).sort((p, q) => p[0] - q[0]), out = []
  let s = 0
  for (const [a, c] of g) { if (a > s) out.push([s, a]); s = Math.max(s, c) }
  if (s < len) out.push([s, len])
  return out.filter(([a, c]) => c - a > 0.8)
}
// Paint along line O (offset of a centreline with cumulative lengths cl) over the given ranges: solid, or dashes
// (dash metres on, period metres, from the start of the way, so neighbouring lanes' dashes line up).
export function paint(b, O, cl, ranges, w, kind, dash = 0, period = 12, hy = null, dy = 0) {
  for (const [a, c] of ranges) {
    if (!dash) {
      const s = slice(O, cl, a, c, hy)
      if (hy) strip(b, s.pts, w, kind, 0.5, w, s.hy, dy)
      else strip(b, s, w, kind, 0.5)
      continue
    }
    for (let s = Math.floor(a / period) * period + (period - dash) / 2; s < c; s += period) {
      const s0 = Math.max(a, s), s1 = Math.min(c, s + dash)
      if (s1 - s0 > 0.9) {
        const sl = slice(O, cl, s0, s1, hy)
        if (hy) strip(b, sl.pts, w, kind, 0.5, w, sl.hy, dy)
        else strip(b, sl, w, kind, 0.5)
      }
    }
  }
}


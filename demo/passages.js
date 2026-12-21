// Where roads and buildings meet. A road (or the AirTrain) that really runs through a building gets a clean opening cut for it;
// a small link building that spans a road is a walkway, and stands above it.
const hyp = Math.hypot
const pip = ([x, z], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const CELL = 24, key = (i, j) => i * 65536 + j

/** The space traffic needs along ways with heights: a grid of boxes. half: half width; below / above: from the way's surface. */
export function clearance(ways, half, below, above) {
  const G = new Map(), all = []
  for (const w of ways) {
    if (w.tunnel) continue
    let s = 0
    for (let i = 0; i < w.line.length - 1; i++) {
      const a = w.line[i], c = w.line[i + 1], l = hyp(c[0] - a[0], c[1] - a[1]), n = w.hyf ? Math.max(1, Math.ceil(l / 12)) : 1; if (l < 0.05) continue
      for (let k = 0; k < n; k++) {
        const p = [a[0] + (c[0] - a[0]) * k / n, a[1] + (c[1] - a[1]) * k / n], y0 = w.hyf ? w.hyf(s + l * k / n) : 0, y1 = w.hyf ? w.hyf(s + l * (k + 1) / n) : 0
        const B = { x: p[0], z: p[1], dx: (c[0] - a[0]) / l, dz: (c[1] - a[1]) / l, l: l / n, h: half(w), y0: Math.min(y0, y1) - below, y1: Math.max(y0, y1) + above, y: Math.max(y0, y1), id: all.length, w }
        all.push(B); const ex = p[0] + B.dx * B.l, ez = p[1] + B.dz * B.l, r = B.h + 1
        for (let gi = Math.floor((Math.min(p[0], ex) - r) / CELL); gi <= Math.floor((Math.max(p[0], ex) + r) / CELL); gi++) for (let gj = Math.floor((Math.min(p[1], ez) - r) / CELL); gj <= Math.floor((Math.max(p[1], ez) + r) / CELL); gj++) { const g = key(gi, gj); (G.get(g) || G.set(g, []).get(g)).push(B) }
      }
      s += l
    }
  }
  return {
    G,
    /** The highest surface at (x, z), pad metres around each way included, or -Infinity. */
    top(x, z, pad = 0) { let y = -Infinity; for (const B of G.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) { const t = (x - B.x) * B.dx + (z - B.z) * B.dz, u = (z - B.z) * B.dx - (x - B.x) * B.dz; if (t > -pad && t < B.l + pad && Math.abs(u) < B.h + pad) y = Math.max(y, B.y) } return y },
  }
}

/** Cuts the clearance boxes out of the triangles builder b holds so far (exact, plane by plane, so openings have straight edges). */
export function cutOpenings(b, spaces) {
  const src = { pos: b.pos, kind: b.kind, shade: b.shade, pw: b.pw }, n = src.kind.length / 3
  let cut = 0
  const out = { pos: [], kind: [], shade: [], pw: [] }
  const emit = (poly, i) => { for (let k = 1; k + 1 < poly.length; k++) { out.pos.push(...poly[0], ...poly[k], ...poly[k + 1]); for (const a of ['kind', 'shade', 'pw']) { const v = src[a][i * 3]; out[a].push(v, v, v) } } }
  const split = (poly, f) => { // f(p) < 0: inside
    const I = [], O = []
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q)
      if (fp <= 0) I.push(p); if (fp >= 0) O.push(p)
      if (fp * fq < 0) { const t = fp / (fp - fq), m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; I.push(m); O.push(m) }
    }
    return [I.length > 2 ? I : null, O.length > 2 ? O : null]
  }
  for (let i = 0; i < n; i++) {
    const o = i * 9, P = src.pos, T = [[P[o], P[o + 1], P[o + 2]], [P[o + 3], P[o + 4], P[o + 5]], [P[o + 6], P[o + 7], P[o + 8]]]
    const x0 = Math.min(T[0][0], T[1][0], T[2][0]), x1 = Math.max(T[0][0], T[1][0], T[2][0]), z0 = Math.min(T[0][2], T[1][2], T[2][2]), z1 = Math.max(T[0][2], T[1][2], T[2][2]), y0 = Math.min(T[0][1], T[1][1], T[2][1]), y1 = Math.max(T[0][1], T[1][1], T[2][1])
    const near = new Set()
    if (hyp(x0, z0) < 4600) for (const { G } of spaces) for (let gi = Math.floor(x0 / CELL); gi <= Math.floor(x1 / CELL); gi++) for (let gj = Math.floor(z0 / CELL); gj <= Math.floor(z1 / CELL); gj++) for (const B of G.get(key(gi, gj)) || []) if (B.y0 < y1 && B.y1 > y0) near.add(B)
    if (!near.size) { for (let k = 0; k < 9; k++) out.pos.push(P[o + k]); for (const a of ['kind', 'shade', 'pw']) out[a].push(src[a][i * 3], src[a][i * 3 + 1], src[a][i * 3 + 2]); continue }
    let parts = [T], hit = false
    for (const B of near) {
      const planes = [(p) => -((p[0] - B.x) * B.dx + (p[2] - B.z) * B.dz) - 0.4, (p) => (p[0] - B.x) * B.dx + (p[2] - B.z) * B.dz - B.l - 0.4, (p) => (p[2] - B.z) * B.dx - (p[0] - B.x) * B.dz - B.h, (p) => -((p[2] - B.z) * B.dx - (p[0] - B.x) * B.dz) - B.h, (p) => p[1] - B.y1, (p) => B.y0 - p[1]]
      const next = []
      for (const poly of parts) {
        let I = poly; const keep = []
        for (const f of planes) { const [a, c] = split(I, f); if (c) keep.push(c); I = a; if (!I) break }
        if (I) { hit = true; next.push(...keep) } else next.push(poly)
      }
      parts = next
    }
    if (hit) cut++
    for (const p of parts) emit(p, i)
  }
  Object.assign(b, out)
  return cut
}

/** For an untagged link building: the height it must stand at to span the roads beneath it (0: it isn't a walkway). */
export function walkwayBase(ring, roads) {
  let len = 0, top = 0
  const x0 = Math.min(...ring.map((p) => p[0])), x1 = Math.max(...ring.map((p) => p[0])), z0 = Math.min(...ring.map((p) => p[1])), z1 = Math.max(...ring.map((p) => p[1]))
  for (const w of roads) {
    if (w.tunnel) continue
    let s = 0
    for (let i = 0; i < w.line.length - 1; i++) {
      const a = w.line[i], c = w.line[i + 1], l = hyp(c[0] - a[0], c[1] - a[1])
      if (Math.max(a[0], c[0]) > x0 && Math.min(a[0], c[0]) < x1 && Math.max(a[1], c[1]) > z0 && Math.min(a[1], c[1]) < z1)
        for (let k = 0; k < l; k += 1.5) if (pip([a[0] + (c[0] - a[0]) * k / l, a[1] + (c[1] - a[1]) * k / l], ring)) { len += 1.5; top = Math.max(top, w.hyf ? w.hyf(s + k) : 0) }
      s += l
    }
  }
  return len > 4 ? top + 5.4 : 0
}

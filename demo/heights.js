// Heights for elevated ways (roads and the AirTrain). Every way is cut into ~6 m steps, shared nodes are one point, and each
// point gets one height, so ways that meet always meet level. A point is as low as it can be while
//   - a deck is DECK high, except where it lands: there it rises from its abutment,
//   - a way that crosses over another clears it, and
//   - nothing is steeper than GRADE.
// So a road stays on the ground until it has to climb, and a fork is on the ground unless both its branches are up.
const hyp = Math.hypot
/** ways: [{ line, nodes, bridge, tunnel, level }]. Sets w.hy (per vertex) and w.hyf (arclength -> height; null when flat). opts.floor(x, z, w): a height the way must have there. */
export function solveHeights(ways, { deck = 6.5, grade = 0.08, clear = 5.6, abut = 1.5, cap = 15, floor = null } = {}) {
  const X = [], Z = [], req = [], adj = [], byNode = new Map(), segs = []
  const point = (p) => { X.push(p[0]); Z.push(p[1]); req.push(0); adj.push([]); return X.length - 1 }
  const link = (a, b, l) => { adj[a].push(b, l); adj[b].push(a, l) }
  for (const w of ways) {
    w.hy = new Float32Array(w.line.length); w.hyf = null; w.ix = []; w.is = []
    if (w.tunnel) continue
    let s = 0
    w.line.forEach((p, i) => {
      let id = byNode.get(w.nodes[i]); if (id === undefined) byNode.set(w.nodes[i], id = point(p))
      if (i) {
        const q = w.line[i - 1], l = hyp(p[0] - q[0], p[1] - q[1]), n = Math.max(1, Math.round(l / 6)); let a = w.ix.at(-1)
        for (let k = 1; k <= n; k++) {
          const c = k === n ? id : point([q[0] + (p[0] - q[0]) * k / n, q[1] + (p[1] - q[1]) * k / n])
          link(a, c, l / n); segs.push({ w, a, c }); w.ix.push(c); w.is.push(s + l * k / n); a = c
        }
        s += l
      } else { w.ix.push(id); w.is.push(0) }
    })
  }
  const n = X.length, up = new Uint8Array(n) // up: how many deck arms meet at the point; other: does a ground way touch it
  const other = new Uint8Array(n)
  for (const s of segs) if (s.w.bridge) { up[s.a]++; up[s.c]++ } else { other[s.a] = other[s.c] = 1 }
  // decks: distance (along decks) from where they land
  const D = new Float32Array(n).fill(1e9), q = []
  for (let i = 0; i < n; i++) if (up[i] === 1 && other[i]) { D[i] = 0; q.push(i) }
  const deckAdj = Array.from({ length: n }, () => [])
  for (const s of segs) if (s.w.bridge) { const l = hyp(X[s.a] - X[s.c], Z[s.a] - Z[s.c]); deckAdj[s.a].push(s.c, l); deckAdj[s.c].push(s.a, l) }
  while (q.length) { const a = q.shift(), l = deckAdj[a]; for (let k = 0; k < l.length; k += 2) if (D[a] + l[k + 1] < D[l[k]] - 1e-6) { D[l[k]] = D[a] + l[k + 1]; q.push(l[k]) } }
  for (let i = 0; i < n; i++) if (up[i]) req[i] = Math.min(deck, abut + grade * D[i])
  if (floor) for (const s of segs) for (const i of [s.a, s.c]) req[i] = Math.max(req[i], floor(X[i], Z[i], s.w))
  // crossings: segments of different levels that intersect
  const CELL = 30, G = new Map(), cross = []
  segs.forEach((s, si) => {
    const ax = X[s.a], az = Z[s.a], cx = X[s.c], cz = Z[s.c], seen = new Set()
    for (let i = Math.floor(Math.min(ax, cx) / CELL); i <= Math.floor(Math.max(ax, cx) / CELL); i++) for (let j = Math.floor(Math.min(az, cz) / CELL); j <= Math.floor(Math.max(az, cz) / CELL); j++) {
      const k = i * 65536 + j, g = G.get(k); if (!g) { G.set(k, [si]); continue }
      for (const oi of g) {
        const o = segs[oi]; if (seen.has(oi) || o.w === s.w || o.w.level === s.w.level) continue; seen.add(oi)
        if (o.a === s.a || o.a === s.c || o.c === s.a || o.c === s.c) continue
        const bx = X[o.a], bz = Z[o.a], dx = X[o.c] - bx, dz = Z[o.c] - bz, ex = cx - ax, ez = cz - az, den = ex * dz - ez * dx; if (Math.abs(den) < 1e-9) continue
        const t = ((bx - ax) * dz - (bz - az) * dx) / den, u = ((bx - ax) * ez - (bz - az) * ex) / den
        if (t < 0 || t > 1 || u < 0 || u > 1) continue
        cross.push(s.w.level > o.w.level ? [s, o] : [o, s])
      }
      g.push(si)
    }
  })
  let h
  const cone = () => { // the lowest surface over all requirements that is nowhere steeper than the grade
    h = Float32Array.from(req)
    const B = new Map(), put = (i) => { const k = Math.round(h[i] * 10); let l = B.get(k); if (!l) B.set(k, l = []); l.push(i) }
    for (let i = 0; i < n; i++) if (h[i] > 0) put(i)
    for (let k = cap * 10 + 20; k >= 0; k--) { const l = B.get(k); if (!l) continue; for (let m = 0; m < l.length; m++) { const i = l[m]; for (let e = 0; e < adj[i].length; e += 2) { const v = h[i] - grade * adj[i][e + 1]; if (v > h[adj[i][e]] + 1e-4) { h[adj[i][e]] = v; put(adj[i][e]) } } } }
  }
  cone()
  for (let it = 0; it < 4; it++) { for (const [u, l] of cross) { const v = Math.min(cap, Math.max(h[l.a], h[l.c]) + clear); for (const i of [u.a, u.c]) req[i] = Math.max(req[i], v) } cone() }
  // ease the corners of the profile, never dipping under a requirement
  for (let it = 0; it < 14; it++) {
    const g = Float32Array.from(h)
    for (let i = 0; i < n; i++) { const l = adj[i]; if (!l.length || h[i] === 0 && l.every((v, e) => e % 2 || h[v] === 0)) continue; let s = 0; for (let e = 0; e < l.length; e += 2) s += h[l[e]]; g[i] = Math.max(req[i] - 0.25, h[i] * 0.5 + s / (l.length / 2) * 0.5) }
    h = g
  }
  for (let i = 0; i < n; i++) if (h[i] < 0.15) h[i] = 0
  for (const w of ways) {
    if (w.tunnel) continue
    w.nodes.forEach((id, i) => { w.hy[i] = h[byNode.get(id)] })
    if (!w.ix.some((i) => h[i] > 0)) continue
    const S = w.is, H = w.ix.map((i) => h[i]); let j = 0
    w.hyf = (s) => { if (s < S[j]) j = 0; while (j < S.length - 2 && s > S[j + 1]) j++; const t = Math.max(0, Math.min(1, (s - S[j]) / ((S[j + 1] - S[j]) || 1))); return H[j] + (H[j + 1] - H[j]) * t }
  }
  for (const w of ways) { delete w.ix; delete w.is }
  return { crossings: cross.map(([u, l]) => ({ up: u.w, low: l.w, at: [Math.round(X[u.a]), Math.round(Z[u.a])], gap: h[u.a] - Math.max(h[l.a], h[l.c]) })), maxGrade: segs.reduce((m, s) => Math.max(m, Math.abs(h[s.a] - h[s.c]) / (hyp(X[s.a] - X[s.c], Z[s.a] - Z[s.c]) || 1)), 0) }
}

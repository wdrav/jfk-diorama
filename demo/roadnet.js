// The road network as it is drawn and driven: OSM's ways, tidied. Pure data in, data out (no three.js); markings.js paints the
// result and traffic.js drives on it, so the two always agree.
//   1. prune   roads of the unopened New Terminal One site, parking aisles, and short service stubs that lead nowhere
//   2. stitch  one-way ends that stop a few metres short of the next road's start (gaps in the map)
//   3. merge   ways that OSM splits although nothing about the road changes
//   4. round   every corner becomes a curve, including the corners between two ways
//   5. nudge   a road that scrapes along a building moves a little away from its wall
// Shared nodes keep their id, and line[i] always belongs to nodes[i]. Points added by the rounding get negative ids.
const hyp = Math.hypot
const dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1])
const lineLen = (l) => { let s = 0; for (let i = 1; i < l.length; i++) s += dist(l[i - 1], l[i]); return s }
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const LANE = 3.6
const CENTRAL = 1700          // m from the middle of the airport: where stubs are pruned
const NT1_SITE = [-1110, -120, -690, 290] // x0, z0, x1, z1

// Pavement width from the lane count alone, so a road doesn't jump in width wherever OSM's class or tagging changes.
const widthOf = (r) => {
  const n = Math.max(1, r.nl || 1)
  if (r.hw === 'service' && n === 1) return 4.6
  return n * LANE + (r.hw === 'service' ? 0.8 : 2)
}

function incidence(roads) {
  const m = new Map()
  for (const r of roads) r.nodes.forEach((id, i) => m.set(id, (m.get(id) || 0) + (i === 0 || i === r.nodes.length - 1 ? 1 : 2)))
  return m
}

function prune(roads, onApron) {
  const [x0, z0, x1, z1] = NT1_SITE
  let out = roads.filter((r) => !(r.hw === 'service' && r.line.every(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1)))
  for (let pass = 0; pass < 4; pass++) {
    const inc = incidence(out), next = []
    for (let r of out) {
      if (r.hw !== 'service' || r.bridge || r.tunnel || hyp(...r.line[0]) > CENTRAL) { next.push(r); continue }
      const n = r.nodes.length, dead = [0, n - 1].map((i) => inc.get(r.nodes[i]) === 1 && !onApron(r.line[i]))
      if (!dead[0] && !dead[1]) { next.push(r); continue }
      // cut back from each dead end to the first node another road uses
      let a = 0, b = n - 1
      if (dead[0]) while (a < b && inc.get(r.nodes[a]) < 3) a++
      if (dead[1]) while (b > a && inc.get(r.nodes[b]) < 3) b--
      if (b > a) next.push(a || b < n - 1 ? { ...r, line: r.line.slice(a, b + 1), nodes: r.nodes.slice(a, b + 1) } : r)
    }
    if (next.length === out.length && next.every((r, i) => r === out[i])) break
    out = next
  }
  return out
}

function stitch(roads, inBuilding) {
  const inc = incidence(roads), main = roads.filter((r) => r.oneway && !r.tunnel && hyp(...r.line[0]) < CENTRAL)
  for (const a of main) {
    const id = a.nodes.at(-1); if (inc.get(id) !== 1) continue
    const p = a.line.at(-1); if (inBuilding(p)) continue // a garage entrance: it does end there
    let best = null, bd = 22
    for (const b of main) if (b !== a && inc.get(b.nodes[0]) === 1 && dist(p, b.line[0]) < bd) { best = b; bd = dist(p, b.line[0]) }
    if (best) { a.line.push(best.line[0]); a.nodes.push(best.nodes[0]); inc.set(best.nodes[0], 2); continue }
    // no start nearby: merge into the main road alongside, at the nearest of its nodes that lies ahead
    const q = a.line.at(-2), dir = [(p[0] - q[0]) / dist(p, q), (p[1] - q[1]) / dist(p, q)]
    let hit = null; bd = 75
    for (const b of main) if (b !== a && !b.bridge) b.line.forEach((v, i) => { const d = dist(p, v); if (d > 5 && d < bd && ((v[0] - p[0]) * dir[0] + (v[1] - p[1]) * dir[1]) / d > 0.6) { bd = d; hit = [v, b.nodes[i]] } })
    if (hit) { a.line.push([...hit[0]]); a.nodes.push(hit[1]); inc.set(hit[1], (inc.get(hit[1]) || 0) + 1) }
  }
}

function merge(roads) {
  const same = (a, b) => ['pa', 'hw', 'nl', 'oneway', 'bridge', 'tunnel', 'layer'].every((k) => (a[k] || 0) === (b[k] || 0))
  const inc = incidence(roads), ends = new Map()
  const add = (id, r) => { let l = ends.get(id); if (!l) ends.set(id, l = new Set()); l.add(r) }
  for (const r of roads) { add(r.nodes[0], r); add(r.nodes.at(-1), r) }
  const gone = new Set()
  for (const [id, set] of ends) {
    if (inc.get(id) !== 2 || set.size !== 2) continue
    let [a, b] = set
    if (!same(a, b)) continue
    if (a.nodes.at(-1) !== id) [a, b] = [b, a]
    if (a.nodes.at(-1) !== id || b.nodes[0] !== id) { // two-way roads may be drawn towards or away from each other
      if (a.oneway) continue
      if (a.nodes.at(-1) !== id) { a.line.reverse(); a.nodes.reverse() }
      if (b.nodes[0] !== id) { b.line.reverse(); b.nodes.reverse() }
    }
    if (a.nodes[0] === b.nodes.at(-1)) continue // would close into a ring
    a.line.push(...b.line.slice(1)); a.nodes.push(...b.nodes.slice(1)); gone.add(b)
    const l = ends.get(b.nodes.at(-1)); l.delete(b); l.add(a)
  }
  return roads.filter((r) => !gone.has(r))
}

let synth = -1
const bez = (p, c, q, t) => lerp(lerp(p, c, t), lerp(c, q, t), t)
/** Turns every corner of the ways ({ line, nodes }) into a curve, in place. */
export function round(roads) {
  const inc = incidence(roads), at = new Map()
  for (const r of roads) for (const e of [0, 1]) { const id = r.nodes.at(e ? -1 : 0); (at.get(id) || at.set(id, []).get(id)).push([r, e]) }
  const angle = (a, p, b) => { const u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]]; return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) }
  const reach = (a, p) => Math.min(dist(a, p) * 0.48, 32)
  const steps = (th) => Math.max(2, Math.min(10, Math.ceil(th / 0.09)))
  // corners between two ways: each gets its half of the curve, and the shared node moves to the curve's middle
  const cap = new Map() // road -> [points replacing its first vertex, points replacing its last], each ordered along the road
  for (const [id, l] of at) {
    if (inc.get(id) !== 2 || l.length !== 2 || l[0][0] === l[1][0]) continue
    const [[r, er], [s, es]] = l, p = er ? r.line.at(-1) : r.line[0], a = er ? r.line.at(-2) : r.line[1], b = es ? s.line.at(-2) : s.line[1]
    const th = angle(a, p, b); if (th < 0.02 || th > 2.6) continue
    const d = Math.min(reach(a, p), reach(b, p)), P = lerp(p, a, d / dist(p, a)), Q = lerp(p, b, d / dist(p, b)), n = Math.max(1, Math.ceil(steps(th) / 2))
    const half = (from, to) => Array.from({ length: n + 1 }, (_, i) => bez(from, p, to, (i / n) * 0.5)) // from the road's side to the middle
    for (const [road, e, pts] of [[r, er, half(P, Q)], [s, es, half(Q, P)]]) { const c = cap.get(road) || cap.set(road, [null, null]).get(road); c[e] = e ? pts : pts.reverse() }
  }
  for (const r of roads) {
    const L = r.line, N = r.nodes, n = L.length, c = cap.get(r) || [null, null], line = [], nodes = []
    const put = (p, id) => { if (line.length && dist(line.at(-1), p) < 0.05) { if (id > 0) nodes[nodes.length - 1] = id; return } line.push(p); nodes.push(id) }
    if (c[0]) c[0].forEach((p, i) => put(p, i ? synth-- : N[0])); else put(L[0], N[0])
    for (let i = 1; i < n - 1; i++) {
      const th = angle(L[i - 1], L[i], L[i + 1])
      if (inc.get(N[i]) > 2 || th < 0.02 || th > 2.6) { put(L[i], N[i]); continue }
      const d = Math.min(reach(L[i - 1], L[i]), reach(L[i + 1], L[i])), P = lerp(L[i], L[i - 1], d / dist(L[i], L[i - 1])), Q = lerp(L[i], L[i + 1], d / dist(L[i], L[i + 1])), k = steps(th)
      for (let j = 0; j <= k; j++) put(bez(P, L[i], Q, j / k), synth--)
    }
    if (c[1]) c[1].forEach((p, i) => put(p, i === c[1].length - 1 ? N[n - 1] : synth--)); else put(L[n - 1], N[n - 1])
    r.line = line; r.nodes = nodes
  }
}

const pip = ([x, z], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
function nudge(roads, walls) {
  const boxes = walls.map((r) => { const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]); return { r, b: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] } })
  const push = new Map(), touched = []
  for (const r of roads) {
    if (r.tunnel || hyp(...r.line[0]) > CENTRAL) continue
    const H = r.w / 2 + 0.9, xs = r.line.map((p) => p[0]), zs = r.line.map((p) => p[1]), bb = [Math.min(...xs) - H, Math.min(...zs) - H, Math.max(...xs) + H, Math.max(...zs) + H]
    const near = boxes.filter(({ b }) => b[0] < bb[2] && b[2] > bb[0] && b[1] < bb[3] && b[3] > bb[1]); if (!near.length) continue
    // a vertex every ~7 m, so the road can bend around the wall
    const line = [r.line[0]], nodes = [r.nodes[0]]
    for (let i = 1; i < r.line.length; i++) { const a = r.line[i - 1], c = r.line[i], n = Math.max(1, Math.round(dist(a, c) / 7)); for (let k = 1; k < n; k++) { line.push(lerp(a, c, k / n)); nodes.push(synth--) } line.push(c); nodes.push(r.nodes[i]) }
    const cand = near.filter(({ r: w }) => { let len = 0; for (let i = 1; i < line.length; i++) if (pip(line[i], w)) len += dist(line[i - 1], line[i]); return len < 20 }) // longer inside: it really runs through
    let any = false; const P = []
    line.forEach((p) => {
      let sx = 0, sz = 0
      for (const { r: w } of cand) {
        let bd = H, q = null; for (let i = 0, j = w.length - 1; i < w.length; j = i++) { const ax = w[j][0], az = w[j][1], bx = w[i][0] - ax, bz = w[i][1] - az, t = Math.max(0, Math.min(1, ((p[0] - ax) * bx + (p[1] - az) * bz) / (bx * bx + bz * bz || 1))), e = [ax + bx * t, az + bz * t], d = dist(p, e); if (d < bd) { bd = d; q = e } }
        if (!q || bd < 0.01) continue
        const inn = pip(p, w), m = Math.min(4.5, inn ? bd + H : H - bd), k = (inn ? -1 : 1) * m / bd
        if (inn && bd > 3) continue
        sx += (p[0] - q[0]) * k; sz += (p[1] - q[1]) * k; any = true
      }
      P.push([sx, sz])
    })
    if (!any) continue
    r.line = line; r.nodes = nodes; touched.push(r)
    line.forEach((p, i) => { const o = push.get(nodes[i]); if (!o || hyp(...P[i]) > hyp(...o)) push.set(nodes[i], P[i]) })
  }
  for (let it = 0; it < 24; it++) for (const r of touched) { // ease in and out of the shift
    const P = r.nodes.map((id) => push.get(id)), n = P.length
    for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], c = P[Math.min(n - 1, i + 1)], m = [(a[0] + c[0]) / 2 * 0.985, (a[1] + c[1]) / 2 * 0.985]; if (hyp(...m) > hyp(...P[i])) push.set(r.nodes[i], m) }
  }
  for (let it = 0; it < 10; it++) for (const r of touched) { // and round off the peaks
    const P = r.nodes.map((id) => push.get(id))
    for (let i = 1; i < P.length - 1; i++) push.set(r.nodes[i], [(P[i - 1][0] + 2 * P[i][0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * P[i][1] + P[i + 1][1]) / 4])
  }
  for (const r of roads) r.nodes.forEach((id, i) => { const d = push.get(id); if (d) r.line[i] = [r.line[i][0] + d[0], r.line[i][1] + d[1]] })
}

/** roads: the `k: 'road'` features. onApron([x, z]): true where airside pavement covers the ground. walls: building outlines to keep clear of. */
export function tidyRoads(roads, onApron = () => false, walls = []) {
  let out = prune(roads.filter((r) => r.line.length > 1 && r.nodes?.length === r.line.length), onApron)
    .map((r) => ({ ...r, line: r.line.map((p) => [...p]), nodes: [...r.nodes] }))
  stitch(out, (p) => walls.some((r) => pip(p, r)))
  out = merge(out)
  round(out)
  for (const r of out) r.w = widthOf(r)
  if (walls.length) nudge(out, walls)
  return out.filter((r) => r.line.length > 1 && lineLen(r.line) > 0.5)
}

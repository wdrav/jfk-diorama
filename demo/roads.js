// Roads: heights, lane layout, and the drawn surface. Takes the tidied network (roadnet.js) and draws it as one joined-up
// surface: kerbs, asphalt, lane paint, and 3D decks with parapets. Palette kinds: 3 asphalt, 7 yellow, 10 white, 12 concrete.
import { WHITE, YELLOW, cumLen, offsetLine, sc, strip, disc, visible, paint } from './strips.js'

const hyp = Math.hypot
// ---------------------------------------------------------------- roads
const isMw = (hw) => /^(motorway|trunk)/.test(hw)
const isLink = (hw) => hw.endsWith('_link')
const rankOf = (hw) => isMw(hw) ? 4 : /^(primary|secondary)/.test(hw) ? 3 : hw.startsWith('tertiary') ? 2 : hw === 'unclassified' ? 1 : 0
const levelOf = (r) => (r.tunnel ? -1 : (r.layer || 0) + (r.bridge ? 1 : 0))
const LANE_W = 3.6
const painted = (r) => rankOf(r.hw) > 0 || (r.nl || 1) >= 2
const bridgeDeck = (r) => (!r.bridge || r.tunnel ? 0 : Math.max(1, Math.min(2, r.layer || 1)) === 2 ? 9.5 : 5.5)
const smooth01 = (t) => { const c = t < 0 ? 0 : t > 1 ? 1 : t; return c * c * (3 - 2 * c) }

// Road deck heights (metres). Bridge ways sit at 5.5 m (layer 1) or 9.5 m (layer 2). One shared height field makes every
// ramp consistent: the nodes where a deck ends on the ground road it continues into are PINNED at deck height, and each
// pin sinks at RAMP_GRADE along the ground ways leaving it (graph distance, so a ramp keeps falling across the next way
// instead of stopping at a node). A bridge way that ends where it meets several ground ways (a junction) comes down to
// the ground by itself. Populates r.hy (per original vertex) and r.hyf (arclength -> height, null on flat roads) so the
// profile can sample a ramp as finely as it needs; consumers draw / drive on the profile (r.prof).
const RAMP_GRADE = 0.1
const rampLen = (H) => H / RAMP_GRADE
const ramp = (H, d) => { const R = rampLen(H); return d >= R ? 0 : H * (1 - smooth01(d / R)) }
export function computeRoadHeights(roads) {
  const nodeWays = new Map()
  for (const r of roads) {
    if (r.tunnel || !r.nodes?.length) continue
    for (const id of r.nodes) { let a = nodeWays.get(id); if (!a) nodeWays.set(id, a = []); if (!a.includes(r)) a.push(r) }
  }
  const pin = new Map(), levels = new Set()
  for (const [id, ws] of nodeWays) {
    let sumB = 0, cntB = 0, allB = true
    for (const w of ws) { const h = bridgeDeck(w); if (h > 0) { sumB += h; cntB++ } else allB = false }
    if (cntB > 0 && (allB || ws.length === 2)) { const h = sumB / cntB; pin.set(id, h); levels.add(h) }
  }
  // graph distance (along ground ways only) from the nearest pin of each level
  const adj = new Map()
  const link = (a, c, d) => { let l = adj.get(a); if (!l) adj.set(a, l = []); l.push([c, d]) }
  for (const r of roads) {
    if (r.tunnel || !r.nodes?.length || bridgeDeck(r) > 0) continue
    const cl = cumLen(r.line)
    for (let i = 0; i < r.nodes.length - 1; i++) { const d = cl[i + 1] - cl[i]; link(r.nodes[i], r.nodes[i + 1], d); link(r.nodes[i + 1], r.nodes[i], d) }
  }
  const dist = new Map()    // level -> Map(node -> distance)
  for (const H of levels) {
    const R = rampLen(H), D = new Map(), q = []
    for (const [id, h] of pin) if (h === H) { D.set(id, 0); q.push(id) }
    while (q.length) {
      const a = q.shift(), da = D.get(a)
      for (const [c, d] of adj.get(a) || []) if (da + d < R && da + d < (D.get(c) ?? Infinity)) { D.set(c, da + d); q.push(c) }
    }
    dist.set(H, D)
  }
  const nodeH = (id) => { if (pin.has(id)) return pin.get(id); let m = 0; for (const [H, D] of dist) { const d = D.get(id); if (d !== undefined) m = Math.max(m, ramp(H, d)) } return m }
  for (const r of roads) {
    const n = r.line.length, hy = new Float32Array(n)
    r.hy = hy; r.hyf = null
    if (r.tunnel || n < 2) continue
    const cl = cumLen(r.line), len = cl[n - 1]
    if (len < 0.5) continue
    const deck = bridgeDeck(r)
    let f = null
    if (deck > 0) {
      const he = [nodeH(r.nodes[0]), nodeH(r.nodes[n - 1])]
      if (Math.abs(he[0] - deck) > 0.05 || Math.abs(he[1] - deck) > 0.05) {
        const both = Math.abs(he[0] - deck) > 0.05 && Math.abs(he[1] - deck) > 0.05
        const Re = he.map((h) => Math.min(rampLen(Math.abs(deck - h)), len * (both ? 0.5 : 1)))
        f = (s) => {
          let dn = 0, up = 0
          for (let e = 0; e < 2; e++) {
            const diff = deck - he[e]; if (Math.abs(diff) <= 0.05) continue
            const d = e ? len - s : s; if (d >= Re[e]) continue
            const k = diff * (1 - smooth01(d / Re[e]))
            if (k > 0) dn = Math.max(dn, k); else up = Math.max(up, -k)
          }
          return deck - dn + up
        }
      } else f = () => deck
    } else {
      const src = []
      r.nodes.forEach((id, i) => { for (const [H, D] of dist) { const d = pin.has(id) && pin.get(id) === H ? 0 : D.get(id); if (d !== undefined) src.push([H, d, cl[i]]) } })
      if (src.length) f = (s) => { let m = 0; for (const [H, d, s0] of src) m = Math.max(m, ramp(H, d + Math.abs(s - s0))); return m }
    }
    if (!f) continue
    for (let i = 0; i < n; i++) hy[i] = f(cl[i])
    if (deck > 0 || hy.some((v) => v > 0.02)) r.hyf = f
    else r.hy = hy
  }
}

// Where the travelled lanes of road r are, as the paint above lays them out (used by traffic.js): offsets (m, right of the
// direction of travel, leftmost lane first) and the directions cars may drive (1 = along the line, -1 = against it).
export function laneOffsets(r) {
  const n = Math.max(1, r.nl || 2), lw = Math.min(LANE_W, (r.w - 0.6) / n), R = n * lw
  if (r.oneway) return { lw, dirs: [r.oneway > 0 ? 1 : -1], offs: Array.from({ length: n }, (_, i) => -R / 2 + (i + 0.5) * lw) }
  const nn = Math.max(2, n)
  return { lw, dirs: [1, -1], offs: nn % 2 === 0 ? Array.from({ length: nn / 2 }, (_, k) => (k + 0.5) * lw) : Array.from({ length: (nn - 1) / 2 }, (_, k) => lw + k * lw) }
}

// The path of lane k (index into laneOffsets(r).offs) for cars driving in direction dir (1 / -1), following the drawn profile of
// r (paintRoads sets r.prof): through tapers the lane slides with the paint to the matching lane of the narrower layout, on ramps
// it carries the deck height. -> { pts, hy, vi } where vi[i] is the index of the way's original vertex i in pts (null: identity).
// Roads without a profile (or with a plain one) cost one offsetLine, as before.
export function laneLine(r, dir, k) {
  const { offs } = laneOffsets(r), p = r.prof
  if (!p || !p.vi) return { pts: offsetLine(p ? p.pts : r.line, dir * offs[k]), hy: p ? p.hy : r.hy, vi: null }
  const off = p.pts.map(() => offs[k])
  r.tp.forEach((t, e) => {
    if (!t) return
    const to = laneOffsets({ ...r, w: t.w, nl: t.n }).offs
    // lane k of the wide end -> the lane at the same relative place in the narrow layout (two-way: counted from the centre line)
    const kk = to.length === offs.length ? k : Math.min(to.length - 1, Math.round(k * (to.length - 1) / Math.max(1, offs.length - 1)))
    const w = e ? p.e1 : p.e0
    for (let i = 0; i < off.length; i++) off[i] += (to[kk] - offs[k]) * w[i]
  })
  return { pts: offsetLine(p.pts, off.map((v) => v * dir)), hy: p.hy, vi: p.vi }
}

// ---- width / lane transitions
// Layout of the painted lines for n lanes of width lw: [{ key, off, w, kind, dash }]. Keys name the same line across lane
// counts, so a taper can slide each line from its own position to the one it has in the target layout.
function lineSet(r, n, lw) {
  const R = n * lw, out = [], L = (key, off, w, kind, dash = 0) => out.push({ key, off, w, kind, dash })
  const major = rankOf(r.hw) >= 2
  if (r.oneway) {
    if (rankOf(r.hw) > 0) { L('eR', R / 2, 0.3, WHITE); L('eL', -R / 2, 0.3, YELLOW) }
    for (let i = 1; i < n; i++) L('d' + i, -R / 2 + i * lw, 0.3, WHITE, 3)
  } else {
    const nn = Math.max(2, n)
    if (major) { L('eR', R / 2, 0.3, WHITE); L('eL', -R / 2, 0.3, WHITE) }
    if (rankOf(r.hw) <= 1) L('c', 0, 0.25, YELLOW)
    else if (nn % 2 === 0) { L('cR', 0.22, 0.22, YELLOW); L('cL', -0.22, 0.22, YELLOW); for (let j = 1; j < nn / 2; j++) { L('dR' + j, j * lw, 0.3, WHITE, 3); L('dL' + j, -j * lw, 0.3, WHITE, 3) } }
    else { L('cR', lw / 2, 0.25, YELLOW); L('cL', -lw / 2, 0.25, YELLOW); for (let j = 1; j < (nn - 1) / 2; j++) { L('dR' + j, lw / 2 + j * lw, 0.3, WHITE, 3); L('dL' + j, -lw / 2 - j * lw, 0.3, WHITE, 3) } }
  }
  return out
}
const cutRanges = (rs, cs) => { let o = rs; for (const [a, c] of cs) o = o.flatMap(([x, y]) => (y <= a || x >= c ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, c), y]].filter(([p, q]) => q - p > 0.8))); return o }
const lanesFor = (n, w) => ({ n, lw: Math.min(LANE_W, (w - 0.6) / n) })

// Which road ends taper (r.tp[end] = { w, n, T, shift }), decided from the node graph:
//  - a plain two-way continuation whose width / lane count changes: the wider way narrows to the narrower one;
//  - two oneways meeting one two-way road (a dual carriageway merging): each half narrows to half the two-way width, its
//    centreline slides sideways so the pair tiles the two-way road exactly, and its lanes drop to half the lane count.
function planTapers(roads, nodes) {
  for (const r of roads) { r.tp = [null, null]; r.len = r.line.length > 1 ? cumLen(r.line).at(-1) : 0 }
  const endOf = (r, id) => (r.nodes[0] === id ? 0 : r.nodes.at(-1) === id ? 1 : -1)
  const ok = (r) => !r.tunnel && r.len >= 10 && r.nodes[0] !== r.nodes.at(-1)
  // same road level at node id: a ramp (ground way lifted at that end) counts as the deck it climbs to
  const lift = (r, id) => { const e = endOf(r, id); return e >= 0 && r.hy && r.hy[e ? r.hy.length - 1 : 0] > 0.3 }
  const sameLevel = (a, b, id) => levelOf(a) === levelOf(b) || (lift(a, id) || levelOf(a) > 0) && (lift(b, id) || levelOf(b) > 0)
  const away = (r, e) => { const p = r.line, k = p.length, a = e ? p[k - 1] : p[0], c = e ? p[k - 2] : p[1], l = hyp(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / l, (c[1] - a[1]) / l] }
  const nl = (r) => Math.max(1, r.nl || 2)
  const setTp = (r, id, w, n, shift = null) => {
    const e = endOf(r, id), T = Math.min(Math.max(20, Math.min(40, Math.abs(r.w - w) * 3)), r.len * 0.5)
    r.tp[e] = { w, n, T, shift }
  }
  for (const [id, nd] of nodes) {
    const ws = nd.ways
    if (nd.inc === 2 && ws.length === 2) {
      const [a, b] = ws
      if (!ok(a) || !ok(b) || !sameLevel(a, b, id) || !a.oneway !== !b.oneway) continue
      const dw = a.w - b.w
      if (Math.abs(dw) < 0.4 && nl(a) === nl(b)) continue
      const wide = dw > 0.4 ? a : dw < -0.4 ? b : nl(a) > nl(b) ? a : b, nar = wide === a ? b : a
      setTp(wide, id, Math.abs(dw) < 0.4 ? wide.w : nar.w, Math.min(nl(wide), nl(nar)))
    } else if (nd.inc === 3 && ws.length === 3) {
      const A = ws.find((r) => !r.oneway), os = ws.filter((r) => r.oneway)
      if (!A || os.length !== 2 || A.w < 6 || !ws.every((r) => ok(r) && sameLevel(r, A, id))) continue
      const dA = away(A, endOf(A, id)), nr = [dA[1], -dA[0]]   // normal of the axis through the node
      const sd = os.map((o) => Math.sign(away(o, endOf(o, id))[0] * nr[0] + away(o, endOf(o, id))[1] * nr[1]))
      if (sd[0] * sd[1] >= 0) continue
      nd.merge = true
      os.forEach((o, k) => setTp(o, id, A.w / 2, Math.max(1, Math.round(nl(A) / 2)), [nr[0] * sd[k] * A.w / 4, nr[1] * sd[k] * A.w / 4]))
    }
  }
  // Ramps peel off from the side of the road they leave (or join), not from its middle: the branch slides across so its outer
  // edge lines up with the main road's, and two branches of a split lie side by side.
  const slide = (o, id, main, axis, side) => {
    const e = endOf(o, id); if (e < 0 || o.tp[e] || !ok(o)) return
    const d = Math.max(0, (main.w - o.w) / 2) * side
    if (Math.abs(d) < 0.3) return
    o.tp[e] = { w: Math.min(o.w, main.w), n: nl(o), T: Math.min(Math.max(25, Math.abs(d) * 9), o.len * 0.5), shift: [-axis[1] * d, axis[0] * d] }
  }
  const sideOf = (axis, v) => Math.sign(axis[0] * v[1] - axis[1] * v[0]) || 1
  const far = (r, i, d) => { const n = r.line.length; let j = i, l = 0; while (l < 30 && j + d >= 0 && j + d < n) { l += hyp(r.line[j + d][0] - r.line[j][0], r.line[j + d][1] - r.line[j][1]); j += d } const h = hyp(r.line[j][0] - r.line[i][0], r.line[j][1] - r.line[i][1]) || 1; return [(r.line[j][0] - r.line[i][0]) / h, (r.line[j][1] - r.line[i][1]) / h] }
  for (const [id, nd] of nodes) {
    if (nd.merge || nd.inc !== 3) continue
    if (nd.ways.length === 3 && nd.ways.every((r) => r.oneway)) {
      const into = nd.ways.filter((r) => r.nodes.at(-1) === id), out = nd.ways.filter((r) => r.nodes[0] === id)
      const main = into.length === 1 ? into[0] : out.length === 1 ? out[0] : null; if (!main) continue
      const br = nd.ways.filter((r) => r !== main), m = far(main, main === into[0] && into.length === 1 ? main.line.length - 1 : 0, main === into[0] && into.length === 1 ? -1 : 1), axis = [-m[0], -m[1]]
      const v = br.map((r) => (r.nodes[0] === id ? far(r, 0, 1) : far(r, r.line.length - 1, -1)))
      if (v.some((q) => q[0] * axis[0] + q[1] * axis[1] < 0.5)) continue
      const s0 = sideOf([v[1][0], v[1][1]], v[0]) // which of the two is further to the right
      slide(br[0], id, main, axis, s0); slide(br[1], id, main, axis, -s0)
      nd.split = true
    } else if (nd.ways.length === 2) { // a branch off a road that runs through
      const main = nd.ways.find((r) => endOf(r, id) < 0), o = nd.ways.find((r) => r !== main); if (!main || !o || !o.oneway) continue
      const i = main.nodes.indexOf(id), v = o.nodes[0] === id ? far(o, 0, 1) : far(o, o.line.length - 1, -1)
      let axis = far(main, i, 1); if (axis[0] * v[0] + axis[1] * v[1] < 0) axis = far(main, i, -1)
      if (axis[0] * v[0] + axis[1] * v[1] < 0.75) continue
      slide(o, id, main, axis, sideOf(axis, v)); nd.split = true
    }
  }
  // any other end that is wider than everything it meets narrows to fit
  for (const [id, nd] of nodes) if (nd.inc >= 3 && nd.ways.length > 1) for (const r of nd.ways) {
    const e = endOf(r, id); if (e < 0 || r.tp[e] || !ok(r)) continue
    const w = Math.max(...nd.ways.filter((q) => q !== r).map((q) => q.w))
    if (r.w > w + 0.8 && !nd.split) setTp(r, id, w, Math.max(1, Math.min(nl(r), Math.floor(w / LANE_W))))
  }
}

// The drawn shape of a road: its centreline (refined inside tapers, same arclengths), per-vertex width W, per-vertex blend weights e0/e1 (0 away from the taper, 1 at the way's end) and the end values.
function buildProfile(r) {
  const [t0, t1] = r.tp, pts = r.line, hy = r.hy
  if (!t0 && !t1 && !r.hyf) return { pts, hy, cl: cumLen(pts), W: r.w, tapered: false, vi: null }
  const cl0 = cumLen(pts), len = cl0.at(-1), S = [...cl0]
  for (const [t, from] of [[t0, 0], [t1, len]]) if (t) for (let k = 1; k <= 8; k++) S.push(from === 0 ? t.T * k / 8 : len - t.T * k / 8)
  if (r.hyf) { let prev = 0; for (const s of cl0) { for (let q = prev + 6; q < s - 3; q += 6) S.push(q); prev = s } } // ramps: a vertex every ~6 m
  S.sort((p, q) => p - q)
  const ss = S.filter((s, i) => i === 0 || s - S[i - 1] > 0.05)
  const P = [], H = [], cl = []
  let j = 0
  for (const s of ss) {
    while (j < pts.length - 2 && s > cl0[j + 1]) j++
    const d = cl0[j + 1] - cl0[j] || 1, t = Math.min(1, Math.max(0, (s - cl0[j]) / d))
    P.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t])
    H.push(r.hyf ? r.hyf(s) : hy ? hy[j] + (hy[j + 1] - hy[j]) * t : 0); cl.push(s)
  }
  const m = P.length, W = new Array(m), e0 = new Array(m), e1 = new Array(m)
  const w0 = t0 ? t0.w : r.w, w1 = t1 ? t1.w : r.w
  for (let i = 0; i < m; i++) {
    const s = cl[i]
    e0[i] = t0 && s < t0.T ? smooth01(1 - s / t0.T) : 0
    e1[i] = t1 && len - s < t1.T ? smooth01(1 - (len - s) / t1.T) : 0
    W[i] = r.w + (w0 - r.w) * e0[i] + (w1 - r.w) * e1[i]
    for (const [t, e] of [[t0, e0[i]], [t1, e1[i]]]) if (t && t.shift && e) { P[i][0] += t.shift[0] * e; P[i][1] += t.shift[1] * e }
  }
  // vi[i]: the profile vertex of the way's original vertex i (traffic cuts its edges at the original vertices)
  const vi = []; let k = 0
  for (const c of cl0) { while (k < m - 1 && Math.abs(cl[k + 1] - c) < Math.abs(cl[k] - c)) k++; vi.push(k) }
  return { pts: P, hy: hy ? H : null, cl, W, e0, e1, tapered: !!(t0 || t1), vi }
}

// 3D structure for an elevated bridge deck (slab + parapets + piers) or a ramped ground approach (solid embankment).
// open(x, z, y): true where another road joins at this height, so there is no parapet there.
export function drawBridgeStructure(b, pts, W, w, hy, open = null) {
  const n = pts.length
  const addTo = (o, a) => (typeof o === 'number' ? o + a : o.map((v) => v + a))
  const l = offsetLine(pts, sc(W, -0.5)), rr = offsetLine(pts, sc(W, 0.5))
  const old = b.pwv; b.pwv = 0
  const CONC = 12, RAIL_H = 0.85, RAIL_W = 0.45, DECK_T = 1.15
  const pl = offsetLine(pts, addTo(sc(W, -0.5), -RAIL_W * 0.5)), pr = offsetLine(pts, addTo(sc(W, 0.5), RAIL_W * 0.5))
  for (let i = 0; i < n - 1; i++) {
    const y0 = hy[i], y1 = hy[i + 1]
    if (y0 < 0.05 && y1 < 0.05) continue
    // a retained embankment (solid to the ground) up to ~3 m, easing into a 1.15 m deck slab on piers by ~6 m: no notch where a ramp lifts off
    const slab = (y) => { const T = y <= 3 ? y : DECK_T + (3 - DECK_T) * (1 - smooth01((y - 3) / 3)); return Math.max(-0.25, y - T) }
    const openDeck = y0 >= 3.2 && y1 >= 3.2
    const bot0 = y0 <= 0.3 ? -0.25 : slab(y0), bot1 = y1 <= 0.3 ? -0.25 : slab(y1)
    // Side walls (deck fascia or ramp embankment)
    b.quad([l[i][0], bot0, l[i][1]], [l[i][0], y0, l[i][1]], [l[i + 1][0], y1, l[i + 1][1]], [l[i + 1][0], bot1, l[i + 1][1]], CONC, 0.38)
    b.quad([rr[i + 1][0], bot1, rr[i + 1][1]], [rr[i + 1][0], y1, rr[i + 1][1]], [rr[i][0], y0, rr[i][1]], [rr[i][0], bot0, rr[i][1]], CONC, 0.38)
    // Underside of bridge span
    if (openDeck) b.quad([rr[i][0], bot0, rr[i][1]], [rr[i + 1][0], bot1, rr[i + 1][1]], [l[i + 1][0], bot1, l[i + 1][1]], [l[i][0], bot0, l[i][1]], CONC, 0.25)
    // Low side parapet rails
    if (y0 > 0.35 || y1 > 0.35) {
      const rh0 = y0 > 0.35 ? RAIL_H : 0, rh1 = y1 > 0.35 ? RAIL_H : 0
      const shut = (p) => !open || !open((p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2, (y0 + y1) / 2)
      if (shut(pl)) {
        b.quad([pl[i][0], y0, pl[i][1]], [pl[i][0], y0 + rh0, pl[i][1]], [pl[i + 1][0], y1 + rh1, pl[i + 1][1]], [pl[i + 1][0], y1, pl[i + 1][1]], CONC, 0.65)
        b.quad([l[i + 1][0], y1, l[i + 1][1]], [l[i + 1][0], y1 + rh1, l[i + 1][1]], [l[i][0], y0 + rh0, l[i][1]], [l[i][0], y0, l[i][1]], CONC, 0.55)
        b.quad([pl[i][0], y0 + rh0, pl[i][1]], [l[i][0], y0 + rh0, l[i][1]], [l[i + 1][0], y1 + rh1, l[i + 1][1]], [pl[i + 1][0], y1 + rh1, pl[i + 1][1]], CONC, 0.8)
      }
      if (shut(pr)) {
        b.quad([pr[i + 1][0], y1, pr[i + 1][1]], [pr[i + 1][0], y1 + rh1, pr[i + 1][1]], [pr[i][0], y0 + rh0, pr[i][1]], [pr[i][0], y0, pr[i][1]], CONC, 0.65)
        b.quad([rr[i][0], y0, rr[i][1]], [rr[i][0], y0 + rh0, rr[i][1]], [rr[i + 1][0], y1 + rh1, rr[i + 1][1]], [rr[i + 1][0], y1, rr[i + 1][1]], CONC, 0.55)
        b.quad([rr[i][0], y0 + rh0, rr[i][1]], [pr[i][0], y0 + rh0, pr[i][1]], [pr[i + 1][0], y1 + rh1, pr[i + 1][1]], [rr[i + 1][0], y1 + rh1, rr[i + 1][1]], CONC, 0.8)
      }
    }
  }
  // Concrete piers along elevated spans
  {
    const cl = cumLen(pts), len = cl[n - 1], step = 32
    for (let s = Math.min(18, len * 0.5); s < len - 8; s += step) {
      let i = 0; while (i < n - 2 && s > cl[i + 1]) i++
      const t = (s - cl[i]) / ((cl[i + 1] - cl[i]) || 1)
      const y = hy[i] + (hy[i + 1] - hy[i]) * t
      if (y < 2.8) continue
      const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t
      const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1], dl = hyp(dx, dz) || 1
      const rx = -dz / dl, rz = dx / dl, span = Math.max(1.2, w * 0.34), pw = w > 12 ? 1.5 : 1.15
      const top = y - DECK_T + 0.1
      if (top <= 0.4) continue
      if (w >= 10) {
        for (const side of [-1, 1]) {
          const px = x + rx * side * span, pz = z + rz * side * span
          b.box([px - dx / dl * pw * 0.5, pz - dz / dl * pw * 0.5], [px + dx / dl * pw * 0.5, pz + dz / dl * pw * 0.5], pw, -0.3, top, CONC, CONC, 0.45)
        }
      } else {
        b.box([x - dx / dl * pw * 0.5, z - dz / dl * pw * 0.5], [x + dx / dl * pw * 0.5, z + dz / dl * pw * 0.5], pw, -0.3, top, CONC, CONC, 0.45)
      }
    }
  }
  b.pwv = old
}

// ---- where roads overlap
// Which other roads cover a point: a grid over every road's drawn strip. Merges, splits and crossings need no special cases:
// a line, kerb or parapet of one road simply stops where it would run across the asphalt of another at the same height.
const prio = (r) => rankOf(r.hw) * 100 + (isLink(r.hw) ? 0 : 50) + (r.nl || 1) * 4 + (r.oneway ? 1 : 0)
function coverage(roads) {
  const CELL = 24, G = new Map(), key = (i, j) => i * 65536 + j
  roads.forEach((r, ri) => {
    r.ri = ri
    if (r.tunnel) return
    const { pts, W, hy } = r.prof
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], c = pts[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = hyp(dx, dz); if (l < 1e-6) continue
      const w0 = (typeof W === 'number' ? W : W[i]) / 2, w1 = (typeof W === 'number' ? W : W[i + 1]) / 2, pad = Math.max(w0, w1) + 1
      const s = [a[0], a[1], dx / l, dz / l, l, w0, w1, hy ? hy[i] : 0, hy ? hy[i + 1] : 0, r]
      for (let x = Math.floor((Math.min(a[0], c[0]) - pad) / CELL); x <= Math.floor((Math.max(a[0], c[0]) + pad) / CELL); x++)
        for (let z = Math.floor((Math.min(a[1], c[1]) - pad) / CELL); z <= Math.floor((Math.max(a[1], c[1]) + pad) / CELL); z++) { const k = key(x, z); let g = G.get(k); if (!g) G.set(k, g = []); g.push(s) }
    }
  })
  // inset: how far inside the other road's edge the point must be; over: only roads that outrank `self` count
  return (x, z, y, self, inset, over) => {
    const g = G.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!g) return false
    for (const s of g) {
      const r = s[9]; if (r === self) continue
      const t = (x - s[0]) * s[2] + (z - s[1]) * s[3]; if (t < 0 || t > s[4]) continue
      const f = t / s[4]; if (Math.abs((z - s[1]) * s[2] - (x - s[0]) * s[3]) > s[5] + (s[6] - s[5]) * f - inset) continue
      if (Math.abs(s[7] + (s[8] - s[7]) * f - y) > 1.4) continue
      if (over) { const d = prio(r) - prio(self); if (d < 0 || (d === 0 && r.ri > self.ri)) continue }
      return true
    }
    return false
  }
}

// ---- junction corners
// The kerb line of a junction: between neighbouring arms the corner is filled out to a curve. grow: extra width (the kerb).
function corners(b, p, arms, grow, kind, shade) {
  const as = arms.map((m) => ({ ...m, a: Math.atan2(m.u[1], m.u[0]) })).sort((p, q) => p.a - q.a), old = b.pwv
  b.pwv = 0
  for (let i = 0; i < as.length; i++) {
    const m = as[i], q = as[(i + 1) % as.length]; let th = q.a - m.a; if (th <= 0) th += Math.PI * 2
    if (th < 0.35 || th > 2.75) continue
    const h1 = m.h + grow, h2 = q.h + grow, s = (h2 + h1 * Math.cos(th)) / Math.sin(th)
    const C = [p[0] + m.u[0] * s - m.u[1] * h1, p[1] + m.u[1] * s + m.u[0] * h1]
    const T = Math.min(9, 3 + Math.min(m.h, q.h) * 1.4, m.len * 0.4, q.len * 0.4) - grow * Math.tan(th / 2) * 0.4
    if (T < 0.5 || Math.abs(s) > 40) continue
    const at = (t) => [C[0] + m.u[0] * T * (1 - t) ** 2 + q.u[0] * T * t * t, 0, C[1] + m.u[1] * T * (1 - t) ** 2 + q.u[1] * T * t * t]
    for (let k = 0; k < 6; k++) b.tri([C[0], 0, C[1]], at(k / 6), at((k + 1) / 6), kind, shade)
  }
  b.pwv = old
}

const ASPHALT = 3, KERB = 12
/** Draws tidied roads (roadnet.js): b = the flat road layer, bridgeB = the 3D builder for everything off the ground. Sets r.prof, which traffic.js drives on. Returns the overlap test (coverage). */
export function paintRoads(b, roads, bridgeB) {
  computeRoadHeights(roads)
  const isElev = (r) => r.hy.some((v) => v > 0.05), kerbOf = (r) => (rankOf(r.hw) || r.nl > 1 ? 0.75 : 0.5)
  // the graph: node id -> the ways through it. inc = incidences (a way's end counts 1, an interior pass 2): >= 3 is a junction
  const nodes = new Map()
  for (const r of roads) r.nodes.forEach((id, i) => {
    let n = nodes.get(id); if (!n) nodes.set(id, n = { id, inc: 0, ways: [], pos: r.line[i] })
    n.inc += i === 0 || i === r.nodes.length - 1 ? 1 : 2
    if (!n.ways.includes(r)) n.ways.push(r)
  })
  planTapers(roads, nodes)
  for (const r of roads) r.prof = buildProfile(r)
  const covered = coverage(roads)
  const flat = roads.filter((r) => !isElev(r) && !r.tunnel).sort((p, q) => prio(p) - prio(q)), elev = roads.filter((r) => isElev(r) && !r.tunnel)

  // the arms of every junction on the ground: direction out of the node (looking ~10 m along), half width, length
  const juncs = []
  for (const n of nodes.values()) {
    if (n.ways.length < 2 && n.inc < 3) continue
    if (n.ways.some((r) => r.tunnel) || n.ways.every(isElev)) continue
    const arms = []
    for (const r of n.ways) r.nodes.forEach((id, i) => {
      if (id !== n.id) return
      for (const d of [-1, 1]) {
        let j = i + d, len = 0; if (j < 0 || j >= r.line.length) continue
        while (len < 10 && j >= 0 && j < r.line.length) { len += hyp(r.line[j][0] - r.line[j - d][0], r.line[j][1] - r.line[j - d][1]); j += d }
        const q = r.line[j - d], l = hyp(q[0] - n.pos[0], q[1] - n.pos[1]); if (l < 0.5) continue
        const e = i === 0 ? 0 : i === r.line.length - 1 ? 1 : -1, W = r.prof.W
        arms.push({ u: [(q[0] - n.pos[0]) / l, (q[1] - n.pos[1]) / l], h: (e >= 0 && r.tp[e] ? r.tp[e].w : typeof W === 'number' ? W : r.w) / 2, len: r.len })
      }
    })
    if (arms.length > 1) juncs.push({ p: n.pos, arms, r: arms.map((m) => m.h).sort((p, q) => q - p)[1], fillet: arms.length > 2 && !n.merge })
  }
  // two passes make one outline of the whole network: every kerb first, then every carriageway over it
  for (const [grow, kind, shade] of [[1, KERB, 0.35], [0, ASPHALT, 0.5]]) {
    for (const r of flat) strip(b, r.prof.pts, typeof r.prof.W === 'number' ? r.prof.W + 2 * grow * kerbOf(r) : r.prof.W.map((w) => w + 2 * grow * kerbOf(r)), kind, shade, 0)
    for (const j of juncs) {
      disc(b, j.p, j.r + grow * 0.75, kind, shade, 14)
      if (j.fillet) corners(b, j.p, j.arms, grow * 0.75, kind, shade)
    }
  }
  // paint: each line stops where it would cross another road
  const paintWay = (B, r, up, dy) => {
    const p = r.prof, { n, lw } = lanesFor(Math.max(1, r.nl || 2), r.w), len = p.cl.at(-1)
    if (len < 3) return
    const tg = r.tp.map((t) => t && lineSet(r, t.n, lanesFor(t.n, t.w).lw))
    for (const L of lineSet(r, n, lw)) {
      let off = L.off, cuts = []
      if (p.tapered) {
        off = p.pts.map(() => L.off)
        r.tp.forEach((t, k) => {
          if (!t) return
          const f = tg[k].find((x) => x.key === L.key), e = k ? p.e1 : p.e0
          let to = L.off
          if (f) to = f.off
          else if (/^d/.test(L.key)) { to = (L.key[1] === 'L' ? -1 : 1) * t.n * lanesFor(t.n, t.w).lw / 2; cuts.push(k ? [len - t.T * 0.15, len + 1] : [-1, t.T * 0.15]) }
          for (let i = 0; i < off.length; i++) off[i] += (to - L.off) * e[i]
        })
      }
      const O = offsetLine(p.pts, off), edge = L.key[0] === 'e', step = 1.5
      let from = null, i = 0
      for (let s = 0; ; s = Math.min(len, s + step)) {
        while (i < O.length - 2 && s > p.cl[i + 1]) i++
        const t = (s - p.cl[i]) / ((p.cl[i + 1] - p.cl[i]) || 1), y = p.hy ? p.hy[i] + (p.hy[i + 1] - p.hy[i]) * t : 0
        const hit = covered(O[i][0] + (O[i + 1][0] - O[i][0]) * t, O[i][1] + (O[i + 1][1] - O[i][1]) * t, y, r, edge ? 0.3 : 0, !edge)
        if (hit && from === null) from = s
        if (!hit && from !== null) { cuts.push([from - step / 2, s - step / 2]); from = null }
        if (s >= len) break
      }
      if (from !== null) cuts.push([from - step / 2, len + 1])
      paint(B, O, p.cl, visible(len, cuts), L.w, L.kind, L.dash, 12, up ? p.hy : null, dy)
    }
  }
  for (const r of flat) if (painted(r)) paintWay(b, r, false, 0)
  b.pwv = 0
  // off the ground: decks and their ramped approaches
  for (const r of elev.sort((p, q) => levelOf(p) - levelOf(q) || prio(p) - prio(q))) {
    const p = r.prof
    drawBridgeStructure(bridgeB, p.pts, p.W, r.w, p.hy, (x, z, y) => covered(x, z, y, r, -0.5, false))
    strip(bridgeB, p.pts, p.W, ASPHALT, 0.5, 0, p.hy, 0.04)
    if (painted(r)) paintWay(bridgeB, r, true, 0.09)
  }
  bridgeB.pwv = 0
  return covered
}

// Roads, runway and taxiway surfaces with their painted markings, as flat geometry (no images).
// Everything draws into Builders (main.js) through b.quad(a, b, c, d, kind, shade) and b.pwv: the painted width in
// metres of whatever is drawn next (0 = pavement). The shader fades thin paint out by distance from pwv, so it neither
// shimmers nor costs anything when zoomed out. Palette kinds: 3 runway/road asphalt, 4 taxiway/local asphalt,
// 7 yellow paint, 10 white paint. Points are [x, z] metres (x east, z south). "right" = right of the travel direction.

const hyp = Math.hypot
const WHITE = 10, YELLOW = 7

// ---------------------------------------------------------------- polylines
function clean(pts, min = 0.05) {
  const o = [pts[0]]
  for (let i = 1; i < pts.length; i++) if (hyp(pts[i][0] - o.at(-1)[0], pts[i][1] - o.at(-1)[1]) > min) o.push(pts[i])
  return o
}
function cumLen(pts) {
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
function strip(b, pts, w, kind, shade, pw = typeof w === 'number' ? w : 0, hy = null, dy = 0) {
  if (pts.length < 2) return
  const l = offsetLine(pts, sc(w, -0.5)), r = offsetLine(pts, sc(w, 0.5)), old = b.pwv
  b.pwv = pw
  for (let i = 0; i < pts.length - 1; i++) {
    const y0 = (hy ? hy[i] : 0) + dy, y1 = (hy ? hy[i + 1] : 0) + dy
    b.quad([l[i][0], y0, l[i][1]], [l[i + 1][0], y1, l[i + 1][1]], [r[i + 1][0], y1, r[i + 1][1]], [r[i][0], y0, r[i][1]], kind, shade)
  }
  b.pwv = old
}
const sc = (o, k) => (typeof o === 'number' ? o * k : o.map((v) => v * k))
const P = (q) => [q[0], 0, q[1]]
function disc(b, c, r, kind, shade, n = 12, y = 0) {
  const old = b.pwv; b.pwv = 0
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2
    b.tri([c[0], y, c[1]], [c[0] + Math.cos(a0) * r, y, c[1] + Math.sin(a0) * r], [c[0] + Math.cos(a1) * r, y, c[1] + Math.sin(a1) * r], kind, shade)
  }
  b.pwv = old
}
// The part of line O (same vertex count as the centreline whose cumulative lengths are cl) between arclengths a and c.
function slice(O, cl, a, c, hy = null) {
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
function pointAt(p, cl, s) {
  for (let i = 0; i < p.length - 1; i++) if (s <= cl[i + 1] || i === p.length - 2) { const t = Math.min(1, Math.max(0, (s - cl[i]) / ((cl[i + 1] - cl[i]) || 1))); return [p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t] }
}
// [0, len] minus the gaps -> visible ranges
function visible(len, gaps) {
  const g = gaps.filter(([a, c]) => c > 0 && a < len).sort((p, q) => p[0] - q[0]), out = []
  let s = 0
  for (const [a, c] of g) { if (a > s) out.push([s, a]); s = Math.max(s, c) }
  if (s < len) out.push([s, len])
  return out.filter(([a, c]) => c - a > 0.8)
}
// Paint along line O (offset of a centreline with cumulative lengths cl) over the given ranges: solid, or dashes
// (dash metres on, period metres, from the start of the way, so neighbouring lanes' dashes line up).
function paint(b, O, cl, ranges, w, kind, dash = 0, period = 12, hy = null, dy = 0) {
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

// ---------------------------------------------------------------- roads
const isMw = (hw) => /^(motorway|trunk)/.test(hw)
const isLink = (hw) => hw.endsWith('_link')
const rankOf = (hw) => isMw(hw) ? 4 : /^(primary|secondary)/.test(hw) ? 3 : hw.startsWith('tertiary') ? 2 : hw === 'unclassified' ? 1 : 0
const levelOf = (r) => (r.tunnel ? -1 : (r.layer || 0) + (r.bridge ? 1 : 0))
const roadKind = (hw) => (rankOf(hw) >= 3 || isLink(hw) ? 3 : 4)
const LANE_W = 3.6
const painted = (r) => rankOf(r.hw) > 0 || ((r.nl || 1) >= 2 && r.w >= 7)   // wide service roads get lane paint too (no edge lines), so no strip reads as unfinished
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

// 3D structure for an elevated bridge deck (slab + parapets + piers) or a ramped ground approach (solid embankment).
function drawBridgeStructure(b, pts, W, w, hy) {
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
      b.quad([pl[i][0], y0, pl[i][1]], [pl[i][0], y0 + rh0, pl[i][1]], [pl[i + 1][0], y1 + rh1, pl[i + 1][1]], [pl[i + 1][0], y1, pl[i + 1][1]], CONC, 0.65)
      b.quad([l[i + 1][0], y1, l[i + 1][1]], [l[i + 1][0], y1 + rh1, l[i + 1][1]], [l[i][0], y0 + rh0, l[i][1]], [l[i][0], y0, l[i][1]], CONC, 0.55)
      b.quad([pr[i + 1][0], y1, pr[i + 1][1]], [pr[i + 1][0], y1 + rh1, pr[i + 1][1]], [pr[i][0], y0 + rh0, pr[i][1]], [pr[i][0], y0, pr[i][1]], CONC, 0.65)
      b.quad([rr[i][0], y0, rr[i][1]], [rr[i][0], y0 + rh0, rr[i][1]], [rr[i + 1][0], y1 + rh1, rr[i + 1][1]], [rr[i + 1][0], y1, rr[i + 1][1]], CONC, 0.55)
      // Top cap of rails
      b.quad([pl[i][0], y0 + rh0, pl[i][1]], [l[i][0], y0 + rh0, l[i][1]], [l[i + 1][0], y1 + rh1, l[i + 1][1]], [pl[i + 1][0], y1 + rh1, pl[i + 1][1]], CONC, 0.8)
      b.quad([rr[i][0], y0 + rh0, rr[i][1]], [pr[i][0], y0 + rh0, pr[i][1]], [pr[i + 1][0], y1 + rh1, pr[i + 1][1]], [rr[i + 1][0], y1 + rh1, rr[i + 1][1]], CONC, 0.8)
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
const laneAreaFor = (r, n, w) => { const lw = lanesFor(n, w).lw; return isMw(r.hw) || w - n * lw > 2.5 ? n * lw : w }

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
}

// The drawn shape of a road: its centreline (refined inside tapers, same arclengths), per-vertex width W and lane-area width
// LA, per-vertex blend weights e0/e1 (0 away from the taper, 1 at the way's end) and the end values.
function buildProfile(r, laneHalfOf) {
  const [t0, t1] = r.tp, pts = r.line, hy = r.hy, la0 = laneHalfOf(r) * 2
  if (!t0 && !t1 && !r.hyf) return { pts, hy, cl: cumLen(pts), W: r.w, LA: la0, tapered: false, endW: [r.w, r.w], endLA: [la0, la0], vi: null }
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
  const m = P.length, W = new Array(m), LA = new Array(m), e0 = new Array(m), e1 = new Array(m)
  const w0 = t0 ? t0.w : r.w, w1 = t1 ? t1.w : r.w
  const lt0 = t0 ? Math.min(laneAreaFor(r, t0.n, t0.w), t0.w) : la0, lt1 = t1 ? Math.min(laneAreaFor(r, t1.n, t1.w), t1.w) : la0
  for (let i = 0; i < m; i++) {
    const s = cl[i]
    e0[i] = t0 && s < t0.T ? smooth01(1 - s / t0.T) : 0
    e1[i] = t1 && len - s < t1.T ? smooth01(1 - (len - s) / t1.T) : 0
    W[i] = r.w + (w0 - r.w) * e0[i] + (w1 - r.w) * e1[i]
    LA[i] = Math.min(W[i], la0 + (lt0 - la0) * e0[i] + (lt1 - la0) * e1[i])
    for (const [t, e] of [[t0, e0[i]], [t1, e1[i]]]) if (t && t.shift && e) { P[i][0] += t.shift[0] * e; P[i][1] += t.shift[1] * e }
  }
  // vi[i]: the profile vertex of the way's original vertex i (traffic cuts its edges at the original vertices)
  const vi = []; let k = 0
  for (const c of cl0) { while (k < m - 1 && Math.abs(cl[k + 1] - c) < Math.abs(cl[k] - c)) k++; vi.push(k) }
  return { pts: P, hy: hy ? H : null, cl, W, LA, e0, e1, tapered: !!(t0 || t1), endW: [W[0], W[m - 1]], endLA: [LA[0], LA[m - 1]], vi }
}

export function paintRoads(b, roads, bridgeB = null) {
  computeRoadHeights(roads)
  const isElev = (r) => { if (!r.hy) return false; for (let i = 0; i < r.hy.length; i++) if (r.hy[i] > 0.05) return true; return false }
  const flatRoads = bridgeB ? roads.filter((r) => !isElev(r)) : roads
  const elevRoads = bridgeB ? roads.filter(isElev) : []
  // the graph: node id -> the ways through it. inc = incidences (a way's end counts 1, an interior pass 2): >= 3 is a junction
  const nodes = new Map()
  for (const r of roads) {
    r.nodes.forEach((id, i) => {
      let n = nodes.get(id); if (!n) nodes.set(id, n = { id, inc: 0, ways: [], pos: r.line[i], i: [] })
      n.inc += i === 0 || i === r.nodes.length - 1 ? 1 : 2
      if (!n.ways.includes(r)) n.ways.push(r)
    })
  }
  const lanesOf = (r) => { const n = Math.max(1, r.nl || 2); return { n, lw: Math.min(LANE_W, (r.w - 0.6) / n) } }
  const laneHalf = (r) => (isMw(r.hw) || r.w - lanesOf(r).n * lanesOf(r).lw > 2.5 ? lanesOf(r).n * lanesOf(r).lw / 2 : r.w / 2)
  const shoulder = (r) => laneHalf(r) * 2 < r.w - 1
  planTapers(roads, nodes)
  for (const r of roads) r.prof = buildProfile(r, laneHalf)
  const endOf = (r, id) => (r.nodes[0] === id ? 0 : r.nodes.at(-1) === id ? 1 : -1)
  const wAt = (r, id) => { const e = endOf(r, id); return e < 0 ? r.w : r.prof.endW[e] }
  const laAt = (r, id) => { const e = endOf(r, id); return e < 0 ? laneHalf(r) * 2 : r.prof.endLA[e] }
  // paint one road's lane lines (sliding / dropping them inside tapers) onto builder B
  const paintWay = (B, r, ranges, elev, dy) => {
    const p = r.prof, { n, lw } = lanesOf(r), len = p.cl.at(-1)
    const tg = r.tp.map((t) => t && lineSet(r, t.n, lanesFor(t.n, t.w).lw))
    for (const L of lineSet(r, n, lw)) {
      let off = L.off, rg = ranges
      if (p.tapered) {
        off = p.pts.map(() => L.off)
        const cuts = []
        r.tp.forEach((t, k) => {
          if (!t) return
          const f = tg[k].find((x) => x.key === L.key), e = k ? p.e1 : p.e0
          let to = L.off
          if (f) to = f.off
          else if (/^d/.test(L.key)) { to = (L.key[1] === 'L' ? -1 : 1) * t.n * lanesFor(t.n, t.w).lw / 2; cuts.push(k ? [len - t.T * 0.15, len + 1] : [-1, t.T * 0.15]) }
          for (let i = 0; i < off.length; i++) off[i] += (to - L.off) * e[i]
        })
        if (cuts.length) rg = cutRanges(ranges, cuts)
      }
      paint(B, offsetLine(p.pts, off), p.cl, rg, L.w, L.kind, L.dash, 12, elev ? p.hy : null, dy)
    }
  }
  const byLevel = new Map()
  for (const r of flatRoads) { const l = levelOf(r); (byLevel.get(l) || byLevel.set(l, []).get(l)).push(r) }
  for (const lvl of [...byLevel.keys()].sort((p, q) => p - q)) {
    const ways = byLevel.get(lvl).sort((p, q) => rankOf(p.hw) - rankOf(q.hw))
    // pavement, in two passes so a light shoulder never covers another road's dark lanes: every way's full width (shoulders
    // light, others dark), round joins where ways meet or bend; then the travelled lanes of the roads that have shoulders
    b.pwv = 0
    const joins = []
    for (const n of nodes.values()) {
      if (n.ways.length < 2 || Math.min(...n.ways.map(levelOf)) !== lvl) continue
      if (n.ways.every(isElev)) continue
      if (n.inc === 2 && n.ways.length === 2) { // a plain continuation: only if it bends
        const dirs = n.ways.map((r) => { const j = r.line.findIndex((q) => q === n.pos); const a = r.line[Math.max(0, j - 1)], c = r.line[Math.min(r.line.length - 1, j + 1)]; return j === 0 ? [c[0] - n.pos[0], c[1] - n.pos[1]] : [n.pos[0] - a[0], n.pos[1] - a[1]] })
        const cs = (dirs[0][0] * dirs[1][0] + dirs[0][1] * dirs[1][1]) / ((hyp(...dirs[0]) * hyp(...dirs[1])) || 1)
        if (cs > 0.985) continue
      }
      joins.push(n)
    }
    for (const r of ways) strip(b, r.prof.pts, r.prof.W, roadKind(r.hw), shoulder(r) ? 0.85 : 0.5, 0)
    for (const n of joins) {
      const top = n.ways.reduce((m, r) => (rankOf(r.hw) > rankOf(m.hw) ? r : m)), wmax = Math.max(...n.ways.map((r) => wAt(r, n.id)))
      disc(b, n.pos, wmax / 2, roadKind(top.hw), n.ways.some(shoulder) ? 0.85 : 0.5, wmax > 12 ? 14 : 8)
    }
    for (const r of ways) if (shoulder(r)) strip(b, r.prof.pts, r.prof.LA, roadKind(r.hw), 0.5, 0)
    for (const n of joins) if (n.ways.some(shoulder)) {
      const top = n.ways.reduce((m, r) => (rankOf(r.hw) > rankOf(m.hw) ? r : m))
      disc(b, n.pos, Math.max(...n.ways.map((r) => laAt(r, n.id))) / 2, roadKind(top.hw), 0.5, 14)
    }
    // paint
    for (const r of ways) {
      if (r.tunnel || !painted(r)) continue
      const cl = cumLen(r.line), len = cl.at(-1)
      if (len < 3) continue
      // no paint inside junctions
      const gaps = []
      r.nodes.forEach((id, i) => {
        const n = nodes.get(id)
        if (n.inc < 3 || n.merge) return
        const others = n.ways.filter((q) => q !== r)
        let T = Math.max(...n.ways.map(laneHalf)) + 2.5
        if (isMw(r.hw) && !isLink(r.hw) && others.every((q) => isMw(q.hw))) T = 0     // ramps merging into a motorway: it keeps its lines
        else if (isLink(r.hw) && others.some((q) => isMw(q.hw) && !isLink(q.hw))) T = 4
        if (T > 0) gaps.push([cl[i] - T, cl[i] + T])
      })
      paintWay(b, r, visible(len, gaps), false, 0)
    }
    b.pwv = 0
  }
  // 3D elevated bridges and their smooth ramped approaches
  if (bridgeB && elevRoads.length) {
    for (const r of elevRoads.sort((p, q) => levelOf(p) - levelOf(q))) {
      drawBridgeStructure(bridgeB, r.prof.pts, r.prof.W, r.w, r.prof.hy)
      strip(bridgeB, r.prof.pts, r.prof.W, roadKind(r.hw), shoulder(r) ? 0.85 : 0.5, 0, r.prof.hy, 0.04)
      if (shoulder(r)) strip(bridgeB, r.prof.pts, r.prof.LA, roadKind(r.hw), 0.5, 0, r.prof.hy, 0.07)
      if (!painted(r)) continue
      const len = r.prof.cl.at(-1)
      if (len < 3) continue
      paintWay(bridgeB, r, [[0, len]], true, shoulder(r) ? 0.12 : 0.09)
    }
    bridgeB.pwv = 0
  }
}

// ---------------------------------------------------------------- runways
// glyphs: 10 m x 18 m, stroke 2 m, built from rectangles [x0, y0, x1, y1] (y up = the landing direction)
const GW = 10, GH = 18, GT = 2
const SEG = { a: [0, GH - GT, GW, GH], g: [0, GH / 2 - GT / 2, GW, GH / 2 + GT / 2], d: [0, 0, GW, GT], f: [0, GH / 2 - GT / 2, GT, GH],
  b: [GW - GT, GH / 2 - GT / 2, GW, GH], e: [0, 0, GT, GH / 2 + GT / 2], c: [GW - GT, 0, GW, GH / 2 + GT / 2] }
const DIGITS = { 0: 'abcdef', 1: '', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }
const GLYPH = {
  ...Object.fromEntries(Object.entries(DIGITS).map(([k, v]) => [k, v.split('').map((s) => SEG[s])])),
  1: [[GW / 2 - GT / 2, 0, GW / 2 + GT / 2, GH], [GW / 2 - GT / 2 - 2.4, GH - 2.4, GW / 2 - GT / 2, GH]],
  4: [[GW - 3.2, 0, GW - 1.2, GH], [0, 5.5, GW, 5.5 + GT], 'diag4'],
  L: [[0, 0, GT, GH], SEG.d],
  C: [SEG.a, SEG.f, SEG.e, SEG.d],
  R: [[0, 0, GT, GH], SEG.a, SEG.g, SEG.b, 'leg'],
}

// One end of a runway: o = the end point, f = the landing direction, r = right of it (pilot's view): pt(s, t)
function endFrame(o, f) { const r = [-f[1], f[0]]; return (s, t) => [o[0] + f[0] * s + r[0] * t, 0, o[1] + f[1] * s + r[1] * t] }

function drawEnd(b, pt, W, len, des) {
  const rect = (s0, s1, t0, t1, k = WHITE) => b.quad(pt(s0, t0), pt(s1, t0), pt(s1, t1), pt(s0, t1), k, 0.5)
  // threshold piano keys
  const cnt = W >= 58 ? 16 : W >= 44 ? 12 : W >= 29 ? 8 : W >= 22 ? 6 : 4, edge = 3, keyW = 1.8
  const pitch = (W - 2 * edge - keyW) / (cnt - 1)
  b.pwv = keyW
  for (let i = 0; i < cnt; i++) { const t = -(W - 2 * edge - keyW) / 2 + i * pitch; rect(12, 42, t - keyW / 2, t + keyW / 2) }
  // designation: letter nearest the threshold, the number beyond it
  const m = /^(\d+)([LRC]?)$/.exec(des)
  b.pwv = GT
  const glyph = (ch, s0, t0) => {
    for (const sg of GLYPH[ch]) {
      if (sg === 'leg') { const x = (u) => t0 - GW / 2 + u; b.quad(pt(s0 + GH / 2, x(3)), pt(s0 + GH / 2, x(5.4)), pt(s0, x(GW)), pt(s0, x(GW - 2.4)), WHITE, 0.5); continue }
      if (sg === 'diag4') { const x = (u) => t0 - GW / 2 + u; b.quad(pt(s0 + GH, x(GW - 3.2)), pt(s0 + GH, x(GW - 1.2)), pt(s0 + 5.5 + GT, x(GT)), pt(s0 + 5.5 + GT, x(0)), WHITE, 0.5); continue }
      rect(s0 + sg[1], s0 + sg[3], t0 - GW / 2 + sg[0], t0 - GW / 2 + sg[2])
    }
  }
  const num = m ? m[1].padStart(2, '0') : des, tot = num.length * GW + (num.length - 1) * 3
  let s = 54
  if (m?.[2]) { glyph(m[2], s, 0); s += GH + 9 }
  if (s + GH < len / 2) for (let i = 0; i < num.length; i++) glyph(num[i], s, -tot / 2 + GW / 2 + i * (GW + 3))
  // aiming point (400 m in on a long runway, 305 m on a short one), then the touchdown-zone bars
  const aim = len > 2400 ? 400 : 305, bar = (s0, s1, t0, t1) => { b.pwv = Math.abs(t1 - t0); rect(s0, s1, t0, t1) }
  if (aim + 45 < len / 2) for (const sd of [-1, 1]) bar(aim, aim + 45, sd * 9, sd * 19)
  const groups = len > 2400 ? [[150, 3], [460, 2], [610, 2], [760, 1], [915, 1]] : [[150, 2], [300, 1]]
  for (const [s0, nb] of groups) {
    if (s0 + 25 > len / 2 - 20 || (s0 > aim - 60 && s0 < aim + 60)) continue
    for (let i = 0; i < nb; i++) for (const sd of [-1, 1]) bar(s0, s0 + 22.5, sd * (4.5 + i * 4.5), sd * (7.5 + i * 4.5))
  }
}

// Joins the OSM ways of one runway (same ref, meeting end to end) into one polyline.
function chain(ways) {
  const eq = (a, c) => a[0] === c[0] && a[1] === c[1]
  let cur = ways.shift().p.slice()
  for (let again = true; again && ways.length;) {
    again = false
    for (let i = 0; i < ways.length; i++) {
      const p = ways[i].p
      if (eq(cur.at(-1), p[0])) cur = cur.concat(p.slice(1))
      else if (eq(cur.at(-1), p.at(-1))) cur = cur.concat(p.slice(0, -1).reverse())
      else if (eq(cur[0], p.at(-1))) cur = p.slice(0, -1).concat(cur)
      else if (eq(cur[0], p[0])) cur = p.slice(1).reverse().concat(cur)
      else continue
      ways.splice(i, 1); again = true; break
    }
  }
  return cur
}

// Merged runways: { ref, w, p0, p1 (the two ends), u (unit p0 -> p1), len, des: [at p0, at p1] }
export function mergeRunways(features, magVar = 13) {
  const groups = new Map()
  for (const f of features) if (f.k === 'runway') (groups.get(f.ref || '?') || groups.set(f.ref || '?', []).get(f.ref || '?')).push(f)
  const out = []
  for (const [ref, ws] of groups) {
    const w = Number(ws[0].w) || 61, pl = chain(ws.map((f) => ({ p: f.p }))), p0 = pl[0], p1 = pl.at(-1)
    const len = hyp(p1[0] - p0[0], p1[1] - p0[1]), u = [(p1[0] - p0[0]) / len, (p1[1] - p0[1]) / len]
    const hdg = (Math.atan2(u[0], -u[1]) * 180 / Math.PI + 360 + magVar) % 360 // magnetic heading flying p0 -> p1
    const parts = ref.split('/'), num = (d) => parseInt(d, 10) * 10
    const dist = (d) => { const x = Math.abs(num(d) - hdg) % 360; return Math.min(x, 360 - x) }
    let des = [Math.round(hdg / 10) % 36 || 36, ((Math.round(hdg / 10) + 18 - 1) % 36) + 1].map(String).map((s) => s.padStart(2, '0'))
    if (parts.length === 2 && parts.every((d) => /^\d/.test(d))) des = dist(parts[0]) <= dist(parts[1]) ? parts : parts.reverse()
    out.push({ ref, w, p0, p1, u, len, des })
  }
  return out
}

// runway surface (a straight rectangle on its axis) and its markings
export function paintRunway(L, lights, rw) {
  const { p0, p1, u, len, w } = rw
  L.runway.pwv = 0
  strip(L.runway, [p0, p1], w, 3, 0.5, 0)
  const bp = L.runwayPaint, r = [-u[1], u[0]], at = (s, t) => [p0[0] + u[0] * s + r[0] * t, p0[1] + u[1] * s + r[1] * t]
  // side stripes
  for (const sd of [-1, 1]) strip(bp, [at(0, sd * (w / 2 - 1.5)), at(len, sd * (w / 2 - 1.5))], 0.9, WHITE, 0.5)
  // centreline dashes: 36 m on, ~24 m off, clear of the numbers
  const span = len - 240, n = Math.max(1, Math.round((span + 24) / 60)), pitch = (span + 24) / n
  for (let k = 0; k < n; k++) strip(bp, [at(120 + k * pitch, 0), at(120 + k * pitch + 36, 0)], 0.9, WHITE, 0.5)
  drawEnd(bp, endFrame(p0, u), w, len, rw.des[0])
  drawEnd(bp, endFrame(p1, [-u[0], -u[1]]), w, len, rw.des[1])
  bp.pwv = 0
  // edge lights every 60 m (only visible at night)
  for (let d = 0; d <= len; d += 60) for (const sd of [-1, 1]) { const q = at(d, sd * w / 2); lights.push(q[0], 1.5, q[1]) }
}

// ---------------------------------------------------------------- taxiways
const TW = 23
export function paintTaxiways(L, taxis, runways, aprons) {
  const lines = taxis.map((p) => clean(p)).filter((p) => p.length > 1)
  // pavement: mitred ribbons, rounded where a way ends
  L.taxi.pwv = 0
  for (const p of lines) { strip(L.taxi, p, TW, 4, 0.5, 0); disc(L.taxi, p[0], TW / 2, 4, 0.5); disc(L.taxi, p.at(-1), TW / 2, 4, 0.5) }
  for (const p of lines) strip(L.taxiLine, p, 0.8, YELLOW, 0.5)
  // edge lines (double, solid), cut where the edge lies inside another taxiway, an apron or a runway
  const grid = new Map(), cell = 40, key = (i, j) => i * 100003 + j
  const segs = []
  lines.forEach((p, wi) => { for (let i = 0; i < p.length - 1; i++) {
    const s = { a: p[i], c: p[i + 1], wi }, i0 = Math.floor(Math.min(s.a[0], s.c[0]) / cell), i1 = Math.floor(Math.max(s.a[0], s.c[0]) / cell)
    const j0 = Math.floor(Math.min(s.a[1], s.c[1]) / cell), j1 = Math.floor(Math.max(s.a[1], s.c[1]) / cell)
    segs.push(s)
    for (let x = i0 - 1; x <= i1 + 1; x++) for (let z = j0 - 1; z <= j1 + 1; z++) { const k = key(x, z); (grid.get(k) || grid.set(k, []).get(k)).push(s) }
  } })
  const dseg = (q, s) => { const dx = s.c[0] - s.a[0], dz = s.c[1] - s.a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((q[0] - s.a[0]) * dx + (q[1] - s.a[1]) * dz) / l2)); return hyp(q[0] - s.a[0] - dx * t, q[1] - s.a[1] - dz * t) }
  const ends = lines.map((p) => [p[0], p.at(-1)])
  // ways that continue this one end to end (a plain chain) don't hide its lines
  const chained = lines.map((p, wi) => new Set(lines.map((q, qi) => qi).filter((qi) => qi !== wi && [0, 1].some((a) => [0, 1].some((c) => hyp(ends[wi][a][0] - ends[qi][c][0], ends[wi][a][1] - ends[qi][c][1]) < 0.5)))))
  const abox = aprons.map((r) => { const xs = r.map((q) => q[0]), zs = r.map((q) => q[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), r] })
  const inApron = (q) => abox.some(([x0, z0, x1, z1, r]) => q[0] > x0 && q[0] < x1 && q[1] > z0 && q[1] < z1 && pip(q, r))
  const inRunway = (q) => runways.some((rw) => { const dx = q[0] - rw.p0[0], dz = q[1] - rw.p0[1], s = dx * rw.u[0] + dz * rw.u[1], t = -dx * rw.u[1] + dz * rw.u[0]; return s > -5 && s < rw.len + 5 && Math.abs(t) < rw.w / 2 + 3 })
  lines.forEach((p, wi) => {
    const cl = cumLen(p), len = cl.at(-1), step = 2.5, gaps = []
    for (const side of [-1, 1]) {
      let gs = null
      for (let s = 0; s <= len + 1e-6; s += step) {
        const a = pointAt(p, cl, Math.max(0, s - 0.5)), c = pointAt(p, cl, Math.min(len, s + 0.5))
        const dx = c[0] - a[0], dz = c[1] - a[1], l = hyp(dx, dz) || 1, e = [a[0] + (-dz / l) * side * 10.8, a[1] + (dx / l) * side * 10.8]
        let hide = inApron(e) || inRunway(e)
        for (let i = -1; i <= 1 && !hide; i++) for (let j = -1; j <= 1 && !hide; j++)
          for (const sg of grid.get(key(Math.floor(e[0] / cell) + i, Math.floor(e[1] / cell) + j)) || []) if (sg.wi !== wi && !chained[wi].has(sg.wi) && dseg(e, sg) < 11.3) { hide = true; break }
        if (hide && gs == null) gs = s; else if (!hide && gs != null) { gaps.push([side, gs - step / 2, s - step / 2]); gs = null }
      }
      if (gs != null) gaps.push([side, gs - step / 2, len + 1])
    }
    for (const side of [-1, 1]) {
      const ranges = visible(len, gaps.filter((g) => g[0] === side).map((g) => [g[1], g[2]]))
      for (const off of [10.5, 11.1]) paint(L.taxiLine, offsetLine(p, side * off), cl, ranges, 0.3, YELLOW)
    }
  })
  // runway hold-short markings, where a taxiway reaches a runway
  const hb = L.runwayPaint
  for (const rw of runways) {
    const hs = Math.max(75, rw.w / 2 + 30)
    const loc = (q) => { const dx = q[0] - rw.p0[0], dz = q[1] - rw.p0[1]; return [dx * rw.u[0] + dz * rw.u[1], -dx * rw.u[1] + dz * rw.u[0]] }
    const inBand = (q) => { const [s, t] = loc(q); return s > 0 && s < rw.len && Math.abs(t) < rw.w / 2 + 6 }
    for (const p of lines) {
      const cl = cumLen(p), len = cl.at(-1), N = Math.max(2, Math.ceil(len / 3)), S = []
      for (let i = 0; i <= N; i++) S.push(pointAt(p, cl, len * i / N))
      const inb = S.map(inBand)
      for (let i = 1; i <= N; i++) {
        if (inb[i] === inb[i - 1]) continue
        // walk away from the runway until the distance from its axis reaches hs
        const step = inb[i] ? -1 : 1
        let j = inb[i] ? i - 1 : i
        for (; j >= 0 && j <= N; j += step) if (Math.abs(loc(S[j])[1]) >= hs) break
        if (j < 0 || j > N) continue
        const a = S[j], c = S[j - step], ta = Math.abs(loc(a)[1]), tc = Math.abs(loc(c)[1]), f = (ta - hs) / (ta - tc || 1)
        const q = [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f]
        const dl = hyp(c[0] - a[0], c[1] - a[1]) || 1, d = [(c[0] - a[0]) / dl, (c[1] - a[1]) / dl] // toward the runway
        const nx = -d[1], nz = d[0]
        for (const [off, dash] of [[-1.05, 0], [-0.35, 0], [0.35, 1], [1.05, 1]]) {
          const c0 = [q[0] + d[0] * off - nx * TW / 2, q[1] + d[1] * off - nz * TW / 2], c1 = [q[0] + d[0] * off + nx * TW / 2, q[1] + d[1] * off + nz * TW / 2]
          if (!dash) strip(hb, [c0, c1], 0.35, YELLOW, 0.5)
          else for (let s = 0.3; s < TW - 0.5; s += 1.8) strip(hb, [[c0[0] + (c1[0] - c0[0]) * s / TW, c0[1] + (c1[1] - c0[1]) * s / TW], [c0[0] + (c1[0] - c0[0]) * (s + 0.9) / TW, c0[1] + (c1[1] - c0[1]) * (s + 0.9) / TW]], 0.35, YELLOW, 0.5)
        }
      }
    }
  }
  hb.pwv = 0; L.taxiLine.pwv = 0
}
// Taxiway overpasses (overpass.js zones): the deck, ramps and piers like a road bridge, with the taxiway's centreline and double edge lines on top.
export function paintTaxiOverpasses(b, zones) {
  for (const { pts, hy, W } of zones) {
    drawBridgeStructure(b, pts, W, W, hy)
    strip(b, pts, W, 4, 0.5, 0, hy, 0.04)
    strip(b, pts, 0.8, YELLOW, 0.5, 0.8, hy, 0.09)
    const cl = cumLen(pts)
    for (const side of [-1, 1]) for (const off of [10.5, 11.1]) paint(b, offsetLine(pts, side * off), cl, [[0, cl.at(-1)]], 0.3, YELLOW, 0, 12, hy, 0.09)
    b.pwv = 0
  }
}
function pip([x, z], r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }

// Runway and taxiway surfaces with their painted markings, as flat geometry (no images). Palette kinds: 3 runway asphalt,
// 4 taxiway asphalt, 7 yellow paint, 10 white paint. Points are [x, z] metres (x east, z south).
import { WHITE, YELLOW, clean, cumLen, offsetLine, strip, disc, pointAt, visible, paint } from './strips.js'
import { drawBridgeStructure } from './roads.js'
import { LAMP } from './nightlights.js'

const hyp = Math.hypot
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
  // lights (night only): white edges that turn amber over the last 600 m, a green threshold, red just inside it, and the approach row
  const edge = (d, t, c, m) => { const q = at(d, t); lights.add(q[0], 0.8, q[1], c, m) }
  for (let d = 0; d <= len; d += 60) for (const sd of [-1, 1]) edge(d, sd * (w / 2 + 1), d < 600 || d > len - 600 ? LAMP.amber : LAMP.white, 3)
  for (const [s0, f] of [[0, 1], [len, -1]]) {
    for (let t = -w / 2; t <= w / 2 + 0.1; t += w / 10) { edge(s0 - 4 * f, t, LAMP.green, 2.6); edge(s0 + 3 * f, t, LAMP.red, 2) }
    for (let k = 1; k <= 14; k++) for (const t of k === 10 ? [-12, -8, -4, 0, 4, 8, 12] : [-2, 2]) edge(s0 - (4 + k * 30) * f, t, LAMP.white, 3)
  }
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

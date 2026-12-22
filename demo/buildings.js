// The airport's own buildings (everything inside the fence that isn't a hand-built terminal): each gets a design for what it is, drawn
// from its real outline and height. Garages are open decks with cars on top, hangars have sliding doors on the apron side, cargo sheds have
// docks and trailers, offices have glass bands, the central plant has stacks and cooling towers, fuel tanks are tanks.
// Palette kinds: 22 concrete, 23 roof membrane, 24 pale cladding, 25 grey cladding, 26 dark opening, 27 garage interior (lit at night), 28 blue, 29 red.
const hyp = Math.hypot
export const CONC = 22, ROOF = 23, PALE = 24, GREY = 25, DARK = 26, DECK = 27, BLUE = 28, RED = 29
const GLASS = 9, METAL = 12, WHITE = 10, YELLOW = 7, TARMAC = 5
const rng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const area = (r) => r.reduce((s, [x, z], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * z }, 0) / 2
const pip = ([x, z], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }

/** What a building is: 'garage' | 'tank' | 'canopy' | 'hangar' | 'plant' | 'cargo' | 'office' | 'small'. f: { k, b, n, h }, A: m2. near: is there apron beside it? */
export function classify(f, A, near) {
  const n = f.n || ''
  if (f.b === 'storage_tank') return 'tank'
  if (f.b === 'roof' || f.b === 'carport') return 'canopy'
  if (/garage/i.test(n) || f.b === 'parking') return 'garage'
  if (f.k === 'hangar' || /hangar/i.test(n)) return 'hangar'
  if (A > 6000 && f.h > 19 && !n) return 'plant' // the heating, cooling and power plant in the middle of the terminals: the only one like it
  if (/administration|hotel|inn|detention|office/i.test(n) || f.b === 'hotel' || f.b === 'commercial' || f.k === 'office') return A > 350 ? 'office' : 'small'
  if (/cargo|express|fedex|dhl|ual|prologis|logistic/i.test(n) || f.b === 'warehouse' || f.b === 'industrial' || A > 2200) return near && f.h > 13 && A > 2500 ? 'hangar' : 'cargo'
  return A > 700 && f.h >= 9 ? 'office' : A > 900 ? 'cargo' : 'small'
}
const ACCENT = [[/DAL|DELTA/i, RED], [/AAL|AMERICAN/i, BLUE], [/DHL|SQ|SINGAPORE/i, YELLOW], [/FEDEX|FEDERAL/i, BLUE], [/ANA|KAL|UAL|JETBLUE/i, BLUE]]

// ---- drawing helpers: everything is quads, their winding doesn't matter (the shader turns normals to the viewer)
function kit(b, ring0, seed) {
  const ring = area(ring0) < 0 ? [...ring0].reverse() : ring0, n = ring.length, r = rng(seed)
  const E = ring.map((a, i) => { const c = ring[(i + 1) % n], l = hyp(c[0] - a[0], c[1] - a[1]) || 1e-6, u = [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; return { a, c, l, u, n: [u[1], -u[0]] } }) // n: outward
  const inset = (d) => ring.map((p, i) => { const e = E[(i + n - 1) % n], f = E[i], mx = e.n[0] + f.n[0], mz = e.n[1] + f.n[1], m = hyp(mx, mz) || 1, k = Math.min(2.2, 1 / Math.max(0.35, (mx * f.n[0] + mz * f.n[1]) / m)); return [p[0] - mx / m * d * k, p[1] - mz / m * d * k] })
  const at = (e, s, o = 0) => [e.a[0] + e.u[0] * s + e.n[0] * o, e.a[1] + e.u[1] * s + e.n[1] * o]
  const panel = (e, s0, s1, y0, y1, o, k, sh = 0.5) => { const p = at(e, s0, o), q = at(e, s1, o); b.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], k, sh) }
  const band = (R, y0, y1, k, sh = 0.5) => { for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; b.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], k, sh) } }
  const ledge = (R, S, y, k, sh = 0.5) => { for (let i = 0; i < R.length; i++) { const j = (i + 1) % R.length; b.quad([R[i][0], y, R[i][1]], [R[j][0], y, R[j][1]], [S[j][0], y, S[j][1]], [S[i][0], y, S[i][1]], k, sh) } }
  // a slab that stands proud of a wall between s0 and s1: front, top and bottom
  const slab = (e, s0, s1, y0, y1, o, k, sh = 0.6) => { panel(e, s0, s1, y0, y1, o, k, sh); for (const y of [y0, y1]) { const p = at(e, s0, 0), q = at(e, s1, 0), P = at(e, s0, o), Q = at(e, s1, o); b.quad([p[0], y, p[1]], [q[0], y, q[1]], [Q[0], y, Q[1]], [P[0], y, P[1]], k, y === y1 ? 0.7 : 0.2) } for (const s of [s0, s1]) { const p = at(e, s, 0), q = at(e, s, o); b.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], k, sh * 0.8) } }
  // the building's main direction: its longest edge
  const main = E.reduce((m, e) => (e.l > m.l ? e : m)), U = main.u, V = [-U[1], U[0]], uv = ring.map((p) => [p[0] * U[0] + p[1] * U[1], p[0] * V[0] + p[1] * V[1]])
  const box = { u0: Math.min(...uv.map((p) => p[0])), u1: Math.max(...uv.map((p) => p[0])), v0: Math.min(...uv.map((p) => p[1])), v1: Math.max(...uv.map((p) => p[1])) }
  const XZ = (u, v) => [U[0] * u + V[0] * v, U[1] * u + V[1] * v]
  const row = (v) => { const xs = []; for (let i = 0; i < n; i++) { const p = uv[i], q = uv[(i + 1) % n]; if ((p[1] > v) !== (q[1] > v)) xs.push(p[0] + (q[0] - p[0]) * (v - p[1]) / (q[1] - p[1])) } xs.sort((p, q) => p - q); const o = []; for (let i = 0; i + 1 < xs.length; i += 2) o.push([xs[i], xs[i + 1]]); return o }
  const solid = (u, v, lu, lv, y0, y1, wall, top, sh = 0.5) => { const p = XZ(u - lu / 2, v), q = XZ(u + lu / 2, v); b.box(p, q, lv, y0, y1, wall, top, sh) }
  const fits = (u, v, lu, lv) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([i, j]) => pip(XZ(u + i * lu / 2, v + j * lv / 2), ring))
  const cyl = (x, z, rad, y0, y1, k, top, sh = 0.5, m = 14) => { for (let i = 0; i < m; i++) { const a = i / m * 6.28319, c = (i + 1) / m * 6.28319, p = [x + Math.cos(a) * rad, z + Math.sin(a) * rad], q = [x + Math.cos(c) * rad, z + Math.sin(c) * rad]; b.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], k, sh); if (top != null) b.tri([x, y1, z], [p[0], y1, p[1]], [q[0], y1, q[1]], top, sh) } }
  return { b, ring, E, n, r, inset, at, panel, band, ledge, slab, main, U, V, XZ, box, row, solid, fits, cyl }
}
// a flat roof: membrane set behind a parapet
function roof(q, h, k = ROOF, up = 0.9, cap = CONC) {
  const { b, ring } = q, I = q.inset(0.45)
  q.band(ring, h, h + up, cap, 0.6); q.band(I, h, h + up, cap, 0.3); q.ledge(ring, I, h + up, cap, 0.85); b.polygon(ring, h, k, 0.25 + q.r() * 0.5)
}
// rooftop units: air handlers with a dark intake, ducts, vents. used: boxes already on the roof
function units(q, h, count, used = []) {
  const { r, box } = q
  for (let t = 0; count > 0 && t < 90; t++) {
    const lu = 3 + r() * 5, lv = 2.4 + r() * 2.2, u = box.u0 + 4 + r() * (box.u1 - box.u0 - 8), v = box.v0 + 4 + r() * (box.v1 - box.v0 - 8), y = 1.6 + r() * 1.4
    if (!q.fits(u, v, lu + 5, lv + 5) || used.some((o) => Math.abs(o[0] - u) < (o[2] + lu) / 2 + 1.5 && Math.abs(o[1] - v) < (o[3] + lv) / 2 + 1.5)) continue
    used.push([u, v, lu, lv]); count--
    q.solid(u, v, lu, lv, h + 0.3, h + y, METAL, METAL, 0.4 + r() * 0.5); q.solid(u, v, lu * 0.6, lv + 0.1, h + 0.9, h + y * 0.7, GREY, GREY, 0.1)
    if (r() < 0.5 && q.fits(u + lu, v, lu + 8, 2)) q.solid(u + lu / 2 + 3, v, 6, 0.9, h + 0.4, h + 1.1, METAL, METAL, 0.7)
  }
}
const skylights = (q, h, pitch, used) => { // rows of skylight strips along the building
  const { box } = q
  for (let v = box.v0 + pitch / 2; v < box.v1 - 3; v += pitch) for (const [a, c] of q.row(v)) for (let u = a + 9; u < c - 9; u += 14) if (q.fits(u, v, 9, 3)) { q.solid(u, v, 8, 1.7, h, h + 0.7, METAL, 6, 0.6); used.push([u, v, 8, 1.7]) }
}
// parked cars: filled by spots(); main.js draws them all as one instanced mesh
export function createLots() { return { cars: [], add(x, y, z, yaw) { this.cars.push([x, y, z, yaw]) } } }

const DRAW = {
  garage(q, h, ctx) {
    const { b, r } = q, L = Math.max(2, Math.round(h / 3.4)), lh = h / L, I = q.inset(2.2)
    q.band(I, 0, h, DECK, 0.5) // what you see between the decks
    for (let k = 0; k <= L; k++) {
      const y = k * lh; if (k) { q.band(q.ring, y - 0.4, y + (k === L ? 1.1 : 0.85), CONC, 0.62); q.ledge(q.ring, I, y - 0.4, CONC, 0.1) }
      if (k < L && k) q.ledge(q.ring, I, y + 0.02, CONC, 0.35)
    }
    q.ledge(q.ring, q.inset(0.35), h + 1.1, CONC, 0.9); q.band(q.inset(0.35), h, h + 1.1, CONC, 0.3)
    for (const e of q.E) { const m = Math.max(1, Math.round(e.l / 8.5)); if (e.l > 3) for (let i = 0; i <= m; i++) { const p = q.at(e, e.l * i / m, -0.35); b.box([p[0] - 0.35 * e.u[0], p[1] - 0.35 * e.u[1]], [p[0] + 0.35 * e.u[0], p[1] + 0.35 * e.u[1]], 0.7, 0, h, CONC, CONC, 0.45) } }
    b.polygon(q.ring, h, TARMAC, 0.6)
    // stair towers near the corners furthest apart
    const used = [], { box } = q
    for (const [i, j] of [[0, 0], [1, 1], [1, 0]]) for (let t = 0; t < 14; t++) { const u = i ? box.u1 - 6 - t * 3 : box.u0 + 6 + t * 3, v = j ? box.v1 - 6 - t : box.v0 + 6 + t; if (!q.fits(u, v, 7, 7) || used.some((o) => hyp(o[0] - u, o[1] - v) < 30)) continue; q.solid(u, v, 6, 5.5, h, h + 3.8, GLASS, ROOF, 0.6); q.solid(u, v, 6.6, 6.1, h + 3.8, h + 4.2, CONC, CONC, 0.8); used.push([u, v, 9, 9]); break }
    // bays: double rows 17 m apart across the roof
    const old = b.pwv
    for (let v = box.v0 + 7; v < box.v1 - 6; v += 17) for (const [a, c] of q.row(v)) for (let u = a + 4; u < c - 4; u += 2.7) for (const s of [-2.6, 2.6]) {
      if (!q.fits(u, v + s, 3.4, 6) || used.some((o) => Math.abs(o[0] - u) < o[2] / 2 + 1.4 && Math.abs(o[1] - v - s) < o[3] / 2 + 2.6)) continue
      const p = q.XZ(u - 1.35, v), w = q.XZ(u - 1.35, v + s * 1.95), d = [q.U[0] * 0.07, q.U[1] * 0.07], y = h + 0.05
      b.pwv = 0.14; b.quad([p[0] - d[0], y, p[1] - d[1]], [p[0] + d[0], y, p[1] + d[1]], [w[0] + d[0], y, w[1] + d[1]], [w[0] - d[0], y, w[1] - d[1]], WHITE, 0.5); b.pwv = 0
      if (r() < 0.62) { const c2 = q.XZ(u, v + s); ctx.lots.add(c2[0], h + 0.05, c2[1], Math.atan2(-q.V[1], q.V[0]) + (s > 0 ? Math.PI : 0)) }
    }
    b.pwv = old
    for (let v = box.v0 + 7; v < box.v1 - 6; v += 34) for (const [a, c] of q.row(v)) for (let u = a + 14; u < c - 10; u += 34) if (q.fits(u, v, 2, 2)) { const p = q.XZ(u, v); q.solid(u, v, 0.25, 0.25, h, h + 6, METAL, METAL, 0.3); q.solid(u, v, 0.3, 2.6, h + 5.9, h + 6.15, METAL, METAL, 0.4); ctx.lamp?.(p[0], h + 5.8, p[1]) }
  },
  hangar(q, h, ctx, f) {
    const { b, r } = q, acc = ACCENT.find(([re]) => re.test(f.n || ''))?.[1] ?? (r() < 0.5 ? BLUE : GREY), used = []
    q.band(q.ring, 0, 1.3, CONC, 0.4); q.band(q.ring, 1.3, h - 1.8, PALE, 0.55); q.band(q.ring, h - 1.8, h, acc, 0.5)
    // doors: on the longest side that faces the apron
    const doors = q.E.filter((e) => e.l > 28 && [8, 22].some((o) => ctx.onApron(q.at(e, e.l / 2, o)))).sort((e, g) => g.l - e.l).slice(0, 2)
    for (const e of doors) {
      const s0 = Math.max(3, e.l * 0.06), s1 = e.l - s0, H = Math.min(h * 0.8, h - 2.6), m = Math.max(2, Math.round((s1 - s0) / 9)), w = (s1 - s0) / m, open = Math.floor(r() * m)
      for (let s = 12; s < e.l; s += 34) { const p = q.at(e, s, 0.8), w = q.at(e, s, 16); ctx.flood(p[0], h - 0.4, p[1], w[0], w[1]) }
      q.slab(e, s0 - 0.8, s1 + 0.8, H, H + 0.8, 0.9, CONC, 0.7)
      for (let i = 0; i < m; i++) {
        const a = s0 + i * w, c = a + w, o = i % 2 ? 0.25 : 0.55
        if (i === open && r() < 0.6) { q.panel(e, a, c, 0, H, 0.12, DECK, 0.5); continue } // one leaf slid open: the lit bay behind
        q.panel(e, a, c, 0, H, o, GREY, i % 2 ? 0.45 : 0.75); q.panel(e, a + 0.7, c - 0.7, H * 0.68, H * 0.82, o + 0.06, 6, 0.6)
        q.panel(e, a - 0.12, a + 0.12, 0, H, 0.62, CONC, 0.2)
      }
    }
    for (const e of q.E) if (!doors.includes(e) && e.l > 14) { // a lean-to of offices: a window strip and doors
      q.panel(e, 2.5, e.l - 2.5, h * 0.52, h * 0.52 + 1.6, 0.08, 6, 0.6); for (let s = 6; s < e.l - 5; s += 22) q.panel(e, s, s + 3.4, 0, 3.8, 0.1, r() < 0.6 ? GREY : DARK, 0.6)
    }
    roof(q, h); skylights(q, h, 15, used); units(q, h, 3 + Math.min(7, Math.floor(ctx.A / 1800)), used)
  },
  cargo(q, h, ctx, f) {
    const { b, r } = q, wall = r() < 0.5 ? PALE : GREY, acc = ACCENT.find(([re]) => re.test(f.n || ''))?.[1] ?? [BLUE, GREY, CONC, RED][Math.floor(r() * 4)], used = []
    q.band(q.ring, 0, 1.2, CONC, 0.4); q.band(q.ring, 1.2, h, wall, 0.55); for (const e of q.E) if (e.l > 4) q.slab(e, 0, e.l, h - 1.9, h - 1, 0.12, acc, 0.55)
    // docks along the long sides away from the apron (or on both, if it has none)
    const long = q.E.filter((e) => e.l > 24).sort((e, g) => g.l - e.l).slice(0, 4)
    for (const e of long) {
      const air = ctx.onApron(q.at(e, e.l / 2, 12)), step = air ? 9 : 5.2
      for (let s = 10; s < e.l; s += 40) { const p = q.at(e, s, 0.6), w = q.at(e, s, 12); ctx.flood(p[0], Math.min(h - 0.4, 8), p[1], w[0], w[1]) }
      if (h > 6.5) q.slab(e, 3, e.l - 3, 4.7, 4.95, air ? 1.2 : 2, CONC, 0.7)
      for (let s = 5; s < e.l - 7; s += step) {
        q.panel(e, s, s + (air ? 5 : 3), air ? 0 : 1.1, 4.3, 0.1, r() < 0.2 ? DARK : WHITE, 0.35); q.panel(e, s - 0.25, s, 0.6, 4.4, 0.16, DARK, 0.4); q.panel(e, s + (air ? 5 : 3), s + (air ? 5.25 : 3.25), 0.6, 4.4, 0.16, DARK, 0.4)
        const p = q.at(e, s + 1.5, 7.4), far = q.at(e, s + 1.5, 15)
        if (!air && r() < 0.34 && ctx.free(p) && ctx.free(far) && ctx.free(q.at(e, s + 1.5, 1.5))) { // a trailer backed up to it
          const a = q.at(e, s + 1.5, 0.9), c = q.at(e, s + 1.5, 13.4); b.box(a, c, 2.6, 1.15, 4, WHITE, WHITE, r() < 0.7 ? 0.6 : 0.2); b.box(q.at(e, s + 1.5, 9), q.at(e, s + 1.5, 13), 2.3, 0, 1.15, DARK, DARK, 0.3)
        }
      }
    }
    if (h > 8) for (const e of q.E) if (e.l > 9 && !long.includes(e)) q.panel(e, 1.5, e.l - 1.5, h * 0.55, h * 0.55 + 1.5, 0.08, 6, 0.6)
    roof(q, h, ROOF, 0.8); skylights(q, h, 18, used); units(q, h, 2 + Math.min(9, Math.floor(ctx.A / 1500)), used)
  },
  office(q, h, ctx) {
    const { r } = q, fl = Math.max(1, Math.round(h / 3.8)), lh = h / fl, glassy = h > 13 || r() < 0.4, used = []
    q.band(q.ring, 0, h, glassy ? GLASS : 1, 0.4 + r() * 0.3)
    for (const e of q.E) { if (e.l < 0.6) continue; for (let k = 0; k <= fl; k++) q.slab(e, 0, e.l, Math.max(0, k * lh - 0.55), Math.min(h, k * lh + 0.55), 0.22, CONC, 0.65); const m = Math.round(e.l / 7); for (let i = 0; i <= m && e.l > 5; i++) q.slab(e, Math.max(0, e.l * i / m - 0.3), Math.min(e.l, e.l * i / m + 0.3), 0, h, 0.34, CONC, 0.55) }
    const e = q.main, s = e.l * (0.35 + r() * 0.3); if (e.l > 16) { q.slab(e, s - 4, s + 4, 3.1, 3.5, 3, CONC, 0.8); q.panel(e, s - 2.6, s + 2.6, 0, 3, 0.4, 6, 0.8) } // the entrance
    roof(q, h, ROOF, 1.1)
    const { box } = q, u = (box.u0 + box.u1) / 2, v = (box.v0 + box.v1) / 2, lu = Math.min(16, (box.u1 - box.u0) * 0.35), lv = Math.min(9, (box.v1 - box.v0) * 0.4)
    if (ctx.A > 500 && q.fits(u, v, lu + 3, lv + 3)) { q.solid(u, v, lu, lv, h, h + 3.4, PALE, ROOF, 0.5); used.push([u, v, lu, lv]) }
    units(q, h, 2 + Math.min(6, Math.floor(ctx.A / 600)), used)
  },
  plant(q, h, ctx) { // heating, cooling and power for the terminals
    const { b, box, r } = q, used = []
    q.band(q.ring, 0, 1.5, CONC, 0.4); q.band(q.ring, 1.5, h, PALE, 0.5)
    for (const e of q.E) if (e.l > 12) { // tall glazed bays showing the machinery, between ribs
      const m = Math.max(1, Math.round(e.l / 11)), w = e.l / m
      for (let i = 0; i < m; i++) { const a = i * w; if (i % 3 !== 2) { q.panel(e, a + 1.2, a + w - 1.2, 2.2, h - 4, 0.1, GLASS, 0.6); for (let k = 1; k < 4; k++) q.panel(e, a + 1.2, a + w - 1.2, 2.2 + (h - 6.2) * k / 4 - 0.12, 2.2 + (h - 6.2) * k / 4 + 0.12, 0.18, CONC, 0.6) } else for (let y = 3; y < h - 5; y += 1.1) q.panel(e, a + 1.4, a + w - 1.4, y, y + 0.55, 0.14, GREY, 0.2); q.slab(e, Math.max(0, a - 0.35), a + 0.35, 0, h, 0.5, CONC, 0.6) }
      q.slab(e, 0, e.l, h - 2.6, h - 1.5, 0.2, BLUE, 0.5)
    }
    roof(q, h)
    // exhaust stacks in a row, then the cooling towers: louvred boxes with fan rings
    let best = null; for (let v = box.v0 + 8; v < box.v1 - 8; v += 4) for (const [a, c] of q.row(v)) if (!best || c - a > best[1] - best[0]) if (q.fits((a + c) / 2, v, (c - a) * 0.8, 10)) best = [a, c, v]
    if (best) {
      const [a, c, v] = best
      for (let i = 0; i < 4; i++) { const u = a + 12 + i * 9; if (!q.fits(u, v, 6, 6)) continue; const p = q.XZ(u, v); q.solid(u, v, 6, 6, h, h + 3, METAL, METAL, 0.5); q.cyl(p[0], p[1], 1.5, h + 3, h + 19, CONC, DARK, 0.6); q.cyl(p[0], p[1], 1.58, h + 15.5, h + 17.4, RED, null, 0.5); ctx.beacon?.(p[0], h + 19.4, p[1]); used.push([u, v, 7, 7]) }
      for (const dv of [0, 13, -13]) for (let u = a + 54; u < c - 8; u += 11.5) { if (!q.fits(u, v + dv, 12, 12)) continue; const p = q.XZ(u, v + dv); q.solid(u, v + dv, 10, 10, h + 0.6, h + 5.2, GREY, CONC, 0.5); q.solid(u, v + dv, 10.1, 10.1, h + 1.2, h + 2.8, DARK, DARK, 0.4); q.cyl(p[0], p[1], 3.5, h + 5.2, h + 6.6, CONC, DARK, 0.7); used.push([u, v + dv, 11, 11]) }
    }
    units(q, h, 8, used)
  },
  tank(q, h, ctx) {
    const c = [q.ring.reduce((s, p) => s + p[0], 0) / q.n, q.ring.reduce((s, p) => s + p[1], 0) / q.n], R = Math.sqrt(ctx.A / Math.PI), m = R > 8 ? 24 : 12, y = h < 7.1 && R > 6 ? Math.min(14, 6 + R * 0.35) : h
    q.cyl(c[0], c[1], R, 0, y, PALE, null, 0.7, m); q.cyl(c[0], c[1], R + 0.12, y - 0.7, y, CONC, null, 0.5, m); if (R > 5) q.cyl(c[0], c[1], R + 0.08, y * 0.45, y * 0.45 + 0.3, CONC, null, 0.35, m)
    for (let i = 0; i < m; i++) { const a = i / m * 6.28319, d = (i + 1) / m * 6.28319; q.b.tri([c[0], y + R * 0.1, c[1]], [c[0] + Math.cos(a) * R, y, c[1] + Math.sin(a) * R], [c[0] + Math.cos(d) * R, y, c[1] + Math.sin(d) * R], ROOF, i % 2 ? 0.4 : 0.65) }
    if (R > 6) for (let i = 0; i < 9; i++) { const a = i * 0.13, d = a + 0.13, y0 = y * i / 9, y1 = y * (i + 1) / 9, o = R + 0.9; q.b.quad([c[0] + Math.cos(a) * R, y0, c[1] + Math.sin(a) * R], [c[0] + Math.cos(a) * o, y0, c[1] + Math.sin(a) * o], [c[0] + Math.cos(d) * o, y1, c[1] + Math.sin(d) * o], [c[0] + Math.cos(d) * R, y1, c[1] + Math.sin(d) * R], METAL, 0.3) } // the stair winding up it
  },
  canopy(q, h, ctx) {
    const { b, box } = q, y = Math.max(4.6, Math.min(h, 7)); q.band(q.ring, y - 0.8, y, CONC, 0.7); b.polygon(q.ring, y, ROOF, 0.6); b.polygon(q.ring, y - 0.8, CONC, 0.2)
    for (let v = box.v0 + 2; v < box.v1 - 1; v += Math.max(5, (box.v1 - box.v0 - 4) / 2)) for (const [a, c] of q.row(v)) for (let u = a + 2; u < c - 1; u += 8) if (q.fits(u, v, 0.8, 0.8)) q.solid(u, v, 0.45, 0.45, 0, y - 0.8, METAL, METAL, 0.5)
    ctx.pool?.(...q.XZ((box.u0 + box.u1) / 2, (box.v0 + box.v1) / 2))
  },
  small(q, h, ctx) {
    const { r } = q, wall = [1, 1, PALE, GREY][Math.floor(r() * 4)]
    q.band(q.ring, 0, 0.6, CONC, 0.35); q.band(q.ring, 0.6, h, wall, 0.3 + r() * 0.5); const e = q.main; if (e.l > 5) q.panel(e, e.l * 0.4, e.l * 0.4 + 1.6, 0, 2.4, 0.1, DARK, 0.5)
    if (wall !== 1) for (const e of q.E) if (e.l > 7) q.panel(e, 1.2, e.l - 1.2, Math.min(h - 1.6, 1.5), Math.min(h - 0.6, 2.9), 0.07, 6, 0.6)
    roof(q, h, ROOF, 0.5); if (ctx.A > 120) units(q, h, 1 + Math.floor(ctx.A / 260))
  },
}

/** Draws one building into b. ctx: { onApron(p), free(p) (nothing in the way at ground level), lots, lamp(x, y, z), beacon(x, y, z), pool(x, z) }. Returns its height. */
export function drawBuilding(b, f, ring, h, seed, ctx) {
  const q = kit(b, ring, Math.floor(seed * 1e6) + 7); ctx = { ...ctx, A: Math.abs(area(ring)) }
  const X = q.ring.map((p) => p[0]), Z = q.ring.map((p) => p[1]), c = [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Z) + Math.max(...Z)) / 2], d = q.ring.map((p) => hyp(p[0] - c[0], p[1] - c[1])), round = q.n >= 8 && Math.max(...d) / Math.min(...d) < 1.14 && ctx.A < 4000 // a circle: a tank, labelled or not
  const near = q.E.some((e) => e.l > 20 && ctx.onApron(q.at(e, e.l / 2, 14))), type = round ? 'tank' : classify({ ...f, h }, ctx.A, near)
  if (type === 'hangar' && h < 10) h = ctx.A > 2500 ? 16 : 11
  DRAW[type](q, h, ctx, f)
  return h
}

/** Surface car parks: bays along the mapped aisles, some with cars. ways: roads; taken(x, z): is there a road, or a building? */
export function drawLot(b, ring, holes, ways, taken, lots, seed) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), B = [Math.min(...xs) - 9, Math.min(...zs) - 9, Math.max(...xs) + 9, Math.max(...zs) + 9]
  return bays(b, ways.filter((w) => w.hw === 'service' && !w.tunnel && !w.bridge && w.line.some(([x, z]) => x > B[0] && x < B[2] && z > B[1] && z < B[3])), (p) => pip(p, ring) && !holes.some((h) => pip(p, h)), taken, lots, seed)
}
/** Aisles the map has no car park around: they get their own paving, then bays. parks: the mapped car parks. */
export function drawAisles(b, ways, parks, taken, lots) {
  const out = (p) => !parks.some(([r]) => pip(p, r)), list = ways.filter((w) => { const m = w.line[w.line.length >> 1]; return hyp(...m) < 3400 && out(m) })
  for (const w of list) for (let i = 0; i + 1 < w.line.length; i++) { const [p, q] = [w.line[i], w.line[i + 1]], l = hyp(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], h = w.w / 2 + 6, e = 0.4; b.quad([p[0] - u[0] * e - u[1] * h, 0.04, p[1] - u[1] * e + u[0] * h], [q[0] + u[0] * e - u[1] * h, 0.04, q[1] + u[1] * e + u[0] * h], [q[0] + u[0] * e + u[1] * h, 0.04, q[1] + u[1] * e - u[0] * h], [p[0] - u[0] * e + u[1] * h, 0.04, p[1] - u[1] * e - u[0] * h], TARMAC, 0.3) }
  return bays(b, list, out, (x, z) => taken([x, z]), lots, 0.41)
}
function bays(b, ways, inside, taken, lots, seed) {
  const r = rng(Math.floor(seed * 1e6) + 3), old = b.pwv, used = new Map(), key = (x, z) => `${Math.floor(x / 5)},${Math.floor(z / 5)}`
  const clash = (x, z) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of used.get(key(x + i * 5, z + j * 5)) || []) if (hyp(p[0] - x, p[1] - z) < 2.55) return true; return false }
  const full = 0.35 + r() * 0.45
  let n = 0
  for (const w of ways) {
    let left = 1.5
    for (let i = 0; i + 1 < w.line.length; i++) {
      const a = w.line[i], c = w.line[i + 1], l = hyp(c[0] - a[0], c[1] - a[1]); if (l < 0.05) continue
      const u = [(c[0] - a[0]) / l, (c[1] - a[1]) / l], v = [-u[1], u[0]]
      for (; left < l; left += 2.75) for (const s of [-1, 1]) {
        const o = s * (w.w / 2 + 3.1), x = a[0] + u[0] * left + v[0] * o, z = a[1] + u[1] * left + v[1] * o, back = [x + v[0] * s * 2.4, z + v[1] * s * 2.4], front = [x - v[0] * s * 1.6, z - v[1] * s * 1.6]
        if (!inside([x, z]) || !inside(back) || clash(x, z) || taken(x, z) || taken(...back) || taken(...front)) continue
        if (++n % 26 === 13) lots.lamp?.(x + v[0] * s * 2.7, z + v[1] * s * 2.7)
        const k = key(x, z); (used.get(k) || used.set(k, []).get(k)).push([x, z])
        for (const t of [-1.375, 1.375]) { const p = [x + u[0] * t, z + u[1] * t], d = [u[0] * 0.06, u[1] * 0.06], A = [p[0] - v[0] * 2.4, p[1] - v[1] * 2.4], C = [p[0] + v[0] * 2.4, p[1] + v[1] * 2.4]; b.pwv = 0.12; b.quad([A[0] - d[0], 0.06, A[1] - d[1]], [A[0] + d[0], 0.06, A[1] + d[1]], [C[0] + d[0], 0.06, C[1] + d[1]], [C[0] - d[0], 0.06, C[1] - d[1]], WHITE, 0.5) }
        if (r() < full) lots.add(x, 0.05, z, Math.atan2(-v[1] * s, v[0] * s) + (r() < 0.25 ? Math.PI : 0))
      }
      left -= l
    }
  }
  b.pwv = old
  return n
}

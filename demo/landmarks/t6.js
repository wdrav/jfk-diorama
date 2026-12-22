// JFK Terminal 6 (new, JetBlue / JFK Millennium Partners; first phase 2026). Rebuilt from the owner's press renderings, see t6.spec.md.
// Origin = ground level at ORIGIN = [-150, -760] (ring centroid). World axes: +x east, +z south, +y up.
// Plan frame (u, v): u runs along the concourse (NW -> SE, 38.75 deg south of east) from the ring's NW corner P0, v is perpendicular
// (v > 0 = landside / south-west, v < 0 = airside / north-east). The OSM ring (jfk_airport.json 14306) is cut into stepped flat-roof
// zones (low landside strip -> higher airside), carrying solar-panel fields, skylights, plant, a raised oculus pavilion and a wave canopy.
import { face, earClip, ringOut, ringArea, scanX, sub, cross, dot, add, mul, UP, DOWN, tube } from './kit.js'

export const ORIGIN = [-150, -760]
export const SOURCES = [{ file: 'jfk_airport.json', index: 14306, k: 'terminal', n: 'Terminal 6', vertices: 37 }]
// the ramp in front of the west wing, where Terminal 7 stood (still a gap in OSM's aprons)
export const APRON = [[-255, -876], [-303, -860], [-471, -847], [-496, -849], [-496, -960], [-470, -985], [-400, -1000], [-250, -1000]]
export const FOOTPRINT = () => RING // with the west wing: the walls jet bridges start from (main.js)
export const REPLACES = [[37, [-153.7, -760.4]]] // main.js matches the ring without its closing vertex (36 pts): centroid of those, within 3 m

// OSM footprint in scene coordinates (closing vertex dropped)
// the west wing (gates 607-609) isn't in OSM yet: its far end, two points between the last airside and landside corners, is from the renderings
const RING = [[-33.1, -735.6], [-40.9, -740.2], [-37.6, -745.6], [-55.9, -756.6], [-52.5, -760.9], [-63.0, -769.4], [-31.9, -806.4], [-55.1, -826.0], [-86.7, -788.6], [-95.8, -796.0], [-104.7, -785.4], [-244.1, -819.0], [-237.1, -849.3], [-260.8, -854.7], [-254.4, -882.5], [-262.1, -884.2], [-265.2, -871.0], [-268.3, -857.6], [-268.6, -856.5], [-303.2, -864.4], [-470, -851], [-472, -823], [-314.6, -815.1], [-305.6, -813.0], [-306.8, -807.6], [-279.9, -801.5], [-284.3, -782.5], [-132.5, -659.8], [-98.6, -632.5], [-117.4, -609.7], [-125.4, -599.9], [-118.8, -594.5], [-69.3, -656.9], [-71.5, -658.6], [-74.0, -660.7], [-77.9, -663.9], [-81.4, -666.8], [-53.7, -703.0]]

const P0 = [-284.3, -782.5]
const U = [0.7798667, 0.6259456], V = [-0.6259456, 0.7798667]
const toXZ = (u, v) => [P0[0] + u * U[0] + v * V[0], P0[1] + u * U[1] + v * V[1]] // scene coords
const W = (u, v, y) => { const [x, z] = toXZ(u, v); return [x - ORIGIN[0], y, z - ORIGIN[1]] }
const dirW = (du, dv) => [du * U[0] + dv * V[0], 0, du * U[1] + dv * V[1]]
const toUV = ([x, z]) => [(x - P0[0]) * U[0] + (z - P0[1]) * U[1], (x - P0[0]) * V[0] + (z - P0[1]) * V[1]]
const RING_UV = ringOut(RING.map(toUV))

// ---- roof zones [u0, u1, v0, v1, roof height m, name]; heights: counted storeys in the renderings (~6 m ground floor, ~4.5 m upper), OSM h = 20 at the head end
const ZONES = [
  [-320, -100, -200, 300, 8.5], [-100, 0, 60, 300, 8.5], // west wing
  [-100, 0, -30, 60, 8.5], [-100, 0, -200, -30, 9], // NW lobe (low gate arm)
  [0, 62, -30, 60, 9], [0, 62, -50, -30, 11], [0, 62, -200, -50, 12.5], // west concourse
  [62, 150, -30, 60, 12], [62, 150, -62, -30, 14.5], [62, 150, -200, -62, 17], // central hall
  [150, 194.3, -30, 60, 13], [150, 194.3, -62, -30, 16], [150, 194.3, -130, -62, 18.5], [150, 182, -200, -130, 11], // east hall + north pier
  [194.3, 250, -30, 10, 14], [194.3, 250, -62, -30, 17], [194.3, 250, -200, -62, 20], [194.3, 250, 10, 60, 15.4, 11.6], // head end (T5 connector side) + the walkway to the AirTrain, which stands over the kerb roads (6th value: its underside)
]
const clipHalf = (poly, f) => {
  const out = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], c = poly[(i + 1) % poly.length], fa = f(a), fc = f(c)
    if (fa >= 0) out.push(a)
    if (fa >= 0 !== fc >= 0) { const t = fa / (fa - fc); out.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]) }
  }
  return out
}
const simplify = (r) => r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length]; return Math.abs((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) > 0.3 })
const ZP = ZONES.map(([u0, u1, v0, v1, H, y0 = 0]) => {
  let p = RING_UV
  p = clipHalf(p, (q) => q[0] - u0); p = clipHalf(p, (q) => u1 - q[0]); p = clipHalf(p, (q) => q[1] - v0); p = clipHalf(p, (q) => v1 - q[1])
  p = p.length >= 3 ? simplify(ringOut(p)) : []
  return { poly: p, H, y0 }
}).filter((z) => z.poly.length >= 3 && Math.abs(ringArea(z.poly)) > 4)
const inPoly = (r, [x, y]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const zoneAt = (u, v) => ZP.find((z) => !z.y0 && inPoly(z.poly, [u, v]))
const Hat = (u, v) => { const z = zoneAt(u, v); return z ? z.H : 0 }

export const PRISMS = () => [...ZP.map((z) => [z.poly.map(([u, v]) => toXZ(u, v)), z.H]), [[[152, -98], [180, -98], [180, -70], [152, -70]].map(([u, v]) => toXZ(u, v)), 22.5]]

// ---- features in plan (u, v) ---------------------------------------------------------------------------------------------
const PAV = [152, 180, -98, -70, 22.5] // raised square oculus pavilion (u0,u1,v0,v1,top)
const OCULI = [[93, -46, 7.2, null], [166, -84, 6.2, 22.5]] // [u, v, radius, y override]
const SKY = [] // flat skylight strips [u0,u1,v0,v1]
for (let k = 0; k < 4; k++) if (k !== 1) SKY.push([68 + k * 21, 83 + k * 21, -47.6, -44.4])
SKY.push([158, 176, -47.6, -44.4], [158, 176, -40, -36.8], [205, 222, -47.6, -44.4], [205, 222, -41, -37.8], [14, 30, -41, -38])
const PLANT = [ // [u, v, wu, wv, h]
  [74, -74, 5, 3.6, 2.2], [92, -78, 6, 3.2, 1.8], [110, -74, 4.5, 3.6, 2.4], [127, -80, 5.5, 3.4, 1.8],
  [160, -118, 5, 3.4, 2.2], [176, -116, 6, 3.4, 1.8], [200, -88, 5, 3.6, 2.2], [222, -96, 5.5, 3.4, 2.4], [226, -70, 4, 3, 1.6],
  [18, -66, 4.5, 3.2, 1.8], [44, -70, 5, 3.4, 2.0], [-20, -48, 4, 3, 1.4], [30, -34, 3.6, 2.6, 1.3],
]
const OBST = [ // solar rows keep out of these rectangles (u0,u1,v0,v1)
  ...SKY, PAV.slice(0, 4),
  ...OCULI.map(([u, v, r]) => [u - r - 1.2, u + r + 1.2, v - r - 1.2, v + r + 1.2]),
  ...PLANT.map(([u, v, a, b]) => [u - a / 2, u + a / 2, v - b / 2, v + b / 2]),
]

export default function build(b, opts = {}) {
  const F = (pts, kind, dir, shade) => {
    const n = pts.length === 3 ? cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])) : cross(sub(pts[2], pts[0]), sub(pts[3], pts[1]))
    let d = dir
    if (typeof dir === 'function') d = dir(mul(pts.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / pts.length))
    const p = dot(n, d) >= 0 ? pts : [...pts].reverse()
    p.length === 3 ? b.tri(p[0], p[1], p[2], kind, shade) : b.quad(p[0], p[1], p[2], p[3], kind, shade)
  }
  const PANEL = 12 // palette slot of the solar fields: slot 5 (apron grey) is the only mid-dark slot; 12/13 are too pale to read (see spec)
  const bay = (i) => 0.3 + 0.4 * (((i * 7 + 3) % 5) / 4)

  // wall strip along uv edge a->c between heights ya..yb, with outward normal n (uv)
  function wallStrip(a, c, ya, yb, kind, nrm, shade) {
    F([W(a[0], a[1], ya), W(c[0], c[1], ya), W(c[0], c[1], yb), W(a[0], a[1], yb)], kind, nrm, shade)
  }
  // ---- zones: roof, exterior walls, glazed steps
  ZP.forEach((z, zi) => {
    const r = z.poly, H = z.H
    for (const [i, j, k] of earClip(r)) F([W(r[i][0], r[i][1], H), W(r[j][0], r[j][1], H), W(r[k][0], r[k][1], H)], 13, UP, 0.9)
    if (z.y0) for (const [i, j, k] of earClip(r)) F([W(r[i][0], r[i][1], z.y0), W(r[j][0], r[j][1], z.y0), W(r[k][0], r[k][1], z.y0)], 1, DOWN, 0.2)
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length], du = c[0] - a[0], dv = c[1] - a[1], L = Math.hypot(du, dv)
      if (L < 0.4) continue
      const nU = dv / L, nV = -du / L, nrm = dirW(nU, nV)
      const mu = (a[0] + c[0]) / 2, mv = (a[1] + c[1]) / 2
      const nb = zoneAt(mu + nU * 0.45, mv + nV * 0.45), nh = nb ? nb.H : -1
      if (nb && nh >= H - 0.2) continue // internal, neighbour as high or higher
      if (nb) { // step between roof levels: glazed clerestory band under a white edge
        const y0 = nh, st = H - nh
        if (st > 1.7) { wallStrip(a, c, y0, H - 0.7, 6, nrm, 0.6); wallStrip(a, c, H - 0.7, H, 10, nrm, 0.7) } else wallStrip(a, c, y0, H, 10, nrm, 0.65)
        continue
      }
      if (z.y0) { wallStrip(a, c, z.y0, z.y0 + 0.5, 1, nrm, 0.4); wallStrip(a, c, z.y0 + 0.5, H - 0.6, 6, nrm, 0.6); wallStrip(a, c, H - 0.6, H, 10, nrm, 0.75); continue }
      // exterior wall: plinth, glass bays with mullions, floor band, white fascia
      const yb = 0.9, yt = H - 1.1, n = Math.max(1, Math.round(L / 9))
      wallStrip(a, c, 0, yb, 1, nrm, 0.4)
      wallStrip(a, c, yt, H, 10, nrm, 0.75)
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, p = [a[0] + du * t0, a[1] + dv * t0], q = [a[0] + du * t1, a[1] + dv * t1]
        wallStrip(p, q, yb, yt, 6, nrm, bay(zi * 5 + i * 3 + k))
        if (k > 0) { const o = 0.12, pp = [p[0] + nU * o, p[1] + nV * o]; wallStrip([pp[0] - (du / L) * 0.18, pp[1] - (dv / L) * 0.18], [pp[0] + (du / L) * 0.18, pp[1] + (dv / L) * 0.18], yb, yt, 10, nrm, 0.7) }
      }
      if (H > 10) { const ym = Math.round(H * 0.5 * 2) / 2, o = 0.1; wallStrip([a[0] + nU * o, a[1] + nV * o], [c[0] + nU * o, c[1] + nV * o], ym, ym + 0.45, 10, nrm, 0.65) }
    }
  })

  // ---- solar-panel fields on every roof level (alternate rows, subtle shade)
  const ivs = (poly, v) => { const xs = scanX(poly, v), out = []; for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]); return out }
  const inter = (A, B) => { const o = []; for (const a of A) for (const c of B) { const l = Math.max(a[0], c[0]), h = Math.min(a[1], c[1]); if (h > l) o.push([l, h]) } return o }
  ZP.forEach((z) => {
    if (z.H < 8) return
    const vs = z.poly.map((p) => p[1]), vmin = Math.min(...vs), vmax = Math.max(...vs)
    let row = 0
    for (let v = vmin + 4.6; v < vmax - 3; v += 4.6, row++) {
      let I = [[-1e9, 1e9]]
      for (const dv of [-3.1, -1.6, 0, 1.6, 3.1]) I = inter(I, ivs(z.poly, v + dv))
      const segs = []
      for (const [l, h] of I) {
        let pieces = [[l + 2.2, h - 2.2]]
        for (const [u0, u1, v0, v1] of OBST) if (v + 1.7 > v0 - 1.2 && v - 1.7 < v1 + 1.2) {
          const nxt = []
          for (const [pl, ph] of pieces) { if (ph <= u0 - 1.2 || pl >= u1 + 1.2) nxt.push([pl, ph]); else { if (u0 - 1.2 - pl > 0) nxt.push([pl, u0 - 1.2]); if (ph - (u1 + 1.2) > 0) nxt.push([u1 + 1.2, ph]) } }
          pieces = nxt
        }
        for (const [pl, ph] of pieces) for (let s = pl; s < ph - 4; s += 31) segs.push([s, Math.min(ph, s + 29.5)])
      }
      for (const [s0, s1] of segs) if (s1 - s0 > 4) F([W(s0, v - 1.6, z.H + 0.18), W(s1, v - 1.6, z.H + 0.18), W(s1, v + 1.6, z.H + 0.18), W(s0, v + 1.6, z.H + 0.18)], PANEL, UP, row % 2 ? 0.1 : 0.4)
    }
  })

  // ---- roof boxes: skylight strips (glass), plant (metal)
  const box = (u0, u1, v0, v1, y0, y1, side, top, shadeTop = 0.5) => {
    const c = W((u0 + u1) / 2, (v0 + v1) / 2, (y0 + y1) / 2), P = (u, v, y) => W(u, v, y)
    F([P(u0, v0, y1), P(u1, v0, y1), P(u1, v1, y1), P(u0, v1, y1)], top, UP, shadeTop)
    const f = (pts) => F(pts, side, (q) => sub(q, c), 0.5)
    f([P(u0, v0, y0), P(u1, v0, y0), P(u1, v0, y1), P(u0, v0, y1)]); f([P(u0, v1, y0), P(u1, v1, y0), P(u1, v1, y1), P(u0, v1, y1)])
    f([P(u0, v0, y0), P(u0, v1, y0), P(u0, v1, y1), P(u0, v0, y1)]); f([P(u1, v0, y0), P(u1, v1, y0), P(u1, v1, y1), P(u1, v0, y1)])
  }
  for (const [u0, u1, v0, v1] of SKY) { const h = Hat((u0 + u1) / 2, (v0 + v1) / 2); box(u0, u1, v0, v1, h - 0.2, h + 0.9, 6, 6, 0.7) }
  for (const [u, v, a, c, hh] of PLANT) { const h = Hat(u, v); box(u - a / 2, u + a / 2, v - c / 2, v + c / 2, h - 0.2, h + hh, 12, 12, 0.55) }

  // ---- oculus skylights (round, 14-gon) with a white kerb
  const disc = (cu, cv, r, y, kind, shade, n = 14) => { for (let i = 0; i < n; i++) { const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2; F([W(cu, cv, y), W(cu + r * Math.cos(a0), cv + r * Math.sin(a0), y), W(cu + r * Math.cos(a1), cv + r * Math.sin(a1), y)], kind, UP, shade) } }
  for (const [u, v, r, top] of OCULI) {
    const y = (top ?? Hat(u, v)) + 0.15, n = 14
    disc(u, v, r - 0.9, y + 0.25, 6, 0.75, n)
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, P = (rr, a, yy) => W(u + rr * Math.cos(a), v + rr * Math.sin(a), yy)
      F([P(r - 0.9, a0, y + 0.25), P(r - 0.9, a1, y + 0.25), P(r, a1, y + 0.25), P(r, a0, y + 0.25)], 10, UP, 0.8) // kerb top
      F([P(r, a0, y - 0.1), P(r, a1, y - 0.1), P(r, a1, y + 0.25), P(r, a0, y + 0.25)], 10, (q) => sub(q, W(u, v, y)), 0.7) // kerb outer wall
    }
  }

  // ---- raised oculus pavilion: glazed clerestory band under a white roof edge
  {
    const [u0, u1, v0, v1, top] = PAV, base = Hat((u0 + u1) / 2, (v0 + v1) / 2), cc = W((u0 + u1) / 2, (v0 + v1) / 2, base)
    const P = (u, v, y) => W(u, v, y), sides = [[[u0, v0], [u1, v0]], [[u1, v0], [u1, v1]], [[u1, v1], [u0, v1]], [[u0, v1], [u0, v0]]]
    F([P(u0, v0, top + 0.35), P(u1, v0, top + 0.35), P(u1, v1, top + 0.35), P(u0, v1, top + 0.35)], 13, UP, 0.8)
    for (const [a, c] of sides) {
      F([P(a[0], a[1], base - 0.2), P(c[0], c[1], base - 0.2), P(c[0], c[1], top - 0.8), P(a[0], a[1], top - 0.8)], 6, (q) => sub(q, cc), 0.65)
      F([P(a[0], a[1], top - 0.8), P(c[0], c[1], top - 0.8), P(c[0], c[1], top + 0.35), P(a[0], a[1], top + 0.35)], 10, (q) => sub(q, cc), 0.78)
    }
  }

  // ---- landside wave canopy at the departures curb (overhangs the ring by up to 6.5 m) + V-shaped columns
  {
    const CU0 = 34, CU1 = 232, OVER = 6.5, T = 1.0, N = 36
    const eave = (u) => { let m = 0; for (let d = -10; d <= 10; d += 2.5) m = Math.max(m, Hat(u + d, -6)); return m }
    const wave = (u) => 0.7 * (1 + Math.sin(((u - CU0) / 66) * Math.PI * 2 - 0.6))
    const top0 = (u) => eave(u) + 0.7 + wave(u) // top surface at the wall (v = 0)
    const topAt = (u, v) => top0(u) - 0.9 * (v / OVER) // droops 0.9 m to the outer edge
    const S = []
    for (let i = 0; i <= N; i++) S.push(CU0 + ((CU1 - CU0) * i) / N)
    for (let i = 0; i < N; i++) {
      const a = S[i], c = S[i + 1], sh = 0.62 + 0.25 * Math.sin(((a - CU0) / 66) * Math.PI * 2 - 0.6)
      F([W(a, 0, topAt(a, 0)), W(c, 0, topAt(c, 0)), W(c, OVER, topAt(c, OVER)), W(a, OVER, topAt(a, OVER))], 13, UP, sh)
      F([W(a, 0, topAt(a, 0) - T), W(c, 0, topAt(c, 0) - T), W(c, OVER, topAt(c, OVER) - T), W(a, OVER, topAt(a, OVER) - T)], 1, DOWN, 0.5)
      F([W(a, 0, topAt(a, 0) - T), W(c, 0, topAt(c, 0) - T), W(c, 0, topAt(c, 0)), W(a, 0, topAt(a, 0))], 10, dirW(0, -1), 0.6) // inner end, seen from the roof
      F([W(a, OVER, topAt(a, OVER) - T), W(c, OVER, topAt(c, OVER) - T), W(c, OVER, topAt(c, OVER) + 0.12), W(a, OVER, topAt(a, OVER) + 0.12)], 10, dirW(0, 1), 0.85) // white edge
    }
    for (const [u, sgn] of [[CU0, -1], [CU1, 1]]) F([W(u, 0, topAt(u, 0)), W(u, OVER, topAt(u, OVER)), W(u, OVER, topAt(u, OVER) - T), W(u, 0, topAt(u, 0) - T)], 10, dirW(sgn, 0), 0.7)
    for (let u = 52; u < 225; u += 24) { // V columns: foot at the kerb, two struts splaying up to the soffit
      for (const s of [-1, 1]) { const tu = u + s * 5, tv = 1.2; tube(b, W(u, 5.6, 0), W(tu, tv, topAt(tu, tv) - T + 0.1), 0.34, 0.34, 4, 1) }
    }
  }
}

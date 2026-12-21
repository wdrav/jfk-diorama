// JetBlue Terminal 5 (Gensler, 2008) + its parking garage and the AirTrain T5/T6 station, JFK. See t5.spec.md for sources, measurements and estimates.
// Origin = ground level at scene coords [60, -580]. World axes: +x east, +z south, +y up. Not rotated: translate by ORIGIN.
// The TWA Flight Center (twa.js) sits in the bend of the headhouse; nothing here is drawn inside the TWA footprint.
import { face, box, extrudeRing, cap, ringOut, ringArea, scanX, prng, UP, DOWN } from './kit.js'

export const ORIGIN = [60, -580]

// ---- OSM footprints in SCENE metres (rounded to 0.1 m)
const MAIN_RAW = [[115.8,-425.2],[116.7,-427.5],[117.8,-430.5],[119.7,-437.4],[122.3,-446.4],[124.2,-456.6],[125.3,-465.1],[125.7,-475.8],[125.4,-489.8],[124.4,-500.5],[122.7,-510.4],[119.8,-521.2],[116.9,-530.2],[113.8,-538.8],[109.9,-546.8],[105.8,-554.2],[101.7,-560.8],[100.2,-563.4],[99.1,-565.5],[94.4,-572.9],[102.7,-579.2],[94.7,-588.9],[102.3,-596.7],[106.4,-593.7],[105.3,-595.3],[101,-599.8],[99.9,-599.1],[93.1,-605.6],[86.3,-611.1],[78.7,-616.6],[70,-622.2],[60.7,-627.2],[58.3,-622.3],[55.7,-616.8],[48.4,-620.2],[40.4,-623],[31.7,-625.8],[20.7,-628],[22.4,-636.3],[25.8,-652.7],[20.1,-654.1],[20.3,-655.4],[11.1,-656.7],[12.4,-670.6],[3.8,-671.2],[-5.6,-671.3],[-16.5,-670.5],[-29.2,-668.8],[-38.6,-667],[-50.3,-664.1],[-61.7,-660.2],[-69.3,-656.9],[-71.5,-658.6],[-74,-660.7],[-77.9,-663.9],[-75.6,-665.1],[-71.6,-666.9],[-67,-668.8],[-59.7,-671.5],[-53.9,-673.3],[-47.5,-675.1],[-39.9,-676.8],[-29.2,-678.9],[-20.9,-680.1],[-17.1,-680.4],[-53.7,-703],[-33.1,-735.6],[-40.9,-740.2],[-37.6,-745.6],[-34.6,-743.9],[-32.8,-746.6],[-45.3,-778],[-29.1,-798],[-27.8,-796.9],[-26.5,-795.8],[-41.3,-777.6],[-29.1,-746.6],[-32,-742.3],[-12.4,-730.8],[-11.3,-732.7],[-6.6,-729.9],[-7.7,-727.9],[-3.2,-725.3],[37.8,-700.7],[42,-698.2],[39.3,-693.9],[41.4,-692.6],[61.3,-680.8],[64.3,-685.5],[68.2,-683.2],[109.1,-658.9],[117.6,-653.9],[114.3,-649.2],[124.1,-641.4],[271.2,-523.6],[281.1,-515.7],[283.2,-515.5],[323.5,-515.1],[364.8,-514.7],[406.4,-514.3],[447.6,-513.9],[501.6,-513.4],[501.5,-510.9],[501.5,-508.1],[501,-484.7],[498.7,-484.6],[463.2,-485],[417.6,-485.6],[377.2,-486],[335.4,-486.5],[290.5,-487],[282.9,-487.1],[279.5,-487.1],[237.7,-435.1],[233.8,-430.3],[203.7,-392.8],[190,-375.9],[180.4,-363.9],[178.8,-361.9],[176.4,-363.8],[160.6,-376.6],[154.5,-381.1],[153.3,-382],[152.2,-383.2],[145.7,-386.7],[144.7,-385.1],[132.1,-391.1],[130.3,-390.9],[115.7,-399.1],[120.5,-408.2],[124,-416.2],[120.4,-417.7],[117.3,-411.6],[110.9,-414.6],[115.8,-425.2]]
const GARAGE = [[-94.3,-544.5],[-99.8,-537.3],[-105.2,-530.2],[-84.4,-513.3],[-91,-505.5],[-96.1,-498.8],[-85.4,-490.4],[-113.5,-455.1],[-122.5,-462.2],[-157,-489.5],[-151.9,-496.9],[-167.4,-509.2],[-158.1,-520.7],[-150.3,-530.5],[-193,-564.6],[-187,-572.2],[-229.1,-606.4],[-219.1,-618.4],[-209.2,-630.5],[-206,-634.2],[-139.5,-582.1],[-137.9,-580.8],[-137.1,-580.2],[-134.6,-578.2],[-116.6,-563.4],[-103.8,-552.5]]
const STATION = [[-184.2,-634.9],[-178.7,-630.4],[-179.3,-629.8],[-177.1,-628],[-180.2,-624.2],[-134.9,-587.9],[-139.5,-582.1],[-137.9,-580.8],[-137.1,-580.2],[-134.6,-578.2],[-134,-578.9],[-129.7,-584.2],[-123.3,-579.2],[-121.1,-581.9],[-112.9,-575.3],[-112.4,-575.9],[-106.4,-571.1],[-103.2,-575],[-109.1,-579.8],[-108.4,-580.6],[-116.4,-587.1],[-113.7,-590.4],[-118.8,-594.5],[-125.4,-599.9],[-170.1,-635.9],[-173.6,-631.7],[-175.5,-633.2],[-176,-632.7],[-182,-637.6]]

// MAIN_RAW (jfk_airport.json 10108 = jfk_extra.json 3978, 135 vertices, last = first) is one polygon. Its order: 0..19 the smooth landside arc around TWA (south -> north),
// 20..37 the arc's north half, 38..43 jogs, 44..64 a 10 m wide curved arm, 65..77 a narrow pier-like spur to the north, 78..93 the NE airside edge, 94..112 the east pier,
// 113..127 the SE airside edge, 128..133 the small south knob.
const M0 = MAIN_RAW.slice(0, -1).map((p, i) => ({ p, i }))
const slice = (a, b) => M0.filter((v) => v.i >= a && v.i <= b)
const ARM = slice(43, 64), SPUR = slice(66, 77)
// the main body without the arm and the spur (they are cut off along the chords 43->64 and 66->77); two vertices at the pier root are snapped to x = 280
const SNAP = new Map([[95, [280, -515.7]], [111, [280, -487.1]]]), DROP = new Set([96, 112])
const MAIN = [...slice(0, 43), ...slice(64, 66), ...slice(77, 133)].filter((v) => !DROP.has(v.i)).map((v) => (SNAP.has(v.i) ? { p: SNAP.get(v.i), i: v.i } : v))
const XPIER = 280, XANNEX = 432, XEND = 501.5 // pier root, joint between the pier and the T5i annex (gates 25-30, an estimate), pier tip
const PIER_N = [[280, -515.7], [323.5, -515.1], [364.8, -514.7], [406.4, -514.3], [447.6, -513.9], [501.5, -513.4]]
const PIER_S = [[280, -487.1], [290.5, -487], [335.4, -486.5], [377.2, -486], [417.6, -485.6], [463.2, -485], [501.5, -484.6]]
const interp = (t, x) => { for (let i = 0; i + 1 < t.length; i++) if (x <= t[i + 1][0]) return t[i][1] + (t[i + 1][1] - t[i][1]) * Math.max(0, (x - t[i][0]) / (t[i + 1][0] - t[i][0])); return t.at(-1)[1] }

// ---- heights in metres (estimates, see spec)
const H_HEAD = 18, H_EAVE = 14.2, H_WEDGE = 14.2, H_TOP = 14.2, H_WALL = 11.5, H_PIER = 11.5, H_ANNEX = 13.2, H_ARM = 9.5, H_SPUR = 8
const H_GARAGE = 21.6, GARAGE_LEVEL = 3.6, DECK = 8.6, CANOPY = 12.6

const O = ORIGIN
const rel = ([x, z]) => [x - O[0], z - O[1]]
const area2 = (r) => ringArea(r.map((v) => v.p))
const orient = (r) => (area2(r) < 0 ? [...r].reverse() : r)
const P3 = ([x, z], y) => [x, y, z]

// Sutherland-Hodgman clip of a ring (array of [x,z]) against x <= x0 (keep = 'le') or x >= x0
function clipX(ring, x0, keep) {
  const inside = (p) => (keep === 'le' ? p[0] <= x0 + 1e-6 : p[0] >= x0 - 1e-6), out = []
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], c = ring[(i + 1) % ring.length]
    if (inside(a)) out.push(a)
    if (inside(a) !== inside(c)) { const t = (x0 - a[0]) / (c[0] - a[0]); out.push([x0, a[1] + t * (c[1] - a[1])]) }
  }
  return out.filter((p, i) => { const q = out[(i + 1) % out.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05 })
}
// distance along a ray from p to the first crossing of ring r
function rayHit(p, d, r) {
  let best = 1e9
  for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length], ex = c[0] - a[0], ez = c[1] - a[1]
    const den = d[0] * ez - d[1] * ex; if (Math.abs(den) < 1e-9) continue
    const t = ((a[0] - p[0]) * ez - (a[1] - p[1]) * ex) / den, s = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den
    if (t > 0.5 && s >= 0 && s <= 1 && t < best) best = t
  }
  return best
}
const inRing = (r, x, z) => { const xs = scanX(r, z); for (let k = 0; k + 1 < xs.length; k += 2) if (x > xs[k] && x < xs[k + 1]) return true; return false }

export default function build(b, opts = {}) {
  const skip = opts.skip || [] // 'head','wedge','pier','arm','spur','garage','station','roof'
  const R = (p, y) => P3(rel(p), y)
  const rng = prng(5)

  // ------------------------------------------------------------------ a wall run along a ring edge: solid base, glass band with mullions, header band
  // y0..y1 total, yb = top of the solid base, yh = height of the header (fascia); outward normal from the (area>0) ring orientation
  function wallRun(a, c, y0, y1, yb, yh, bay, glassKind = 6) {
    const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.2) return
    const out = [dz, 0, -dx], nx = dz / L, nz = -dx / L
    const Q = (u, y, off = 0) => R([a[0] + dx * u + nx * off, a[1] + dz * u + nz * off], y)
    const ytop = y1 - yh
    if (yb > y0) face(b, [Q(0, y0), Q(1, y0), Q(1, yb), Q(0, yb)], 1, out)
    face(b, [Q(0, yb), Q(1, yb), Q(1, ytop), Q(0, ytop)], glassKind, out)
    face(b, [Q(0, ytop), Q(1, ytop), Q(1, y1), Q(0, y1)], 1, out)
    if (L < 4) return
    const n = Math.max(1, Math.round(L / bay)), w = 0.28 / L
    for (let k = 1; k < n; k++) {
      const u = k / n, o = 0.4
      face(b, [Q(u - w, yb, o), Q(u + w, yb, o), Q(u + w, ytop, o), Q(u - w, ytop, o)], 10, out)
      face(b, [Q(u - w, yb, 0), Q(u - w, yb, o), Q(u - w, ytop, o), Q(u - w, ytop, 0)], 10, [-dx, 0, -dz])
      face(b, [Q(u + w, yb, 0), Q(u + w, yb, o), Q(u + w, ytop, o), Q(u + w, ytop, 0)], 10, [dx, 0, dz])
    }
  }
  const solidRun = (a, c, y0, y1, kind) => {
    const dx = c[0] - a[0], dz = c[1] - a[1]
    face(b, [R(a, y0), R(c, y0), R(c, y1), R(a, y1)], kind, [dz, 0, -dx])
  }
  const capRing = (ring, y, kind) => cap(b, ring.map((p) => rel(p)), y, kind, true)


  // roof panel field: rows of trapezoids clipped to a ring, alternating light/dark (shade), lying 6 cm above the roof
  function roofBands(r, y, rowD, kind = 13) {
    const zs = r.map((p) => p[1]), zmin = Math.min(...zs), zmax = Math.max(...zs)
    let k = 0
    for (let z = zmin; z + rowD <= zmax + 0.01; z += rowD, k++) {
      const x0 = scanX(r, z + 0.4), x1 = scanX(r, z + rowD - 0.4)
      if (x0.length !== x1.length || x0.length % 2) continue
      const sh = k % 2 ? 0.2 : 0.8
      for (let j = 0; j < x0.length; j += 2) {
        if (x0[j + 1] - x0[j] < 3 || x1[j + 1] - x1[j] < 3) continue
        const q = [R([x0[j] + 0.4, z + 0.4], y), R([x0[j + 1] - 0.4, z + 0.4], y), R([x1[j + 1] - 0.4, z + rowD - 0.4], y), R([x1[j] + 0.4, z + rowD - 0.4], y)]
        const n = [(q[2][1] - q[0][1]), 0, 0] // dummy to keep the signature explicit
        // wind so the normal points up
        const ux = q[2][0] - q[0][0], uz = q[2][2] - q[0][2], vx = q[3][0] - q[1][0], vz = q[3][2] - q[1][2]
        const ny = uz * vx - ux * vz
        ny >= 0 ? b.quad(q[0], q[1], q[2], q[3], kind, sh) : b.quad(q[3], q[2], q[1], q[0], kind, sh)
      }
    }
  }

  // ------------------------------------------------------------------ the main body (wedge concourse + east pier + T5i annex + landside headhouse), one polygon
  const quadUp = (q, kind, sh) => { // wind a (near-)horizontal quad so that its normal points up
    const ux = q[2][0] - q[0][0], uz = q[2][2] - q[0][2], vx = q[3][0] - q[1][0], vz = q[3][2] - q[1][2]
    uz * vx - ux * vz >= 0 ? b.quad(q[0], q[1], q[2], q[3], kind, sh) : b.quad(q[3], q[2], q[1], q[0], kind, sh)
  }
  const ring0 = orient(MAIN)
  const ring = [] // split the pier edges that cross the annex joint
  for (let k = 0; k < ring0.length; k++) {
    const a = ring0[k], c = ring0[(k + 1) % ring0.length]; ring.push(a)
    if (a.p[0] >= XPIER && c.p[0] >= XPIER && (a.p[0] - XANNEX) * (c.p[0] - XANNEX) < 0) { const t = (XANNEX - a.p[0]) / (c.p[0] - a.p[0]); ring.push({ p: [XANNEX, a.p[1] + t * (c.p[1] - a.p[1])], i: -1 }) }
  }
  const pts = ring.map((v) => v.p)
  const isHead = (v) => v.i <= 19 || (v.i >= 27 && v.i <= 37)
  const edgeClass = (a, c) => {
    if ((a.i === 64 && c.i === 43) || (a.i === 43 && c.i === 64)) return 'chordArm'
    if ((a.i === 66 && c.i === 77) || (a.i === 77 && c.i === 66)) return 'chordSpur'
    if (a.p[0] >= XANNEX - 0.01 && c.p[0] >= XANNEX - 0.01) return 'annex'
    if (a.p[0] >= XPIER - 0.01 && c.p[0] >= XPIER - 0.01) return 'pier'
    // landside arc: consecutive original indices within the headhouse run
    const d = Math.abs(a.i - c.i)
    if (isHead(a) && isHead(c) && d === 1) return 'head'
    return 'wedge'
  }
  const airSegs = [] // the low airside edges of the wedge (the roof rises away from them)
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], c = ring[(k + 1) % ring.length], cls = edgeClass(a, c)
    if (cls === 'head' && !skip.includes('head')) wallRun(a.p, c.p, 0, H_HEAD, 1.1, 1.6, 5.2)
    else if (cls === 'annex' && !skip.includes('pier')) wallRun(a.p, c.p, 0, H_ANNEX, 4.6, 1.3, 5)
    else if (cls === 'pier' && !skip.includes('pier')) wallRun(a.p, c.p, 0, H_PIER, 4.2, 1.3, 6)
    else if (cls === 'wedge' && !skip.includes('wedge')) wallRun(a.p, c.p, 0, H_WALL, 4.4, 1.4, 6)
    else if (cls === 'chordArm') solidRun(a.p, c.p, H_ARM, H_WALL, 1)
    else if (cls === 'chordSpur') solidRun(a.p, c.p, H_SPUR, H_WALL, 1)
    if (cls === 'wedge' || cls.startsWith('chord')) airSegs.push([a.p, c.p])
  }
  const dAir = (x, z) => {
    let m = 1e9
    for (const [a, c] of airSegs) {
      const dx = c[0] - a[0], dz = c[1] - a[1]; let u = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz); u = Math.max(0, Math.min(1, u))
      m = Math.min(m, Math.hypot(x - a[0] - u * dx, z - a[1] - u * dz))
    }
    return m
  }
  // the wedge roof is a swept surface: low at the airside edges (the gate fronts), rising gently toward the landside entry hall
  const hAt = (x, z) => { const t = Math.min(1, dAir(x, z) / 55); return H_WALL + (H_TOP - H_WALL) * t * t * (3 - 2 * t) }

  const west = clipX(pts, XPIER, 'le'), east = clipX(pts, XPIER, 'ge')
  const zN = (x) => interp(PIER_N, x), zS = (x) => interp(PIER_S, x)
  if (!skip.includes('roof')) {
    capRing(west, H_WALL, 13)
    capRing(east, H_PIER, 13)
    // pale swept roof surface: rows of faceted cells, alternate rows a touch lighter / darker (standing-seam rhythm)
    const rowD = 7, colW = 14, zs = west.map((p) => p[1]), zmin = Math.min(...zs), zmax = Math.max(...zs)
    let kr = 0
    for (let z = zmin; z + rowD <= zmax + 0.01; z += rowD, kr++) {
      const x0 = scanX(west, z + 0.4), x1 = scanX(west, z + rowD - 0.4)
      if (x0.length !== x1.length || x0.length % 2) continue
      for (let j = 0; j < x0.length; j += 2) {
        const w = Math.min(x0[j + 1] - x0[j], x1[j + 1] - x1[j]); if (w < 3) continue
        const n = Math.max(1, Math.ceil(w / colW)), za = z + 0.4, zb = z + rowD - 0.4
        const xa0 = x0[j] + 0.3, xb0 = x0[j + 1] - 0.3, xa1 = x1[j] + 0.3, xb1 = x1[j + 1] - 0.3
        const L = (a, c, u) => a + (c - a) * u
        for (let c = 0; c < n; c++) {
          const u0 = c / n, u1 = (c + 1) / n
          const P = [[L(xa0, xb0, u0), za], [L(xa0, xb0, u1), za], [L(xa1, xb1, u1), zb], [L(xa1, xb1, u0), zb]]
          quadUp(P.map(([x, zz]) => R([x, zz], hAt(x, zz) + 0.05)), 13, (kr + c) % 2 ? 0.38 : 0.62)
        }
      }
    }
  }

  // east pier (gabled, a ridge skylight) and the T5i annex (own, taller block with its own ridge); both sit inside the OSM ring
  if (!skip.includes('pier') && !skip.includes('roof')) {
    const bays = []
    for (let x = XPIER; x < XEND - 0.5; ) { const nx = x < XANNEX - 0.5 ? Math.min(XANNEX, x + 17.5) : Math.min(XEND, x + 14.2); bays.push([x, nx]); x = nx }
    bays.forEach(([xa, xb], k) => {
      const annex = xa >= XANNEX - 0.5, hw = annex ? H_ANNEX : H_PIER, hr = hw + (annex ? 1.6 : 1.2), rw = 2.2
      const za = zN(xa), zb = zN(xb), sa = zS(xa), sb = zS(xb), ma = (za + sa) / 2, mb = (zb + sb) / 2
      const sh = k % 2 ? 0.4 : 0.6
      const e = 0.05
      quadUp([R([xa, za], hw + e), R([xb, zb], hw + e), R([xb, mb - rw], hr + e), R([xa, ma - rw], hr + e)], 13, sh)
      quadUp([R([xa, sa], hw + e), R([xb, sb], hw + e), R([xb, mb + rw], hr + e), R([xa, ma + rw], hr + e)], 13, sh)
      quadUp([R([xa, ma - rw], hr + e), R([xb, mb - rw], hr + e), R([xb, mb + rw], hr + e), R([xa, ma + rw], hr + e)], k % 3 === 1 || annex ? 6 : 13, 0.5)
    })
    // gable end of the pier tip
    for (const [x, sgn] of [[XEND, 1]]) {
      const m = (zN(x) + zS(x)) / 2, hw = H_ANNEX, hr = hw + 1.6, rw = 2.2
      face(b, [R([x, zN(x)], hw), R([x, zS(x)], hw), R([x, m + rw], hr), R([x, m - rw], hr)], 6, [sgn, 0, 0])
    }
    // joint between pier and annex: the taller annex shows a glazed west face above the pier roof
    { const x = XANNEX, hw = H_ANNEX, hr = hw + 1.6, m = (zN(x) + zS(x)) / 2, rw = 2.2
      face(b, [R([x, zN(x)], H_PIER), R([x, zN(x)], hw), R([x, m - rw], hr), R([x, m + rw], hr), R([x, zS(x)], hw), R([x, zS(x)], H_PIER)], 6, [-1, 0, 0]) }
  }

  // ------------------------------------------------------------------ headhouse roof: a curved eave band along the landside arc (the 'entry hall', with its roof lifted to the glass wall)
  if (!skip.includes('head')) {
    // two runs of the landside arc: 0..19 (south to the notch) and 27..37 (north of the notch)
    for (const [i0, i1] of [[0, 19], [27, 37]]) {
      const arc = M0.filter((v) => v.i >= i0 && v.i <= i1).map((v) => v.p)
      const C0 = [40, -500]
      const strip = arc.map((p) => {
        let d = [p[0] - C0[0], p[1] - C0[1]]; const L = Math.hypot(d[0], d[1]); d = [d[0] / L, d[1] / L]
        const D = Math.max(6, Math.min(48, rayHit(p, d, pts) - 2)); return { p, d, D }
      })
      const prof = [[0, H_HEAD], [0.35, H_HEAD - 1.2], [0.7, H_HEAD - 3.2], [1, H_EAVE]]
      const row = (t, h) => strip.map((s) => R([s.p[0] + s.d[0] * s.D * t, s.p[1] + s.d[1] * s.D * t], h))
      const rows = prof.map(([t, h]) => row(t, h))
      for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < strip.length - 1; i++) face(b, [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]], 13, UP)
      // skylight ribbon on the slope (between the eave and the lower concourse)
      const slope = (t) => H_HEAD - 1.2 - (t - 0.35) * 5.7 + 0.25
      const r0 = row(0.4, slope(0.4)), r1 = row(0.53, slope(0.53))
      for (let i = 0; i < strip.length - 1; i += 2) face(b, [r0[i], r0[i + 1], r1[i + 1], r1[i]], 6, UP)
      for (const i of [0, strip.length - 1]) { // end caps, facing along the arc tangent
        const s0 = strip[i], s1 = strip[i === 0 ? 1 : i - 1]
        const out = [s0.p[0] - s1.p[0], 0, s0.p[1] - s1.p[1]]
        const q = (t, h) => R([s0.p[0] + s0.d[0] * s0.D * t, s0.p[1] + s0.d[1] * s0.D * t], h)
        for (let j = 0; j < prof.length - 1; j++) face(b, [q(prof[j][0], H_EAVE - 3), q(prof[j][0], prof[j][1]), q(prof[j + 1][0], prof[j + 1][1]), q(prof[j + 1][0], H_EAVE - 3)], 1, out)
      }
      // curb canopy: a thin cantilevered slab out over the kerb (the one deliberate step outside the OSM ring), 8 m deep at 7.4 m
      if (!skip.includes('canopy')) {
        const W = 8, y = 7.4, o = arc.map((p, i) => { const s = strip[i]; return [p[0] - s.d[0] * W, p[1] - s.d[1] * W] })
        for (let i = 0; i < arc.length - 1; i++) {
          const a = arc[i], c = arc[i + 1], oa = o[i], oc = o[i + 1]
          quadUp([R(a, y + 0.5), R(c, y + 0.5), R(oc, y + 0.5), R(oa, y + 0.5)], 13, 0.55)
          face(b, [R(a, y), R(oa, y), R(oc, y), R(c, y)], 1, DOWN)
          face(b, [R(oa, y), R(oa, y + 0.5), R(oc, y + 0.5), R(oc, y)], 1, [oa[0] - a[0], 0, oa[1] - a[1]])
        }
      }
    }
  }

  // ------------------------------------------------------------------ roof furniture on the wedge: solar fields (darker panel fields), rows of skylights, a few plant boxes
  if (!skip.includes('roof')) {
    const inW = (x, z) => inRing(west, x, z) && !inRing(armRing, x, z)
    const armRing = ARM.map((v) => v.p)
    const flat = (x0, z0, x1, z1, off, kind, sh) => quadUp([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => R([x, z], hAt(x, z) + off)), kind, sh)
    // solar fields: 26 x 12 m, on a loose grid in the middle of the wedge
    let nf = 0
    for (let x = 140; x <= 262; x += 31) for (let z = -660; z <= -360; z += 21) {
      const ok = [[0, 0], [26, 0], [26, 12], [0, 12]].every(([dx, dz]) => inW(x + dx, z + dz) && dAir(x + dx, z + dz) > 10)
      if (!ok || (Math.round(x / 31) * 3 + Math.round(z / 21)) % 3 === 0 || nf > 40) continue
      flat(x, z, x + 26, z + 12, 0.45, 12, 0.3); nf++
    }
    // skylights: short rows of glass lights between the solar fields
    for (const [x, z] of [[165, -440], [205, -420], [175, -560], [215, -540], [150, -610], [235, -470], [190, -490], [225, -590], [120, -480]]) {
      for (let k = 0; k < 4; k++) {
        const x0 = x + k * 8, ok = [[0, 0], [5, 0], [5, 2.2], [0, 2.2]].every(([dx, dz]) => inW(x0 + dx, z + dz) && dAir(x0 + dx, z + dz) > 12)
        if (ok) flat(x0, z, x0 + 5, z + 2.2, 0.6, 6, 0.5)
      }
    }
    const n = [[200, -560], [215, -450], [250, -470], [130, -600], [165, -520], [100, -650]]
    for (const [x, z] of n) if (inRing(west, x, z) && dAir(x, z) > 8) box(b, x - O[0] - 4, hAt(x, z) - 0.2, z - O[1] - 3, x - O[0] + 4, hAt(x, z) + 2.2, z - O[1] + 3, 12)
  }

  // ------------------------------------------------------------------ the 10 m wide curved arm (landside canopy / link) and the narrow northern spur
  for (const [part, H, key] of [[ARM, H_ARM, 'arm'], [SPUR, H_SPUR, 'spur']]) {
    if (skip.includes(key)) continue
    const r = orient(part), n = r.length
    for (let k = 0; k < n; k++) {
      const a = r[k], c = r[(k + 1) % n]
      const chord = key === 'arm' ? (a.i === 64 && c.i === 43) || (a.i === 43 && c.i === 64) : (a.i === 66 && c.i === 77) || (a.i === 77 && c.i === 66)
      if (chord) continue
      wallRun(a.p, c.p, 0, H, 1.2, 1.0, 6)
    }
    capRing(r.map((v) => v.p), H, 13)
  }

  // ------------------------------------------------------------------ parking garage (jfk_extra 3976): stepped concrete deck, grey panels, a band per level
  if (!skip.includes('garage')) {
    const g = ringOut(GARAGE)
    const levels = Math.round(H_GARAGE / GARAGE_LEVEL)
    for (let i = 0; i < g.length; i++) {
      const a = g[i], c = g[(i + 1) % g.length]
      face(b, [R(a, 0), R(c, 0), R(c, H_GARAGE), R(a, H_GARAGE)], 14, [c[1] - a[1], 0, -(c[0] - a[0])])
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 3) continue
      const nx = (c[1] - a[1]) / L * 0.25, nz = -(c[0] - a[0]) / L * 0.25
      for (let k = 1; k <= levels; k++) {
        const y = k * GARAGE_LEVEL, y1 = k === levels ? y - 0.3 : y + 0.7, y0 = y - 0.7
        face(b, [R([a[0] + nx, a[1] + nz], y0), R([c[0] + nx, c[1] + nz], y0), R([c[0] + nx, c[1] + nz], y1), R([a[0] + nx, a[1] + nz], y1)], k % 2 ? 1 : 10, [nx, 0, nz])
      }
    }
    capRing(g, H_GARAGE, 1)
    roofBands(g, H_GARAGE + 0.06, 6.5, 1) // rooftop parking rows
    // dark glazed stair/lift cores on the AirTrain-side corners
    for (const [x, z, sx, sz] of [[-100, -500, 14, 12], [-135, -575, 12, 12]]) {
      const x0 = x - O[0] - sx / 2, z0 = z - O[1] - sz / 2
      box(b, x0, 0, z0, x0 + sx, H_GARAGE + 4.5, z0 + sz, 6)
    }
  }

  // ------------------------------------------------------------------ AirTrain T5/T6 station (jfk_airport 11790): elevated deck on piers, a canopy on posts
  if (!skip.includes('station')) {
    const s = ringOut(STATION)
    extrudeRing(b, s.map(rel), DECK - 1.4, DECK, 1, 1)
    // underside of the deck
    cap(b, s.map(rel), DECK - 1.4, 1, false)
    // roof of the canopy
    const cs = s.map(rel)
    extrudeRing(b, cs, CANOPY, CANOPY + 0.6, 12, 12)
    cap(b, cs, CANOPY, 12, false)
    // piers every ~20 m along the strip's long axis, and posts at the canopy
    const cx = cs.reduce((t, p) => t + p[0], 0) / cs.length, cz = cs.reduce((t, p) => t + p[1], 0) / cs.length
    const ax = [0.77, 0.64] // axis NW->SE of the strip (measured)
    for (let t = -45; t <= 45; t += 22.5) {
      const x = cx + ax[0] * t, z = cz + ax[1] * t
      if (!inRing(cs, x, z)) continue
      box(b, x - 0.9, 0, z - 0.9, x + 0.9, DECK - 1.4, z + 0.9, 1)
      box(b, x - 0.25, DECK, z - 0.25, x + 0.25, CANOPY, z + 0.25, 12)
    }
  }
}

// OSM outlines this module replaces: [vertex count, centroid (vertex mean) in scene metres]. 10108 (jfk_airport) and 3978 (jfk_extra) are the same ring.
export const REPLACES = [[135, [102.5, -578.6]], [27, [-140.2, -544.2]], [30, [-142.7, -600.5]]]
export const SOURCES = [
  { file: 'jfk_airport.json', index: 10108, k: 'terminal', n: 'Terminal 5', vertices: 135 },
  { file: 'jfk_extra.json', index: 3978, k: 'terminal', n: 'Terminal 5', vertices: 135 },
  { file: 'jfk_extra.json', index: 3976, k: 'terminal', n: 'Terminal 5', vertices: 27 },
  { file: 'jfk_airport.json', index: 11790, k: 'building', n: 'Terminals 5 6', vertices: 30 },
]
// footprints (scene metres) + heights for shadows / roof marking
export const PRISMS = () => [[MAIN.map((v) => v.p), H_WEDGE], [ARM.map((v) => v.p), H_ARM], [SPUR.map((v) => v.p), H_SPUR], [GARAGE, H_GARAGE], [STATION, CANOPY + 0.6]].map(([r, h]) => [r.map(([x, z]) => [x, z]), h])

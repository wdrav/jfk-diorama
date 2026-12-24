// How live planes move. Reports arrive every 3-6 s (sometimes 20 s apart), late, with timestamps off by a second or more, and near the
// ground with altitudes and climb rates that are simply wrong. So nothing is extrapolated and corrected: planes are drawn DELAY seconds
// in the past, where the next report is normally already known, and each flies a planned curve from exactly where it is drawn, at the
// speed it is moving, to that next report. Position, speed, heading and climb are therefore continuous by construction.
//   1. report()  cleans a report into a knot: runway / taxiway snapping, height above the field, and a corrected time (distance flown / speed)
//   2. step()    moves along the current leg; when it ends, plans the next one
// No three.js here: scripts/check/motion.mjs replays recorded traffic through it.
export const DELAY = Number(globalThis.process?.env?.DELAY) || 12
const hyp = Math.hypot, KT = 0.5144, FT = 0.3048, D2R = Math.PI / 180
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ss = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/** Do two planes on the ground stand in each other? Poses { x, z, yaw }, lengths in m: their fuselages (4 m either side of the middle) touch. */
export function crosses(p, lp, q, lq) {
  if (hyp(p.x - q.x, p.z - q.z) > (lp + lq) / 2) return false
  for (const [u, lu, v, lv] of [[p, lp, q, lq], [q, lq, p, lp]]) for (let k = -0.5; k <= 0.5; k += 0.125) {
    const x = u.x + Math.cos(u.yaw) * lu * k - v.x, z = u.z - Math.sin(u.yaw) * lu * k - v.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw)
    if (Math.abs(x * c - z * s) < lv * 0.5 && Math.abs(x * s + z * c) < 4) return true
  }
  return false
}
const FADE = 0.35 // s
const BRAKE = 2.8 // m/s2
const TOUCH = 500 // m past the runway's end: a typical aiming point
const TABLE = 24, GLIDE = Math.tan(3 * D2R), FLARE = 210 // m either side of the aiming point over which the descent rounds out

export function createMotion(ground) {
  const runways = ground.runways, bases = []
  let base = 25 // what a barometric altimeter reads on the runway today, ft (they aren't pressure-corrected): learned from rolling planes
  // Until one has been seen rolling (the page has just opened): planes on final all fly the same 3 degree slope, so how far out one is says how
  // high it is, and its altimeter's error follows. Rough (touchdown points differ by a few hundred metres, ~50 ft), but the error can be 300 ft.
  const slope = [], fromSlope = (alt, out) => { slope.push(alt - GLIDE * (out + TOUCH) / FT); if (slope.length > 15) slope.shift(); base = [...slope].sort((a, b) => a - b)[slope.length >> 1] }
  const learn = (alt) => { bases.push(alt); if (bases.length > 9) bases.shift(); base = [...bases].sort((a, b) => a - b)[bases.length >> 1] }
  // the runway a plane at (x, z) going (dx, dz) is on or lined up with: { r, lat, s, ux, uz (its direction of travel) }
  function runwayAt(x, z, dx, dz, wide, before) {
    for (const r of runways) {
      const ex = x - r.p0[0], ez = z - r.p0[1], s = ex * r.u[0] + ez * r.u[1], lat = -ex * r.u[1] + ez * r.u[0]
      if (Math.abs(lat) > wide || s < -before || s > r.len + before) continue
      const c = dx * r.u[0] + dz * r.u[1]; if (Math.abs(c) < 0.96) continue
      const g = c < 0 ? -1 : 1; return { r, lat, s, ux: r.u[0] * g, uz: r.u[1] * g }
    }
    return null
  }

  const create = () => ({ K: [], leg: null, x: 0, z: 0, h: 0, y: 0, v: 0, vh: 0, vy: 0, up: false, vis: 0, jump: false, rate: 1, want: 1, yield: 0, dx: 1, dz: 0, yaw: 0, pitch: 0, T: null, live: false })

  // ---------------------------------------------------------------- 1. reports -> knots
  function report(m, a, t, park = null) { // a: the feed's report; t: when it was measured (page clock); park: { x, z, dx, dz } when at a stand
    const K = m.K, q = K.at(-1), v = (a.gs || 0) * KT, still = !!park || a.ground && v < 1.6
    let x = park ? park.x : a.x, z = park ? park.z : a.z
    if (q) {
      if (t <= q.t + 0.3) return
      if (!still && x === q.rx && z === q.rz) return                                  // the same position again under a new time
      const d = hyp(x - q.x, z - q.z), dt = t - q.t
      if (d > 4000 || dt > 60 && !a.ground || dt > 300) { K.length = 0; m.leg = null; m.live = false } // lost it, or a different plane: start again
      else if (still && q.still && d < 12) { q.t = q.tc = Math.max(q.tc, t); if (park) { q.x = x; q.z = z; q.park = park } return }
      else if (d / Math.max(dt, 1) > Math.max(v, q.v) * 2 + 60) return                // an outlier
    }
    // direction of travel: from the last knot if it moved enough, else as reported
    let dx = null, dz = null; const th = (a.track ?? 0) * D2R, p = K.at(-1)
    if (p && hyp(x - p.x, z - p.z) > (v > 20 ? 60 : 12)) { const d = hyp(x - p.x, z - p.z); dx = (x - p.x) / d; dz = (z - p.z) / d }
    const tx = Math.sin(th), tz = -Math.cos(th)
    if (dx === null || !a.ground && dx * tx + dz * tz > 0.7) { dx = tx; dz = tz }
    if (park) { dx = park.dx; dz = park.dz }
    // height above the field
    let low = 0 // the least height it can have: on final it isn't far below the slope
    if (!a.ground && v > 45 && v < 100 && (a.vs || 0) < -250) {
      const rw = runwayAt(x, z, dx, dz, 60, 7000), out = rw ? -(rw.ux * rw.r.u[0] + rw.uz * rw.r.u[1] > 0 ? rw.s : rw.r.len - rw.s) : 0
      if (out > 800) { if (!bases.length && a.alt_ft < 2500) fromSlope(a.alt_ft || 0, out); low = GLIDE * out * 0.7 }
    }
    let h = a.ground ? 0 : Math.max(low, ((a.alt_ft || 0) - base) * FT), on = false
    const rx = x, rz = z
    if (!still && v > 15) {
      const rw = runwayAt(x, z, dx, dz, 60, 900)
      if (rw) {
        const strip = rw.s > -30 && rw.s < rw.r.len + 30 && Math.abs(rw.lat) < 35
        if (!a.ground && strip && v < 54 && (a.alt_ft || 0) < 300) learn(a.alt_ft || 0) // "airborne" at under 105 kt on the runway: it is rolling
        if (!a.ground && strip && ((a.alt_ft || 0) - base <= 30 || v < 50)) h = 0
        on = strip && h === 0
        const w = on || a.ground ? 1 : 1 - ss(h, 45, 130)
        x += rw.lat * w * rw.r.u[1]; z -= rw.lat * w * rw.r.u[0]
        if (w > 0) { dx += (rw.ux - dx) * w; dz += (rw.uz - dz) * w; const l = hyp(dx, dz); dx /= l; dz /= l }
      }
    }
    if (a.ground && !park && !on) { const s = ground.snap(x, z, dx, dz); if (s) { x = s[0]; z = s[1] } }
    if (!K.length && !still) K.push({ t: t - DELAY - 4, tc: t - DELAY - 4, x: x - dx * v * (DELAY + 4), z: z - dz * v * (DELAY + 4), h: Math.max(0, h - (a.vs || 0) * 0.00508 * (h > 0 ? DELAY + 4 : 0)), v, dx, dz, g: a.ground, made: true }) // first sight: assume it came straight here
    // on final: the instrument glide path is 3 degrees, so each report says where this plane will touch down; the average is far steadier than its altitude
    if (!a.ground && v > 45 && v < 100) {
      const rw = runwayAt(x, z, dx, dz, 60, 7000)
      if (rw && (a.vs || 0) < -250 && h > 12 && h < 420) {
        const along = rw.ux * rw.r.u[0] + rw.uz * rw.r.u[1] > 0 ? rw.s : rw.r.len - rw.s, td = along + h / GLIDE
        if (td > -500 && td < 1700) { const A = m.app && m.app.r === rw.r ? m.app : (m.app = { r: rw.r, ux: rw.ux, uz: rw.uz, x0: along === rw.s ? rw.r.p0[0] : rw.r.p1[0], z0: along === rw.s ? rw.r.p0[1] : rw.r.p1[1], n: 0, td: 0 }); A.n++; A.td += (td - A.td) / Math.min(A.n, 8) }
      } else if (m.app && ((a.vs || 0) > 500 || !rw)) m.app = null // going around, or never landing here
    } else if (m.app && a.ground && v < 25) m.app = null
    // the way the nose points: on the ground the feed's heading is the aircraft's, even while a tug pushes it backwards
    const nose = a.ground && !park && !on && v < 8 && a.track != null ? [tx, tz] : null
    K.push({ t, tc: t, x, z, rx, rz, nose, h, vs: (a.vs || 0) * 0.00508, v: still ? 0 : v, dx, dz, g: a.ground, still, park, on })
    if (K.length > 14) K.splice(0, K.length - 14)
    retime(m)
  }

  // Times: a report's clock is good to about a second, but its position and speed are good. So find the times closest to the reported ones
  // for which distance / speed adds up between neighbours (least squares, tridiagonal). Knots already flown to stay put.
  function retime(m) {
    const K = m.K, n = K.length, A = new Float64Array(n), B = new Float64Array(n), R = new Float64Array(n)
    for (let i = 0; i < n; i++) { const k = K[i], w = k.done ? 1e6 : k.made || k.still ? 4 : 0.5; A[i] = w; R[i] = w * (k.done ? k.tc : k.t) }
    for (let i = 0; i + 1 < n; i++) {
      const a = K[i], b = K[i + 1], va = (a.v + b.v) / 2; if (a.v < 12 || b.v < 12) continue
      const dt = b.t - a.t, d = hyp(b.x - a.x, b.z - a.z) / va; if (Math.abs(d - dt) > 4) continue // the speed is stale: no information
      const sg = 0.08 + 0.025 * dt + 0.3 * dt * Math.abs(a.v - b.v) / va, u = 1 / (sg * sg)
      A[i] += u; A[i + 1] += u; B[i] = -u; R[i] -= u * d; R[i + 1] += u * d
    }
    for (let i = 1; i < n; i++) { const f = B[i - 1] / A[i - 1]; A[i] -= f * B[i - 1]; R[i] -= f * R[i - 1] }
    let nx = 0; for (let i = n - 1; i >= 0; i--) { nx = (R[i] - (i < n - 1 ? B[i] * nx : 0)) / A[i]; if (!K[i].done) K[i].tc = nx }
    for (let i = 1; i < n; i++) if (K[i].tc < K[i - 1].tc + 0.2) K[i].tc = K[i - 1].tc + 0.2
  }

  // ---------------------------------------------------------------- 2. legs
  function table(pts) { let c = 0; const S = [0]; for (let i = 1; i < pts.length; i++) S.push(c += hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return S }
  function curve(x0, z0, ax, az, x1, z1, bx, bz) { // a smooth arc that leaves along a and arrives along b
    const L = hyp(x1 - x0, z1 - z0), P = []
    for (let i = 0; i <= TABLE; i++) { const t = i / TABLE, t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, b = (t3 - 2 * t2 + t) * L, c = 3 * t2 - 2 * t3, d = (t3 - t2) * L; P.push([a * x0 + b * ax + c * x1 + d * bx, a * z0 + b * az + c * z1 + d * bz]) }
    return P
  }
  // where the reports put it at time T, or null: between the two around it, along the pavement (exact) or straight (quick)
  const W = { x: 0, z: 0 }
  function truth(m, T) { const K = m.K; for (let i = K.length - 1; i >= 0; i--) if (K[i].tc <= T) { const a = K[i], b = K[i + 1], f = b ? (T - a.tc) / (b.tc - a.tc) : 0; if (!b && T - a.tc > 4 && !a.still) return null; W.x = b ? a.x + (b.x - a.x) * f : a.x; W.z = b ? a.z + (b.z - a.z) * f : a.z; return W } return null }
  function relocate(m, T) {
    const K = m.K, i = K.findLastIndex((k) => k.tc <= T), a = K[Math.max(0, i)], b = K[i + 1]
    const via = b && hyp(b.x - a.x, b.z - a.z) > 25 ? ground.route(a.x, a.z, b.x, b.z) : null, P = b ? [[a.x, a.z], ...(via || []), [b.x, b.z]] : null
    if (!P) { m.x = a.x; m.z = a.z; m.dx = a.dx; m.dz = a.dz; m.v = 0 } else {
      const S = table(P), L = S.at(-1), g = { P, S, L, i: 1 }, s = L * clamp((T - a.tc) / (b.tc - a.tc), 0, 1), p = point(g, s); m.x = p[0]; m.z = p[1]
      const q = point(g, s + 6), l = hyp(q[0] - m.x, q[1] - m.z); if (l > 1) { m.dx = (q[0] - m.x) / l; m.dz = (q[1] - m.z) / l } else { m.dx = b.dx; m.dz = b.dz }
      m.v = Math.min(L / (b.tc - a.tc), 15)
    }
    m.h = m.vh = 0; m.fresh = true
  }
  function plan(m, T) {
    if (m.jump) { m.jump = false; relocate(m, T) }
    const K = m.K; for (const k of K) if (k.tc <= T) k.done = true
    let j = K.findIndex((k) => k.tc > T + 0.4)
    while (j >= 0 && K[j].tc - T < (m.v > 15 ? 3 : 1.2) && K[j + 1] && !K[j].still) { K[j].done = true; j++ } // a sliver of a leg: aim for the one after
    // one it has already passed (it ran ahead while waiting for news): aim further on
    while (j >= 0 && m.v > 2 && !K[j].park && (K[j].x - m.x) * m.dx + (K[j].z - m.z) * m.dz < 0 && K[j + 1]) j++
    const k = j >= 0 ? K[j] : null
    if (!k || m.v > 2 && !k.park && (k.x - m.x) * m.dx + (k.z - m.z) * m.dz < 0 && hyp(k.x - m.x, k.z - m.z) < 600) return coast(m, T, k)
    const next = K[j + 1], chord = hyp(k.x - m.x, k.z - m.z)
    let D = k.tc - T, P, bx = k.dx, bz = k.dz
    if (chord < 0.5) return m.v > 1 && !k.still ? coast(m, T, k) : (m.leg = hold(m, T, k, D))
    const cx = (k.x - m.x) / chord, cz = (k.z - m.z) / chord, slow = k.g && k.v < 16 && m.v < 16 && m.h === 0
    let back = false
    if (slow) {
      const n = k.nose || (m.back ? null : [m.dx, m.dz]); back = !k.park && k.v < 5 && m.v < 5 && (n ? cx * n[0] + cz * n[1] < -0.3 : true) && chord < 120 // pushed back from the gate: tail first
      const via = !back && chord > 25 ? ground.route(m.x, m.z, k.x, k.z) : null
      if (via) P = [[m.x, m.z], ...via, [k.x, k.z]]
      else if (m.v < 0.5 && !k.park || back) P = [[m.x, m.z], [k.x, k.z]]
      else P = curve(m.x, m.z, m.v < 0.5 ? cx : m.dx, m.v < 0.5 ? cz : m.dz, k.x, k.z, k.park && k.dx * cx + k.dz * cz > 0 ? bx : cx, k.park && k.dx * cx + k.dz * cz > 0 ? bz : cz)
    } else {
      if (!k.on && next) { const l = hyp(next.x - m.x, next.z - m.z) || 1, qx = (next.x - m.x) / l, qz = (next.z - m.z) / l; if (qx * bx + qz * bz > 0.5) { bx += qx; bz += qz; const n = hyp(bx, bz); bx /= n; bz /= n } }
      if (bx * cx + bz * cz < 0.2) { bx = cx; bz = cz }
      P = curve(m.x, m.z, m.dx, m.dz, k.x, k.z, bx, bz)
    }
    m.back = back; if (back) m.nose = k.nose
    const S = table(P), L = S.at(-1), vmax = slow ? clamp(Math.max(m.v, k.v, 6) * 1.5, 9, 17) : Math.max(m.v, k.v) * 1.2 + 4
    // On the ground and far behind after a gap in the reports: don't crawl after them through everyone else; fade out here and in where it really is
    if (k.g && m.h === 0 && L - vmax * D > 40) { m.jump = true; m.leg = { ...hold(m, T, k, 2), D: FADE, fade: true }; return }
    if (L / D > vmax) D = L / vmax // fell behind: catch up at a believable speed instead of leaping
    if (!slow && !k.still) { // times are only good to a second or two: spend that slack on changing speed evenly, and never harder than an airliner can
      D = clamp(2 * L / (m.v + k.v), Math.max(1, D - 1.5), D + 1.5)
      for (let n = 0; n < 24 && Math.abs(L / D - m.v) * 2 / D > 3.2 && L / D > m.v; n++) D += 0.5
    }
    const sec = L / D
    let v1 = k.v
    if (v1 > 0) { if (next && !k.still) { const l2 = hyp(next.x - k.x, next.z - k.z) / Math.max(0.5, next.tc - k.tc); v1 = 0.5 * v1 + 0.25 * (sec + l2) } v1 = clamp(v1, sec * 0.35, sec * 2); if (sec < m.v && v1 > sec) v1 = Math.max(sec * 0.75, Math.min(v1, 2 * sec - m.v + 3)) } // ahead of it: ease off, don't brake and surge
    if (!slow && m.h === 0 && m.v - v1 > 1) { // brake like an airliner (about 0.3 g at most), even if that means rolling past the point
      const least = Math.sqrt(Math.max(0, m.v * m.v - 2 * BRAKE * L)); if (v1 < least) { v1 = least; D = 2 * L / (m.v + v1) }
    }
    // climb: monotone between reports, level at the runway
    const sh = (k.h - m.h) / D; let w1 = 0
    if (k.h > 0) { const s2 = next ? (next.h - k.h) / Math.max(0.5, next.tc - k.tc) : sh; w1 = sh * s2 > 0 ? 2 * sh * s2 / (sh + s2) : 0; if (k.vs * sh > 0) w1 = (w1 + clamp(k.vs, -3 * Math.abs(sh), 3 * Math.abs(sh))) / 2 }
    m.up = v1 > m.v + 1 || m.up && v1 > m.v - 1 // speeding up: a take-off roll, if fast
    m.leg = { t0: T, D, P, S, L, i: 1, v0: Math.min(m.v, sec * 3), v1, h0: m.h, h1: k.h, w0: clamp(m.vh, -3 * Math.abs(sh) - 1, 3 * Math.abs(sh) + 1), w1, park: k.park, k, s: 0, slow }
  }
  const hold = (m, T, k, D) => ({ t0: T, D: Math.max(0.5, Math.min(D, 2)), hold: true, park: k?.park, h0: m.h, h1: m.h, k })
  // No news yet (or it is behind us): carry on for a second at a time. In the air at the same speed; on the ground easing to a stop.
  function coast(m, T, k) {
    const age = T - (m.K.at(-1)?.tc ?? T), air = m.h > 0, D = 1
    if (m.v < 0.3 && !air) { m.leg = hold(m, T, k, 1); return }
    const v1 = k ? Math.max(m.v * 0.88, m.v - BRAKE) : air ? m.v : m.v > 28 && m.up && age < 15 ? Math.min(m.v + 1, 80) : m.v > 25 ? Math.max(12, m.v - 1.5) : Math.max(0, m.v - (age > 3 ? 1.5 : 0.3))
    if (age > 45) { m.leg = hold(m, T, k, 1); m.v = 0; return }
    const L = (m.v + v1) / 2 * D, w1 = m.vh * 0.9
    m.leg = { t0: T, D, P: [[m.x, m.z], [m.x + m.dx * L, m.z + m.dz * L]], S: [0, L], L, i: 1, v0: m.v, v1, h0: m.h, h1: Math.max(0, m.h + (m.vh + w1) / 2 * D), w0: m.vh, w1: m.h + m.vh > 0 ? w1 : 0, s: 0, slow: false, coast: true }
  }
  const cub = (p0, v0, p1, v1, D, t) => { const u = t / D, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * D * v0 + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * D * v1 }
  const dcub = (p0, v0, p1, v1, D, t) => { const u = t / D, u2 = u * u; return (6 * u2 - 6 * u) * (p0 - p1) / D + (3 * u2 - 4 * u + 1) * v0 + (3 * u2 - 2 * u) * v1 }
  const O = [0, 0]
  const point = (g, s) => { const { P, S } = g, n = P.length; s = clamp(s, 0, g.L); let i = g.i; if (S[i - 1] > s) i = 1; while (i < n - 1 && S[i] < s) i++; g.i = i; const l = S[i] - S[i - 1] || 1, f = (s - S[i - 1]) / l; O[0] = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f; O[1] = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f; return O }

  /** Where the plane is at time now (page clock). Updates m.x, m.z, m.y (height above the field), m.v, m.vh, m.yaw, m.pitch. */
  function step(m, now) {
    const T = now - DELAY, dt = m.T === null ? 0 : Math.max(T - m.T, T - m.T < -1 ? -2 : 0); m.T = T
    if (!m.K.length) return
    if (!m.live || dt > 5 || dt < -1) { // first frame, or the tab was asleep: start from the report before now
      let k = m.K[0]; for (const q of m.K) if (q.tc <= T) k = q
      m.live = true; m.x = k.x; m.z = k.z; m.h = k.h; m.v = k.v; m.vh = 0; m.dx = k.dx; m.dz = k.dz; m.yaw = Math.PI / 2 - Math.atan2(k.dx, -k.dz); m.leg = null; m.fresh = true
      const gap = T - k.tc; if (gap > 0 && k.v > 0 && gap < 20) { m.x += k.dx * k.v * gap; m.z += k.dz * k.v * gap }
    }
    for (let n = 0; n < 4 && (!m.leg || T >= m.leg.t0 + m.leg.D); n++) { if (m.leg) pose(m, m.leg.t0 + m.leg.D); plan(m, m.leg ? m.leg.t0 + m.leg.D : T) }
    // lost: it was taxiing when we last heard of it, a while ago. It isn't there any more, so don't leave it standing in others' way
    const z = m.K.at(-1), lost = z.g && !z.still && m.h === 0 && T - z.tc > 12 || m.yield > T
    m.vis = clamp(m.vis + (m.jump || lost ? -dt : dt) / FADE, 0, 1); m.lost = lost
    if (m.rate < 1 || m.want < 1) { m.rate += (m.want - m.rate) * (1 - Math.exp(-dt / 1.4)); if (m.leg && !m.leg.fade) m.leg.t0 += dt * (1 - m.rate) } // held back: the leg takes longer
    pose(m, T)
    // on final: height from the glide path (a function of place, so as smooth as the plane's progress), faded in and out
    const app = m.app && m.app.n > 1 ? m.app : null
    m.gw = clamp((m.gw ?? 0) + (app ? dt / 7 : -dt / 4), 0, 1)
    if (app) { const e = 1 - Math.exp(-dt / 3); if (m.td == null || m.last !== app.r) m.td = m.td1 = app.td; m.td1 += (app.td - m.td1) * e; m.td += (m.td1 - m.td) * e; m.last = app.r; m.gl = app }
    if (m.gw > 0 && m.gl) {
      const g = m.gl, d = (m.aim = clamp(m.td, 150, 1100)) - ((m.x - g.x0) * g.ux + (m.z - g.z0) * g.uz), H = d > FLARE ? GLIDE * d : d < -FLARE ? 0 : GLIDE * (d + FLARE) ** 2 / (4 * FLARE), W = ss(m.gw, 0, 1)
      m.y = m.h + (H - m.h) * W
    } else m.y = m.h
    if (dt > 0) { const w = (m.y - (m.y0 ?? m.y)) / dt; m.vy = m.fresh ? 0 : w } m.y0 = m.y
    // heading and attitude, eased (time constants in seconds, so the same at any frame rate)
    const g = m.leg; let fx = m.dx, fz = m.dz
    if (g.park && (g.hold || g.L - g.s < 12)) { fx = g.park.dx; fz = g.park.dz } else if (m.back) { const n = m.nose; fx = n ? n[0] : -fx; fz = n ? n[1] : -fz } // still so while it waits for the tug to leave
    let dy = Math.PI / 2 - Math.atan2(fx, -fz) - m.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    const most = m.y > 0 || m.v > 25 ? Infinity : 28 * D2R * Math.max(dt, 0) // on the ground nothing this big spins faster than about 28 degrees a second
    m.yaw += m.fresh ? dy : clamp(dy * (1 - Math.exp(-dt / (m.back ? 2 : m.y > 0 ? 0.5 : 0.35))), -most, most)
    const kt = m.v / KT, up = ss(m.y, 0, 10), vy = m.vy ?? 0, want = m.y > 0 || vy > 0.5 ? clamp(Math.atan2(vy, Math.max(m.v, 30)) + 0.09 - 0.05 * ss(kt, 180, 260) + (vy < -0.2 ? 0.05 * (1 - ss(m.y, 2, 16)) : 0), -0.2, 0.35) * (vy < 0 && m.y > 0.15 ? 1 : Math.max(up, ss(vy, 0.3, 3))) : 0 // nose up a little more in the flare, then down onto the nose wheel
    // two easings in a row, so even the start of the rotation is gradual
    const e = m.fresh ? 1 : 1 - Math.exp(-dt / 0.55); m.p1 = (m.p1 ?? 0) + (want - (m.p1 ?? 0)) * e; m.pitch += (m.p1 - m.pitch) * e
    m.fresh = false
  }
  function pose(m, T) {
    const g = m.leg; if (!g) return
    if (g.hold) { m.v = 0; m.vh = 0; return }
    const t = clamp(T - g.t0, 0, g.D), s = Math.max(g.s, clamp(cub(0, g.v0, g.L, g.v1, g.D, t), 0, g.L))
    g.s = s; m.v = Math.max(0, dcub(0, g.v0, g.L, g.v1, g.D, t))
    m.h = Math.max(0, cub(g.h0, g.w0, g.h1, g.w1, g.D, t)); m.vh = m.h > 0 ? dcub(g.h0, g.w0, g.h1, g.w1, g.D, t) : 0
    const r = g.slow ? Math.min(8, g.L / 3) : g.L / TABLE / 2, a = point(g, s - r), ax = a[0], az = a[1], b = point(g, s + r), l = hyp(b[0] - ax, b[1] - az)
    if (l > 0.2) { m.dx = (b[0] - ax) / l; m.dz = (b[1] - az) / l }
    const p = point(g, s); m.x = p[0]; m.z = p[1]
  }
  /** Keeps taxiing planes from being drawn into one another: a plane holds back behind one ahead that it isn't really that close to. list: [{ m, L }]. */
  function space(list) {
    for (const p of list) p.m.want = 1
    // Never two in one place: if they would touch, the one we heard from longer ago has moved on (it went quiet in a queue, say), so it fades out
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j], a = p.m, b = q.m; if (!a.live || !b.live || a.h > 0 || b.h > 0 || Math.abs(a.x - b.x) > 80 || Math.abs(a.z - b.z) > 80 || !a.K.length || !b.K.length) continue
      if (!crosses(a, p.L + 5, b, q.L + 5)) continue
      const old = a.K.at(-1).t < b.K.at(-1).t ? a : b; old.yield = old.T + 4
    }
    for (const p of list) {
      const m = p.m; if (!m.live || m.h > 0 || m.v > 22 || !m.leg || m.leg.hold) continue
      for (const q of list) {
        const o = q.m; if (o === m || !o.live || o.h > 0 || o.jump || o.lost) continue
        const ex = o.x - m.x, ez = o.z - m.z, along = ex * m.dx + ez * m.dz, need = (p.L + q.L) / 2 + 6
        if (along < 0 || along > need + 30 || Math.abs(ex * m.dz - ez * m.dx) > 16) continue
        let a = truth(m, m.T); if (!a) continue
        const ax = a.x, az = a.z; a = truth(o, o.T); if (a && hyp(a.x - ax, a.z - az) < hyp(ex, ez) + 8) continue // they really are this close
        m.want = Math.min(m.want, ss(along - need, 0, 30))
      }
    }
  }
  return { create, report, step, space, base: () => base }
}

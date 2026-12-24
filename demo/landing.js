// Who is about to land? Works from where a plane is drawn (its motion.js state), so countdowns match what is on screen.
// No three.js and no DOM here: scripts/check/landing.mjs replays recorded traffic through it.
const AIM = 600 // m past the runway's end where wheels usually touch
/** m: { x, z, y (height), dx, dz (direction), v (m/s), vy }. -> { runway, sec (to touchdown), ux, uz } if it is on final approach, else null. */
export function onFinal(m, runways) {
  if (!(m.y > 0) || m.v < 40 || m.v > 115 || m.vy > 1.5) return null
  let best = null
  for (const r of runways) for (const [e, s] of [[r.p0, 1], [r.p1, -1]]) {
    const ux = r.u[0] * s, uz = r.u[1] * s, ex = e[0] - m.x, ez = e[1] - m.z, d = ex * ux + ez * uz + AIM, lat = Math.abs(ex * uz - ez * ux)
    if (m.dx * ux + m.dz * uz < 0.985 || d < 0 || d > 22000 || lat > 60 + d * 0.03 || m.y > d * 0.075 + 60) continue // within 10 degrees, lined up, and not too high to be coming down here
    if (!best || lat < best.lat) best = { runway: r.des[s > 0 ? 0 : 1], sec: d / (m.v * 0.97), ux, uz, lat }
  }
  return best
}

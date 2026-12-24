// node scripts/check/landing.mjs recording.jsonl: are the planes landing.js calls "about to land" the ones that do, and is its countdown right?
import fs from 'fs'
import { createGround } from '../../demo/ground.js'
import { createMotion } from '../../demo/motion.js'
import { onFinal } from '../../demo/landing.js'
const ground = createGround(JSON.parse(fs.readFileSync('demo/data/jfk_airport.json')).features), motion = createMotion(ground), P = new Map()
const R = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l)); let off = Infinity, i = 0
for (let now = R[0].t; now < R.at(-1).t; now += 0.25) {
  while (i < R.length && R[i].t <= now) { const r = R[i++]; off = Math.min(off + 0.006, r.t - r.cap); for (const a of r.ac) { let p = P.get(a.hex); if (!p) P.set(a.hex, (p = { cs: a.cs || a.hex, m: motion.create(), calls: [], down: null })); p.last = now; motion.report(p.m, a, r.cap + off - a.age) } }
  for (const p of P.values()) {
    if (now - p.last > 32) continue
    const air = p.m.y > 0; motion.step(p.m, now); if (air && !(p.m.y > 0) && p.m.v > 25 && Math.hypot(p.m.x, p.m.z) < 5000) { p.down = now; p.at = [p.m.x, p.m.z] }
    const f = p.down ? null : onFinal(p.m, ground.runways); if (f) p.calls.push([now, f.sec, f.runway])
  }
}
const field = (m) => ground.runways.some((r) => { const x = m[0] - r.p0[0], z = m[1] - r.p0[1], s = x * r.u[0] + z * r.u[1]; return s > 0 && s < r.len && Math.abs(-x * r.u[1] + z * r.u[0]) < 40 })
let landed = 0, off_ = [], missed = [], never = [], err = []
for (const p of P.values()) {
  if (p.down) { landed++; if (!field(p.at)) off_.push(p.cs); const c = p.calls.filter(([t]) => t > p.down - 90); if (!c.some(([t]) => t < p.down - 25)) missed.push(p.cs); for (const [t, s] of c) if (s > 20 && s < 80) err.push(t + s - p.down) } else if (p.calls.length && p.calls.at(-1)[1] < 60) never.push(`${p.cs} ${p.calls.at(-1)[2]} ${p.calls.at(-1)[1].toFixed(0)} s`)
}
const mean = err.reduce((s, e) => s + e, 0) / err.length, size = err.map(Math.abs).sort((a, b) => a - b)
console.log({ landed, 'drawn touching down off a runway': off_, 'seen coming too late': missed, 'called, but no touchdown (or the recording ended)': never, 'countdown off by, s (half / 90% of the time)': [size[size.length >> 1], size[size.length * 0.9 | 0]].map((v) => +v?.toFixed(1)), 'on average (+: says too long)': +mean.toFixed(1), runways: [...new Set([...P.values()].filter((p) => p.down).map((p) => p.calls.at(-1)?.[2]))] })
process.exit(off_.length || missed.length ? 1 : 0)

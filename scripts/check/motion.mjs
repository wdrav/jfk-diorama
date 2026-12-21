// node scripts/check/motion.mjs recording.jsonl (from the repo root): replays recorded /api/live replies at 60 fps through the motion code
// and measures the jitter near the runways. Each line: { t: when it was received, cap: captured, ac: [aircraft] }. --old: the previous method.
import fs from 'fs'
import { createGround } from '../../demo/ground.js'
import { dims } from '../../demo/dims.js'
import { createMotion, crosses, DELAY } from '../../demo/motion.js'
const file = process.argv[2], old = process.argv.includes('--old'), trace = process.argv.find((a) => a.startsWith('--trace='))?.slice(8)
const load = (f) => JSON.parse(fs.readFileSync(`demo/data/${f}.json`)).features, ground = createGround(load('jfk_airport')), motion = createMotion(ground)
const R = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)), P = new Map(), t0 = R[0].t
const KT = 0.5144, D2R = Math.PI / 180, hyp = Math.hypot
let off = Infinity, i = 0, tick = 0
const seen = new Map(), overlaps = [], len = (a) => dims(a.type, a.cat)[0]
// two planes on the ground whose fuselages cross (a third of each length around the middle), sampled 4 times a second
function inside() {
  const G = [...P.values()].filter((p) => p.m.live && p.m.y <= 0 && p.m.vis > 0.5)
  for (let a = 0; a < G.length; a++) for (let b = a + 1; b < G.length; b++) {
    const p = G[a], q = G[b], d = hyp(p.m.x - q.m.x, p.m.z - q.m.z), L = (len(p.a) + len(q.a)) / 2; if (d > L) continue
    if (!crosses(p.m, len(p.a) * 0.92, q.m, len(q.a) * 0.92)) continue
    const k = `${p.a.cs || p.a.reg}/${q.a.cs || q.a.reg}`; let o = seen.get(k); if (!o) { seen.set(k, o = [k, 0, 0]); overlaps.push(o) }
    o[1]++; o[2] = Math.round(hyp(p.a.x - q.a.x, p.a.z - q.a.z))
  }
}
const V = (x = 0, y = 0, z = 0) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this } })
function oldReport(p, a, t, now) { // main.js before motion.js: dead reckoning, with the error fading out
  const was = p.pos && { ...p.pos }; p.a = a; p.tRef = t; p.corr ||= V(); p.ref ||= V(); p.v ||= V()
  let { x, z, track } = a; const g = ground.plan(p, a, x, z, 40, true); if (g) { x = g.x; z = g.z; track = g.track }
  const sp = (a.gs || 0) * KT, tr = (track || 0) * D2R; p.ref.set(x, a.ground ? 4 : a.alt_ft * 0.3048, z)
  p.v.set(a.ground && sp < 4 ? 0 : Math.sin(tr) * sp, a.ground ? 0 : (a.vs || 0) * 0.00508, a.ground && sp < 4 ? 0 : -Math.cos(tr) * sp)
  if (was) { p.tCorr = -1e9; const at = oldPos(p, now); p.corr.set(was.x - at.x, was.y - at.y, was.z - at.z); p.tCorr = now; if (p.g?.n) ground.blend(p, was.x, was.y, was.z, Math.min(now - t, 45), p.corr) } else p.tCorr = now
}
function oldPos(p, now) { const dt = Math.max(0, Math.min(now - p.tRef, 45)), k = Math.exp(-(now - p.tCorr) / 0.8), o = V(); if (p.g?.n) { ground.at(p, dt, k > 0.001 ? k : 0, o); return o } o.set(p.ref.x + p.v.x * dt + p.corr.x * k, p.ref.y + p.v.y * dt + p.corr.y * k, p.ref.z + p.v.z * dt + p.corr.z * k); if (!p.a.ground && o.y < 5) o.y = 5; return o }
const acc = [], lat = [], bumps = [], worst = [], back = [], err = []; let frames = 0, legs = 0, coasts = 0, blind = 0
for (let now = R[0].t; now < R.at(-1).t; now += 1 / 60) {
  while (i < R.length && R[i].t <= now) {
    const r = R[i++]; off = Math.min(off + 0.006, r.t - r.cap)
    for (const a of r.ac) { let p = P.get(a.hex); if (!p) P.set(a.hex, (p = { m: motion.create(), first: now })); p.a = a; p.last = now; old ? oldReport(p, a, r.t - a.age, r.t) : motion.report(p.m, a, r.cap + off - a.age) }
  }
  if (!old) { motion.space([...P.values()].map((p) => ({ m: p.m, L: len(p.a) }))); if (++tick % 15 === 0) inside() }
  for (const [hex, p] of P) {
    if (now - p.last > 32) { P.delete(hex); continue }
    let x, y, z
    if (old) { const o = p.pos = oldPos(p, now); x = o.x; y = o.y; z = o.z } else { const L = p.m.leg; motion.step(p.m, now); if (p.m.leg !== L) { legs++; if (p.m.leg.coast) coasts++ } x = p.m.x; y = p.m.y; z = p.m.z }
    const q = p.q, w = q && [(x - q[0]) * 60, (y - q[1]) * 60, (z - q[2]) * 60]
    if (w && p.w && (old || p.m.vis === 1 && p.m.rate >= 0 && p.vis === 1) && now - p.first > 16 && y < 300 && hyp(x, z) < 7000 && hyp(w[0], w[2]) > 18) { // fast and low: a take-off or a landing
      const s0 = hyp(p.w[0], p.w[2]), s1 = hyp(w[0], w[2]), dot = (w[0] * p.w[0] + w[2] * p.w[2]) / (s0 * s1 || 1)
      frames++; if (p.m.leg?.coast) blind++; acc.push(Math.abs(s1 - s0) * 60); lat.push(Math.acos(Math.min(1, Math.max(-1, dot))) / D2R); bumps.push(Math.abs(w[1] - p.w[1]) * 60); if (dot < 0) back.push(hex); if (Math.abs(s1 - s0) * 60 > 12 || Math.acos(Math.min(1, dot)) / D2R > 1 || Math.abs(w[1] - p.w[1]) * 60 > 6) worst.push([(now - t0).toFixed(1), p.a.cs, Math.round(Math.abs(s1 - s0) * 60), +(Math.acos(Math.min(1, Math.max(-1, dot))) / D2R).toFixed(1), 'vert' + Math.round(Math.abs(w[1] - p.w[1]) * 60), Math.round(x), Math.round(z), +y.toFixed(0), p.a.ground ? 'g' : 'a', p.m.leg?.coast ? 'coast' : 'leg', p.m.leg ? +(p.m.T - p.m.leg.t0).toFixed(2) : '', p.m.leg ? `D${p.m.leg.D.toFixed(1)} L${p.m.leg.L?.toFixed(0)} v0 ${p.m.leg.v0?.toFixed(0)} v1 ${p.m.leg.v1?.toFixed(0)}` : ''].join(' '))
    }
    if (trace && p.a.cs === trace && Math.round((now - t0) * 60) % 60 === 0) console.log((now - t0).toFixed(0), 'x', x.toFixed(0), 'z', z.toFixed(0), 'h', y.toFixed(1), 'v', w ? hyp(w[0], w[2]).toFixed(1) : '', old ? '' : `vy ${p.m.vy.toFixed(1)} pitch ${(p.m.pitch / D2R).toFixed(1)} ${p.m.leg?.coast ? 'coast' : p.m.leg?.hold ? 'hold' : ''}`)
    p.q = [x, y, z]; p.w = w; p.vis = p.m.vis
  }
}
if (!old) { overlaps.sort((a, b) => b[1] - a[1]); console.log('planes drawn inside each other:', overlaps.length ? overlaps.slice(0, 8).map((o) => `${o[0]} for ${(o[1] / 4).toFixed(0)} s (reports put them ${o[2]} m apart)`).join('; ') : 'none') }
const pc = (l, f) => { l.sort((a, b) => a - b); return +(l[Math.min(l.length - 1, Math.floor(l.length * f))] ?? 0).toFixed(2) }
const out = { frames, 'speed change m/s²': [pc(acc, 0.5), pc(acc, 0.99), pc(acc, 1)], 'heading change °/frame': [pc(lat, 0.99), pc(lat, 1)], 'vertical m/s²': [pc(bumps, 0.99), pc(bumps, 1)], backwards: back.length, ...(old ? {} : { legs, '% of time without news': +(100 * blind / frames).toFixed(1), 'runway reads ft': motion.base() }) }
if (process.argv.includes('--worst')) { const seen = {}; for (const w of worst) { const c = w.split(' ')[1]; seen[c] = (seen[c] || 0) + 1; if (seen[c] < 4) console.log(w) } console.log('worst:', worst.sort((a, b) => b.split(' ')[2] - a.split(' ')[2]).slice(0, 6).join('\n       ')); console.log(worst.length, 'bad frames in', Object.keys(seen).length, 'planes') }
console.log(old ? 'OLD' : 'NEW', out)
if (!old) process.exitCode = pc(acc, 0.99) > 8 || back.length ? 1 : 0

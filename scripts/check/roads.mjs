// node scripts/check/roads.mjs (from the repo root): the tidied road network has no dead ends or sharp kinks around the terminals.
import fs from 'fs'
import { tidyRoads } from '../../demo/roadnet.js'
const load = (f) => JSON.parse(fs.readFileSync(`demo/data/${f}.json`)).features, ex = load('jfk_extra'), ap = load('jfk_airport')
const pip = ([x, z], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const aprons = [...ap.filter((f) => f.k === 'apron' && f.closed).map((f) => f.p), ...ex.filter((f) => f.k === 'apron' && f.ring).map((f) => f.ring)], onApron = (p) => aprons.some((r) => pip(p, r))
const roads = tidyRoads(ex.filter((f) => f.k === 'road'), onApron), inc = new Map(), central = ([x, z]) => x > -1100 && x < 700 && z > -1150 && z < 650
for (const r of roads) r.nodes.forEach((n, i) => inc.set(n, (inc.get(n) || 0) + (i === 0 || i === r.nodes.length - 1 ? 1 : 2)))
let dead = 0, kinks = 0, bad = 0
for (const r of roads) {
  if (r.line.length !== r.nodes.length || r.line.flat().some((v) => !Number.isFinite(v)) || !(r.w > 0)) bad++
  for (const i of [0, r.line.length - 1]) if (inc.get(r.nodes[i]) === 1 && central(r.line[i]) && !onApron(r.line[i])) { dead++; console.log('dead end', r.id, r.hw, r.line[i]) }
  for (let i = 1; i < r.line.length - 1; i++) { const [a, b, c] = r.line.slice(i - 1, i + 2), u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]; if (central(b) && Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) > 0.3) kinks++ }
}
console.log({ roads: roads.length, dead, kinks, bad }); process.exitCode = dead || bad || kinks > 15 ? 1 : 0

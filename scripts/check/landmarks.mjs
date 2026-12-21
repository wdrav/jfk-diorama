// node scripts/check/landmarks.mjs (from the repo root): every hand-built terminal still replaces its plain OSM block.
import fs from 'fs'
import { LANDMARKS } from '../../demo/landmarks/index.js'
const ap = JSON.parse(fs.readFileSync('demo/data/jfk_airport.json', 'utf8')).features
const ex = JSON.parse(fs.readFileSync('demo/data/jfk_extra.json', 'utf8')).features
const open = (r) => (r.length > 1 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r.slice(0, -1) : r)
const cen = (r) => [r.reduce((t, q) => t + q[0], 0) / r.length, r.reduce((t, q) => t + q[1], 0) / r.length]
// exactly main.js's rule: |len - n| <= 1 and centroid within 3 m
const hit = (m, r) => m.REPLACES.some(([n, [cx, cz]]) => Math.abs(r.length - n) <= 1 && Math.hypot(...cen(r).map((v, i) => v - [cx, cz][i])) < 3)
let bad = 0
for (const [name, m] of Object.entries(LANDMARKS)) {
  const want = (m.SOURCES || [])
  // every ring the scene sees as a terminal/building that this module claims, by SOURCES (file,index)
  for (const s of want) {
    const f = (s.file.includes('extra') ? ex : ap)[s.index]
    if (!f) { console.log(name, 'MISSING feature', s); bad++; continue }
    const ring = s.file.includes('extra') ? open(f.ring) : (f.closed ? f.p.slice(0, -1) : f.p)
    const ok = hit(m, ring)
    if (!ok) bad++
    console.log(`${ok ? 'ok ' : 'MISS'} ${name.padEnd(4)} ${s.file.replace('jfk_', '').replace('.json', '')}[${s.index}] ${f.k} ${JSON.stringify(f.n)} len=${ring.length} c=${cen(ring).map((v) => v.toFixed(1))}`)
  }
  if (!want.length) console.log(`--   ${name}: no SOURCES export; REPLACES=${JSON.stringify(m.REPLACES)}`)
}
process.exitCode = bad ? 1 : 0
console.log(bad ? `${bad} UNMATCHED` : 'all matched')

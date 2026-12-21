// node scripts/check/traffic.mjs [seconds]: lets the traffic run, then reports jams, overlaps and how many cars reach each kerb.
import { open, sleep } from './browser.mjs'
const secs = Number(process.argv[2]) || 90
const p = await open('snapshot&style=sunrise&debug&off=clouds&cam=-500,1100,300,-450,0,-420')
await sleep(9000)
console.log('build', await p.js('JSON.stringify(window.__traffic.stats)'))
for (let t = 0; t < secs; t += 30) { await sleep(30000); console.log(t + 30 + 's', await p.js('(()=>{const a=window.__traffic.audit();return JSON.stringify({cars:a.cars,meanV:+a.meanV.toFixed(1),slow:a.slow,overlap:a.overlap,touching:a.touching,broken:a.bad.length,unordered:a.unordered,cat:a.cat,tarmac:window.__traffic.onTarmac()})})()')) }
console.log('page errors:', p.errors.length ? p.errors : 'none')
await p.shot('/tmp/traffic.png'); await p.close(); process.exit(p.errors.length ? 1 : 0)

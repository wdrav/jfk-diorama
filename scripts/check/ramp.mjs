// node scripts/check/ramp.mjs [seconds] [extra query]: do ramp vehicles drive through planes, jam or fail? (dev server or BASE)
import { open, sleep } from './browser.mjs'
const secs = Number(process.argv[2]) || 60, p = await open('debug&style=sunrise&cam=-500,700,-900,-300,0,-400' + (process.argv[3] || ''))
await sleep(15000); await p.js(`(async()=>{window.__d=(await import('./dims.js')).dims})()`)
let worst = 0, moving = 0, shown = 0, crews = 0, items = 0, n = 0; const hits = new Map()
for (let t = 0; t < secs; t++) {
  const r = JSON.parse(await p.js(`(()=>{const F=window.__fleet.list.filter(q=>q.m.visible&&(q.mo?q.mo.y<=0:q.a.ground)),C=window.__ramp.cars.filter(c=>c.vis>.6),H=[];for(const c of C)for(const q of F){const L=window.__d(q.a.type,q.a.cat)[0],ux=Math.cos(q.m.rotation.y),uz=-Math.sin(q.m.rotation.y),x=c.x-q.m.position.x,z=c.z-q.m.position.z;if(Math.abs(x*ux+z*uz)<L/2&&Math.abs(z*ux-x*uz)<2.5)H.push(c.k+' in '+(q.a.cs||q.a.reg))}return JSON.stringify({H,shown:C.length,moving:C.filter(c=>c.v>.5).length,crews:F.filter(q=>q.crew&&q.crew.items.some(i=>i.v>.5&&i.k!=='cone')).length,items:F.reduce((s,q)=>s+(q.crew?q.crew.items.filter(i=>i.v>.5).length:0),0),planes:F.length})})()`))
  for (const h of r.H) hits.set(h, (hits.get(h) || 0) + 1); moving += r.moving; shown += r.shown; crews = r.crews; items = r.items; n = r.planes; await sleep(1000)
}
console.log({ planes: n, 'planes being served': crews, 'crew items': items, 'vehicles out': +(shown / secs).toFixed(1), 'of them moving': +(moving / secs).toFixed(1), 'driving through planes (s)': Object.fromEntries(hits), errors: p.errors.slice(0, 2) })
await p.shot('/tmp/ramp.png'); await p.close(); process.exit([...hits.values()].some((v) => v > 1) || p.errors.length ? 1 : 0)

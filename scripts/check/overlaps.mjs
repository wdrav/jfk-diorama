// node scripts/check/overlaps.mjs [seconds] [extra query]: watches the real page and lists planes on the ground that are drawn inside each other.
import { open, sleep } from './browser.mjs'
const secs = Number(process.argv[2]) || 60, p = await open('debug&style=sunrise&cam=-500,900,-1200,-300,0,-400' + (process.argv[3] || ''))
await sleep(16000)
await p.js(`(async()=>{window.__x=(await import('./motion.js')).crosses;window.__d=(await import('./dims.js')).dims})()`)
const seen = new Map(); let n = 0, hidden = 0
for (let s = 0; s < secs; s += 1) {
  const r = JSON.parse(await p.js(`(()=>{const G=window.__fleet.list.filter(q=>q.m.visible&&q.m.scale.x>.5&&(q.mo?q.mo.y<=0:q.a.ground)),O=[];const P=G.map(q=>({x:q.m.position.x,z:q.m.position.z,yaw:q.m.rotation.y,L:window.__d(q.a.type,q.a.cat)[0]*.92,n:(q.a.cs||q.a.reg)+(q.a.remembered?' (remembered)':'')}));for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++)if(window.__x(P[i],P[i].L,P[j],P[j].L))O.push(P[i].n+' / '+P[j].n);return JSON.stringify({n:G.length,h:window.__fleet.list.filter(q=>q.hidden).length,O})})()`))
  n = Math.max(n, r.n); hidden = r.h; for (const o of r.O) seen.set(o, (seen.get(o) || 0) + 1); await sleep(1000)
}
const paint = JSON.parse(await p.js(`(()=>{const L=window.__fleet.list.filter(q=>/^(A3|B7|B3|BCS|E1|E7|CRJ)/.test(q.a.type||''));return JSON.stringify([L.filter(q=>q.m.userData.livery).length,L.length])})()`))
console.log({ 'airliners painted': paint.join(' of '), 'planes on the ground': n, 'hidden (stand taken)': hidden, 'inside each other (seconds)': Object.fromEntries(seen), errors: p.errors.slice(0, 2) })
await p.close(); process.exit(seen.size || paint[0] < paint[1] * 0.8 ? 1 : 0)

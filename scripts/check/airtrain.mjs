// node scripts/check/airtrain.mjs: runs the trains through an hour of simulated time; reports the closest two on one track ever come, and any that stop for good.
import { open, sleep } from './browser.mjs'
const p = await open('snapshot&style=sunrise&debug&off=clouds'); await sleep(12000)
const r = JSON.parse(await p.js(`(()=>{const a=window.__airtrain,T=a.trains;let now=performance.now()+1e7,min=1e9,where=null;const still=T.map(()=>0);let worst=0;const S={};
for(let k=0;k<108000;k++){now+=33.3;a.tick(now,S);if(k%6)continue;T.forEach((t,i)=>{still[i]=t.v<.05?still[i]+.2:0;worst=Math.max(worst,still[i]);for(const o of T){if(o===t)continue;const dx=o.tail[0]-t.x,dz=o.tail[1]-t.z,d=Math.hypot(dx,dz);if(d<min&&o.dx*t.dx+o.dz*t.dz>.8&&Math.abs(-dx*t.dz+dz*t.dx)<1.5&&dx*t.dx+dz*t.dz>-t.cars*17){min=d;where=[Math.round(t.x),Math.round(t.z),t.path.id,o.path.id]}}})}
return JSON.stringify({trains:T.length,closest:+min.toFixed(1),where,longestStop:Math.round(worst)})})()`))
console.log(r, 'page errors', p.errors.length); await p.close(); process.exit(p.errors.length || r.closest < 3 || r.longestStop > 240 ? 1 : 0)

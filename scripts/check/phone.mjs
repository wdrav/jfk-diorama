// node scripts/check/phone.mjs [label]: the cost of a frame at iPhone size and settings, seen low towards the horizon and from above, part by part.
// Milliseconds are this computer's, with the GPU drained after every frame: compare them with each other, not with a phone.
import { open, sleep } from './browser.mjs'
const p = await open('about', { w: 430, h: 760, base: 'about:blank#' })
await p.cmd('Emulation.setDeviceMetricsOverride', { width: 430, height: 760, deviceScaleFactor: 3, mobile: true })
await p.cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'hover', value: 'none' }, { name: 'pointer', value: 'coarse' }] })
await p.cmd('Page.navigate', { url: `${process.env.BASE || 'http://localhost:8765'}/?snapshot&debug&style=${process.env.STYLE || 'sunrise'}` }); await sleep(15000)
const run = (cam, setup = '') => p.js(`(()=>{const B=window.__bench,c=window.__cam,o=window.__controls;const v=${JSON.stringify(cam)};c.position.set(v[0],v[1],v[2]);o.target.set(v[3],v[4],v[5]);o.update();const undo=[];const hide=(x)=>{if(x){const w=x.visible;x.visible=false;undo.push(()=>x.visible=w)}};${setup};const r=B.time(40);undo.forEach(f=>f());return JSON.stringify(r)})()`).then((s) => { try { return JSON.parse(s) } catch { return s } })
const LOW = [-1500, 45, 300, -300, 20, -450], TOP = [-300, 1500, 700, -300, 0, -350]
console.log('size', await p.js('window.__bench.size()'), 'touch mode', await p.js("matchMedia('(hover: none) and (pointer: coarse)').matches"))
for (const [n, c] of [['low horizon', LOW], ['from above', TOP]]) {
  console.log(n, await run(c))
  for (const [k, s] of [['no clouds', 'hide(B.w.userData.clouds.mesh)'], ['no parked cars', 'hide(B.w.userData.parked)'], ['no moving cars', "hide(B.w.children.find(x=>x.name==='traffic'))"], ['no ramp crews', "hide(B.w.children.find(x=>x.name==='ramp'))"], ['no planes', 'hide(window.__fleet.grp)'], ['no blur', 'B.set("tilt",0);undo.push(()=>B.set("tilt",1))'], ['no world mesh', 'B.w.children.forEach(x=>{if(x.isMesh)hide(x)})']]) console.log('   ', k.padEnd(16), JSON.stringify(await run(c, s)))
}
console.log('errors', p.errors.slice(0, 2)); if (process.argv[2]) await p.shot(`/tmp/phone-${process.argv[2]}.png`); await p.close(); process.exit()

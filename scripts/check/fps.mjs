// node /tmp/drag.mjs "query" label   (PROFILE=1 adds a CPU profile)
import { spawn } from 'child_process'
const [q = 'snapshot', label = 'run'] = process.argv.slice(2)
const CH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', port = 9333 + Math.floor(Math.random() * 500)
const ch = spawn(CH, ['--headless=new', '--use-angle=metal', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--remote-debugging-port=${port}`, '--window-size=1400,850', '--user-data-dir=/tmp/drag-prof-' + port, 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let tabs
for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (tabs.find((t) => t.type === 'page')) break } catch {} await sleep(200) }
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0; const pend = new Map()
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d.result); pend.delete(d.id) } }
const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
await cmd('Emulation.setDeviceMetricsOverride', { width: 1400, height: 850, deviceScaleFactor: 2, mobile: false })
await cmd('Page.navigate', { url: `http://localhost:8765/?${q}` })
await sleep(9000)
await cmd('Runtime.evaluate', { expression: `window.__ft=[];requestAnimationFrame(function f(t){ if(window.__l2) window.__ft.push(t-window.__l2); window.__l2=t; requestAnimationFrame(f)}); window.__ft=[]` })
if (process.env.PROFILE) { await cmd('Profiler.enable'); await cmd('Profiler.start') }
const t0 = Date.now()
await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: 700, y: 450, button: 'left', buttons: 1, clickCount: 1 })
let n = 0
while (Date.now() - t0 < 4000) { n++; const a = n * 0.12; await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700 + 250 * Math.sin(a), y: 450 + 120 * Math.cos(a * 0.7), button: 'left', buttons: 1 }); await sleep(8) }
await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 700, y: 450, button: 'left' })
let prof
if (process.env.PROFILE) prof = (await cmd('Profiler.stop')).profile
const ft = (await cmd('Runtime.evaluate', { expression: 'JSON.stringify(window.__ft)', returnByValue: true })).result.value
const a = JSON.parse(ft).sort((x, y) => x - y), p = (f) => a[Math.min(a.length - 1, Math.floor(a.length * f))].toFixed(1)
console.log(`${label}: frames=${a.length} fps=${(a.length / 4).toFixed(1)} p50=${p(0.5)} p95=${p(0.95)} p99=${p(0.99)} max=${a.at(-1).toFixed(1)} ms`)
if (prof) {
  const byId = new Map(prof.nodes.map((n) => [n.id, n])), self = new Map()
  const dt = prof.timeDeltas; prof.samples.forEach((s, i) => self.set(s, (self.get(s) || 0) + (dt[i] || 0)))
  const tot = (n) => (self.get(n.id) || 0) + (n.children || []).reduce((s, c) => s + tot(byId.get(c)), 0)
  const agg = {}; for (const n of prof.nodes) { const k = n.callFrame.functionName + ' ' + n.callFrame.url.split('/').pop() + ':' + n.callFrame.lineNumber; if (k.startsWith('frame ')) agg[k] = (agg[k] || 0) + tot(n) }
  console.log(agg)
}
ch.kill(); process.exit()

// Headless Chrome over the DevTools protocol: open(query) -> { js, shot, errors, cmd, close }. The dev server must be running.
import { spawn } from 'child_process'
import fs from 'fs'
const CH = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export async function open(query, { w = 1400, h = 850, base = process.env.BASE || 'http://localhost:8765' } = {}) {
  const port = 9900 + Math.floor(Math.random() * 900), dir = '/tmp/jfk-check-' + port
  const ch = spawn(CH, ['--headless=new', '--use-angle=metal', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--window-size=${w},${h}`, '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' })
  let tabs
  for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (tabs.some((t) => t.type === 'page')) break } catch {} await sleep(200) }
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl), pend = new Map(), errors = []; let id = 0
  await new Promise((r) => (ws.onopen = r))
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { pend.get(d.id)?.(d.result); pend.delete(d.id) } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text) }
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
  await cmd('Runtime.enable'); await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
  await cmd('Page.navigate', { url: `${base}/?${query}` })
  return {
    errors, cmd,
    js: async (e) => (await cmd('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }))?.result?.value,
    shot: async (f) => fs.writeFileSync(f, Buffer.from((await cmd('Page.captureScreenshot', { format: 'png' })).data, 'base64')),
    close: async () => { ws.close(); ch.kill(); await sleep(300); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) },
  }
}

// node scripts/check/flyover.mjs [style] [out.mp4]: records a slow flight past the terminals and down a runway (needs ffmpeg).
import { open, sleep } from './browser.mjs'
import fs from 'fs'
import { execFileSync } from 'child_process'
const style = process.argv[2] || 'night', out = process.argv[3] || `/tmp/jfk-${style}.mp4`, dir = out + '.frames', FPS = 20
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir)
const p = await open(`snapshot&debug&style=${style}`, { w: 1280, h: 720 })
await sleep(12000)
// [x, y, z, target x, y, z] every 4 s
const K = [[-500, 1500, 1500, -500, 0, -300], [-1500, 420, -100, -950, 0, -300], [-820, 190, -330, -1040, 0, -590], [-640, 200, -620, -400, 0, -290], [-240, 170, -330, 40, 0, -520], [500, 260, -950, 60, 0, -600], [700, 330, 300, -150, 0, 100], [1500, 260, 900, 300, 0, 200]]
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
const N = (K.length - 1) * 4 * FPS
for (let f = 0; f <= N; f++) {
  const u = f / N * (K.length - 1), i = Math.min(K.length - 2, Math.floor(u)), t = u - i, at = (j) => K[Math.max(0, Math.min(K.length - 1, j))]
  const v = K[0].map((_, k) => cr(at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k], t))
  await p.js(`new Promise(r=>{const c=window.__cam,o=window.__controls;c.position.set(${v.slice(0, 3)});o.target.set(${v.slice(3)});o.update();requestAnimationFrame(()=>requestAnimationFrame(r))})`)
  await p.shot(`${dir}/${String(f).padStart(4, '0')}.png`)
}
console.log('frames', N + 1, 'page errors', p.errors.length ? p.errors : 'none'); await p.close()
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${dir}/%04d.png`, '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', out])
console.log(out); process.exit()

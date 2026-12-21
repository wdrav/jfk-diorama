// The airport's fixed lights. Lamps are one Points object (coloured dots, sized from their real distance); the light they throw
// on the ground is baked once into a small map that the world shader adds at night, so 3,000 lamps cost one texture lookup.
import * as THREE from 'three'

export const LAMP = { street: [1, 0.74, 0.42], flood: [0.92, 0.96, 1], blue: [0.22, 0.42, 1], green: [0.2, 1, 0.45], red: [1, 0.16, 0.1], white: [1, 0.95, 0.82], amber: [1, 0.66, 0.2] }
const HALF = 2600, SIZE = 2048 // the map covers +-HALF metres

export function createNightLights() {
  const pos = [], col = [], size = [], pools = []
  return {
    /** A lamp at (x, y, z), s metres across. */
    add(x, y, z, c, s = 1.6) { pos.push(x, y, z); col.push(...c); size.push(s) },
    /** A pool of light on the ground, r metres in radius: warm (street) or white (flood). */
    pool(x, z, r, flood = false, a = 0.5) { if (Math.abs(x) < HALF && Math.abs(z) < HALF) pools.push([x, z, r, flood, a]) },
    build() {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1))
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 800 } },
        vertexShader: `uniform float uH; attribute vec3 aCol; attribute float aSize; varying vec3 vC;
          void main() {
            vec4 mv = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
            float px = aSize * projectionMatrix[1][1] * uH * 0.5 / max(-mv.z, 1.0), lo = uH / 300.0;
            gl_PointSize = clamp(px * 2.0, lo, uH / 45.0);
            vC = aCol * mix(0.7, 1.0, clamp(px * 2.0 / lo, 0.0, 1.0)); // too small to see at true size: dimmer instead of bigger
          }`,
        fragmentShader: `varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0, a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(vC * a * 1.2 + smoothstep(0.45, 0.1, d) * 0.45 * vC, a); }`,
      })
      const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 2; pts.userData.nightOnly = true
      pts.onBeforeRender = (r) => { const t = r.getRenderTarget(); mat.uniforms.uH.value = t ? t.height : r.domElement.height; mat.uniformsNeedUpdate = true }
      const cv = document.createElement('canvas'); cv.width = cv.height = SIZE
      const x = cv.getContext('2d'), k = SIZE / (2 * HALF)
      x.fillStyle = '#000'; x.fillRect(0, 0, SIZE, SIZE); x.globalCompositeOperation = 'lighter'
      for (const [px, pz, r, flood, a] of pools) {
        const cx = (px + HALF) * k, cy = (pz + HALF) * k, R = r * k, gr = x.createRadialGradient(cx, cy, 0, cx, cy, R), c = (v) => (flood ? `rgb(0 ${v} 0)` : `rgb(${v} 0 0)`)
        gr.addColorStop(0, c(Math.round(255 * a))); gr.addColorStop(0.4, c(Math.round(255 * a * 0.5))); gr.addColorStop(1, '#000')
        x.fillStyle = gr; x.fillRect(cx - R, cy - R, 2 * R, 2 * R)
      }
      const tex = new THREE.CanvasTexture(cv); tex.flipY = false; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter
      return { pts, tex, half: HALF, lamps: size.length, pools: pools.length }
    },
  }
}

const hyp = Math.hypot
/** Street lamps along the roads (posts drawn into b): every ~36 m, alternating sides on wide roads. covered: see roads.js. */
export function lightRoads(lights, b, roads, covered, inBuilding) {
  for (const r of roads) {
    if (r.tunnel || hyp(...r.line[0]) > 2700) continue
    // service roads: only the wide ones among the terminals, not the unlit tracks around the airfield
    const m = r.line[r.line.length >> 1]; if (r.hw === 'service' && ((r.nl || 1) < 2 || hyp(m[0] + 450, m[1] + 450) > 680)) continue
    const { pts, cl, hy, W } = r.prof, len = cl.at(-1); let i = 0, side = 1
    for (let s = Math.min(18, len / 2); s < len; s += 36) {
      while (i < pts.length - 2 && s > cl[i + 1]) i++
      const d = cl[i + 1] - cl[i] || 1, t = (s - cl[i]) / d, dx = (pts[i + 1][0] - pts[i][0]) / d, dz = (pts[i + 1][1] - pts[i][1]) / d
      const w = typeof W === 'number' ? W : W[i], y = hy ? hy[i] + (hy[i + 1] - hy[i]) * t : 0
      if (w > 9) side = -side
      const o = (w / 2 + (y > 0.3 ? 0.25 : 1.3)) * side, x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t - dz * o, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t + dx * o
      if (covered(x, z, y, r, -1, false) || covered(x, z, y + 6, r, -2, false) || inBuilding([x, z])) continue
      const H = y + 8.5, ax = dz * side * 1.8, az = -dx * side * 1.8 // the arm reaches back over the road
      if (hyp(x, z) < 1700) { b.box([x - 0.13, z], [x + 0.13, z], 0.26, y, H, 12, 12, 0.3); b.box([x, z], [x + ax, z + az], 0.22, H - 0.2, H, 12, 12, 0.3) }
      lights.add(x + ax, H - 0.3, z + az, LAMP.street, 1.5)
      lights.pool(x + ax * 1.6, z + az * 1.6, 24, false, 0.55)
    }
  }
}
/** Floodlights on the terminals' airside walls. */
export function lightAprons(lights, rings, onApron, inBuilding) {
  for (const [r, h] of rings) {
    let acc = 20
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length], l = hyp(c[0] - a[0], c[1] - a[1]); if (l < 0.5) continue
      const u = [(c[0] - a[0]) / l, (c[1] - a[1]) / l]
      for (let s = 42 - acc; s < l; s += 42) {
        if (s < 0) continue
        const x = a[0] + u[0] * s, z = a[1] + u[1] * s
        for (const sd of [-1, 1]) {
          const n = [-u[1] * sd, u[0] * sd], q = [x + n[0] * 20, z + n[1] * 20]
          if (!onApron(q) || inBuilding(q) || inBuilding([x + n[0] * 3, z + n[1] * 3])) continue
          lights.add(x + n[0] * 0.8, Math.min(h, 16) + 0.8, z + n[1] * 0.8, LAMP.flood, 2)
          lights.pool(x + n[0] * 26, z + n[1] * 26, 50, true, 0.34)
          break
        }
        acc = 0
      }
      acc = (acc + l) % 42
    }
  }
}
/** Blue lights along the taxiway edges. */
export function lightTaxiways(lights, lines, hidden) {
  for (const p of lines) for (let i = 0, acc = 10; i < p.length - 1; i++) {
    const a = p[i], c = p[i + 1], l = hyp(c[0] - a[0], c[1] - a[1]); if (l < 0.1) continue
    const u = [(c[0] - a[0]) / l, (c[1] - a[1]) / l]
    for (; acc < l; acc += 45) for (const sd of [-12.2, 12.2]) { const q = [a[0] + u[0] * acc - u[1] * sd, a[1] + u[1] * acc + u[0] * sd]; if (!hidden(q)) lights.add(q[0], 0.6, q[1], LAMP.blue, 2.2) }
    acc -= l
  }
}

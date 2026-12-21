// Aircraft lights for night mode: nav (red left / green right / white tail), double-flash strobes, red beacons top and
// belly, landing + taxi lights and lit cabin windows. Every plane gets one THREE.Points child of its model group (so
// it follows position, heading, pitch and the minimum-size scaling) that shares one geometry per aircraft type and ONE
// ShaderMaterial; the blinking runs in the shader off uTime. Per-plane state (which lights are on, phase) is pushed
// into uniforms in onBeforeRender, so only planes that are actually drawn cost anything. Debug: ?lightflash freezes strobes/beacons on.
// Model convention: nose +x, up +y, right wing +z (forward x up), left wing -z (Open Liveries' model is rotated PI, left stays left).
import * as THREE from 'three'
import { dims } from './aircraft.js'

const NAV_R = [1, 0.08, 0.05], NAV_G = [0.1, 1, 0.25], WHITE = [1, 0.97, 0.9], BEACON = [1, 0.12, 0.08]
const PITCH = 0.55 // metres between windows (fade threshold; procedural planes space theirs 0.8 apart, measured ones as drawn)
// kinds: 0 nav, 1 strobe, 2 beacon, 3 landing (wing roots), 4 taxi (nose), 5 cabin window, 6 cockpit window
const flash = !!new URLSearchParams(location.search).get('lightflash')

const mat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uViewH: { value: 800 }, uPR: { value: 1 }, uFreeze: { value: flash ? 1 : 0 }, uS: { value: new THREE.Vector4() }, uW: { value: new THREE.Vector2() } },
  transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
  vertexShader: /* glsl */`
    uniform float uTime, uViewH, uPR, uFreeze; uniform vec4 uS; uniform vec2 uW; // uS: power, strobe, landing, taxi; uW: window level, seed
    attribute vec3 aCol; attribute vec4 aAux; // kind, size (m), window pitch (m), unused
    varying vec3 vCol; varying float vI;
    void main() {
      float k = aAux.x, ws = aAux.y;
      vec4 mv = modelViewMatrix * vec4(position, 1.);
      // pixels per model-metre here: the model's scale (it grows when far so planes stay visible) * projection / depth
      float ppm = length(modelMatrix[0].xyz) * projectionMatrix[1][1] * uViewH * .5 / max(-mv.z, 1.);
      float I = 0., lo = 2.5, hi = 10.;
      if (k < .5) I = uS.x;
      else if (k < 1.5) { float ph = mod(uTime + uW.y * 1.2, 1.2); I = uS.y * (uFreeze > .5 || ph < .07 || (ph > .17 && ph < .24) ? 1. : 0.); lo = 3.; hi = 14.; }
      else if (k < 2.5) { float ph = mod(uTime + uW.y * 1.3, 1.3) / .22; I = uS.x * (uFreeze > .5 ? 1. : ph < 1. ? sin(ph * 3.1416) : 0.); lo = 3.; hi = 10.; }
      else if (k < 3.5) { I = uS.z; lo = 4.; hi = 18.; }
      else if (k < 4.5) { I = uS.w; lo = 3.5; hi = 14.; }
      float px = clamp(ws * ppm, lo, hi);
      if (k > 4.5) { // windows: when they'd sit closer than ~2 px, shrink and dim them into a faint glow line instead of a blob
        float f = smoothstep(1.3, 2.6, aAux.z * ppm);
        float h = fract(sin(dot(position.xz + uW.y * 31., vec2(12.9898, 78.233))) * 43758.5453);
        I = uW.x * (k < 5.5 && h < .08 ? 0. : 1.) * mix(.35, 1., f);
        px = mix(1.5, clamp(ws * ppm, 1.5, 3.5), f);
      }
      vCol = aCol; vI = I;
      gl_Position = I > .01 ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
      gl_PointSize = max(1., px * uPR);
    }`,
  fragmentShader: /* glsl */`
    varying vec3 vCol; varying float vI;
    void main() {
      float d = length(gl_PointCoord - .5) * 2.;
      float a = smoothstep(1., .25, d);
      if (a <= 0.) discard;
      gl_FragColor = vec4(vCol * vI, a);
    }`,
})

// ---- light layouts. A list of [kind, size, pitch, x, y, z, colour].
function build(L, S, r, layout, sec, wing) {
  const out = [], put = (k, ws, x, y, z, c, pitch = 0) => out.push([k, ws, pitch, x, y, z, c])
  const [tip, root, tailX, tailY, nose, topY, botY] = [wing.tip, wing.root, wing.tailX, wing.tailY, wing.nose, wing.top, wing.bot]
  const o = 0.2 // lights sit a little off the skin so the depth test doesn't clip them
  put(0, 0.5, tip[0], tip[1], -tip[2] - o, NAV_R); put(0, 0.5, tip[0], tip[1], tip[2] + o, NAV_G); put(0, 0.5, tailX, tailY, 0, WHITE)
  put(1, 0.9, tip[0], tip[1], -tip[2] - o, WHITE); put(1, 0.9, tip[0], tip[1], tip[2] + o, WHITE); put(1, 0.9, tailX, tailY, 0, WHITE)
  put(2, 0.7, wing.bx, topY, 0, BEACON); put(2, 0.7, wing.bx, botY, 0, BEACON)
  put(4, 0.9, nose[0], nose[1], 0, WHITE)
  if (root) for (const s of [-1, 1]) put(3, 1.2, root[0], root[1], s * (root[2] + o), WHITE)
  if (layout !== 'h') { // windows: [x, height above the axis] pairs, on the skin of both sides
    const win = (k, x, h, c) => {
      const [, hy, hz] = sec(x), z = hz * Math.sqrt(Math.max(0.15, 1 - (h / hy) ** 2)) * 1.04
      for (const s of [-1, 1]) put(k, 0.4, x, wing.axis + h, s * z, c(), wing.pitch || PITCH)
    }
    for (const [x, h] of wing.cabin) win(5, x, h, () => { const j = 0.75 + 0.25 * Math.random(); return [j, (0.78 + 0.1 * Math.random()) * j, (0.45 + 0.12 * Math.random()) * j] }) // warm, slightly varied
    for (const [x, h] of wing.cockpit) win(6, x, h, () => [0.8, 0.92, 1])
  }
  return out
}
function toGeometry(list) {
  const pos = [], col = [], aux = []
  for (const [k, ws, pitch, x, y, z, c] of list) { pos.push(x, y, z); col.push(...c); aux.push(k, ws, pitch, 0) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aAux', new THREE.Float32BufferAttribute(aux, 4))
  return g
}

// procedural model (see buildAircraft): fuselage cylinder radius r to 0.36 L, nose to 0.36 L + 1.6 r, tail cone to -0.56 L
function proceduralGeometry(type, cat) {
  const [L, S, n, layout] = dims(type, cat), isH = layout === 'h', r = isH ? L * 0.13 : Math.max(0.6, L * 0.055)
  if (isH) { // cab sphere radius 1.6 r (x stretched 1.4), tail boom to -0.625 L
    return toGeometry(build(L, S, r, 'h', null, { tip: [0, 0, r * 1.5], root: null, tailX: -L * 0.625, tailY: 0, nose: [r * 2.3, -0.3 * r], top: r * 1.65, bot: -r * 1.65, bx: -0.2 * r }))
  }
  const jet = layout !== 'p', sweep = jet ? 0.5 : 0.05, chord = L * (jet ? 0.16 : 0.13), taper = 0.55
  const wx = layout === 'p' && n === 1 ? L * 0.1 : L * 0.02, wy = layout === 'r' || !jet ? r * 0.55 : -r * 0.4
  const wingX = (z) => wx + (chord / 2) * (1 - taper * Math.abs(z) / (S / 2)) - Math.abs(z) * sweep // leading edge at span position z
  const sec = (x) => { // [centre y, half height, half width] of the fuselage at x
    if (x <= L * 0.36) return [0, r, r]
    const w = r * Math.sqrt(Math.max(0.05, 1 - ((x - L * 0.36) / (1.6 * r)) ** 2)); return [0, w, w]
  }
  const zr = r * 1.6
  const wing = {
    tip: [wx - (S / 2) * sweep, wy, S / 2], root: [wingX(zr) + 0.3, wy - r * 0.1, zr], tailX: -L * 0.55, tailY: r * 0.25,
    nose: [L * 0.36 + 0.5 * r, -r * 0.95], top: r + 0.15, bot: -r * 0.87 - 0.15, bx: -L * 0.02, axis: 0, pitch: 0.8,
    cabin: Array.from({ length: Math.floor(L * 0.62 / 0.8) }, (_, i) => [L * 0.3 - i * 0.8, r * 0.2]),
    cockpit: [0, -0.55, -1.1].map((d) => [L * 0.36 + 0.45 * r + d, r * 0.3]),
  }
  return toGeometry(build(L, S, r, layout, sec, wing))
}

// the measured type's own window rows (cabin.windows.x, cockpit polygons: metres from the nose, height above the axis), else a guess
function windows(u, fb, sec, Lf) {
  const nose = fb.max.x, w = u.cabin?.windows
  if (!w) return {
    cabin: Array.from({ length: Math.floor(Lf * 0.62 / 0.8) }, (_, i) => [nose - Lf * 0.14 - i * 0.8, sec(0)[1] * 0.3]),
    cockpit: [0, 0.55, 1.1].map((d) => [nose - Lf * 0.06 - d, sec(0)[1] * 0.4]),
  }
  const hm = (w.z[0] + w.z[1]) / 2
  return {
    cabin: w.x.map((x) => [nose - x, hm]),
    cockpit: (u.cockpit?.windows || []).map((poly) => [nose - poly.reduce((s, q) => s + q[0], 0) / poly.length, poly.reduce((s, q) => s + q[1], 0) / poly.length]),
  }
}

// Open Liveries model: read the fuselage (its biggest mesh) in 24 slices along x, the wing tips and leading edges from every vertex
function liveryGeometry(m, type, cat) {
  // m.userData.cabin / .cockpit come from the shape (liveries.js)
  m.updateMatrixWorld(true) // m is already inside the plane: measure in its own frame, not the world's
  const meshes = [], v = new THREE.Vector3(), inv = m.matrixWorld.clone().invert(), mm = new THREE.Matrix4()
  m.traverse((o) => o.isMesh && meshes.push(o))
  const verts = (o, f) => { const p = o.geometry.attributes.position; mm.multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < p.count; i++) f(v.fromBufferAttribute(p, i).applyMatrix4(mm)) }
  const box = (o) => { const b = new THREE.Box3(); verts(o, (p) => b.expandByPoint(p)); return b }
  const ext = meshes.map((o) => { const b = box(o); return b.max.x - b.min.x })
  const fus = meshes[ext.indexOf(Math.max(...ext))]
  const fb = box(fus), Lf = fb.max.x - fb.min.x, N = 24, bins = Array.from({ length: N }, () => [Infinity, -Infinity, 0])
  verts(fus, (p) => {
    const b = bins[Math.min(N - 1, Math.floor((p.x - fb.min.x) / Lf * N))]
    b[0] = Math.min(b[0], p.y); b[1] = Math.max(b[1], p.y); b[2] = Math.max(b[2], Math.abs(p.z))
  })
  const sec = (x) => {
    let i = Math.max(0, Math.min(N - 1, Math.floor((x - fb.min.x) / Lf * N)))
    while (bins[i][2] === 0 && i > 0) i--
    const b = bins[i]; return [(b[0] + b[1]) / 2, (b[1] - b[0]) / 2, b[2]]
  }
  let zp = 0, zn = 0; const hz = Math.max(...bins.map((b) => b[2]))
  for (const o of meshes) verts(o, (p) => { zp = Math.max(zp, p.z); zn = Math.max(zn, -p.z) })
  const tip = [0, 0, 0, 0], tn = [0, 0, 0, 0], rootV = [[-1e9, 0, 0], [-1e9, 0, 0]]
  for (const o of meshes) verts(o, (p) => {
    if (p.z > zp * 0.97) { tip[0] += p.x; tip[1] += p.y; tip[3]++ }
    if (-p.z > zn * 0.97) { tn[0] += p.x; tn[1] += p.y; tn[3]++ }
    if (o !== fus && Math.abs(p.z) > hz * 1.3 && Math.abs(p.z) < hz * 1.9) { const q = rootV[p.z > 0 ? 1 : 0]; if (p.x > q[0]) { q[0] = p.x; q[1] = p.y; q[2] = Math.abs(p.z) } }
  })
  const mid = sec(0), tailS = sec(fb.min.x + 0.01)
  const root = rootV[0][0] > -1e8 ? [(rootV[0][0] + rootV[1][0]) / 2 + 0.4, (rootV[0][1] + rootV[1][1]) / 2 - 0.25, (rootV[0][2] + rootV[1][2]) / 2] : null
  const wing = {
    tip: [(tip[0] / tip[3] + tn[0] / tn[3]) / 2, (tip[1] / tip[3] + tn[1] / tn[3]) / 2, (zp + zn) / 2], root, tailX: fb.min.x - 0.1, tailY: tailS[0] + tailS[1] * 0.2,
    nose: [fb.max.x - Lf * 0.07, sec(fb.max.x - Lf * 0.07)[0] - sec(fb.max.x - Lf * 0.07)[1] - 0.1], top: mid[0] + mid[1] + 0.15, bot: mid[0] - mid[1] - 0.15, bx: fb.min.x + Lf * 0.45,
    axis: mid[0], ...windows(m.userData, fb, sec, Lf),
  }
  const [L, S, , layout] = dims(type, cat)
  return toGeometry(build(L, S, 0, layout, sec, wing))
}

const cache = new Map()
/** createPlaneLights(isNight) -> { attach(p, liveryModel?), tick(seconds, viewHeightPx) }; p = { m: model group, a: report } */
export function createPlaneLights(isNight) {
  return {
    attach(p, livery) {
      p.lights?.removeFromParent()
      const a = p.a, key = livery ? `${livery.userData.scheme}|${a.type}|${p.mo ? p.gear : !!a.ground}` : `${a.type}|${a.cat}`
      if (!cache.has(key)) cache.set(key, livery ? liveryGeometry(livery, a.type, a.cat) : proceduralGeometry(a.type, a.cat))
      const pts = new THREE.Points(cache.get(key), mat), seed = Math.random()
      pts.userData.nightOnly = true; pts.visible = isNight(); pts.renderOrder = 5
      pts.onBeforeRender = () => { // this plane's state -> shared uniforms
        const q = p.d ?? p.a, gs = q.gs || 0, air = !q.ground, moving = !air && gs > 3, run = !air && gs >= 35, low = air && q.alt_ft < 3000
        mat.uniforms.uS.value.set(air || moving ? 1 : 0, air || run ? 1 : 0, low || run ? 1 : 0, low || (!air && gs > 5) ? 1 : 0)
        mat.uniforms.uW.value.set(air || moving ? 1 : q.remembered ? 0.45 : 0.7, seed); mat.uniformsNeedUpdate = true
      }
      p.lights = pts; p.m.add(pts)
    },
    tick(t, viewH) { mat.uniforms.uTime.value = t; mat.uniforms.uViewH.value = viewH; mat.uniforms.uPR.value = viewH / innerHeight },
  }
}

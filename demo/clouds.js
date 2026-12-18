// Cumulus clouds: each cloud is a cluster of camera-facing "puffs" (one instanced quad each).
// The fragment shader treats every puff as a lit sphere with a noise-eroded edge, cuts a flat
// cloud base, shades the underside, and fades puffs the camera gets close to.
//
// Three kinds of cloud:
//   bank  - a dense, low, still bank placed at given points (main.js lays it just outside the last
//           rendered buildings, so the map data never visibly stops)
//   ring  - a low bank around the model that hides where the map data stops (turns slowly)
//   sky   - higher scattered cumulus that drift with the wind (wrapping round an area) and
//           cast soft shadows on the ground (see shadowsFor()).
import * as THREE from 'three'

function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export const MAX_SHADOWS = 24

const vertexShader = /* glsl */ `
  attribute vec3 aCenter; attribute vec3 aLocal; attribute float aSize; attribute float aSeed; attribute float aBase; attribute float aDrift;
  uniform float uAngle; uniform vec2 uWind; uniform vec4 uBox; uniform vec3 uCam;
  varying vec2 vP; varying vec3 vWorld; varying float vSeed; varying float vBase; varying float vSize; varying float vFade;
  vec3 placed() {
    if (aDrift > 1.5) return aCenter + aLocal; // bank: stays put
    if (aDrift > 0.5) {
      vec2 c = mod(aCenter.xz + uWind - uBox.xy, uBox.zw) + uBox.xy;
      return vec3(c.x, aCenter.y, c.y) + aLocal;
    }
    vec3 o = aCenter + aLocal; float c = cos(uAngle), s = sin(uAngle);
    return vec3(c * o.x - s * o.z, o.y, s * o.x + c * o.z);
  }
  void main() {
    vec3 o = placed();
    vec2 q = position.xy * aSize * 2.0;
    vec4 mv = viewMatrix * vec4(o, 1.0); mv.xy += q;
    vP = position.xy * 2.0;
    vWorld = o + transpose(mat3(viewMatrix)) * vec3(q, 0.0);
    vFade = smoothstep(aSize * 0.9, aSize * 2.2, distance(o, uCam));
    vSeed = aSeed; vBase = aBase; vSize = aSize;
    gl_Position = projectionMatrix * mv;
  }`

const fragmentShader = /* glsl */ `
  uniform vec3 uSun, uLit, uShade, uUp, uFogCol, uCam; uniform float uFogDen, uAlpha, uTime, uBands, uOutline;
  varying vec2 vP; varying vec3 vWorld; varying float vSeed; varying float vBase; varying float vSize; varying float vFade;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  void main() {
    vec2 p = vP;
    float n = fbm(p * 2.4 + vSeed + vec2(uTime * 0.025, uTime * 0.01));
    float r = length(p) + (n - 0.5) * 0.42;
    float a = 1.0 - smoothstep(0.74, 0.86, r);                               // crisp but soft-edged silhouette
    a *= smoothstep(vBase - 2.0, vBase + vSize * 0.3, vWorld.y);          // flat cumulus base
    if (uOutline > 0.5) a = (1.0 - smoothstep(0.0, 0.05, abs(r - 0.78))) * step(vBase + vSize * 0.05, vWorld.y);
    a *= uAlpha * vFade;
    if (a < 0.01) discard;
    vec3 nv = normalize(vec3(p, sqrt(max(0.0, 1.0 - dot(p, p)))) + (n - 0.5) * 0.8);
    vec3 nw = normalize(transpose(mat3(viewMatrix)) * nv);
    float l = clamp(dot(nw, normalize(uSun)) * 0.6 + 0.45, 0.0, 1.0);
    l *= mix(0.55, 1.0, smoothstep(vBase, vBase + vSize * 1.8, vWorld.y));  // darker underside
    l *= mix(0.78, 1.0, smoothstep(0.0, 0.55, nv.z));                       // each puff's rim shades, so overlapping puffs stay distinct
    if (uBands > 0.5) l = floor(l * uBands + 0.5) / uBands;
    vec3 col = mix(uShade, uLit, l);
    col += uUp * (1.0 - smoothstep(vBase, vBase + vSize * 1.2, vWorld.y)); // glow from below (city lights at night)
    float d = length(vWorld - uCam) * uFogDen;
    col = mix(col, uFogCol, 1.0 - exp(-d * d));
    gl_FragColor = vec4(col, a);
  }`

// One cumulus: puffs in a dome, biggest in the middle, a flat base at `base`.
function cumulus(r, cx, cz, base, w, flat, lean = false) {
  // flat = the low bank around the model: wide and low, so the mountains still show over it
  // lean = fewer, bigger puffs (the dense bank has hundreds of clouds; overlap fills the gaps)
  const k = flat ? 0.6 : 1, puffs = [], n = lean ? 5 + Math.floor((w / 1100) * 4) : 8 + Math.floor((w / 1100) * 9), H = w * (flat ? 0.1 : 0.4) * (0.7 + r() * 0.6)
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()), dome = 1 - d * d
    const s = w * k * (0.17 + 0.17 * dome + 0.08 * r()) * (lean ? 1.2 : 1)
    puffs.push({ local: [Math.cos(a) * d * w * 0.5, base + s * 0.35 + dome * H * (0.35 + 0.65 * r()), Math.sin(a) * d * w * 0.3], size: s, seed: r() * 100 })
  }
  return { center: [cx, 0, cz], base, w, top: base + H + w * k * 0.3, puffs }
}

export function createClouds({ bank, ring, sky, heightAt, seed = 1 }) {
  const r = mulberry(seed), clouds = []
  // bank: [{ x, z, w }] -> low flat cumulus with a little jitter in base height, fixed in place
  if (bank) for (const { x, z, w } of bank.points)
    clouds.push({ ...cumulus(r, x, z, heightAt(x, z) + bank.base + r() * bank.baseJitter, w, true, true), drift: 2 })
  if (ring) for (let i = 0; i < ring.n; i++) {
    const a = r() * Math.PI * 2, rad = ring.rIn + (ring.rOut - ring.rIn) * Math.pow(r(), 0.8)
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad, w = ring.wMin + (ring.wMax - ring.wMin) * r()
    clouds.push({ ...cumulus(r, x, z, heightAt(x, z) + ring.base + r() * ring.baseJitter, w, true), drift: 0 })
  }
  if (sky) for (let i = 0; i < sky.n; i++) {
    const x = sky.box[0] + r() * sky.box[2], z = sky.box[1] + r() * sky.box[3], w = sky.wMin + (sky.wMax - sky.wMin) * r()
    clouds.push({ ...cumulus(r, x, z, sky.base + r() * sky.baseJitter, w, false), drift: 1 })
  }
  const puffs = clouds.flatMap((c, ci) => c.puffs.map((p) => ({ ...p, ci })))
  const N = puffs.length

  const geo = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(1, 1)
  geo.index = quad.index; geo.setAttribute('position', quad.attributes.position)
  const attr = (k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k); a.setUsage(THREE.DynamicDrawUsage); return a }
  const A = { aCenter: attr(3), aLocal: attr(3), aSize: attr(1), aSeed: attr(1), aBase: attr(1), aDrift: attr(1) }
  for (const [k, a] of Object.entries(A)) geo.setAttribute(k, a)
  geo.instanceCount = N

  const mat = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false,
    uniforms: {
      uAngle: { value: 0 }, uWind: { value: new THREE.Vector2() }, uBox: { value: new THREE.Vector4(...(sky?.box || [0, 0, 1, 1])) },
      uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uLit: { value: new THREE.Color() },
      uShade: { value: new THREE.Color() }, uUp: { value: new THREE.Color(0, 0, 0) }, uFogCol: { value: new THREE.Color() },
      uFogDen: { value: 0 }, uAlpha: { value: 1 }, uTime: { value: 0 }, uBands: { value: 0 }, uOutline: { value: 0 },
    },
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false

  // CPU mirror of the shader's placement, for back-to-front sorting and for shadows
  const u = mat.uniforms
  const wrap = (v, lo, span) => ((((v - lo) % span) + span) % span) + lo
  function centerOf(c, out) {
    if (c.drift === 2) { out[0] = c.center[0]; out[1] = c.center[2] }
    else if (c.drift) { out[0] = wrap(c.center[0] + u.uWind.value.x, u.uBox.value.x, u.uBox.value.z); out[1] = wrap(c.center[2] + u.uWind.value.y, u.uBox.value.y, u.uBox.value.w) }
    else { const cs = Math.cos(u.uAngle.value), sn = Math.sin(u.uAngle.value); out[0] = cs * c.center[0] - sn * c.center[2]; out[1] = sn * c.center[0] + cs * c.center[2] }
    return out
  }
  const order = puffs.map((_, i) => i), dist = new Float32Array(N), tmp = [0, 0]
  function sort(cam) {
    for (let i = 0; i < N; i++) {
      const p = puffs[i], c = clouds[p.ci], [cx, cz] = centerOf(c, tmp)
      dist[i] = (cx + p.local[0] - cam.x) ** 2 + (p.local[1] - cam.y) ** 2 + (cz + p.local[2] - cam.z) ** 2
    }
    order.sort((a, b) => dist[b] - dist[a])
    order.forEach((pi, k) => {
      const p = puffs[pi], c = clouds[p.ci]
      A.aCenter.setXYZ(k, c.center[0], 0, c.center[2]); A.aLocal.setXYZ(k, ...p.local)
      A.aSize.setX(k, p.size); A.aSeed.setX(k, p.seed); A.aBase.setX(k, c.base); A.aDrift.setX(k, c.drift)
    })
    for (const a of Object.values(A)) a.needsUpdate = true
  }

  let frame = 0
  return {
    mesh,
    setStyle(s, sun) {
      const c = s.cloud
      u.uLit.value.set(c.lit); u.uShade.value.set(c.shade); u.uUp.value.set(c.up || '#000000')
      u.uAlpha.value = c.alpha; u.uBands.value = c.bands || 0; u.uOutline.value = c.outline || 0
      u.uFogCol.value.set(s.fog); u.uSun.value.set(...sun).normalize()
    },
    update(cam, t, fogDen, wind) {
      u.uTime.value = t; u.uAngle.value = t * 0.0015; u.uWind.value.set(wind[0] * t, wind[1] * t)
      u.uCam.value.copy(cam); u.uFogDen.value = fogDen
      if (frame++ % 6 === 0) sort(cam)
    },
    // soft ground shadows of the sky clouds: [x, z, radius, strength], cast along the sun direction
    shadowsFor(sun, strength, out) {
      let k = 0
      const sy = Math.max(0.25, sun[1]), len = Math.hypot(...sun)
      for (const c of clouds) {
        if (c.drift !== 1 || k >= MAX_SHADOWS) continue
        const [x, z] = centerOf(c, tmp), h = (c.base + c.top) / 2 - heightAt(x, z)
        out[k++].set(x - (sun[0] / len) * h / (sy / len), z - (sun[2] / len) * h / (sy / len), c.w * 0.55, strength)
      }
      for (; k < MAX_SHADOWS; k++) out[k].set(0, 0, 1, 0)
    },
  }
}

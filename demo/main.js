import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildAircraft, dims } from './aircraft.js'
import { createClouds, MAX_SHADOWS } from './clouds.js'
import { createLiveries } from './liveries.js'
import { createPlaneLights } from './planelights.js'
import { createTraffic } from './traffic.js'
import { createGround } from './ground.js'
import { buildOverpasses } from './overpass.js'
import { tidyRoads } from './roadnet.js'
import { paintRoads, computeRoadHeights } from './roads.js'
import { drawBuilding, drawLot, drawAisles, createLots, CONC, ROOF } from './buildings.js'
import { clearance, cutOpenings, walkwayBase } from './passages.js'
import { createRamp } from './ramp.js'
import { createMotion, crosses, DELAY } from './motion.js'
import { prepareRail, drawRail, createTrains } from './airtrain.js'
import { LAMP } from './strips.js'
import { createNightLights, lightRoads, lightAprons, lightTaxiways } from './nightlights.js'
import { paintRunway, paintTaxiways, paintTaxiOverpasses, mergeRunways } from './markings.js'
import { createMiniMap, distanceKm } from './minimap.js'
import { LANDMARKS, activeLandmarks, placedShaded, SIGNS } from './landmarks/index.js'
import { inferJetBridges, terminalRingsOf } from './jetbridges.js'
import { onFinal } from './landing.js'

THREE.ColorManagement.enabled = false // author colours = screen colours (it's a style demo)
const $ = (s) => document.querySelector(s)
if (new URLSearchParams(location.search).has('debug')) { // headless runs: surface errors in the title
  const note = (m) => (document.title = 'ERR ' + m + ' | ' + document.title)
  addEventListener('error', (e) => note(e.message)); addEventListener('unhandledrejection', (e) => note(String(e.reason)))
  const warn = console.warn; console.warn = (...a) => { note(a.map(String).join(' ')); warn(...a) }
}
const params = new URLSearchParams(location.search)

// ---------------------------------------------------------------- styles
// Palette slots (12 = metal/plant: jet bridges, tower shaft, rooftop units; 13 = terminal roof; 14 = hangar cladding): 0 ground, 1 wall, 2 roof, 3 runway, 4 taxiway, 5 apron, 6 terminal, 7 yellow paint, 8 terrain (by elevation), 9 glass tower, 10 white paint, 11 water
// campus (slots 22-29, buildings.js): concrete, roof membrane, pale cladding, grey cladding, dark opening, garage interior, blue, red
// cloud: lit/shade colours, up = glow on the undersides, bands = toon steps, outline = line-art; shadow = cloud-shadow strength on the ground; post.pixel: one rendered texel = N CSS pixels (1 = full resolution)
const STYLES = {
  sunrise: {
    label: 'Tilt-shift sunrise', fov: 24, sky: '#f4c49c', skyTop: '#9eaed6', fog: '#f4c7a6', fogMul: 0.9, flat: 1,
    // trail: the selected plane's track line, and the faint short trails behind every airborne plane
    trail: { sel: '#e8552b', amb: '#fff6ec', ambA: 0.4 },
    // land cover (slots 15-21): grass, scrub, park, trees, marsh, sand/bare, built-up land
    campus: ['#d6d0c9', '#e2dfdc', '#e8e4dd', '#a8abb4', '#3b3a45', '#5b555e', '#6485b4', '#b25c53'],
    land: ['#c3c595', '#adb084', '#b9c38f', '#949d76', '#b6b598', '#dccbb2', '#d4c9be'],
    pal: ['#d4cba4', '#efe2d3', '#cfc2b6', '#4a4753', '#656270', '#908d9d', '#fbf0e2', '#f2c14e', '#000', '#9fb0d2', '#fff8ef', '#b4c0e2', '#dcd6de', '#f3f5fa', '#aab8d0'],
    ter: ['#d9b98c', '#b8a37a', '#7d8a6a', '#8a7f7a', '#fff3ea'],
    sun: [0.85, 0.3, 0.3], sunCol: ['#ffc98f', 0.7], amb: ['#d6c9e2', 0.95], glow: '#ffd9a8',
    cloud: { lit: '#fff0e0', shade: '#b993a6', alpha: 1, bands: 3 }, shadow: 0.14, cast: { color: '#4b3b6e', opacity: 0.3 },
    post: { pixel: 1, posterize: 0, dither: 0, tilt: 1, sat: 1.15, vignette: 0.26 },
  },
  pixel: {
    label: 'Tiny pixel', fov: 22, sky: '#a9cbd6', fog: '#c6dbe1', fogMul: 1.2,
    trail: { sel: '#e5533d', amb: '#ffffff', ambA: 0.5 },
    campus: ['#d6d6d2', '#e6e8ea', '#eceae4', '#a7b0ba', '#3a404a', '#545a62', '#5b86b8', '#b9554c'],
    land: ['#a9c08a', '#98ad7e', '#a3c288', '#7f9a6c', '#a6b59a', '#e6dcc2', '#cfcac0'],
    pal: ['#c4c6a6', '#efe7da', '#d9d2c4', '#3d444d', '#566069', '#7b858f', '#f0ebdf', '#e8c547', '#000', '#a8c3d4', '#f4f4f0', '#9cc7d6', '#d3d7db', '#f1f3f5', '#a7b4c3'], cloud: { lit: '#ffffff', shade: '#aebfd2', alpha: 1 }, shadow: 0.14,
    ter: ['#c9c59a', '#a9b483', '#6f8f6a', '#9a958d', '#f5f7f8'],
    sun: [0.55, 0.7, 0.45], sunCol: ['#fff3dc', 0.6], amb: ['#dfeaf0', 0.75],
    post: { pixel: 1.5, posterize: 40, dither: 0, tilt: 0, sat: 1.05, vignette: 0.1 },
  },
  diorama: {
    label: 'Tilt-shift diorama', fov: 24, sky: '#bfe3f0', fog: '#d4ecf3', fogMul: 0.9,
    trail: { sel: '#ee5a36', amb: '#ffffff', ambA: 0.5 },
    campus: ['#d6d6d2', '#e6e8ea', '#eceae4', '#a7b0ba', '#3a404a', '#545a62', '#5b86b8', '#b9554c'],
    land: ['#9dbf7e', '#8aab6e', '#94bd78', '#6a975e', '#9db58e', '#efe3c4', '#d6d2c8'],
    pal: ['#b3c58f', '#f6efe4', '#e7d9c4', '#39424d', '#525d69', '#78838f', '#f6f1e8', '#f0c534', '#000', '#7fb2d6', '#ffffff', '#79c2de', '#e1e4e8', '#ffffff', '#9db0c7'], cloud: { lit: '#ffffff', shade: '#b4c8de', alpha: 1 }, shadow: 0.16,
    ter: ['#b7c98a', '#94b56f', '#4f8a57', '#9b9389', '#ffffff'],
    sun: [0.6, 0.65, 0.5], sunCol: ['#fff6e5', 0.7], amb: ['#d8e9f2', 0.7],
    post: { pixel: 1, posterize: 0, dither: 0, tilt: 1, sat: 1.35, vignette: 0.35 },
  },
  lowpoly: {
    label: 'Low-poly sunrise', fov: 35, sky: '#f4c49c', fog: '#f2c6a4', fogMul: 1, flat: 1,
    trail: { sel: '#e8552b', amb: '#fff6ec', ambA: 0.4 },
    campus: ['#cfc2b8', '#ddd3cd', '#e6d9cd', '#a39da6', '#3a3641', '#544c54', '#6f7fa8', '#b0604f'],
    land: ['#b8b47c', '#a4a273', '#b0b67e', '#8e936a', '#aaa889', '#e8cfa6', '#d2b9a6'],
    pal: ['#cdb48a', '#f1d9c1', '#d99f84', '#44404b', '#5c5764', '#827c8a', '#f8e9d7', '#f2c14e', '#000', '#8fa3c7', '#fff6ec', '#c9a3a8', '#cdbfc4', '#efebe8', '#98a5b7'], cloud: { lit: '#fff0e0', shade: '#b993a6', alpha: 1, bands: 3 }, shadow: 0.14,
    ter: ['#d9b98c', '#b8a37a', '#7d8a6a', '#8a7f7a', '#fff3ea'],
    sun: [0.85, 0.3, 0.3], sunCol: ['#ffc98f', 0.85], amb: ['#a99ac0', 0.7],
    post: { pixel: 1, posterize: 0, dither: 0, tilt: 0, sat: 1.1, vignette: 0.2 },
  },
  night: {
    label: 'Night lights', fov: 24, sky: '#101a33', fog: '#101a33', fogMul: 1, night: 1,
    trail: { sel: '#ffd27a', amb: '#8fa6d8', ambA: 0.45 },
    campus: ['#2f3850', '#323d5a', '#3a4665', '#2b3450', '#0b1020', '#3a3226', '#2c4478', '#5a2c34'],
    land: ['#131f27', '#121c25', '#14212a', '#0f1a22', '#121c2a', '#1d2436', '#1b2233'],
    pal: ['#141c2c', '#2c3757', '#1f2943', '#20263a', '#272f45', '#333d55', '#49567c', '#8a6f2c', '#000', '#22324f', '#7d869a', '#070d1a', '#323b54', '#566390', '#3f4c74'], cloud: { lit: '#4b5679', shade: '#161d33', up: '#4a3424', alpha: 0.9 }, shadow: 0,
    ter: ['#1a2238', '#1b2236', '#151c2e', '#232a3b', '#6a7894'],
    sun: [0.3, 0.6, -0.4], sunCol: ['#6f86b8', 0.35], amb: ['#2a3a66', 0.6],
    post: { pixel: 1, posterize: 0, dither: 0, tilt: 0.7, sat: 1.12, vignette: 0.4 },
  },
  blueprint: {
    label: 'Blueprint', fov: 30, sky: '#0f3a6b', fog: '#0f3a6b', fogMul: 0.6, blue: 1, line: '#cfe8ff',
    trail: { sel: '#ffffff', amb: '#cfe8ff', ambA: 0.45 },
    campus: ['#1b5596', '#1d5a9e', '#174a85', '#1b5596', '#0a2e5a', '#0a2e5a', '#2a6cb4', '#2a6cb4'],
    land: ['#103d70', '#103d70', '#11406f', '#0f3b6c', '#0f3a6b', '#12447a', '#123f72'],
    pal: ['#0f3a6b', '#174a85', '#2a6cb4', '#0a2e5a', '#0c3563', '#103d70', '#4d95dc', '#cfe8ff', '#000', '#1b5596', '#cfe8ff', '#0b2f58', '#1b5596', '#1d5a9e', '#174a85'], cloud: { lit: '#cfe8ff', shade: '#cfe8ff', alpha: 0.55, outline: 1 }, shadow: 0,
    ter: ['#0f3a6b', '#103d70', '#124275', '#14467a', '#174b80'],
    sun: [-0.4, 0.8, 0.4], sunCol: ['#ffffff', 0.15], amb: ['#ffffff', 0.9],
    post: { pixel: 1, posterize: 0, dither: 0, tilt: 0, sat: 1, vignette: 0.25 },
  },
}

// ---------------------------------------------------------------- renderer + world shader
const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches // phones and tablets: cheaper rendering, touch hints
const canvas = $('#c')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: params.has('probe') })
renderer.outputColorSpace = THREE.LinearSRGBColorSpace
const scene = new THREE.Scene()
scene.fog = new THREE.FogExp2('#fff', 0)
const camera = new THREE.PerspectiveCamera(30, 1, 5, 600000)
const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true
controls.dampingFactor = 0.15 // the default 0.05 keeps gliding ~1 s after the pointer stops, which reads as lag
controls.maxPolarAngle = Math.PI * 0.49
const MAX_DIST = 7000, PAN_MARGIN = 700, MAX_REACH = 3600 // furthest zoom (m from the target, at a 30° lens), how far inside the data edge pans stop
controls.maxDistance = MAX_DIST
controls.minDistance = 40
controls.zoomToCursor = true          // scroll zooms toward the pointer, not the middle of the screen
controls.screenSpacePanning = false   // panning slides along the ground instead of up into the sky
controls.zoomSpeed = 1.4
controls.listenToKeyEvents(window)    // arrow keys pan
controls.keyPanSpeed = 25
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN } // one finger orbits, two fingers pan + pinch-zoom
if (params.has('debug')) { window.__cam = camera; window.__controls = controls }
const sunLight = new THREE.DirectionalLight('#fff', 1)
const hemi = new THREE.HemisphereLight('#fff', '#888', 1)
scene.add(sunLight, hemi)

const worldMat = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: {
    uPal: { value: Array.from({ length: 30 }, () => new THREE.Color()) },
    uUrban: { value: null }, uUrbanBox: { value: new THREE.Vector4(0, 0, 1, 1) },     // building density -> built-up ground
    uBank: { value: new THREE.Vector4(-1e6, -1e6, 1e6, 1e6) }, uBankR: { value: 1e6 }, // where the map data stops
    uFloor: { value: new THREE.Color() }, uFloorOn: { value: 0 },                       // beyond it: the top of the cloud bank
    uGlow: { value: null }, uGlowHalf: { value: 1 },                                    // the lamps' light on the ground (nightlights.js)
    uShadows: { value: Array.from({ length: MAX_SHADOWS }, () => new THREE.Vector4()) },
    uWater: { value: null }, uWaterOn: { value: 0 }, uWaterBox: { value: new THREE.Vector4() },
    uTer: { value: Array.from({ length: 5 }, () => new THREE.Color()) },
    uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() },
    uFogCol: { value: new THREE.Color() }, uFogDen: { value: 0 }, uNight: { value: 0 }, uFlat: { value: 0 },
    uBlue: { value: 0 }, uLine: { value: new THREE.Color() }, uOriginElev: { value: 1609 }, uCam: { value: new THREE.Vector3() },
  },
  vertexShader: /* glsl */ `
    attribute float kind; attribute float shade; attribute float pw;
    varying vec3 vW; varying vec3 vN; varying float vKind; varying float vShade; varying float vPw;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vW = w.xyz; vN = normal; vKind = kind; vShade = shade; vPw = pw;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uGlow; uniform float uGlowHalf; uniform sampler2D uUrban; uniform vec4 uUrbanBox; uniform vec4 uBank; uniform float uBankR; uniform vec3 uFloor; uniform float uFloorOn;
    uniform vec4 uShadows[${MAX_SHADOWS}]; uniform vec3 uPal[30]; uniform sampler2D uWater; uniform float uWaterOn; uniform vec4 uWaterBox; uniform vec3 uTer[5]; uniform vec3 uSun, uSunCol, uAmb, uFogCol, uLine, uCam;
    uniform float uFogDen, uNight, uFlat, uBlue, uOriginElev;
    varying vec3 vW; varying vec3 vN; varying float vKind; varying float vShade; varying float vPw;
    vec3 gF; // fwidth(vW), taken once at the top of main: derivatives inside non-uniform branches are undefined
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    // noise at 'scale' metres that fades to its average (0.5) once a cell is under a few pixels, so it never shimmers
    float patches(vec2 p, float scale) {
      float aa = 1.0 - smoothstep(0.25, 0.8, length(gF.xz) / scale);
      return mix(0.5, vnoise(p / scale), aa);
    }
    // Pixel-art turf: hashed ts-metre texels over a coarser layer of 4x-wide blocks (value noise sampled per block),
    // summed and posterized into 4 tones. Each layer fades to its average once its cells are under ~2 px, so it never shimmers.
    float turf(vec2 p, float ts) {
      float fw = max(gF.x, gF.z), tm = ts * 4.0;
      float aaF = 1.0 - smoothstep(0.3, 0.6, fw / ts), aaM = 1.0 - smoothstep(0.3, 0.6, fw / tm);
      float fine = mix(0.5, hash(floor(p / ts)), aaF);
      float mid = mix(0.5, vnoise((floor(p / tm) + 0.5) * tm / 40.0), aaM);
      float v = 0.5 + (mid - 0.5) * 1.4 + (fine - 0.5) * 0.9;
      return mix(v, floor(clamp(v, 0.0, 0.999) * 4.0) / 3.0, max(aaF, aaM));
    }
    // signed distance to the edge of the map data (a box clipped by a circle); > 0 outside
    float bankSd(vec2 p) {
      vec2 d = max(uBank.xy - p, p - uBank.zw);
      return max(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0), length(p) - uBankR);
    }
    // Window grid on a wall: x along the wall, y up. Per kind: floor height, bay width, and the glass's share of
    // each (terminals: a curtain-wall band with thin mullions; buildings: punched windows; towers: all glass).
    // Returns (glass mask, average glass share, how much detail survives at this distance).
    vec3 windows(int k, float x, float y, float dx, out vec2 cell) { // dx: fwidth(x)
      vec4 g = k == 6 ? vec4(5.0, 2.4, 0.7, 0.92) : k == 9 ? vec4(3.6, 1.6, 0.86, 0.94) : vec4(3.4, 3.0, 0.45, 0.6);
      vec2 f = vec2(x / g.y, y / g.x); cell = floor(f);
      vec2 q = fract(f), lo = (1.0 - g.wz) * 0.5;
      lo.y = k == 6 ? 0.18 : lo.y;
      float m = step(lo.x, q.x) * step(q.x, 1.0 - lo.x) * step(lo.y, q.y) * step(q.y, lo.y + g.z);
      float aa = 1.0 - smoothstep(0.25, 0.7, max(dx / g.y, gF.y / g.x));
      return vec3(m, g.z * g.w, aa);
    }
    void main() {
      gF = fwidth(vW);
      vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
      if (uFlat < 0.5 && length(vN) > 0.5) n = normalize(vN);
      if (dot(n, uCam - vW) < 0.0) n = -n;
      int k = int(vKind + 0.5);
      vec3 base; float e = vW.y + uOriginElev;
      if (k == 8) {
        base = e < 1750.0 ? uTer[0]
             : e < 2300.0 ? mix(uTer[0], uTer[1], (e - 1750.0) / 550.0)
             : e < 3200.0 ? mix(uTer[1], uTer[2], (e - 2300.0) / 900.0)
             : e < 3550.0 ? mix(uTer[2], uTer[3], (e - 3200.0) / 350.0)
             : mix(uTer[3], uTer[4], clamp((e - 3550.0) / 120.0, 0.0, 1.0) * smoothstep(0.55, 0.8, n.y));
      } else base = uPal[k];
      if (k == 0) { // plain ground: built-up (streets, yards, roofs) where the buildings are dense
        vec2 uv = (vW.xz - uUrbanBox.xy) / (uUrbanBox.zw - uUrbanBox.xy);
        if (all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) base = mix(base, uPal[21], texture2D(uUrban, uv).r);
      }
      if ((k == 0 || (k >= 15 && k <= 19)) && uBlue < 0.5) { // vegetation: pixel-art turf, square world-aligned cells in a few sharp tones
        float amp = (k == 18 ? 0.3 : k == 16 ? 0.24 : k == 17 ? 0.1 : k == 0 ? 0.08 : 0.13) * (1.0 - uNight * 0.7);
        float tn = turf(vW.xz + float(k) * 37.0, k == 18 ? 4.0 : k == 0 ? 3.0 : 2.5);
        base *= 1.0 + amp * (tn - 0.5) * 2.4;
        base *= 1.0 + amp * 0.6 * (patches(vW.xz + 11.0, 90.0) - 0.5);                                                  // slow large-scale drift so it is never uniform
        if (k == 15) base = mix(base, base * 1.1 + 0.025, smoothstep(0.64, 0.7, patches(vW.xz + 77.0, 40.0)) * (1.0 - uNight)); // paler worn spots
      }
      if (k == 0 && uWaterOn > 0.5) {
        float m = texture2D(uWater, (vW.xz - uWaterBox.xy) / (uWaterBox.zw - uWaterBox.xy)).r;
        base = mix(base, uPal[11], smoothstep(0.35, 0.65, m));
      }
      if (k == 2 && uBlue < 0.5) { float t = hash(vec2(vShade * 57.0, 3.0)); base *= t < 0.4 ? vec3(1.0) : t < 0.7 ? vec3(0.86, 0.87, 0.91) : t < 0.88 ? vec3(0.78, 0.74, 0.72) : vec3(0.93, 0.8, 0.74); } // roofs around the airport: a few felt and tile tones
      base *= 0.9 + 0.2 * vShade;
      float diff = max(dot(n, normalize(uSun)), 0.0);
      vec3 col = base * (uAmb * (0.7 + 0.3 * n.y) + uSunCol * diff);
      if ((k == 13 || k == 14) && uBlue < 0.5) { // metal: seams across roofs, ribs up hangar walls
        float u = n.y > 0.7 ? vW.x / (k == 13 ? 4.0 : 2.0) : dot(vW.xz, normalize(vec2(-n.z, n.x))) / 0.9;
        float fu = (n.y > 0.7 ? gF.x / (k == 13 ? 4.0 : 2.0) : dot(abs(normalize(vec2(-n.z, n.x))), gF.xz) / 0.9);
        float line = smoothstep(0.42, 0.5, abs(fract(u) - 0.5)) * (1.0 - smoothstep(0.15, 0.5, fu));
        col *= 1.0 - 0.09 * line;
        if (k == 13 && n.y > 0.7) col = mix(col, col * 1.06 + 0.03, 0.5);              // a touch of sheen
      }
      if ((k == 23 || k == 24 || k == 25) && uBlue < 0.5) { // the campus: membrane sheets on roofs, ribs in cladding
        if (n.y > 0.7) {
          vec2 g = abs(fract(vW.xz / vec2(3.0, 9.0)) - 0.5), f = gF.xz / vec2(3.0, 9.0);
          col *= 1.0 - 0.055 * max(smoothstep(0.46, 0.5, g.x) * (1.0 - smoothstep(0.1, 0.4, f.x)), smoothstep(0.48, 0.5, g.y) * (1.0 - smoothstep(0.1, 0.4, f.y)));
          col *= 0.97 + 0.06 * patches(vW.xz, 11.0);
        } else {
          vec2 t2 = normalize(vec2(-n.z, n.x)); float fu = dot(abs(t2), gF.xz) / 1.2;
          col *= 1.0 - 0.1 * smoothstep(0.3, 0.5, abs(fract(dot(vW.xz, t2) / 1.2) - 0.5)) * (1.0 - smoothstep(0.15, 0.5, fu));
        }
      }
      if (k == 5 && vW.y > 4.0) col += uNight * vec3(0.12, 0.1, 0.07); // the top deck of a garage, under its lamps
      if (k == 27) col += uNight * vec3(0.95, 0.72, 0.42) * 0.5; // garage decks and open hangar bays are lit
      if ((k == 1 || k == 9 || k == 6) && abs(n.y) < 0.3 && uBlue < 0.5) {
        vec2 t2 = normalize(vec2(-n.z, n.x)), cell;
        vec3 w = windows(k, dot(vW.xz, t2), vW.y, dot(abs(t2), gF.xz), cell);
        float glass = mix(w.y, w.x, w.z);                                     // detail -> its average far away
        vec3 sky = mix(uPal[9], uFogCol, 0.35) * (uAmb * 0.9 + uSunCol * diff * 0.35);
        col = mix(col, sky, glass * (k == 9 ? 0.35 : 0.75) * (1.0 - uNight * 0.6));
        float lit = step(k == 6 ? 0.1 : 0.58, hash(cell + vShade * 91.0));
        col += uNight * glass * lit * vec3(1.0, 0.78, 0.45) * (0.7 + 0.3 * hash(cell.yx));
      }
      if (uBlue > 0.5 && k == 8) {
        float c = fract(e / 100.0); float lw = gF.y / 100.0 * 1.2;
        float line = 1.0 - smoothstep(0.0, lw, min(c, 1.0 - c));
        col = mix(col, uLine, line * (mod(floor(e / 100.0 + 0.5), 5.0) == 0.0 ? 0.8 : 0.35));
      }
      float sh = 0.0;
      for (int i = 0; i < ${MAX_SHADOWS}; i++) {
        vec4 c = uShadows[i];
        sh = max(sh, c.w * (1.0 - smoothstep(0.55, 1.0, length(vW.xz - c.xy) / c.z)));
      }
      col *= 1.0 - sh;
      if (uNight > 0.5 && k != 2 && k != 13 && abs(vW.x) < uGlowHalf && abs(vW.z) < uGlowHalf) { // lamp light: full on the ground and decks, fading up the walls
        vec2 g = texture2D(uGlow, (vW.xz + uGlowHalf) / (2.0 * uGlowHalf)).rg;
        col += (base + 0.06) * (g.r * vec3(1.7, 1.0, 0.44) * 2.2 + g.g * vec3(1.12, 1.06, 0.98) * 1.15) * exp(-max(vW.y - 9.0, 0.0) / 6.0);
      }
      if (uFlat > 0.5) { float m = max(col.r, max(col.g, col.b)); if (m > 0.86) col *= (0.86 + 0.14 * (1.0 - exp(-(m - 0.86) * 5.0))) / m; } // soft highlights: bright roofs keep their hue instead of clipping
      if (uFloorOn > 0.5) col = mix(col, uFloor, smoothstep(250.0, 1100.0, bankSd(vW.xz))); // under the cloud bank
      float d = length(vW - uCam) * uFogDen;
      col = mix(col, uFogCol, 1.0 - exp(-d * d));
      // painted markings (vPw = the paint's width in metres): fade out once a line is under ~1 pixel wide, so thin paint never shimmers
      float alpha = 1.0;
      if (vPw > 0.0) {
        vec3 dx = dFdx(vW), dy = dFdy(vW);
        float px = sqrt(abs(dx.x * dy.z - dx.z * dy.x)) + 1e-4; // ground metres per pixel
        alpha = smoothstep(0.55, 1.5, vPw / px);
      }
      gl_FragColor = vec4(col, alpha);
    }`,
})
const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  uniforms: { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3() } },
  vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 uTop, uHorizon, uGlow, uSun; varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      vec3 c = mix(uHorizon, uTop, smoothstep(0.0, 0.45, d.y));
      c += uGlow * pow(max(dot(d, normalize(uSun)), 0.0), 6.0) * 0.55;
      gl_FragColor = vec4(c, 1.0);
    }`,
}))
sky.renderOrder = -1; sky.frustumCulled = false
scene.add(sky)

// cast shadows: flattened shapes on the ground; the stencil test lets each pixel darken only once
const castMat = new THREE.MeshBasicMaterial({
  // forceSinglePass: three.js draws transparent DoubleSide materials twice (back, then front) and flags needsUpdate
  // before each pass, re-resolving the shader program for every shadow mesh every frame (~800 lookups, the main
  // cost of a frame). The shadows are flat and stencilled, so one pass draws the same thing.
  color: '#000', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: true,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
})
// Flat ground layers (ground, aprons, taxiways, runways, paint) are a few cm to 1 m apart. Depth-testing
// them against each other z-fights: the huge ground triangles lose depth precision and, at some angles,
// come out in front of the aprons -> the whole airfield flashes. So flat layers write no depth and are
// drawn bottom-up in a fixed order instead.
const flatMat = new THREE.ShaderMaterial({
  vertexShader: worldMat.vertexShader, fragmentShader: worldMat.fragmentShader, uniforms: worldMat.uniforms,
  side: THREE.DoubleSide, depthWrite: false,
  // paint fades by alpha. transparent stays false (the mesh remains in the opaque pass, drawn by renderOrder), but a custom blend applies anyway.
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor,
})
const ORDER = { terrain: -0.95, ground: -0.9, flat: -0.8 }
const lineMat = new THREE.LineBasicMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.75, fog: true })

// ---------------------------------------------------------------- route trails
// GL lines are 1 px, so these are camera-facing ribbons: one quad per segment carrying both ends and an alpha at each,
// widened in the vertex shader (px). Preallocated typed arrays, rewritten in place; nothing allocates per frame.
// They test depth but don't write it, and draw after the opaque world, so they sit cleanly over the flat ground layers.
const trailRes = new THREE.Vector2(1, 1)
class Ribbon {
  constructor(max, width) {
    this.max = max; this.n = 0
    this.pa = new Float32Array(max * 12); this.pb = new Float32Array(max * 12); this.al = new Float32Array(max * 8)
    const cn = new Float32Array(max * 8), idx = new Uint32Array(max * 6)
    for (let i = 0; i < max; i++) { cn.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8); idx.set([0, 1, 2, 1, 3, 2].map((j) => j + i * 4), i * 6) }
    const g = new THREE.BufferGeometry()
    this.attrs = [['pA', this.pa, 3], ['pB', this.pb, 3], ['al', this.al, 2]].map(([n, a, c]) => { const t = new THREE.BufferAttribute(a, c).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, t); return t })
    g.setAttribute('corner', new THREE.BufferAttribute(cn, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0)
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, // one pass: see castMat
      uniforms: { uColor: { value: new THREE.Color() }, uOp: { value: 1 }, uW: { value: width }, uRes: { value: trailRes } },
      vertexShader: `attribute vec3 pA; attribute vec3 pB; attribute vec2 corner; attribute vec2 al; uniform float uW; uniform vec2 uRes; varying float vA;
        void main() {
          vec4 a = viewMatrix * vec4(pA, 1.0), b = viewMatrix * vec4(pB, 1.0); float aa = al.x, ab = al.y;
          // the quad is widened in screen space, so its edge can reach below the line: lift each end by half the line's width in metres
          float k = uW / (projectionMatrix[1][1] * uRes.y);
          a = viewMatrix * vec4(pA + vec3(0.0, k * max(-a.z, 0.5), 0.0), 1.0); b = viewMatrix * vec4(pB + vec3(0.0, k * max(-b.z, 0.5), 0.0), 1.0);
          if (a.z > -0.5 && b.z > -0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
          if (a.z > -0.5) { float t = (-0.5 - a.z) / (b.z - a.z); a = mix(a, b, t); aa = mix(aa, ab, t); }   // clip to the near plane
          else if (b.z > -0.5) { float t = (-0.5 - b.z) / (a.z - b.z); b = mix(b, a, t); ab = mix(ab, aa, t); }
          vec4 ca = projectionMatrix * a, cb = projectionMatrix * b;
          vec2 sa = ca.xy / ca.w * uRes * 0.5, sb = cb.xy / cb.w * uRes * 0.5, d = sb - sa;
          d = length(d) > 1e-4 ? normalize(d) : vec2(1.0, 0.0);
          bool e = corner.x > 0.5; vec4 c = e ? cb : ca; vec2 s = (e ? sb : sa) + vec2(-d.y, d.x) * corner.y * uW * 0.5;
          gl_Position = vec4(s / (uRes * 0.5) * c.w, c.z, c.w); vA = e ? ab : aa;
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOp; varying float vA; void main() { gl_FragColor = vec4(uColor, uOp * vA); }`,
    })
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false
  }
  clear() { this.n = 0 }
  seg(ax, ay, az, bx, by, bz, a0, a1) {
    if (this.n >= this.max) return
    const i = this.n++, { pa, pb, al } = this
    for (let v = i * 4; v < i * 4 + 4; v++) {
      pa[v * 3] = ax; pa[v * 3 + 1] = ay; pa[v * 3 + 2] = az; pb[v * 3] = bx; pb[v * 3 + 1] = by; pb[v * 3 + 2] = bz; al[v * 2] = a0; al[v * 2 + 1] = a1
    }
  }
  done() { // upload only the used part
    for (const t of this.attrs) { t.clearUpdateRanges(); if (this.n) t.addUpdateRange(0, this.n * 4 * t.itemSize); t.needsUpdate = this.n > 0 }
    this.mesh.geometry.setDrawRange(0, this.n * 6); this.mesh.visible = this.n > 0
  }
}
// solid = the selected plane's whole track since we started tracking it; amb = short faint trails on every airborne plane
const trails = { solid: new Ribbon(2600, 3.5), amb: new Ribbon(4000, 1.6), ambT: 0, solidP: null, solidN: 0, solidH: null, solidBody: 0, solidLast: null }
scene.add(trails.solid.mesh, trails.amb.mesh)
// ambient window (s), fade-out distance past the data edge (m), track points kept per plane (~3 h at 5 s), re-use a lost plane's track if it
// comes back within LOST_KEEP s, lowest a trail may go above the ground (m), heartbeat for a plane that isn't moving (s)
const TRAIL_WIN = 75, TRAIL_FADE = 2600, HIST_CAP = 2400, LOST_KEEP = 600, TRAIL_UP = 3, HIST_BEAT = 60, HS = 5

// ---------------------------------------------------------------- post-processing (pixelation, dither, tilt-shift, grade)
const rtSmooth = new THREE.WebGLRenderTarget(1, 1, { samples: TOUCH ? 2 : 4, stencilBuffer: true })
const rtPixel = new THREE.WebGLRenderTarget(1, 1, { samples: 0, stencilBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
const post = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, res: { value: new THREE.Vector2() }, posterize: { value: 0 }, dither: { value: 0 }, tilt: { value: 0 }, sat: { value: 1 }, vignette: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    #define TAPS ${TOUCH ? 24 : 48}
    uniform sampler2D t; uniform vec2 res; uniform float posterize, dither, tilt, sat, vignette; varying vec2 vUv;
    float bayer(vec2 p) {
      int i = int(mod(p.x, 4.0)) + 4 * int(mod(p.y, 4.0));
      float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
      return m[i] / 16.0 - 0.5;
    }
    void main() {
      vec3 c = vec3(0.0);
      if (tilt > 0.0) {
        // blur grows away from a sharp middle band; a golden-angle disc of samples, so edges melt instead of ghosting
        float r = tilt * pow(smoothstep(0.12, 0.62, abs(vUv.y - 0.47)), 1.3) * 0.0135 * res.y, w = 0.0;
        if (r < 0.4) c = texture2D(t, vUv).rgb;
        else {
          for (int i = 0; i < TAPS; i++) {
            float f = sqrt((float(i) + 0.5) / float(TAPS)), a = float(i) * 2.39996;
            vec3 q = texture2D(t, vUv + vec2(cos(a), sin(a)) * f * r / res).rgb;
            float k = 1.0 + 2.0 * smoothstep(0.75, 1.0, max(q.r, max(q.g, q.b))); // bright spots bloom a little, like a real lens
            c += q * k; w += k;
          }
          c /= w;
        }
      } else c = texture2D(t, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, sat);
      if (posterize > 0.0) { c += dither * bayer(floor(vUv * res)) / posterize; c = floor(c * posterize + 0.5) / posterize; }
      vec2 q = vUv - 0.5; c *= 1.0 - vignette * dot(q, q) * 2.0;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
})
const postScene = new THREE.Scene()
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post))
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

// ---------------------------------------------------------------- geometry helpers
class Builder {
  constructor() { this.pos = []; this.kind = []; this.shade = []; this.pw = []; this.lines = []; this.pwv = 0 } // pwv: paint width (m) of what is drawn next, 0 = not paint
  tri(a, b, c, k, s) { this.pos.push(...a, ...b, ...c); this.kind.push(k, k, k); this.shade.push(s, s, s); this.pw.push(this.pwv, this.pwv, this.pwv) }
  quad(a, b, c, d, k, s) { this.tri(a, b, c, k, s); this.tri(a, c, d, k, s) }
  polygon(ring, y, k, s, holes = []) {
    const v2 = (r) => r.map(([x, z]) => new THREE.Vector2(x, z)), all = [ring, ...holes].flat()
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v2(ring), holes.map(v2)))
      this.tri([all[a][0], y, all[a][1]], [all[b][0], y, all[b][1]], [all[c][0], y, all[c][1]], k, s)
  }
  extrude(ring, y0, h, wallK, roofK, s, edges) {
    const y1 = y0 + h
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length]
      this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], wallK, s)
      if (edges) this.lines.push(ax, y1, az, bx, y1, bz, ax, y0, az, ax, y1, az)
    }
    if (roofK != null) this.polygon(ring, y1, roofK, s) // null: no cap (it would be hidden anyway)
  }
  box(a, b, w, y0, y1, wallK, roofK, s = 0.5) { // a box from point a to b, w wide, between heights y0 and y1
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = (-dz / L) * w / 2, nz = (dx / L) * w / 2
    const r = [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]
    const ring = area(r) < 0 ? r.reverse() : r
    this.extrude(ring, y0, y1 - y0, wallK, roofK, s, false)
    if (y0 > 0.5) this.polygon(ring, y0, wallK, s)
    return ring
  }
  ribbon(line, w, y, k, s = 0.5) {
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1]
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, nx = (-dz / L) * w / 2, nz = (dx / L) * w / 2
      this.quad([ax + nx, y, az + nz], [bx + nx, y, bz + nz], [bx - nx, y, bz - nz], [ax - nx, y, az - nz], k, s)
    }
  }
  static concat(list) {
    const b = new Builder()
    for (const l of list) { b.pos = b.pos.concat(l.pos); b.kind = b.kind.concat(l.kind); b.shade = b.shade.concat(l.shade); b.pw = b.pw.concat(l.pw); b.lines = b.lines.concat(l.lines) }
    return b
  }
  tiles(cell) { // the same geometry cut into square tiles, each its own mesh, so the renderer can skip the ones out of view
    const T = new Map(), P = this.pos, n = this.kind.length / 3
    for (let i = 0; i < n; i++) { const o = i * 9, k = Math.floor((P[o] + P[o + 3] + P[o + 6]) / 3 / cell) * 65536 + Math.floor((P[o + 2] + P[o + 5] + P[o + 8]) / 3 / cell); (T.get(k) || T.set(k, []).get(k)).push(i) }
    const out = []
    for (const l of T.values()) {
      const m = l.length, pos = new Float32Array(m * 9), kind = new Float32Array(m * 3), shade = new Float32Array(m * 3), pw = new Float32Array(m * 3)
      l.forEach((i, j) => { for (let k = 0; k < 9; k++) pos[j * 9 + k] = P[i * 9 + k]; for (let k = 0; k < 3; k++) { kind[j * 3 + k] = this.kind[i * 3 + k]; shade[j * 3 + k] = this.shade[i * 3 + k]; pw[j * 3 + k] = this.pw[i * 3 + k] } })
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('kind', new THREE.BufferAttribute(kind, 1)); g.setAttribute('shade', new THREE.BufferAttribute(shade, 1)); g.setAttribute('pw', new THREE.BufferAttribute(pw, 1))
      out.push(new THREE.Mesh(g, worldMat))
    }
    if (this.lines.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(this.lines, 3)); const ls = new THREE.LineSegments(lg, lineMat); ls.userData.blueprintOnly = true; out.push(ls) }
    return out
  }
  mesh(flat = false) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('kind', new THREE.Float32BufferAttribute(this.kind, 1))
    g.setAttribute('shade', new THREE.Float32BufferAttribute(this.shade, 1))
    g.setAttribute('pw', new THREE.Float32BufferAttribute(this.pw, 1))
    const grp = new THREE.Group(), m = new THREE.Mesh(g, flat ? flatMat : worldMat)
    if (flat) m.renderOrder = ORDER.flat
    grp.add(m)
    if (this.lines.length) {
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(this.lines, 3))
      const ls = new THREE.LineSegments(lg, lineMat); ls.userData.blueprintOnly = true; grp.add(ls)
    }
    return grp
  }
}
function roofGrid(cell = 60) {
  const m = new Map(), key = (i, j) => i * 1e6 + j
  return {
    mark(ring, top) { for (const [x, z] of ring) { const k = key(Math.floor(x / cell), Math.floor(z / cell)); if ((m.get(k) ?? -1e9) < top) m.set(k, top) } },
    get(x, z) {
      const i = Math.floor(x / cell), j = Math.floor(z / cell); let h = -1e9
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) h = Math.max(h, m.get(key(i + a, j + b)) ?? -1e9)
      return h
    },
  }
}
// A ring pushed outward by d (mitred corners, clamped so sharp corners don't spike). Expects a CCW ring.
function offsetRing(r, d) {
  const n = r.length, sg = area(r) > 0 ? 1 : -1
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n], c = r[(i + 1) % n]
    const e1 = norm2([p[0] - a[0], p[1] - a[1]]), e2 = norm2([c[0] - p[0], c[1] - p[1]])
    const n1 = [e1[1], -e1[0]], n2 = [e2[1], -e2[0]], m = norm2([n1[0] + n2[0], n1[1] + n2[1]])
    const k = Math.min(3, 1 / Math.max(0.3, m[0] * n1[0] + m[1] * n1[1]))
    return [p[0] + m[0] * d * k * sg, p[1] + m[1] * d * k * sg]
  })
}
const norm2 = ([x, z]) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l] }
// A terminal: glass walls, a pale metal roof, and a darker metal fascia that overhangs the walls a little.
function terminalBlock(b, r, h, s) {
  // The glass walls get no cap: it would sit 1.8 m under the fascia's top (and coplanar with the fascia's underside), and at
  // full zoom-out the depth buffer can't tell those apart -> the roofs flickered.
  b.extrude(r, 0, h - 1.2, 6, null, s, true)
  b.extrude(offsetRing(r, 0.9), h - 1.2, 1.8, 14, 13, s, true)
  b.polygon(offsetRing(r, 0.9), h - 1.2, 14, s) // the overhang's underside
}
function rooftopPlant(b, ring, top, seed, max = 12) {
  const r = mulberryR(seed), A = Math.abs(area(ring))
  if (A < 2500) return
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1])
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  const inRing = ([x, z]) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > z) !== (ring[j][1] > z) && x < ((ring[j][0] - ring[i][0]) * (z - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; return c }
  let n = Math.min(max, 1 + Math.floor(A / 4000))
  for (let tries = 0; n > 0 && tries < 60; tries++) {
    const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), w = 4 + r() * 9, d = 3 + r() * 6
    if (![[x - w, z - d], [x + w, z - d], [x + w, z + d], [x - w, z + d]].every(inRing)) continue
    b.box([x - w / 2, z], [x + w / 2, z], d, top - 0.5, top + 1.5 + r() * 3, 12, 12, r()); n-- // sunk into the roof: its floor is never coplanar with it
  }
}
function mulberryR(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const area = (r) => r.reduce((s, [x, z], i) => { const [x2, z2] = r[(i + 1) % r.length]; return s + x * z2 - x2 * z }, 0) / 2
const inside = ([x, z], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const centroid = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]
const rand = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x) }

// Every parked car in one draw call per part: a painted body and a dark cabin (traffic.js has the ones that move)
function parkedCars(spots) {
  const list = TOUCH ? spots.filter((_, i) => i % 2) : spots, g = new THREE.Group(), M = new THREE.Matrix4(), c = new THREE.Color(), PAINT = ['#eceef0', '#eceef0', '#c9ccd1', '#8c9098', '#3c4048', '#3c4048', '#2f4f86', '#a13a34', '#6d7a70', '#c9b48c']
  const mesh = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, list.length); m.frustumCulled = false; m.renderOrder = 1; g.add(m); return m }
  const body = mesh(new THREE.BoxGeometry(4.5, 0.72, 1.82).translate(0, 0.68, 0), new THREE.MeshLambertMaterial()), cab = mesh(new THREE.CylinderGeometry(1.05, 1.62, 0.62, 4, 1).rotateY(Math.PI / 4).scale(1.02, 1, 0.74).translate(-0.25, 1.33, 0), new THREE.MeshLambertMaterial({ color: '#454b58', flatShading: true }))
  list.forEach(([x, y, z, yaw], i) => { M.makeRotationY(yaw).setPosition(x, y, z); body.setMatrixAt(i, M); cab.setMatrixAt(i, M); body.setColorAt(i, c.set(PAINT[Math.floor(rand(i * 7 + 1) * PAINT.length)])) })
  const colours = body.instanceColor
  g.userData.style = (s) => { body.instanceColor = s.blue ? null : colours; body.material.color.set(s.blue ? '#6fa5e2' : '#ffffff'); cab.material.color.set(s.blue ? '#2a6cb4' : '#454b58'); body.material.emissive.set(s.blue ? '#3a75bd' : '#000000'); cab.material.emissive.set(s.blue ? '#1b4f8e' : '#000000'); cab.material.flatShading = !s.blue; cab.material.needsUpdate = body.material.needsUpdate = true }
  return g
}
// ---------------------------------------------------------------- the airport
// The parts of a taxiway polyline that are on the ground (flat asphalt is not drawn under an overpass deck or its ramps)
function groundPieces(p, overpass) {
  const dense = []
  for (let i = 0; i < p.length - 1; i++) {
    const n = Math.max(1, Math.ceil(Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) / 5))
    for (let k = 0; k < n; k++) dense.push([p[i][0] + (p[i + 1][0] - p[i][0]) * k / n, p[i][1] + (p[i + 1][1] - p[i][1]) * k / n])
  }
  dense.push(p.at(-1))
  if (!dense.some((q) => overpass.isElevated(q[0], q[1]))) return [p]
  const out = []
  let cur = []
  for (const q of dense) { if (overpass.isElevated(q[0], q[1])) { if (cur.length > 1) out.push(cur); cur = [] } else cur.push(q) }
  if (cur.length > 1) out.push(cur)
  return out
}
// What a landmark module draws with: tri(a,b,c,kind[,shade]) / quad(a,b,c,d,kind[,shade]). The optional trailing shade (0..1, default
// 0.5 = neutral; the shader scales colour by 0.9 + 0.2 * shade) is how a module gets bay / panel patterns without extra palette slots.
const landmarkBuilder = (b) => ({ tri: (p, q, r, k, s = 0.5) => b.tri(p, q, r, k, s), quad: (p, q, r, t, k, s = 0.5) => b.quad(p, q, r, t, k, s) })

function buildAirport(ap, withGround = true, extra = null, land = null, overpass = null, rail = null) {
  const b = new Builder(), grp = new THREE.Group()
  // flat layers, bottom to top
  const L = { land: new Builder(), parking: new Builder(), road: new Builder(), apron: new Builder(), taxi: new Builder(), taxiLine: new Builder(), runway: new Builder(), runwayPaint: new Builder(), stand: new Builder() }
  if (withGround) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200000, 200000).rotateX(-Math.PI / 2).translate(0, -0.5, 0), flatMat)
  ground.renderOrder = ORDER.ground
  const n = ground.geometry.attributes.position.count
  ground.geometry.setAttribute('kind', new THREE.Float32BufferAttribute(new Array(n).fill(0), 1))
  ground.geometry.setAttribute('shade', new THREE.Float32BufferAttribute(new Array(n).fill(0.5), 1))
  ground.geometry.setAttribute('pw', new THREE.Float32BufferAttribute(new Array(n).fill(0), 1))
  ground.geometry.deleteAttribute('normal')
  grp.add(ground)
  }
  const lights = createNightLights(), roofs = roofGrid(), prisms = [], CLIP = withGround ? 4200 : Infinity, taxis = [], aprons = [], roads = []
  // The hand-built terminals (landmarks/*.js: TWA Flight Center, Terminal 8, …) replace the OSM outlines they list in REPLACES (matched by
  // vertex count and centroid: the rings carry no tags). Only where the airport is drawn with its real ground.
  const lms = withGround ? activeLandmarks(params) : []
  const replaced = (r) => lms.some(([, m]) => m.REPLACES.some(([n, [cx, cz]]) => Math.abs(r.length - n) <= 1 && Math.hypot(r.reduce((t, q) => t + q[0], 0) / r.length - cx, r.reduce((t, q) => t + q[1], 0) / r.length - cz) < 3))
  const campus = [], lots = createLots(), parks = []
  const links = [], central = (r) => r.some((p) => Math.hypot(...p) < 1500) // small untagged buildings: maybe walkways over a road, so drawn once the roads are known
  ap.features.forEach((f, i) => {
    if (f.k === 'building' && Math.hypot(...f.p[0]) > CLIP) return
    const ring = f.closed ? f.p.slice(0, -1) : f.p
    if (f.closed && ring.length > 2 && replaced(ring)) return
    if (rail && f.k === 'building' && /^Terminal(s 5 6| 8)$/.test(f.n || '') && f.h === 7) return // AirTrain stations: airtrain.js
    if (rail && f.b === 'train_station') return
    if (withGround && f.k === 'building' && f.closed && (f.h === 7 || f.b === 'bridge') && f.b !== 'storage_tank' && f.b !== 'roof' && Math.abs(area(ring)) < 2600 && central(ring)) { links.push([area(ring) < 0 ? [...ring].reverse() : ring, i]); return }
    if (withGround && f.c && f.closed && ring.length > 2 && /^(building|hangar|office)$/.test(f.k)) { // the airport's own: buildings.js, once the roads are known
      const r = area(ring) < 0 ? [...ring].reverse() : ring, h = f.k === 'hangar' && f.h < 10 ? 16 : f.h; campus.push([f, r, f.h, rand(i)]); roofs.mark(r, h + 3); prisms.push([r, h]); return
    }
    switch (f.k) {
      case 'apron': if (f.closed && ring.length > 2) { L.apron.polygon(ring, 0.2, 5, rand(i)); aprons.push(ring) } break
      case 'taxiway': taxis.push(f.p); break
      case 'runway': break // merged by ref and drawn below (paintRunway)
      case 'parking_position': L.stand.ribbon(f.p, 0.6, 0.6, 7); break
      case 'terminal': if (f.closed && ring.length > 2) { const r = area(ring) < 0 ? [...ring].reverse() : ring, h = f.h > 8 ? f.h : 22; terminalBlock(b, r, h, rand(i)); roofs.mark(r, h); prisms.push([r, h]); rooftopPlant(b, r, h + 0.6, i) } break
      case 'hangar': case 'building': case 'tower': case 'office':
        if (f.closed && ring.length > 2) { const r = area(ring) < 0 ? [...ring].reverse() : ring, h = f.k === 'hangar' && f.h < 10 ? 18 : f.h; b.extrude(r, 0, h, f.k === 'hangar' ? 14 : 1, f.k === 'hangar' ? 14 : 2, rand(i), Math.abs(area(r)) > 2000); roofs.mark(r, h); prisms.push([r, h]); if (f.k !== 'building' || Math.abs(area(r)) > 6000) rooftopPlant(b, r, h, i, 6) }
        break
    }
  })
  // what the plain way query missed: multipolygon aprons/terminals/hangars, parking lots and garages, roads
  const open = (r) => (r.length > 3 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r.slice(0, -1) : r)
  const ccw = (r) => (area(r) < 0 ? [...r].reverse() : r)
  const inside = ([x, z], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
  const centroid = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]
  for (const [i, f] of (extra?.features || []).entries()) {
    if (f.k === 'road') { if (Math.hypot(...f.line[0]) < CLIP && f.line.length > 1) roads.push(f); continue }
    if (f.k === 'jet_bridge') { // a raised tube along the way, a cab at the aircraft end on a wheeled leg
      const pts = f.line
      if (f.far) { // a fixed, glazed walkway on columns out to a round hub, where the moving bridge starts
        const [p, k] = pts, l = Math.hypot(k[0] - p[0], k[1] - p[1]), u = [(k[0] - p[0]) / l, (k[1] - p[1]) / l], on = (t, o = 0) => [p[0] + u[0] * t - u[1] * o, p[1] + u[1] * t + u[0] * o]
        prisms.push([b.box(p, k, 4.4, 3.5, 4.3, CONC, CONC, 0.6), 7.4]); b.box(p, k, 4.2, 4.3, 6.6, 6, 6, 0.6); b.box(p, k, 4.6, 6.6, 7.2, CONC, ROOF, 0.7)
        for (let t = 9; t < l - 4; t += 13) b.box(on(t, -1.7), on(t, 1.7), 0.7, 0, 3.5, CONC, CONC, 0.4)
        const hub = Array.from({ length: 12 }, (_, i) => [k[0] + Math.cos(i * Math.PI / 6) * 3.6, k[1] + Math.sin(i * Math.PI / 6) * 3.6]); b.extrude(ccw(hub), 3.4, 4.1, 6, ROOF, 0.6, true); b.box([k[0] - 0.8, k[1]], [k[0] + 0.8, k[1]], 1.6, 0, 3.4, CONC, CONC, 0.4)
      }
      for (let j = f.far ? 1 : 0; j < pts.length - 1; j++) prisms.push([b.box(pts[j], pts[j + 1], 3.2, 3.6, 6.4, 12, 12, 0.5), 6.4])
      const e = pts.at(-1), q = pts.at(-2), L0 = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1, d = [(e[0] - q[0]) / L0, (e[1] - q[1]) / L0]
      const at = (t) => [e[0] + d[0] * t, e[1] + d[1] * t]
      b.box(at(-3), at(0.8), 4.6, 3.2, 6.8, 12, 12, 0.6)                                // cab
      const leg = at(-Math.min(L0 * 0.35, 9))
      b.box([leg[0] - d[0] * 0.6, leg[1] - d[1] * 0.6], [leg[0] + d[0] * 0.6, leg[1] + d[1] * 0.6], 1.2, 0, 3.6, 12, 12, 0.2) // leg
      b.box([leg[0] - d[0] * 0.7, leg[1] - d[1] * 0.7], [leg[0] + d[0] * 0.7, leg[1] + d[1] * 0.7], 3.4, 0, 0.9, 4, 4, 0.2)   // wheels
      continue
    }
    if (f.k === 'tower') { // shaft, the floor under the cab, the glass cab, its roof, a mast
      const ring = open(f.ring), c = centroid(ring), h = f.h > 20 ? f.h : 85
      const sc = (k) => ccw(ring.map(([x, z]) => [c[0] + (x - c[0]) * k, c[1] + (z - c[1]) * k]))
      b.extrude(sc(0.45), 0, h - 15, 12, 12, 0.5, true)
      b.extrude(sc(0.95), h - 15, 2, 12, 12, 0.4, true)
      b.extrude(sc(1.05), h - 13, 8, 9, 12, 0.5, true)
      b.extrude(sc(0.9), h - 5, 3, 12, 12, 0.6, true)
      b.box([c[0] - 0.4, c[1]], [c[0] + 0.4, c[1]], 0.8, h - 2, h + 10, 12, 12, 0.3)
      prisms.push([sc(0.45), h]); roofs.mark(sc(1.05), h + 10)
      continue
    }
    const ring = open(f.ring), holes = f.holes.map(open)
    if (ring.length < 3 || Math.hypot(...ring[0]) > CLIP || replaced(ring)) continue
    if (f.k === 'apron') { L.apron.polygon(ring, 0.2, 5, 0.5, holes); aprons.push(ring) }
    else if (f.k === 'parking' && !(f.n?.includes('Garage') || f.h !== 7)) { L.parking.polygon(ring, 0.05, 5, 0.3, holes); if (withGround && Math.hypot(...ring[0]) < 3400) parks.push([ring, holes, rand(i)]) }
    else if (withGround && f.c && f.k === 'parking') { if (!prisms.some(([r]) => inside(centroid(ring), r))) { const r = ccw(ring); campus.push([f, r, f.h, rand(i)]); roofs.mark(r, f.h + 4); prisms.push([r, f.h]) } }
    else if (withGround && f.c && f.k !== 'terminal' && f.k !== 'parking') { if (!prisms.some(([r]) => inside(centroid(ring), r))) { const r = ccw(ring), h = f.k === 'hangar' && f.h < 10 ? 16 : f.h; campus.push([f, r, f.h, rand(i)]); roofs.mark(r, h + 3); prisms.push([r, h]) } }
    else { // terminal / hangar / garage: extrude, unless it's a part already drawn from the way data
      if (prisms.some(([r]) => inside(centroid(ring), r))) continue
      const r = ccw(ring), h = f.k === 'terminal' ? (f.h > 8 ? f.h : 22) : f.k === 'hangar' ? Math.max(f.h, 18) : f.h
      if (f.k === 'terminal') terminalBlock(b, r, h, rand(i + 7e4))
      else b.extrude(r, 0, h, ...({ hangar: [14, 14] }[f.k] ?? [1, 2]), rand(i + 7e4), true)
      roofs.mark(r, h); prisms.push([r, h]); rooftopPlant(b, r, h + (f.k === 'terminal' ? 0.6 : 0), i + 7e4)
    }
  }
  for (const [, m] of lms) if (m.APRON) { L.apron.polygon(m.APRON, 0.2, 5, 0.5); aprons.push(m.APRON) }
  for (const [, m] of lms) { // the modules draw origin-relative with b.tri/b.quad(…, kind[, shade]); the scene's Builder wants a shade
    m.default(placedShaded(landmarkBuilder(b), m.ORIGIN[0], m.ORIGIN[1]), { skip: [...(rail ? ['station', 'annex'] : []), 'garage'] }) // the stations are airtrain.js's
    for (const [r, h] of m.PRISMS()) { roofs.mark(r, h); prisms.push([r, h]) }
  }
  // roads, runways and taxiways with their markings (markings.js): flat layers, drawn in the order of L's keys
  const runways = mergeRunways(ap.features)
  const indexed = (rings) => { // is a point in any of the rings? (a 40 m grid of the rings that touch each square)
    const G = new Map(), C = 40
    for (const r of rings) { const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]); for (let i = Math.floor(Math.min(...xs) / C); i <= Math.floor(Math.max(...xs) / C); i++) for (let j = Math.floor(Math.min(...zs) / C); j <= Math.floor(Math.max(...zs) / C); j++) { const k = i * 65536 + j; (G.get(k) || G.set(k, []).get(k)).push(r) } }
    return (p) => (G.get(Math.floor(p[0] / C) * 65536 + Math.floor(p[1] / C)) || []).some((r) => inside(p, r))
  }
  const onApron0 = indexed(aprons)
  { const g = lms.find(([n]) => n === 't5'); if (g) { const [r, h] = g[1].PRISMS()[3]; campus.push([{ k: 'parking', n: 'Yellow Parking Garage' }, ccw(r), h, 0.37]) } } // the garage by Terminal 5 matches the others
  const plain = links.length ? tidyRoads(roads, onApron0) : [], solid = links.filter(([r]) => !walkwayBase(r, plain)).map(([r]) => r)
  const net = tidyRoads(roads, onApron0, [...prisms.filter(([r, h]) => h > 7 && central(r)).map(([r]) => r), ...solid])
  grp.userData.roads = net // traffic drives on exactly what is drawn
  computeRoadHeights(net)
  const track = rail && prepareRail(rail, net); grp.userData.rail = track
  const roadSpace = clearance(net, (r) => r.w / 2 + 0.4, 0, 0), built0 = indexed(prisms.map(([r]) => r).filter((r) => Math.hypot(...r[0]) < 3700)), built = (x, z) => built0([x, z])
  const ctx = { onApron: onApron0, lots, free: ([x, z]) => roadSpace.top(x, z, 0.5) === -Infinity && !built(x, z), lamp: (x, y, z) => lights.add(x, y, z, LAMP.white, 1.6), beacon: (x, y, z) => lights.add(x, y, z, LAMP.red, 2.4), pool: (x, z) => lights.pool(x, z, 16, true, 0.5), flood: (x, y, z, px, pz) => { lights.add(x, y, z, LAMP.flood, 1.8); lights.pool(px, pz, 34, true, 0.36) } }
  lots.lamp = (x, z) => { if (Math.hypot(x, z) > 3000) return; b.box([x - 0.12, z], [x + 0.12, z], 0.24, 0, 9, 12, 12, 0.3); b.box([x - 1.3, z], [x + 1.3, z], 0.3, 8.8, 9.05, 12, 12, 0.4); lights.add(x, 8.7, z, LAMP.white, 1.6); lights.pool(x, z, 27, true, 0.4) }
  for (const [r, i] of links) { // walkways stand above the road, glazed; the rest are ordinary little buildings
    const base = walkwayBase(r, net), f = ap.features[i]
    if (base) { b.extrude(r, base, 0.6, CONC, null, 0.6); b.extrude(r, base + 0.6, 2.8, 6, null, 0.6, true); b.extrude(r, base + 3.4, 0.6, CONC, ROOF, 0.7); b.polygon(r, base, CONC, 0.2) } else drawBuilding(b, f, r, f.h, rand(i), ctx)
    roofs.mark(r, base + (base ? 4 : 7)); prisms.push([r, base + (base ? 4 : 7)])
  }
  for (const [f, r, h, seed] of campus) drawBuilding(b, f, r, h, seed, ctx)
  { let bays = 0; const aisles = net.filter((w) => w.hw === 'service'); const taken = (x, z) => roadSpace.top(x, z, -0.6) > -Infinity || built(x, z); bays += drawAisles(L.parking, net.filter((w) => w.pa && !w.tunnel && !w.bridge), parks, (p) => taken(...p) || onApron0(p), lots); for (const [r, holes, seed] of parks) bays += drawLot(L.parking, r, holes, aisles, (x, z) => roadSpace.top(x, z, -0.6) > -Infinity || built(x, z), lots, seed); if (params.has('debug')) console.log('campus:', campus.length, 'buildings,', bays, 'bays,', lots.cars.length, 'parked cars') }
  grp.userData.solid = built; { const w = indexed(prisms.filter(([r, h]) => h > 7.5 && Math.hypot(...r[0]) < 2200).map(([r]) => r)); grp.userData.walls = (x, z) => w([x, z]) } grp.userData.rampWays = net.filter((w) => w.hw === 'service' && !w.pa && !w.tunnel && !w.bridge && Math.hypot(...w.line[0]) < 1800 && w.line.filter(onApron0).length >= w.line.length * 0.6)
  grp.userData.parked = parkedCars(lots.cars); grp.add(grp.userData.parked)
  { // openings where a road or the train runs through a building
    const through = net.filter((r) => !r.tunnel && r.line.some((p) => Math.hypot(...p) < 1500) && !(r.hw === 'service' && r.line.filter(onApron0).length > r.line.length / 2))
    const n = cutOpenings(b, [clearance(through, (r) => r.w / 2 + 0.3, 0.6, 4.7), ...(track ? [track.space] : [])]); if (params.has('debug')) console.log('openings cut in', n, 'faces')
  }
  const covered = paintRoads(L.road, net, b)
  if (track) drawRail(b, track, net, lights, (p) => prisms.some(([r, h]) => h > 14 && inside(p, r)))
  { // lamps: streets, gates, taxiways (runways add theirs in paintRunway)
    const boxed = (rs) => { const q = rs.map((r) => { const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), r] }); return (p) => q.some(([a, c, d, e, r]) => p[0] > a && p[0] < d && p[1] > c && p[1] < e && inside(p, r)) }
    const onApron = boxed(aprons), inBuilding = boxed(prisms.filter(([, h]) => h > 7).map(([r]) => r))
    const onRunway = ([x, z]) => runways.some((rw) => { const dx = x - rw.p0[0], dz = z - rw.p0[1], s = dx * rw.u[0] + dz * rw.u[1]; return s > -5 && s < rw.len + 5 && Math.abs(-dx * rw.u[1] + dz * rw.u[0]) < rw.w / 2 + 4 })
    lightRoads(lights, b, net, covered, (q) => inBuilding(q) || onApron(q) || onRunway(q))
    lightAprons(lights, prisms.filter(([r, h]) => h > 7 && r.length > 3 && Math.abs(area(r)) > 1500), onApron, inBuilding)
    const taxiDist = (q, p) => { let d = 1e9; for (let i = 1; i < p.length; i++) { const ax = p[i - 1][0], az = p[i - 1][1], bx = p[i][0] - ax, bz = p[i][1] - az, t = Math.max(0, Math.min(1, ((q[0] - ax) * bx + (q[1] - az) * bz) / (bx * bx + bz * bz || 1))); d = Math.min(d, Math.hypot(q[0] - ax - t * bx, q[1] - az - t * bz)) } return d }
    const tb = taxis.map((p) => { const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]); return [Math.min(...xs) - 12, Math.min(...zs) - 12, Math.max(...xs) + 12, Math.max(...zs) + 12, p] })
    lightTaxiways(lights, taxis, (q) => onApron(q) || onRunway(q) || tb.some(([x0, z0, x1, z1, p]) => q[0] > x0 && q[0] < x1 && q[1] > z0 && q[1] < z1 && taxiDist(q, p) < 11.5))
  }
  for (const rw of runways) paintRunway(L, lights, rw)
  paintTaxiways(L, overpass ? taxis.flatMap((p) => groundPieces(p, overpass)) : taxis, runways, aprons)
  if (overpass) paintTaxiOverpasses(b, overpass.zones)
  // Where the map data stops: the buildings were fetched for a box and clipped to a circle (CLIP). Outside it the
  // land is empty, so a cloud bank covers it from just past the last buildings (bankSd > 0 = outside).
  const bx = [Infinity, Infinity, -Infinity, -Infinity]
  for (const f of ap.features) if (f.k === 'building' && Math.hypot(...f.p[0]) <= CLIP)
    for (const [x, z] of f.p) { bx[0] = Math.min(bx[0], x); bx[1] = Math.min(bx[1], z); bx[2] = Math.max(bx[2], x); bx[3] = Math.max(bx[3], z) }
  const bankR = withGround ? CLIP + 60 : Infinity
  const bankSd = (x, z) => {
    const dx = Math.max(bx[0] - x, x - bx[2]), dz = Math.max(bx[1] - z, z - bx[3])
    return Math.max(Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0), Math.hypot(x, z) - bankR)
  }
  grp.userData.bank = { box: bx, r: bankR, sd: bankSd }

  // Land cover (OSM grass, scrub, parks, woods, marsh, sand, ponds, built-up land), biggest first so small patches
  // land on top. Only what's inside the data edge (plus a margin the cloud bank covers anyway).
  const landKind = { grass: 15, scrub: 16, park: 17, trees: 18, marsh: 19, sand: 20, urban: 21, water: 11 } // palette slots
  if (land) {
    const feats = land.features.map((f) => ({ f, ring: open(f.ring), A: Math.abs(area(open(f.ring))) }))
      .filter(({ ring, A }) => ring.length > 2 && A > 30 && ring.some(([x, z]) => bankSd(x, z) < 1200))
      .sort((p, q) => q.A - p.A)
    for (const { f, ring } of feats) {
      const k = landKind[f.k] ?? 15
      try { L.land.polygon(ccw(ring), 0.02, k, 0.5, f.holes.map(open)) } catch { /* a broken multipolygon: skip it */ }
    }
  }
  // Built-up ground under the neighbourhoods (OSM rarely maps NYC's residential landuse): building footprint
  // density on an 80 m grid, softened, as a texture the ground shader blends towards the built-up colour.
  if (withGround) {
    const C = 80, W = Math.ceil((bx[2] - bx[0]) / C), H = Math.ceil((bx[3] - bx[1]) / C), sum = new Float32Array(W * H)
    for (const f of ap.features) {
      if (f.k !== 'building' || !f.closed || Math.hypot(...f.p[0]) > CLIP) continue
      const [cx, cz] = centroid(f.p), i = Math.floor((cx - bx[0]) / C), j = Math.floor((cz - bx[1]) / C)
      if (i >= 0 && j >= 0 && i < W && j < H) sum[j * W + i] += Math.abs(area(f.p))
    }
    const px = new Uint8Array(W * H * 4)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let s = 0, n = 0
      for (let b2 = -1; b2 <= 1; b2++) for (let a = -1; a <= 1; a++) {
        const ii = i + a, jj = j + b2
        if (ii >= 0 && jj >= 0 && ii < W && jj < H) { s += sum[jj * W + ii]; n++ }
      }
      const cover = s / n / (C * C)                              // share of the ground under roofs
      px[(j * W + i) * 4] = Math.round(255 * THREE.MathUtils.smoothstep(cover, 0.04, 0.22) * 0.85)
    }
    const tex = new THREE.DataTexture(px, W, H)
    tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true
    worldMat.uniforms.uUrban.value = tex
    worldMat.uniforms.uUrbanBox.value.set(bx[0], bx[1], bx[0] + W * C, bx[1] + H * C)
    worldMat.uniforms.uBank.value.set(...bx); worldMat.uniforms.uBankR.value = bankR
  }
  grp.add(Builder.concat(Object.values(L)).mesh(true), ...b.tiles(900)) // tiles: what is behind the camera isn't drawn
  const lit = lights.build(); grp.add(lit.pts); grp.userData.lamps = [lit.lamps, lit.pools]
  if (withGround) { worldMat.uniforms.uGlow.value = lit.tex; worldMat.uniforms.uGlowHalf.value = lit.half }
  if (withGround) {
    // The bank: a jittered grid of low cumulus from the data edge out to ~4 km beyond it. Dense near the edge (the
    // first clouds overlap the last buildings a little, so there's no hard line); thinner and bigger further out,
    // where the ground already fades to the cloud colour (uFloor) and only the tops need to show.
    const r = mulberryR(11), points = [], S = 400
    for (let x = bx[0] - 4000; x <= bx[2] + 4000; x += S) for (let z = bx[1] - 4000; z <= bx[3] + 4000; z += S) {
      const px = x + (r() - 0.5) * S * 0.9, pz = z + (r() - 0.5) * S * 0.9, d = bankSd(px, pz)
      const w = 600 + Math.min(Math.max(d, 0), 3000) * 0.3 + r() * 260
      if (d < w * 0.1 - 40 || d > 3700) continue
      if (d > 1200 && r() < 0.6) continue
      points.push({ x: px, z: pz, w })
    }
    const clouds = createClouds({
      seed: 3, heightAt: () => 0,
      bank: { points, base: -5, baseJitter: 25 },
      sky: { n: 20, box: [-9000, -9000, 18000, 18000], base: 1100, baseJitter: 500, wMin: 400, wMax: 900 },
    })
    grp.add(clouds.mesh); grp.userData.clouds = clouds
  }
  grp.userData.heightAt = () => 0
  grp.userData.roof = roofs
  // a prism's shadow = its footprint + the roof slid along the sun + the quads joining them
  let cast = null
  grp.userData.setCast = (sun) => {
    if (cast) { grp.remove(cast); cast.geometry.dispose(); cast = null }
    if (!sun) return
    const ox = -sun[0] / sun[1], oz = -sun[2] / sun[1], pos = [], Y = 1.0
    for (const [r, h] of prisms) {
      const dx = ox * h, dz = oz * h, pts = r.map(([x, z]) => new THREE.Vector2(x, z))
      for (const [a, b2, c] of THREE.ShapeUtils.triangulateShape(pts, [])) for (const [sx, sz] of [[0, 0], [dx, dz]])
        pos.push(r[a][0] + sx, Y, r[a][1] + sz, r[b2][0] + sx, Y, r[b2][1] + sz, r[c][0] + sx, Y, r[c][1] + sz)
      for (let i = 0; i < r.length; i++) {
        const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length]
        pos.push(ax, Y, az, bx, Y, bz, bx + dx, Y, bz + dz, ax, Y, az, bx + dx, Y, bz + dz, ax + dx, Y, az + dz)
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    cast = new THREE.Mesh(g, castMat); cast.renderOrder = 1; grp.add(cast)
  }
  return grp
}

// ---------------------------------------------------------------- aircraft
const labelsEl = $('#labels')
// Parked aircraft: ADS-B heading is stale on the ground, so put them on the nearest OSM stand
// lead-in line (within 45 m). Which end is the nose (gate) end, in priority order (checked against the data: the first two
// agree on all 153 stands that have both; the OSM way direction is "towards the gate" at 86% of the stands that have either):
//  1. a jet bridge's aircraft end within 60 m of one end (the end clearly nearer, by 15 m+);
//  2. a terminal outline within 150 m of one end (same margin; Terminal 4 only exists in jfk_extra.json, so count that too);
//  3. otherwise the way's last point, which is how OSM mappers draw it at remote / cargo / GA stands.
function standSnapper(ap, extra = null) {
  const near = (pts, reach) => (p0, p1) => {
    const d = (q) => pts.reduce((m, [a, b]) => Math.min(m, Math.hypot(a - q[0], b - q[1])), Infinity)
    const d0 = d(p0), d1 = d(p1)
    return Math.min(d0, d1) > reach || Math.abs(d0 - d1) < 15 ? 0 : d0 < d1 ? -1 : 1 // -1: p0 is the nose end, 1: p1, 0: can't tell
  }
  const jb = near((extra?.features || []).filter((f) => f.k === 'jet_bridge').map((f) => f.line[f.line.length - 1]), 60)
  const term = near([...ap.features.filter((f) => f.k === 'terminal').flatMap((f) => f.p), ...(extra?.features || []).filter((f) => f.k === 'terminal' && f.ring).flatMap((f) => f.ring)], 150)
  const segs = ap.features.filter((f) => f.k === 'parking_position' && f.p.length > 1).map((f) => {
    const p0 = f.p[0], p1 = f.p[f.p.length - 1]
    return (jb(p0, p1) || term(p0, p1) || 1) < 0 ? [p1, p0] : [p0, p1] // [outer end, gate end]
  })
  return (x, z, free = null) => { // free(stand): may this plane use it?
    let best = null, bd = 45
    for (const [a, b] of segs) {
      const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2))
      const d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)
      if (d < bd) { const L = Math.sqrt(L2), st = { gate: b, dir: [dx / L, dz / L] }; if (!free || free(st)) { bd = d; best = st } }
    }
    return best
  }
}

// ---------------------------------------------------------------- the fleet
// Each plane keeps its last report: `ref` (where it was at time `tRef`, seconds on the page clock) and `v` (m/s);
// between reports it flies on by dead reckoning. A new report doesn't make it jump: the gap between where it's
// drawn and where the report puts it (`corr`) fades out over a second or two. Heading turns the same way.
const MAX_GLIDE = 45 // stop extrapolating a plane we haven't heard from in 45 s
// Nose attitude = flight-path angle (climb or descent, from vertical rate vs ground speed) + angle of attack.
// Slow planes (takeoff, approach) fly at a higher angle of attack, so a 3° approach still shows the nose a
// little up, a takeoff climb shows ~12-15° up, and a level cruise sits about level.
function pitchFor(a, sp, vy) {
  if (a.ground || dims(a.type, a.cat)[3] === 'h') return 0
  const gamma = Math.atan2(vy, Math.max(sp, 30))
  const aoa = (a.gs || 0) < 200 ? 0.09 : 0.04
  return THREE.MathUtils.clamp(gamma + aoa, -0.2, 0.35)
}
const ago = (sec) => (sec < 3600 ? `${Math.max(1, Math.round(sec / 60))} min` : `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min`)
function createFleet(world, snap, ground) {
  const grp = new THREE.Group(), list = [], byHex = new Map()
  const motion = ground ? createMotion(ground) : null, ease = THREE.MathUtils.smoothstep
  const fleet = { grp, list, byHex, lights: createPlaneLights(() => !!STYLES[style].night), live: false }

  // where report `a` puts the plane (parked ones snapped onto their stand), its velocity and heading
  function place(p, a) {
    const [L] = dims(a.type, a.cat)
    let x = a.x, z = a.z
    let track = a.track
    // one plane per stand: not one that is taken, nor one whose line crosses a plane already parked next to it
    const at = (s) => ({ x: s.gate[0] - s.dir[0] * (L * 0.45 + 6), z: s.gate[1] - s.dir[1] * (L * 0.45 + 6), yaw: Math.atan2(-s.dir[1], s.dir[0]) })
    const free = (s) => { const me = at(s); return !list.some((q) => q !== p && q.pose && !q.hidden && crosses(me, L, q.pose, dims(q.a.type, q.a.cat)[0])) }
    // Parked planes report from up to 28 m behind where they are drawn; ones that pause on the ramp (pushed back, or waiting to go in) from 41 m or
    // more. So only the first kind goes to the stand. One gone quiet out there is given 10 minutes: by then it has parked or left.
    const back = (s) => { const q = at(s), dx = x - q.x, dz = z - q.z; return [dx * s.dir[0] + dz * s.dir[1], dz * s.dir[0] - dx * s.dir[1]] } // [ahead of, beside] its place there
    const there = (s) => { const [along, side] = back(s); return Math.hypot(Math.min(along, 0), side) < 36 || a.remembered && a.age > 600 }
    let stand = snap && a.ground && (a.gs || 0) < 3 && snap(x, z, (s) => there(s) && free(s))
    if (!a.ground || (a.gs || 0) > 6) p.pushed = false
    const gone = a.remembered && a.age > 3 * 3600 && !(snap && snap(x, z, (s) => Math.hypot(Math.min(back(s)[0], 0), back(s)[1]) < 36)) // last heard out on the ramp, hours ago: it isn't there
    if (gone) stand = null
    if (stand && !a.remembered) { // rolling backwards out of it: the push has begun, so follow the plane from here on
      const along = back(stand)[0]; if (p.pose && p.along - along > 8 && a.gs >= 1) p.pushed = true
      p.along = p.pose ? Math.max(p.along ?? along, along) : along; if (p.pushed) stand = null
    }
    p.pose = stand ? at(stand) : null
    p.hidden = gone || !!a.remembered && !stand && !p.pushed && !!snap?.(x, z, there) // a remembered plane whose stand has a newer one on it: it has left
    if (stand) {
      x = stand.gate[0] - stand.dir[0] * (L * 0.45 + 6); z = stand.gate[1] - stand.dir[1] * (L * 0.45 + 6)
      a.track = track = (THREE.MathUtils.radToDeg(Math.atan2(stand.dir[0], -stand.dir[1])) + 360) % 360
      a.gs = 0; a.parked = true
    }
    p.park = stand ? { x, z, dx: stand.dir[0], dz: stand.dir[1] } : null
    const g = !fleet.live && ground?.plan(p, a, x, z, L, false) // on the pavement (or lined up with a runway): snapped, with the path it will follow
    if (g) { x = g.x; z = g.z; track = g.track }
    p.groundY = world.userData.heightAt(x, z)
    const y = a.ground ? p.groundY + (p.m.userData.livery?.clearance ?? L * 0.1) : a.alt_ft * 0.3048
    const sp = (a.gs || 0) * 0.5144, tr = THREE.MathUtils.degToRad(track || 0)
    const vy = a.ground ? 0 : (a.vs || 0) * 0.00508 // ft/min -> m/s
    p.ref.set(x, y, z)
    p.v.set(a.ground && sp < 4 ? 0 : Math.sin(tr) * sp, vy, a.ground && sp < 4 ? 0 : -Math.cos(tr) * sp)
    p.yaw = THREE.MathUtils.degToRad(90 - (track || 0))
    p.pitch = pitchFor(a, sp, vy)
  }
  const label = (a) => `${a.cs || a.reg || a.hex} · ${a.type || '?'}` + (a.parked || a.remembered ? ' · Parked' : '')
  const cls = (a) => (a.parked || a.remembered ? 'lbl ghost' : 'lbl')

  // Each plane's track since we started following it (or since serve.py did): flat [t, x, y, z, ground] per point (HS numbers),
  // oldest first, t on the page clock. A point is added per report if it moved >= 8 m, took off / landed, or HIST_BEAT s passed.
  function record(p, t) {
    if (p.mo) return // live planes: trace()
    const h = p.hist, n = h.length, a = p.a, g = a.ground ? 1 : 0
    if (a.remembered || (n && t <= h[n - HS])) return
    let y = p.ref.y
    if (!g && !(a.alt_ft > 0) && n && !h[n - 1]) y = h[n - 3] // airborne report without an altitude: keep the last one rather than dive to the ground
    if (n && g === h[n - 1] && Math.hypot(h[n - 4] - p.ref.x, h[n - 2] - p.ref.z) < 8 && t - h[n - HS] < HIST_BEAT) return
    h.push(t, p.ref.x, y, p.ref.z, g)
    if (h.length > HIST_CAP * HS) p.hist = thin(h)
  }
  // the same for a live plane, from where it is drawn (so its trail is as smooth as its flight)
  function trace(p, t) {
    const h = p.hist, n = h.length, q = p.m.position, g = p.mo.y > 0 ? 0 : 1
    if (n && (t - h[n - HS] < 2 && g === h[n - 1] || Math.hypot(h[n - 4] - q.x, h[n - 2] - q.z) < 8 && g === h[n - 1] && t - h[n - HS] < HIST_BEAT)) return
    h.push(t, q.x, q.y, q.z, g); if (h.length > HIST_CAP * HS) p.hist = thin(h)
  }
  // over the cap: halve the density of the older half (keeping the start and every take-off / landing), never the start of the track
  function thin(h) {
    const out = [], half = (h.length / HS >> 1) * HS
    for (let i = 0; i < h.length; i += HS) if (i >= half || i === 0 || (i / HS) % 2 === 0 || h[i + 4] !== h[i - 1] || h[i + 4] !== h[i + 9]) for (let k = 0; k < HS; k++) out.push(h[i + k])
    return out
  }
  function seedHistory(p, t) { // DEBUG: ?seedtrail[=seconds, default 300] back along the heading, turning gently
    let x = p.ref.x, z = p.ref.z, y = p.ref.y, tr = Math.atan2(p.v.x, -p.v.z); const sp = Math.hypot(p.v.x, p.v.z), pts = []
    for (let i = 1; i <= (Number(params.get('seedtrail')) || 300) / 5; i++) { tr -= 0.0025 * 5; x -= Math.sin(tr) * sp * 5; z += Math.cos(tr) * sp * 5; y = Math.max(0, y - p.v.y * 5); pts.unshift(t - 5 * i, x, y, z, 0) }
    p.hist.unshift(...pts)
  }
  // serve.py's tracks ({hex: [[unix t, x, z, alt_ft, ground]]}) -> our format, prepended to what this page has recorded itself
  const stash = new Map(), lost = new Map() // tracks of planes we haven't seen yet / have just lost (hex -> track, [track, time lost])
  fleet.mergeTracks = (tr, epoch) => {
    for (const [hex, pts] of Object.entries(tr)) {
      const p = byHex.get(hex), t1 = p?.hist.length ? p.hist[0] : performance.now() / 1000 - DELAY, h = []
      for (const [t, x, z, alt, g] of pts) if (t - epoch < t1 - 1) h.push(t - epoch, x, g ? 0 : Math.max(0, alt - (motion?.base() ?? 0)) * 0.3048, z, g)
      if (p) p.hist = h.concat(p.hist); else stash.set(hex, h)
    }
  }
  function add(a, tRef) {
    const m = buildAircraft(a.type, a.cat, a.cs)
    const el = document.createElement('div'); labelsEl.appendChild(el)
    const p = { m, el, a, ref: new THREE.Vector3(), v: new THREE.Vector3(), corr: new THREE.Vector3(), tRef, tCorr: 0, lastSeen: tRef }
    m.userData.ac = a
    if (fleet.live && motion) { p.mo = motion.create(); p.gear = !!a.ground }
    const old = lost.get(a.hex); lost.delete(a.hex)
    p.hist = old && tRef - old[1] < LOST_KEEP ? old[0] : stash.get(a.hex) || []; stash.delete(a.hex)
    place(p, a); el.className = cls(a); el.textContent = label(a); if (p.mo) news(p, a, tRef); record(p, tRef)
    if (params.has('seedtrail') && !a.ground) seedHistory(p, tRef) // DEBUG: fake a past track so headless shots have a trail
    m.position.copy(p.ref); m.rotation.y = p.yaw; m.rotation.z = p.pitch
    if (p.mo) fleet.position(p, performance.now() / 1000, m.position)
    list.push(p); byHex.set(a.hex, p); grp.add(m); castShadow(p, grp); fleet.lights.attach(p) // after the shadow clone, which would copy the light points
    if (liveriesLib) paintPlane(p, fleet, liveriesLib)
    return p
  }
  function remove(p) {
    if (selected?.p === p) deselect()
    p.m.removeFromParent(); p.shadow?.removeFromParent(); p.el.remove()
    list.splice(list.indexOf(p), 1); byHex.delete(p.a.hex); lost.set(p.a.hex, [p.hist, performance.now() / 1000])
    for (const [k, v] of lost) if (performance.now() / 1000 - v[1] > LOST_KEEP) lost.delete(k)
  }
  // a fresh report for a plane we already have: glide to it
  function news(p, a, tRef) { // a report for a live plane (motion.js); p.d: the plane as it is drawn, for its lights, label and panel
    motion.report(p.mo, a.remembered ? { ...a, ground: true, gs: 0 } : a, tRef, p.park)
    p.d = { ...a, ...(p.d && { ground: p.d.ground, gs: p.d.gs, alt_ft: p.d.alt_ft, vs: p.d.vs }) }
  }
  function update(p, a, tRef, now) {
    if (p.mo) {
      const oldKey = `${p.a.cs}|${p.a.type}|${p.a.reg}`
      p.a = a; p.m.userData.ac = a; p.tRef = tRef; p.lastSeen = now; place(p, a); news(p, a, tRef)
      if (p.el.textContent !== label(a)) p.el.textContent = label(a)
      if (!p.el.classList.contains('hover') && p.el.className !== cls(a)) p.el.className = cls(a)
      if (`${a.cs}|${a.type}|${a.reg}` !== oldKey && liveriesLib) paintPlane(p, fleet, liveriesLib)
      return
    }
    const was = p.m.position.clone(), oldKey = `${p.a.cs}|${p.a.type}|${p.a.reg}`
    p.a = a; p.m.userData.ac = a; p.tRef = tRef; p.lastSeen = now
    place(p, a); record(p, tRef)
    p.tCorr = -1e9 // no old gap while we work out where the new report puts the plane now
    const at = fleet.position(p, now, new THREE.Vector3())
    p.corr.copy(was).sub(at); p.tCorr = now
    if (p.g?.n) ground.blend(p, was.x, was.y, was.z, dtOf(p, now), p.corr) // on the pavement: glide along it
    if (p.corr.length() > 4000) p.corr.set(0, 0, 0) // a different plane, really: just move it
    if (p.el.textContent !== label(a)) p.el.textContent = label(a)
    if (!p.el.classList.contains('hover') && p.el.className !== cls(a)) p.el.className = cls(a)
    if (`${a.cs}|${a.type}|${a.reg}` !== oldKey && liveriesLib) paintPlane(p, fleet, liveriesLib) // callsign or type arrived late
  }
  let clock = Infinity // page clock minus server clock
  /** Once a frame, before the planes move. */
  fleet.space = () => { if (!fleet.live) return; const l = []; for (const p of list) if (p.mo && !p.hidden) l.push(p.sp ??= { m: p.mo, L: dims(p.a.type, p.a.cat)[0] }); motion.space(l) }
  /** After the tab was hidden: forget where planes were heading. */
  fleet.resync = () => { for (const p of list) if (p.mo) { p.mo = motion.create(); p.sp = null } }
  /** Merge a feed response: update known planes, add new ones, drop those not heard from for a while. */
  fleet.ingest = (data, live) => {
    const now = performance.now() / 1000, seen = new Set()
    if (live && !fleet.live) for (const p of [...list]) remove(p) // from the snapshot to the live feed: start clean
    fleet.live = live // before place(): the ground prediction depends on it
    // The reply says when it was captured; a cached one can be seconds old. The quickest reply so far tells how the server's clock relates to ours.
    if (live) clock = Math.min(clock + 0.006, now - (data.captured || Infinity))
    for (const a of [...data.aircraft].sort((a, b) => !!a.remembered - !!b.remembered)) { // planes we hear now choose their stands first
      const tRef = live ? (Number.isFinite(clock) ? data.captured + clock : now) - (a.age || 0) : now
      seen.add(a.hex)
      const p = byHex.get(a.hex)
      if (p) update(p, a, tRef, now)
      else add(a, tRef)
    }
    for (const p of [...list]) if (!seen.has(p.a.hex) && now - p.lastSeen > (p.mo ? 20 + DELAY : 20)) remove(p)
    fleet.live = live; fleet.data = data; fleet.updated = now
    fleet.onIngest?.()
  }
  /** Where a plane is drawn now: its report, flown on (looping every 2 min for a snapshot), plus the fading gap. */
  const dtOf = (p, now) => (fleet.live ? Math.min(now - p.tRef, MAX_GLIDE) : (now - p.tRef) % 120)
  fleet.position = (p, now, out) => {
    if (p.mo) {
      const m = p.mo; motion.step(m, now); if (!m.K.length) return out
      const lift = ground.lift(m.x, m.z), clear = p.m.userData.livery?.clearance ?? dims(p.a.type, p.a.cat)[0] * 0.1
      if (p.clear === undefined || !p.gear) p.clear ??= clear; else p.clear += (clear - p.clear) * (m.y > 0 ? 0.02 : 0.2) // standing on its wheels
      p.groundY = world.userData.heightAt(m.x, m.z)
      out.set(m.x, p.groundY + p.clear + m.y + (lift ? lift * (1 - ease(m.y, 0, 12)) : 0), m.z); p.yaw = m.yaw; p.pitch = m.pitch
      const d = p.d; d.ground = !(m.y > 0); d.gs = m.v / 0.5144; d.vs = m.vy / 0.00508; d.alt_ft = m.y / 0.3048
      // wheels: down on the ground and below ~450 m on the way in, up from ~60 m on the way out (swapping models at touchdown made the plane jump)
      const gear = m.y <= 0 || (m.vy < -0.5 ? m.y < 450 : m.vy > 0.5 ? m.y < 60 : p.gear)
      if (gear !== p.gear && (m.y > 0 || gear)) { p.gear = gear; if (liveriesLib) paintPlane(p, fleet, liveriesLib) }
      trace(p, now - DELAY)
      return out
    }
    const dt = dtOf(p, now), k = Math.exp(-(now - p.tCorr) / 0.8)
    if (p.g?.n) { ground.at(p, Math.max(0, dt), k > 0.001 ? k : 0, out); return out } // taxiing / rolling: along the pavement
    out.copy(p.ref).addScaledVector(p.v, Math.max(0, dt))
    if (k > 0.001) out.addScaledVector(p.corr, k)
    if (!p.a.ground && out.y < p.groundY + 5) out.y = p.groundY + 5 // a descent extrapolated past touchdown
    return out
  }
  return fleet
}
function castShadow(p, grp) {
  if (p.shadow) p.shadow.removeFromParent()
  const flat = p.m.userData.livery?.shadow, sh = flat ? new THREE.Group().add(new THREE.Mesh(flat, castMat)) : p.m.clone(true) // one simple shape per plane
  sh.traverse((o) => { if (o.isMesh) { o.material = castMat; o.renderOrder = 1 } })
  sh.matrixAutoUpdate = false; sh.visible = false; sh.userData.isShadow = true; p.shadow = sh; grp.add(sh)
}

// Swap a plane's procedural model for its airline's real paint on its measured type.
async function paintPlane(p, fleet, liveries) {
  const key = `${p.a.cs}|${p.a.type}|${p.a.reg}|${p.mo ? p.gear : p.a.ground}`
  if (p.painted === key) return
  p.painted = key
  const m = await liveries.model(p.mo ? { ...p.a, ground: p.gear } : p.a).catch((e) => { console.warn('livery', p.a.cs, e); return null })
  if (!m || p.painted !== key || !fleet.list.includes(p)) return
  if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(m, camera, scene) // compile off-thread
  else renderer.compile(m, camera, scene)
  p.m.clear(); p.m.add(m); p.spin = null // the model changed: find its rotors again
  p.m.userData.size = m.userData.size; p.m.userData.livery = m.userData
  if (p.a.ground) p.ref.y = p.groundY + m.userData.clearance
  castShadow(p, fleet.grp); fleet.lights.attach(p, m) // p.m.clear() dropped the old ones
}
// All of them, nearest first, one at a time with a frame between, so painting never stalls the view.
async function paintFleet(fleet, liveries) {
  const order = [...fleet.list].sort((a, b) => a.m.position.distanceToSquared(camera.position) - b.m.position.distanceToSquared(camera.position))
  for (const p of order) {
    if (!fleet.list.includes(p)) continue
    await paintPlane(p, fleet, liveries)
    await new Promise((r) => setTimeout(r, 16))
  }
}

// ---------------------------------------------------------------- data + scenes
const load = (f) => fetch(`./data/${f}.json`).then((r) => r.json())
const [jAp, jPl, jWater, jExtra, worldLand, jLand, jRail] = await Promise.all(['jfk_airport', 'jfk_planes', 'jfk_water', 'jfk_extra', 'world_land', 'jfk_land', 'jfk_rail'].map(load))
const minimap = createMiniMap($('#minimap'), worldLand)
{ // JFK water mask (1 = water) -> linear-filtered texture, so the shoreline comes out smooth
  const px = new Uint8Array(jWater.w * jWater.h * 4)
  jWater.rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) px[(j * jWater.w + i) * 4] = row[i] === '1' ? 255 : 0 })
  const tex = new THREE.DataTexture(px, jWater.w, jWater.h)
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true
  worldMat.uniforms.uWater.value = tex
  worldMat.uniforms.uWaterBox.value.set(jWater.x0, jWater.z0, jWater.x1, jWater.z1)
}

const jOverpass = buildOverpasses(jAp.features)
// bridges for gate stands the OSM data has none for (jetbridges.js); drawn by the jet_bridge loop like the mapped ones. `jb=off` hides them.
const jExtraJb = params.get('jb') === 'off' ? jExtra : { ...jExtra, features: [...jExtra.features, ...inferJetBridges(jAp.features, jExtra.features, terminalRingsOf(jAp.features, jExtra.features).map((t) => (t.n === 'Terminal 6' ? { ...t, ring: LANDMARKS.t6.FOOTPRINT() } : t)))] }
const jfkWorld = buildAirport(jAp, true, jExtraJb, jLand, jOverpass, params.get('rail') === 'off' ? null : jRail)
jfkWorld.userData.heightAt = () => 0
// Pick default style from the current time in New York (DST-aware): sunset/sunrise look by day, night lights after dark.
function nyStyle() {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(new Date())) % 24
  return (h >= 20 || h < 5) ? 'night' : 'sunrise'
}
let style = STYLES[params.get('style')] ? params.get('style') : nyStyle()
let liveriesLib = null, selected = null, down = null
const jGround = createGround(jAp.features, jOverpass), fleet = createFleet(jfkWorld, standSnapper(jAp, jExtra), jGround)
if (params.has('debug')) window.__fleet = fleet
jfkWorld.add(fleet.grp)
const traffic = createTraffic(jfkWorld, [...jExtra.features.filter((f) => f.k !== 'road'), ...jfkWorld.userData.roads], jAp.features, { overpass: jOverpass }); jfkWorld.add(traffic.grp)
const airtrain = jfkWorld.userData.rail ? createTrains(jfkWorld.userData.rail) : null; if (airtrain) jfkWorld.add(airtrain.grp)
if (params.has('debug')) window.__airtrain = airtrain
const ramp = params.get('ramp') === 'off' ? null : createRamp(jfkWorld.userData.rampWays, jfkWorld.userData.solid, jfkWorld.userData.walls); if (ramp) jfkWorld.add(ramp.grp)
if (params.has('debug')) window.__ramp = ramp
const GEO = { origin: jAp.origin, airport: 'JFK', name: 'JFK' }
const HOME = { pos: [850, 650, 100], target: [250, 0, -520] } // JetBlue's T5 from the south-east
const worlds = [jfkWorld]

// Terminal signs: one per named terminal in OSM, over the biggest roof that carries the name.
const terminalSigns = (() => {
  const canon = (n) => {
    if (!n) return null
    if (/TWA/.test(n)) return ['TWA Hotel', 'Saarinen’s 1962 terminal']
    if (/New Terminal (1|One)/i.test(n)) return ['New Terminal One']
    const m = n.match(/^Termi?n?a?l (\d)$/) || n.match(/^Terminl (\d)$/)
    return m ? [`Terminal ${m[1]}`] : null
  }
  const groups = new Map()
  const consider = (n, ring, h) => {
    const c = canon(n); if (!c || !ring || ring.length < 3) return
    const A = Math.abs(area(ring)), g = groups.get(c[0])
    if (!g || A > g.A) groups.set(c[0], { c, ring, A, h: Math.max(h || 0, g?.h || 0) })
  }
  for (const f of jAp.features) if (f.closed) consider(f.n, f.p, f.h)
  const known = new Set(groups.keys()) // relations only for terminals with no plain outline (T5's relation takes in the TWA building)
  for (const f of jExtra.features) if (f.ring && !known.has(canon(f.n)?.[0])) consider(f.n, f.ring, f.h)
  const holder = document.createElement('div'); $('#labels').prepend(holder)
  const rank = (n) => (/^Terminal/.test(n) ? 0 : 1) // where signs overlap, terminals win
  return [...groups.values()].sort((a, b) => rank(a.c[0]) - rank(b.c[0])).map(({ c, ring, h }) => {
    let [cx, cz] = centroid(ring)
    if (!inside([cx, cz], ring)) [cx, cz] = ring.reduce((b, p) => (Math.hypot(p[0] - cx, p[1] - cz) < Math.hypot(b[0] - cx, b[1] - cz) ? p : b)) // L-shapes
    const el = document.createElement('div'); el.className = 'tlbl'
    el.innerHTML = c[0] + (c[1] ? `<small>${c[1]}</small>` : ''); holder.appendChild(el)
    const sg = params.get('lm') === 'off' ? null : SIGNS[c[0]]?.() // a landmark may know a better spot than the footprint centre
    return { el, pos: sg ? new THREE.Vector3(sg[0], sg[2] + 14, sg[1]) : new THREE.Vector3(cx, Math.max(h || 0, 12) + 18, cz) }
  })
})()

// Live aircraft: /api/live (scripts/serve.py locally, a Cloudflare Worker on the site) every 3 s. Without it, the
// saved snapshot plays on a 2-minute loop.
const LIVE_URL = params.get('live') ?? './api/live', POLL_MS = 3000
async function poll() {
  // A hidden tab (another tab in front, window minimised) doesn't poll: each poll is a billed Worker request, and
  // nobody is watching. It resumes at once when the tab is shown again.
  if (document.hidden && fleet.data) { poll.paused = true; return }
  try {
    const r = await fetch(LIVE_URL, { cache: 'no-store' })
    if (!r.ok) throw new Error(r.status)
    fleet.ingest(await r.json(), true)
    poll.fails = 0
  } catch (e) {
    poll.fails = (poll.fails || 0) + 1
    if (!fleet.data) fleet.ingest(jPl, false) // first try failed: fall back to the snapshot
  }
  setTimeout(poll, poll.fails > 3 ? 30000 : POLL_MS)
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && poll.paused) { poll.paused = false; fleet.resync(); poll() } })
// Tracks so far, from the server's memory, so a reload doesn't lose them. Optional: no endpoint (static hosting) -> we just record from now.
async function loadTracks() {
  try {
    if (!TRACKS_URL) return
    const epoch = Date.now() / 1000 - performance.now() / 1000, r = await fetch(TRACKS_URL, { cache: 'no-store' })
    if (r.ok) fleet.mergeTracks(await r.json(), epoch)
  } catch (e) { /* none */ }
}
const TRACKS_URL = params.get('tracks') ?? (params.has('live') ? null : './api/tracks') // a custom ?live= feed has no matching tracks
if (params.has('snapshot')) fleet.ingest(jPl, false)
else await Promise.race([Promise.all([poll(), loadTracks()]), new Promise((r) => setTimeout(r, 4000))]) // don't hold the page for a slow feed
if (!fleet.data) fleet.ingest(jPl, false)

let tween = null, pixel = 1
$('#px').oninput = (e) => { pixel = Number(e.target.value); $('#pxv').textContent = pixel === 1 ? 'off' : pixel + '×'; resize() }

function styleWorld(w, s) {
  w.traverse((o) => {
    if (o.userData.blueprintOnly) o.visible = !!s.blue
    if (o.userData.nightOnly) o.visible = !!s.night
    if (o.isMesh && o.material.isMeshLambertMaterial && !o.material.userData.solid) o.material.wireframe = !!s.blue
  })
  w.userData.clouds.setStyle(s, s.sun)
}

function applyStyle(key) {
  style = key
  const s = STYLES[key], u = worldMat.uniforms
  s.pal.forEach((c, i) => u.uPal.value[i].set(c)); s.land.forEach((c, i) => u.uPal.value[15 + i].set(c)); s.campus.forEach((c, i) => u.uPal.value[22 + i].set(c)); s.ter.forEach((c, i) => u.uTer.value[i].set(c))
  // beyond the data edge the ground takes the colour of the cloud bank's tops, so gaps between clouds show more cloud
  u.uFloor.value.set(s.cloud.shade).lerp(new THREE.Color(s.cloud.lit), s.cloud.outline ? 0 : 0.62); u.uFloorOn.value = s.cloud.outline ? 0 : 1
  // the furthest you can zoom out: the same framing in every style (narrow lenses may stand further back)
  controls.maxDistance = MAX_DIST * Math.tan(THREE.MathUtils.degToRad(15)) / Math.tan(THREE.MathUtils.degToRad(s.fov / 2))
  u.uSun.value.set(...s.sun).normalize(); u.uSunCol.value.set(s.sunCol[0]).multiplyScalar(s.sunCol[1]); u.uAmb.value.set(s.amb[0]).multiplyScalar(s.amb[1])
  u.uFogCol.value.set(s.fog); u.uNight.value = s.night || 0; u.uFlat.value = s.flat || 0; u.uBlue.value = s.blue || 0; u.uLine.value.set(s.line || '#fff')
  scene.background = null; scene.fog.color.set(s.fog)
  sky.material.uniforms.uTop.value.set(s.skyTop || s.sky); sky.material.uniforms.uHorizon.value.set(s.fog)
  sky.material.uniforms.uGlow.value.set(s.glow || '#000000'); sky.material.uniforms.uSun.value.set(...s.sun)
  if (s.cast) { castMat.color.set(s.cast.color); castMat.opacity = s.cast.opacity }
  const dark = s.night || s.blue
  minimap.setColors({ sea: s.pal[11], land: dark ? s.pal[6] : s.pal[1], coast: s.pal[4], route: s.blue ? '#ffffff' : '#ff6b4a',
    text: dark ? '#e6eefc' : '#1d2733', grid: dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.35)' })
  jfkWorld.userData.setCast(s.cast ? s.sun : null); jfkWorld.userData.parked.userData.style(s)
  trails.solid.mat.uniforms.uColor.value.set(s.trail.sel)
  trails.amb.mat.uniforms.uColor.value.set(s.trail.amb); trails.amb.mat.uniforms.uOp.value = s.trail.ambA
  sunLight.position.set(...s.sun); sunLight.color.set(s.sunCol[0]); sunLight.intensity = Math.PI * s.sunCol[1] * (s.night ? 0.6 : 1)
  hemi.color.set(s.amb[0]); hemi.groundColor.set(s.pal[0]); hemi.intensity = Math.PI * s.amb[1] * (s.night ? 0.6 : 1)
  // keep the framing when the lens changes
  const d = camera.position.clone().sub(controls.target)
  d.multiplyScalar(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(s.fov / 2)))
  camera.fov = s.fov; camera.position.copy(controls.target).add(d); camera.updateProjectionMatrix()
  for (const w of worlds) styleWorld(w, s)
  pixel = s.post.pixel; $('#px').value = pixel; $('#pxv').textContent = pixel === 1 ? 'off' : pixel + '×'
  Object.assign(post.uniforms.posterize, { value: s.post.posterize }); post.uniforms.dither.value = s.post.dither
  post.uniforms.tilt.value = s.post.tilt; post.uniforms.sat.value = s.post.sat; post.uniforms.vignette.value = s.post.vignette
  document.body.className = key
  resize(); ui()
}

function goHome(instant) {
  const k = Math.tan(THREE.MathUtils.degToRad(30 / 2)) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const t = new THREE.Vector3(...HOME.target), p = new THREE.Vector3(...HOME.pos).sub(t).multiplyScalar(k).add(t)
  if (instant) { camera.position.copy(p); controls.target.copy(t) }
  else tween = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), p, t }
}
// the status line: live or snapshot, how many, how fresh; refreshed every second
function meta() {
  const d = fleet.data, n = fleet.list.length, air = fleet.list.filter((p) => !p.a.ground).length
  const ghosts = fleet.list.filter((p) => p.a.remembered).length
  const ago = Math.round(performance.now() / 1000 - fleet.updated)
  const status = fleet.live
    ? `<span class="live">● Live</span> · updated ${ago < 2 ? 'just now' : ago + ' s ago'}${poll.fails ? ' · reconnecting…' : ''}`
    : `Snapshot from ${new Date(d.captured * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} (live feed unavailable), looping`
  $('#meta').innerHTML = `${status}<br>${n} aircraft (${air} airborne, ${n - air} on the ground${ghosts ? `, ${ghosts} remembered` : ''})<br>` +
    (fleet.live ? `<span class="note">Planes are drawn ${DELAY} s behind live, so they can move smoothly.</span><br>` + '<span class="note">Faded labels are parked planes. Many switch their transponder off at the gate and are shown where they were last heard; gates fill in as planes arrive.</span><br>' : '') +
    `Aircraft: <a href="https://adsb.fi">adsb.fi</a> + <a href="https://adsb.lol">adsb.lol</a> · Routes: <a href="https://www.adsbdb.com">adsbdb</a> · Liveries: <a href="https://github.com/majonesmax/open-liveries">Open Liveries</a> · Cars: <a href="https://kenney.nl/assets/car-kit">Kenney</a> (CC0) · Map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Water: <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a>` +
    `<br><span class="note">Inspired by <a href="https://tinysfo.com">Tiny SFO</a> by <a href="https://eliot.sh">Eliot Hertenstein</a> (<a href="https://twitter.com/eiioth">@eiioth</a>)</span>`
}
setInterval(meta, 1000)
// the title bar's live dot (and, on desktop, a short status) stay visible while the menu is collapsed
function statusDot() {
  const ago = Math.round(performance.now() / 1000 - fleet.updated), bad = !fleet.live || poll.fails
  $('#dot').className = 'dot ' + (!fleet.live ? '' : poll.fails ? 'warn' : 'live')
  $('#stat').textContent = fleet.live ? (poll.fails ? 'Reconnecting…' : `Live · ${ago < 2 ? 'just now' : ago + ' s ago'}`) : 'Snapshot'
  $('#menu-toggle').setAttribute('aria-label', `JFK Diorama menu. ${bad ? 'Not live' : 'Live'}`)
}
setInterval(statusDot, 1000); statusDot()

// ---------------------------------------------------------------- menu, sheet, hint, touch quirks
{
  const panel = $('#panel'), toggle = $('#menu-toggle')
  const canHover = matchMedia('(hover: hover) and (pointer: fine)')
  let hoverT = 0, pinned = false
  const setOpen = (o) => { panel.classList.toggle('open', o); toggle.setAttribute('aria-expanded', String(o)); if (!o) pinned = false }
  const later = (o, ms) => { clearTimeout(hoverT); hoverT = setTimeout(() => setOpen(o), ms) }
  // desktop: drops down on hover (short delays so a passing mouse doesn't flicker) and on keyboard focus; a click pins it
  panel.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && canHover.matches) later(true, 120) })
  panel.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && canHover.matches && !pinned && !panel.contains(document.activeElement?.matches(':focus-visible') ? document.activeElement : null)) later(false, 350) })
  panel.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) { clearTimeout(hoverT); setOpen(true) } })
  panel.addEventListener('focusout', (e) => { if (!panel.contains(e.relatedTarget) && !pinned && !panel.matches(':hover')) later(false, 150) })
  toggle.addEventListener('click', () => {
    clearTimeout(hoverT)
    if (canHover.matches) { pinned = !panel.classList.contains('open') || !pinned; setOpen(pinned) } else setOpen(!panel.classList.contains('open'))
  })
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel.classList.contains('open')) { setOpen(false); toggle.focus() } })
  // touch: tapping outside closes it, and so does choosing an art style
  document.addEventListener('pointerdown', (e) => { if (!canHover.matches && !panel.contains(e.target)) setOpen(false) })
  for (const id of ['#styles', '#next']) $(id).addEventListener('click', () => { if (!canHover.matches) setOpen(false) })

  // bottom sheet controls (phones)
  const flight = $('#flight')
  $('#sheet-close').onclick = deselect
  $('#map-toggle').onclick = (e) => { const off = flight.classList.toggle('nomap'); e.currentTarget.setAttribute('aria-pressed', String(!off)); if (!off) minimap.redraw() }

  // hint text matches the device; on touch it fades after a while
  const hint = $('#hint')
  if (TOUCH) { hint.textContent = 'Drag to rotate · Two fingers to move and zoom · Tap a plane'; setTimeout(() => hint.classList.add('gone'), 9000) }

  // keep the page from scrolling, rubber-banding or zooming under the 3D view (iOS Safari ignores user-scalable=no)
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, (e) => e.preventDefault())
  document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('#menu-inner, #info') || e.touches.length > 1) e.preventDefault() }, { passive: false })
  let lastEnd = 0
  document.addEventListener('touchend', (e) => { const n = Date.now(); if (n - lastEnd < 350 && !e.target.closest?.('input, button, a')) e.preventDefault(); lastEnd = n }, { passive: false })
  document.addEventListener('contextmenu', (e) => { if (TOUCH) e.preventDefault() })
}

function ui() {
  $('#styles').replaceChildren(...Object.entries(STYLES).map(([k, s]) => btn(s.label, k === style, () => applyStyle(k))))
}
function btn(t, on, fn) { const b = document.createElement('button'); b.textContent = t; b.className = on ? 'on' : ''; b.onclick = fn; return b }

// A phone that can't keep up draws a little less sharply: one step down whenever a second and a half runs slow, but only as long as that helps.
const sharp = { k: 1, n: 0, sum: 0, before: 0, done: !TOUCH, last: 0 }
function watchSpeed(now) {
  const dt = now - sharp.last; sharp.last = now
  if (sharp.done || dt > 200 || now < 8000) { sharp.n = sharp.sum = 0; return } // not while loading, nor after a pause
  sharp.sum += dt; if (++sharp.n < 60) return
  const ms = sharp.sum / sharp.n; sharp.n = sharp.sum = 0
  if (sharp.before && ms > sharp.before * 0.93) { sharp.k /= 0.84; sharp.before = 0; sharp.done = true; resize(); return } // no faster (Low Power Mode, say): put it back and stop
  sharp.before = 0
  if (ms > 20.5 && sharp.k > 0.65) { sharp.before = ms; sharp.k *= 0.84; resize() }
}
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, TOUCH ? 1.5 : 2) * sharp.k, px = pixel
  renderer.setPixelRatio(1); renderer.setSize(Math.floor(w * dpr), Math.floor(h * dpr), false)
  const rt = px > 1 ? rtPixel : rtSmooth
  // pixel styles: one texel = `px` CSS pixels, regardless of the screen's density
  const div = px > 1 ? px : 1 / dpr
  rt.setSize(Math.floor(w / div), Math.floor(h / div))
  post.uniforms.t.value = rt.texture; post.uniforms.res.value.set(rt.width, rt.height)
  camera.aspect = w / h; camera.updateProjectionMatrix()
}
addEventListener('resize', resize)

// ---------------------------------------------------------------- easier camera controls
// fly the camera to look at `t` from `dist` away, keeping the current viewing direction
function flyTo(t, dist, ms = 700, on = null, dir = camera.position.clone().sub(controls.target).normalize()) { // on: a plane to keep up with
  dist = THREE.MathUtils.clamp(dist, controls.minDistance, controls.maxDistance)
  tween = { t0: performance.now(), ms, p0: camera.position.clone(), q0: controls.target.clone(), t: t.clone(), p: t.clone().addScaledVector(dir, dist), on, at: on?.m.position.clone() }
}
const zoomBy = (f) => flyTo(controls.target, camera.position.distanceTo(controls.target) * f, 450, following ? selected?.p : null)
let following = false
const follow = (on) => { following = on; document.querySelector('#info [data-act=follow]')?.classList.toggle('on', on) }
const resetView = () => { follow(false); goHome() }
// double-click: fly in on the spot under the pointer (the ground at the target's height)
function zoomInAt(x, y) {
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera)
  const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -controls.target.y), new THREE.Vector3())
  if (hit) flyTo(hit, camera.position.distanceTo(controls.target) * 0.4)
}
let lastDoubleTap = 0
canvas.addEventListener('dblclick', (e) => { if (performance.now() - lastDoubleTap > 600) zoomInAt(e.clientX, e.clientY) }) // touch double-taps are handled below
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea')) return
  if (e.key === '+' || e.key === '=') zoomBy(0.6)
  else if (e.key === '-' || e.key === '_') zoomBy(1.6)
  else if (e.key === '0' || e.key === 'Home') resetView()
  else if (e.key === 'Escape') deselect()
})
$('#zoom-in').onclick = () => zoomBy(0.6)
$('#zoom-out').onclick = () => zoomBy(1.6)
$('#zoom-reset').onclick = resetView

// click a plane: its details, its livery, and where it's going (route from adsbdb.com, by callsign)
const ray = new THREE.Raycaster()
const routes = new Map()
function routeFor(cs) {
  if (!cs || !/^[A-Z]{3}\d/.test(cs)) return Promise.resolve(null)
  if (!routes.has(cs)) routes.set(cs, fetch(`https://api.adsbdb.com/v0/callsign/${cs}`)
    .then((r) => (r.ok ? r.json() : null)).then((d) => d?.response?.flightroute ?? null).catch(() => null))
  return routes.get(cs)
}
const rad = THREE.MathUtils.degToRad
function geoOf(pos, geo) { // demo metres -> lat/lon
  const [lat0, lon0] = geo.origin
  return [lat0 - pos.z / 110540, lon0 + pos.x / (111320 * Math.cos(rad(lat0)))]
}
function deselect() { following = false; trails.solid.n = 0; trails.solid.done(); trails.solidP = null; selected = null; minimap.hide(); $('#flight').classList.remove('on') }
const place = (ap) => `<b>${ap.iata_code}</b> ${ap.municipality}`

async function select(p) {
  const a = p.a, geo = GEO, liv = p.m.userData.livery, info = $('#info')
  selected = { p }
  minimap.hide()
  const guessType = liv?.approx?.match(/,\s*([A-Z0-9]{3,4})$/)?.[1]
  const head = `<b>${a.cs || a.reg || a.hex}</b>${a.reg && a.cs ? ' · ' + a.reg : ''}<br>${a.desc || a.type || (guessType ? `${guessType} (approx)` : 'Unknown type')}`
  const tail = (liv ? `<div class="muted">Livery: ${liv.approx && liv.airline ? liv.airline : liv.name}${liv.special ? ' (special)' : ''}${liv.approx ? ` (approximate: ${liv.approx})` : ''} · Open Liveries</div>` : '') +
    '<div class="muted" id="fx"></div>' +
    (a.remembered ? '<div class="small muted">Its transponder went quiet at the gate, so it\'s shown where it was last heard.</div>' : '') +
    `<div class="row" style="margin-top:6px"><button data-act="zoom">Zoom to plane</button><button data-act="follow" class="${following ? 'on' : ''}">Follow</button></div>`
  info.style.display = 'block'; $('#flight').classList.add('on')
  info.innerHTML = `${head}<div class="route muted">Looking up route…</div>${tail}`
  refreshPanel()
  const r = await routeFor(a.cs)
  if (selected?.p !== p) return
  if (!r) { info.innerHTML = `${head}<div class="route muted">No route on file for this ${a.cs ? 'callsign' : 'aircraft'}.</div>${tail}`; refreshPanel(); return }
  const o = r.origin, d = r.destination, here = geo.airport
  const fromHere = o.iata_code === here, toHere = d.iata_code === here
  selected.route = { o, d, fromHere, toHere }
  const warn = !fromHere && !toHere && a.ground
    ? `<div class="warn">This flight number's usual route doesn't touch ${geo.name}, so it may be out of date today.</div>` : ''
  const [plat, plon] = geoOf(p.m.position, geo), stale = !fromHere && !toHere && a.ground
  const km = distanceKm([o.latitude, o.longitude], [d.latitude, d.longitude])
  minimap.show({
    from: { iata: o.iata_code, lat: o.latitude, lon: o.longitude }, to: { iata: d.iata_code, lat: d.latitude, lon: d.longitude },
    plane: [plat, plon, a.track || 0], stale,
    caption: `${Math.round(km).toLocaleString()} km great-circle` + (stale ? ' · <span class="mm-warn">usual route, may be out of date</span>' : ''),
  })
  info.innerHTML = `${head}<div class="route">${place(o)} → ${place(d)}</div>` +
    `${r.airline ? `<div class="muted">${r.airline.name}${r.callsign_iata ? ' ' + r.callsign_iata : ''}</div>` : ''}` +
    `<div class="status" id="st"></div><div class="muted" id="eta"></div>${warn}${tail}` +
    `<div class="muted small">Route: adsbdb.com (the usual route for this flight number)</div>`
  refreshPanel()
}
const mmss = (sec) => `${Math.floor(Math.round(sec) / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`
const dur = (sec) => { const m = Math.max(1, Math.round(sec / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min` }
// Time in the air / to go (estimates). Seen it take off or land -> the real time. Otherwise: total flight ~ 25 min of climb, descent and
// vectoring + great-circle distance at ~860 km/h (~465 kt), apportioned by how far along the route it is; time to go = distance left at its
// ground speed (floored at climb-out speeds, 430+ kt if it is still far off), plus up to 6 min of approach. A route that doesn't fit where the plane
// is (more than 25% + 50 km longer than the great circle via it) is stale, and then nothing is shown.
function etaLine(p, r) {
  const a = p.d ?? p.a, h = p.hist, now = performance.now() / 1000, n = h.length
  if (a.ground) {
    for (let i = n - HS; i > 0; i -= HS) if (h[i + 4] && !h[i - 1]) return now - h[i] < 50 + DELAY ? 'Just landed' : `Landed ~${dur(now - h[i])} ago` // the first ground point after the last airborne one
    return a.parked ? 'At the gate' : (a.gs || 0) >= 3 ? 'Taxiing' : 'On the ground'
  }
  const [lat, lon] = geoOf(p.m.position, GEO), here = [lat, lon], org = [r.o.latitude, r.o.longitude], dst = [r.d.latitude, r.d.longitude]
  if (![...org, ...dst].every(Number.isFinite)) return ''
  const d1 = distanceKm(org, here), d2 = distanceKm(here, dst)
  if (d1 + d2 > 1.25 * distanceKm(org, dst) + 50) return ''
  let up = ''
  for (let i = n - HS; i > 0; i -= HS) if (!h[i + 4] && h[i - 1]) { up = `In the air ${dur(now - (h[i] + h[i - HS]) / 2)}`; break } // seen leaving the ground
  if (!up) up = `In the air ~${dur(((0.42 + (d1 + d2) / 860) * 3600) * d1 / Math.max(d1 + d2, 1))}`
  const kt = d2 > 400 ? THREE.MathUtils.clamp(a.gs || 0, 430, 560) : THREE.MathUtils.clamp(a.gs || 0, 170, 560)
  return `${up} · ~${dur(Math.max((d2 / (kt * 1.852)) * 3600 + Math.min(6, d2 / 25) * 60, (a.alt_ft / 2200) * 60))} to go` // at least the time to descend (~2,200 ft/min)
}
// the parts of the panel that change with every report; the rest is built once
function refreshPanel() {
  const sel = selected?.p, fx = $('#fx')
  if (!sel || !fx) return
  const a = sel.d ?? sel.a, vs = a.vs || 0
  const f = sel.mo && !a.ground ? onFinal(sel.mo, jGround.runways) : null
  const landing = f && `Landing on runway ${f.runway} in ${mmss(f.sec)}`, where = landing && !$('#eta') ? landing : a.remembered ? `Parked · last heard ${ago(a.age)} ago` : a.ground ? 'On the ground'
    : Math.round(a.alt_ft).toLocaleString() + ' ft' + (vs > 300 ? ' ↑' : vs < -300 ? ' ↓' : '')
  fx.textContent = `${where} · ${Math.round(a.gs || 0)} kt · feed ${a.feed}`
  const r = selected.route
  if (!r) return
  const { o, d, fromHere, toHere } = r, st = $('#st'), eta = $('#eta')
  let status
  if (a.ground && fromHere) status = `${a.parked ? 'At the gate, departing' : 'Departing'} to ${d.municipality}`
  else if (a.ground && toHere) status = `Arrived from ${o.municipality}`
  else if (toHere) status = `Arriving from ${o.municipality}`
  else if (fromHere) status = `Departed for ${d.municipality}`
  else status = a.ground ? '' : `Passing over, ${o.municipality} to ${d.municipality}`
  if (st && st.textContent !== status) st.textContent = status
  const line = a.remembered ? '' : landing || etaLine(sel, r)
  if (eta && eta.textContent !== line) eta.textContent = line
}
fleet.onIngest = refreshPanel

// ---------------------------------------------------------------- watch the next landing
// Joins a plane once it is over the map (before that there is only cloud below it) and follows it to the end of its roll. If none is that close, waits for one (a small pill says so).
const JOIN = 42, TOO_LATE = 12 // s before touchdown
let waiting = false, watched = null
function nextLanding() { // the soonest one there is still time to join: { p, runway, sec, ux, uz }
  let best = null
  for (const p of fleet.list) { if (!p.mo?.live || p.a.remembered) continue; const f = onFinal(p.mo, jGround.runways); if (f && f.sec > TOO_LATE && (!best || f.sec < best.sec)) best = { p, ...f } }
  return best
}
function join({ p, ux, uz }) {
  waiting = false; watched = p
  const other = selected?.p !== p; if (other && selected) deselect()
  follow(true); if (other) select(p)
  // from behind and beside, on the side away from the terminals, so the airport is the backdrop
  const q = p.m.position, side = -uz * q.x + ux * q.z > 0 ? 1 : -1, tall = innerWidth < innerHeight
  flyTo(q, tall ? 420 : 300, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 2600, p, new THREE.Vector3(-ux * 0.86 - uz * side * 0.5, 0.24, -uz * 0.86 + ux * side * 0.5).normalize())
  tween.rise = Math.min(900, tween.p0.distanceTo(tween.p) * 0.22)
}
function landingTick() {
  const n = fleet.live ? nextLanding() : null, on = waiting || !!watched
  if (watched && (selected?.p !== watched || !following)) watched = null // the visitor went elsewhere
  if (watched && !(watched.mo.y > 0) && watched.mo.v < 16) { watched = null; follow(false) } // rolled out: leave the camera there
  if (waiting && n && n.sec <= JOIN) join(n)
  if (watched) refreshPanel() // its countdown
  $('#next').classList.toggle('on', on); $('#zoom-land').classList.toggle('on', on); $('#next').disabled = $('#zoom-land').disabled = !fleet.live
  $('#next-in').textContent = watched ? 'watching' : n ? `in ${mmss(n.sec)}` : ''
  $('#wait').classList.toggle('on', waiting)
  if (waiting) $('#wait-text').textContent = n ? `${n.p.a.cs || n.p.a.reg || 'Next plane'} lands in ${mmss(n.sec)}` : 'Waiting for the next arrival…'
}
const watchLanding = () => { if (waiting || watched) { waiting = false; if (watched) { watched = null; follow(false) } } else waiting = true; landingTick() }
$('#next').onclick = watchLanding; $('#zoom-land').onclick = watchLanding
$('#wait-stop').onclick = () => { waiting = false; landingTick() }
setInterval(landingTick, 500)

$('#info').addEventListener('click', (e) => {
  const act = e.target.dataset?.act, p = selected?.p
  if (!act || !p) return
  if (act === 'zoom') flyTo(p.m.position, Math.max(120, p.m.userData.size * 4), 900, p)
  if (act === 'follow') { follow(!following); if (following) flyTo(p.m.position, Math.min(camera.position.distanceTo(controls.target), 1500), 900, p) }
})
// Which plane is under the pointer: an exact hit on its model, else the nearest one within ~16 px of the
// pointer (planes are often only a few pixels long, so exact hits alone are fiddly).
const pv = new THREE.Vector3()
function pickPlane(x, y) {
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera)
  const hit = ray.intersectObjects(fleet.list.map((p) => p.m), true)[0]
  let o = hit?.object; while (o && !o.userData.ac) o = o.parent
  if (o) return fleet.list.find((q) => q.m === o)
  let best = null, bd = 16
  for (const p of fleet.list) {
    pv.copy(p.m.position).project(camera)
    if (pv.z > 1) continue
    const d = Math.hypot(((pv.x + 1) / 2) * innerWidth - x, ((1 - pv.y) / 2) * innerHeight - y)
    if (d < bd) { bd = d; best = p }
  }
  return best
}

// hover: pointer cursor + highlighted label over a plane; a grabbing hand while dragging
let hoverAt = null, hovered = null, dragging = false
canvas.addEventListener('pointermove', (e) => { if (!e.buttons) hoverAt = [e.clientX, e.clientY] })
canvas.addEventListener('pointerleave', () => { hoverAt = null; setHover(null) })
function setHover(p) {
  if (hovered === p) return
  hovered?.el.classList.remove('hover')
  hovered = p
  p?.el.classList.add('hover')
  canvas.style.cursor = dragging ? 'grabbing' : p ? 'pointer' : ''
}
function updateHover() { // once per frame at most
  if (!hoverAt || dragging) return
  setHover(pickPlane(...hoverAt)); hoverAt = null
}

// A tap is one pointer that goes down and up within a few px and < 500 ms; a second finger (pinch/pan) cancels it.
const touches = new Set()
let multi = false, downAt = 0, lastTap = null
canvas.addEventListener('pointerdown', (e) => {
  touches.add(e.pointerId); if (touches.size > 1) multi = true
  down = multi ? null : [e.clientX, e.clientY]; downAt = performance.now()
  dragging = true; canvas.style.cursor = 'grabbing'
})
addEventListener('pointerup', (e) => { touches.delete(e.pointerId); if (!touches.size) multi = false; dragging = false; canvas.style.cursor = hovered ? 'pointer' : '' })
addEventListener('pointercancel', (e) => { touches.delete(e.pointerId); if (!touches.size) multi = false; down = null; dragging = false })
canvas.addEventListener('pointerup', (e) => {
  const slop = e.pointerType === 'mouse' ? 4 : 10
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > slop) return
  if (e.pointerType !== 'mouse') {
    if (performance.now() - downAt > 500) return // a long press is not a tap
    const now = performance.now()
    if (lastTap && now - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) { // double-tap: zoom in like a double-click
      lastTap = null; lastDoubleTap = now; zoomInAt(e.clientX, e.clientY); return
    }
    lastTap = { t: now, x: e.clientX, y: e.clientY }
  }
  const p = pickPlane(e.clientX, e.clientY)
  if (p) select(p); else deselect()
})


// ---------------------------------------------------------------- loop
const tmp = new THREE.Vector3(), t0 = performance.now()
// debug: ?probe orbits the camera and logs how much each frame differs from the last (flash finder).
// ?off=clouds,cast,sky,post hides parts to bisect.
const off = new Set((params.get('off') || '').split(','))
let probe = null
if (params.has('probe')) {
  controls.autoRotate = true; controls.autoRotateSpeed = 30
  const gl = renderer.getContext(), W0 = 160, H0 = 100
  let prev = null, n = 0
  const probeOut = []
  probe = () => {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
    const cur = new Float32Array(W0 * H0)
    for (let j = 0; j < H0; j++) for (let i = 0; i < W0; i++) {
      const k = (Math.floor(j * h / H0) * w + Math.floor(i * w / W0)) * 4
      cur[j * W0 + i] = (px[k] + px[k + 1] + px[k + 2]) / 3
    }
    let diff = 0, mean = 0, big = 0
    for (let i = 0; i < cur.length; i++) { mean += cur[i]; if (prev) { const d = Math.abs(cur[i] - prev[i]); diff += d; if (d > 60) big++ } }
    probeOut.push(`PROBE ${n++} mean=${(mean / cur.length).toFixed(1)} diff=${(diff / cur.length).toFixed(2)} big=${big} camY=${camera.position.y.toFixed(0)} near=${camera.near.toFixed(2)}`)
    prev = cur
    document.title = probeOut.slice(-400).join('|')
  }
}
// Panning stops short of the data edge (the camera moves with the target, so the view slides rather than tilts).
function keepInside(t, cam) {
  const { box, r } = jfkWorld.userData.bank, m = PAN_MARGIN
  let x = THREE.MathUtils.clamp(t.x, box[0] + m, box[2] - m), z = THREE.MathUtils.clamp(t.z, box[1] + m, box[3] - m)
  const d = Math.hypot(x, z), R = r - m
  if (d > R) { x *= R / d; z *= R / d }
  if (x !== t.x || z !== t.z) { cam.x += x - t.x; cam.z += z - t.z; t.x = x; t.z = z }
  // Zoomed far out, look down more steeply rather than from low over the cloud bank: the camera stays within
  // MAX_REACH (horizontally) of what it looks at, at the same distance.
  const ox = cam.x - t.x, oz = cam.z - t.z, h = Math.hypot(ox, oz), dist = cam.distanceTo(t)
  if (h > MAX_REACH && dist > MAX_REACH) {
    cam.x = t.x + (ox / h) * MAX_REACH; cam.z = t.z + (oz / h) * MAX_REACH
    cam.y = t.y + Math.sqrt(dist * dist - MAX_REACH * MAX_REACH)
  }
}
// Trail lines, after the planes have moved. Each ends at the plane's drawn position, so it stays attached through dead reckoning.
// Every vertex is kept TRAIL_UP m above the ground (the ribbon shader lifts its own edges too), so a line never dips under the flat layers.
const trailFade = (x, z) => 1 - THREE.MathUtils.smoothstep(jfkWorld.userData.bank.sd(x, z), 0, TRAIL_FADE) // into the cloud bank
const floorAt = (x, z) => jfkWorld.userData.heightAt(x, z) + TRAIL_UP
function updateTrails(now, nowS) {
  const { solid, amb } = trails
  if (now - trails.ambT > 100) { // ~10x/s is plenty for the faint ones
    trails.ambT = now; amb.clear()
    for (const p of fleet.list) {
      const h = p.hist, c = p.m.position
      if ((p.d ?? p.a).ground || p.a.remembered || p === selected?.p || !h.length) continue
      const t0 = (fleet.live ? nowS - DELAY : p.tRef) - TRAIL_WIN
      let i = h.length - HS; while (i > 0 && h[i - HS] >= t0) i -= HS // newest first: only the last ~75 s are walked
      i = Math.max(0, i - HS)
      let px = 0, py = 0, pz = 0, pa = 0, have = false
      for (; i <= h.length; i += HS) {
        const last = i === h.length, x = last ? c.x : h[i + 1], z = last ? c.z : h[i + 3], f = trailFade(x, z)
        const y = Math.max(last ? c.y : h[i + 4] ? 0 : h[i + 2], floorAt(x, z)), al = last ? f : Math.max(0, (h[i] - t0) / TRAIL_WIN) * f
        if (have) amb.seg(px, py, pz, x, y, z, pa, al)
        px = x; py = y; pz = z; pa = al; have = true
      }
    }
    amb.done()
  }
  const sel = selected?.p
  if (!sel) return
  // the track's body only changes when a point is added (or the history is replaced); just its last segment follows the plane
  const h = sel.hist, c = sel.m.position, n = h.length
  if (trails.solidP !== sel || trails.solidN !== n || trails.solidH !== h) {
    trails.solidP = sel; trails.solidN = n; trails.solidH = h; solid.clear()
    let px = 0, py = 0, pz = 0, pa = 0
    for (let i = 0; i < n; i += HS) {
      const x = h[i + 1], z = h[i + 3], f = trailFade(x, z), y = h[i + 4] ? floorAt(x, z) : Math.max(h[i + 2], floorAt(x, z))
      if (i) solid.seg(px, py, pz, x, y, z, pa, f)
      px = x; py = y; pz = z; pa = f
    }
    trails.solidBody = solid.n; trails.solidLast = n ? [px, py, pz, pa] : null
  }
  solid.n = trails.solidBody
  const L = trails.solidLast
  if (L) solid.seg(L[0], L[1], L[2], c.x, (sel.d ?? sel.a).ground ? floorAt(c.x, c.z) : Math.max(c.y, floorAt(c.x, c.z)), c.z, L[3], trailFade(c.x, c.z))
  solid.done()
}
// Plane names: where they would pile up (low views especially) the more useful one stays: the chosen plane, then moving before parked, then nearer.
// One that is already showing gets a head start, so they don't flicker.
const labelOrder = [], labelBox = []
function placeLabels(signs) {
  labelOrder.length = labelBox.length = 0
  for (const [x, y, w] of signs) labelBox.push([x, y + 3, w, 24]) // terminal signs come first: [middle x, y, half width, reach up or down]
  for (const p of fleet.list) if (p.lx !== null && p.lx !== undefined) { p.lw ||= p.el.offsetWidth || 0; p.lp = (p === selected?.p ? -1e9 : 0) + (p.a.parked || p.a.remembered ? 1500 : 0) + p.ld * (p.lshown ? 0.8 : 1); labelOrder.push(p) }
  labelOrder.sort((a, b) => a.lp - b.lp)
  for (const p of fleet.list) p.lnext = false
  for (const p of labelOrder) { const w = (p.lw || 90) / 2 + 2; if (labelBox.some((q) => Math.abs(q[0] - p.lx) < w + q[2] && Math.abs(q[1] - p.ly) < q[3])) continue; labelBox.push([p.lx, p.ly, w, 15]); p.lnext = true }
  for (const p of fleet.list) {
    if (p.lnext) { p.el.style.left = `${p.lx}px`; p.el.style.top = `${p.ly}px` }
    if (p.lnext !== p.lshown) { p.lshown = p.lnext; p.el.style.display = p.lnext ? 'block' : 'none'; p.lw = 0 }
  }
}
function frame(now) {
  if (!probe && !frame.bench) requestAnimationFrame(frame)
  if (!frame.bench) watchSpeed(now)
  if (tween) {
    const k = Math.min(1, (now - tween.t0) / (tween.ms ?? 1600)), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
    if (tween.on) { const m = tween.on.m.position; tween.t.add(m).sub(tween.at); tween.p.add(m).sub(tween.at); tween.at.copy(m) } // the plane flies on meanwhile
    camera.position.lerpVectors(tween.p0, tween.p, e); controls.target.lerpVectors(tween.q0, tween.t, e)
    if (tween.rise) camera.position.y += tween.rise * Math.sin(Math.PI * e) // up and over
    if (k === 1) tween = null
  }
  if (following && selected && !tween) {
    const d = selected.p.m.position.clone().sub(controls.target)
    controls.target.add(d); camera.position.add(d)
  }
  controls.update()
  if (!following) keepInside(controls.target, camera.position)
  const W = jfkWorld, cp = camera.position, tg = controls.target
  const floor = Math.max(W.userData.heightAt(cp.x, cp.z), W.userData.roof.get(cp.x, cp.z)) + 15
  if (cp.y < floor) cp.y = floor
  const tFloor = W.userData.heightAt(tg.x, tg.z)
  if (tg.y < tFloor) tg.y = tFloor
  const dist = camera.position.distanceTo(controls.target)
  // Depth precision: 24 bits spread over near..far. Zoomed out the nearest thing is at least ~ (camera height - 4.5 km of cloud/planes) away,
  // so near can be thousands of metres there (0.01 m resolution at 9 km instead of ~1 m); far only has to reach the sky dome and the data edge.
  camera.near = Math.max(1, dist / 2000, (camera.position.y - 4500) * 0.5); camera.far = Math.max(60000, dist * 8); camera.updateProjectionMatrix()
  const den = 1 / (dist * 5 + 30000) * STYLES[style].fogMul
  worldMat.uniforms.uFogDen.value = den; scene.fog.density = den
  worldMat.uniforms.uCam.value.copy(camera.position)
  sky.position.copy(camera.position); sky.scale.setScalar(camera.far * 0.9)
  const S = STYLES[style], clouds = W.userData.clouds
  clouds.update(camera.position, (now - t0) / 1000, den, [7, 2]) // wind: ~7 m/s from the west
  clouds.mesh.visible = !off.has('clouds'); sky.visible = !off.has('sky')
  clouds.shadowsFor(S.sun, S.shadow, worldMat.uniforms.uShadows.value)

  // aircraft: live ones fly planned legs (motion.js), a snapshot's by dead reckoning (fleet.position), a minimum on-screen size, labels
  const H = innerHeight, nowS = now / 1000
  const tanF = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  fleet.lights.tick((now - t0) / 1000, (pixel > 1 ? rtPixel : rtSmooth).height)
  airtrain?.tick(now, S)
  traffic.tick(now, camera, S, (pixel > 1 ? rtPixel : rtSmooth).height)
  fleet.space()
  fleet.list.forEach((p) => {
    fleet.position(p, nowS, p.m.position)
    if (p.mo) { p.m.rotation.y = p.yaw; p.m.rotation.z = p.pitch }
    else {
    let dy = p.yaw - p.m.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); p.m.rotation.y += dy * 0.08 // turn smoothly
    p.m.rotation.z += ((p.pitch || 0) - p.m.rotation.z) * 0.05 // pitch up / down smoothly
    }
    const d = camera.position.distanceTo(p.m.position), size = Math.max(p.m.userData.size, 28)
    const minPx = p.mo ? 14 + 6 * THREE.MathUtils.smoothstep(p.mo.y, 0, 90) : p.a.ground ? 14 : 20
    const vis = p.mo ? (p.hidden ? 0 : p.mo.vis * p.mo.vis * (3 - 2 * p.mo.vis)) : p.hidden ? 0 : 1 // fading in or out (new, or moved after a gap in its reports)
    if (p.lod === undefined || p.lodOf !== p.m.children[0]) { p.lodOf = p.m.children[0]; p.hi = p.lo = null; p.m.traverse((o) => { if (o.name === 'hi') p.hi = o; else if (o.name === 'lo') p.lo = o }); p.lod = -1 }
    if (p.hi) { const px = size * H / (2 * tanF * d), full = px > (TOUCH ? 170 : 130) * (p.lod === 1 ? 0.85 : 1) ? 1 : 0; if (full !== p.lod) { p.lod = full; p.hi.visible = !!full; p.lo.visible = !full } } // the detailed model only when it is big enough to tell
    p.m.visible = vis > 0.01; p.m.scale.setScalar(Math.max(1, (minPx * d * 2 * tanF) / (H * size)) * Math.max(vis, 0.01))
    if (!p.spin) { p.spin = []; p.m.traverse((o) => o.userData.spin && p.spin.push(o)) } // rotors, found once per model
    for (const o of p.spin) o.rotation.y += 0.5
    if (p.shadow) {
      const sun = STYLES[style].sun, cast = STYLES[style].cast && p.m.position.y < 900 && vis > 0.01
      p.shadow.visible = !!cast
      if (cast) {
        const kx = sun[0] / sun[1], kz = sun[2] / sun[1], g = W.userData.heightAt(p.m.position.x, p.m.position.z) + 1.1
        p.m.updateMatrix()
        p.shadow.matrix.set(1, -kx, 0, kx * g, 0, 0, 0, g, 0, -kz, 1, kz * g, 0, 0, 0, 1).multiply(p.m.matrix)
        p.shadow.matrixWorldNeedsUpdate = true
      }
    }
    tmp.copy(p.m.position).project(camera)
    const show = vis > 0.5 && (!(p.d ?? p.a).ground || d < 2500)
    p.lx = show && tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05 ? (tmp.x + 1) / 2 * innerWidth : null; p.ly = (1 - tmp.y) / 2 * H; p.ld = d
  })
  ramp?.tick(now, fleet, S, camera.position)
  const placed = [] // terminal signs: hidden off-screen or behind a higher-ranked sign, faded out when far away
  for (const t of terminalSigns) {
    tmp.copy(t.pos).project(camera)
    const d = camera.position.distanceTo(t.pos), op = THREE.MathUtils.clamp((9000 - d) / 3000, 0, 1)
    const x = (tmp.x + 1) / 2 * innerWidth, y = (1 - tmp.y) / 2 * H, w = (t.w ??= t.el.offsetWidth || 90) / 2 + 4
    const clash = placed.some((q) => Math.abs(q[0] - x) < w + q[2] && Math.abs(q[1] - y) < 34)
    if (tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1 && op > 0 && !clash) {
      t.el.style.display = 'block'; t.el.style.opacity = op
      t.el.style.left = `${x}px`; t.el.style.top = `${y}px`; placed.push([x, y, w])
      if (!t.w || t.w < 10) t.w = t.el.offsetWidth
    } else t.el.style.display = 'none'
  }
  placeLabels(placed)
  updateTrails(now, nowS)
  updateHover()

  castMat.visible = !off.has('cast')
  const rt = pixel > 1 ? rtPixel : rtSmooth
  trailRes.set(rt.width, rt.height)
  renderer.setRenderTarget(rt); renderer.render(scene, camera)
  renderer.setRenderTarget(null); renderer.render(postScene, postCam)
  if (probe) probe()
}

if (params.has('debug')) window.__bench = { // scripts/check/phone.mjs
  w: jfkWorld, set: (k, v) => { post.uniforms[k].value = v }, size: () => { const r = pixel > 1 ? rtPixel : rtSmooth; return `${r.width}x${r.height}` },
  time(n) { const gl = renderer.getContext(), px = new Uint8Array(4), js = [], all = []; let t = performance.now(); for (let i = 0; i < n; i++) { const a = performance.now(); t += 16.7; frame.bench = true; frame(t); const b = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); js.push(b - a); all.push(performance.now() - a) } frame.bench = false; const m = (l) => +l.sort((x, y) => x - y)[l.length >> 1].toFixed(2); return { frame: m(all), script: m(js), calls: renderer.info.render.calls } },
}
applyStyle(style)
worldMat.uniforms.uOriginElev.value = 0; worldMat.uniforms.uWaterOn.value = 1
scene.add(jfkWorld)
goHome(true); meta()
$('#loading').remove()
if (params.get('cam')) { // debug: ?cam=x,y,z,tx,ty,tz
  const c = params.get('cam').split(',').map(Number)
  camera.position.set(c[0], c[1], c[2]); controls.target.set(c[3], c[4], c[5])
}
if (probe) for (let i = 0; i <= Number(params.get('stop') ?? 119); i++) frame(t0 + 2000 + i * 33) // orbit ~3° per frame
if (probe && params.has('stop')) { const m = document.createElement('meta'); m.name = 'frame'; m.content = canvas.toDataURL('image/png'); document.head.append(m) }
else requestAnimationFrame(frame)
if (!probe) createLiveries()
  .then(async (lib) => {
    liveriesLib = lib
    await paintFleet(fleet, lib)
    if (params.get('select')) { const p = fleet.list.find((q) => q.a.cs === params.get('select')); if (p) select(p) } // debug
  })
  .catch((e) => console.warn('Open Liveries unavailable', e))

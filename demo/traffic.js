// Cars on the OSM roads. Models: Kenney's Car Kit (CC0), baked by scripts/bake_cars.py into models/cars/ (one binary, vertex
// colours, no textures). Rendering: one InstancedMesh per model for cars close enough to see detail, plus ONE box-shaped
// InstancedMesh for cars that cover only a few pixels; night headlights/tail lights are one Points object with one shared
// shader. Simulation: a directed graph from the roads' shared node ids, right-hand lanes at the offsets markings.js paints,
// IDM car-following per lane, an errand per car (a terminal, then out). All state is in typed arrays; nothing allocates per frame.
import * as THREE from 'three'
import { laneOffsets, laneLine } from './roads.js'
import { mergeRunways } from './markings.js'

const params = new URLSearchParams(location.search)
const DRIVE = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'service'])
// highway class -> [free speed m/s, density per lane-km (relative)]
const CLASS = {
  motorway: [24, 1], trunk: [16, 0.5], primary: [14, 0.3], secondary: [11.5, 0.2], tertiary: [10, 0.12], unclassified: [9, 0.05], residential: [8, 0.04],
  living_street: [5, 0.02], service: [6.5, 0.015], motorway_link: [14, 0.25], trunk_link: [12, 0.25], primary_link: [11, 0.2], secondary_link: [10, 0.15], tertiary_link: [9, 0.1],
}
// edge categories (for the vehicle mix): 0 expressway, 1 arterial, 2 service, 3 terminal-area road
const MIX = [ // sedan suv taxi van pickup box police bus
  [30, 24, 8, 8, 6, 8, 1, 3],
  [32, 22, 10, 8, 8, 6, 1, 3],
  [15, 12, 3, 18, 22, 25, 1, 4],
  [14, 12, 36, 12, 2, 4, 3, 17],
]
// Every car has an errand: drive to one terminal's kerb, maybe stop there, then leave the airport (or, for some, just pass through).
const TERMINALS = [['t1', -960, -190], ['t4', -400, -300], ['t5', 90, -520], ['t6', -250, -640], ['t8', -1050, -580]] // [name, x, z] of the entrance side (New Terminal One isn't open)
const EXIT = TERMINALS.length, OUTSIDE = 2600 // m from the middle of the airport: anywhere beyond counts as having left
const PAINT = [['#ececec', 28], ['#33363d', 22], ['#7a7e86', 14], ['#bcc0c6', 16], ['#2c4f8f', 7], ['#a8262b', 7], ['#2f5d46', 3], ['#b79c6e', 3]]
const TAXI = '#f7c01a'
const FAR = { bus: '#c8d2e6', police: '#1a1d24' } // box colour of the types whose paint doesn't vary
const NAMES = ['sedan', 'suv', 'taxi', 'van', 'pickup', 'box', 'police', 'bus']

// IDM car-following
const A_MAX = 1.8, B_COMF = 2.5, T_GAP = 1.25, S0 = 2.2, B_APP = 2.2, BLEND = 10, FULL_PX = 8, MIN_PX = 3.4

const shared = { uBlue: { value: 0 } }
function carMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBlue = shared.uBlue
    sh.vertexShader = sh.vertexShader
      .replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\nattribute float aPaint;\nuniform float uBlue;')
      .replace('vColor.xyz *= instanceColor.xyz;', 'vColor.xyz *= mix(vec3(1.0), instanceColor.xyz, aPaint);')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.xyz = mix(vColor.xyz, vec3(0.45, 0.72, 1.0) * (0.12 + 1.1 * dot(vColor.xyz, vec3(0.333))), uBlue);')
  }
  return m
}
// headlights and tail lights: world-space points, sized in pixels from their distance; additive, night only
const lightMat = new THREE.ShaderMaterial({
  uniforms: { uViewH: { value: 800 }, uPR: { value: 1 } },
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  vertexShader: /* glsl */`
    uniform float uViewH, uPR; attribute vec3 aCol; varying vec3 vCol; varying float vA;
    void main() {
      vec4 mv = viewMatrix * vec4(position, 1.);
      float ppm = projectionMatrix[1][1] * uViewH * .5 / max(-mv.z, 1.);
      float px = clamp(1.5 * ppm, 2.2, 16.);
      vCol = aCol; vA = smoothstep(2.2, 4., px);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = px * uPR;
    }`,
  fragmentShader: /* glsl */`
    varying vec3 vCol; varying float vA;
    void main() {
      float d = length(gl_PointCoord - .5) * 2.;
      float a = smoothstep(1., .2, d);
      if (a <= 0.) discard;
      gl_FragColor = vec4(vCol * (.8 + .4 * vA) * a, a);
    }`,
})

// Airside pavement test (precomputed once, spatial grid). Returns (x, z) => metres from the nearest apron / taxiway / runway
// surface: <= 0 on it, NEAR + 1 when farther than NEAR. Taxiways are markings.js's 23 m ribbons, runways the merged 61 m rectangles.
function buildAirside(apFeatures, features, runways) {
  const CELL = 64, NEAR = 40
  const key = (i, j) => i * 65536 + j
  const segG = new Map(), polyG = new Map()
  const add = (g, i, j, o) => { const k = key(i, j); let a = g.get(k); if (!a) g.set(k, a = []); a.push(o) }
  const cells = (x0, z0, x1, z1, pad, fn) => { for (let i = Math.floor((x0 - pad) / CELL); i <= Math.floor((x1 + pad) / CELL); i++) for (let j = Math.floor((z0 - pad) / CELL); j <= Math.floor((z1 + pad) / CELL); j++) fn(i, j) }
  const strips = [] // [ax,az,bx,bz,halfWidth]
  const addStrip = (a, b, hw) => { const s = [a[0], a[1], b[0], b[1], hw]; cells(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), hw + NEAR, (i, j) => add(segG, i, j, s)) }
  for (const f of apFeatures) if (f.k === 'taxiway' && f.p?.length > 1) for (let i = 0; i < f.p.length - 1; i++) addStrip(f.p[i], f.p[i + 1], 11.5)
  for (const r of runways) addStrip(r.p0, r.p1, r.w / 2)
  const polys = []
  const addPoly = (ring, holes) => {
    const rings = [ring, ...holes]; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9
    for (const [x, z] of ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z) }
    const P = { rings }; cells(x0, z0, x1, z1, NEAR, (i, j) => add(polyG, i, j, P))
  }
  for (const f of apFeatures) if (f.k === 'apron' && f.closed && f.p?.length > 3) addPoly(f.p.slice(0, -1), [])
  for (const f of features) if (f.k === 'apron' && f.ring?.length > 2) addPoly(f.ring[0][0] === f.ring.at(-1)[0] && f.ring[0][1] === f.ring.at(-1)[1] ? f.ring.slice(0, -1) : f.ring, f.holes || [])
  const segDist = (px, pz, s) => { const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz; let t = l2 ? ((px - s[0]) * dx + (pz - s[1]) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(px - s[0] - t * dx, pz - s[1] - t * dz) }
  // distance (m) from a point to the nearest airside pavement edge; <= 0 on it, NEAR+ if far
  return (x, z) => {
    const k = key(Math.floor(x / CELL), Math.floor(z / CELL)); let d = NEAR + 1
    const ss = segG.get(k); if (ss) for (const s of ss) d = Math.min(d, segDist(x, z, s) - s[4])
    const ps = polyG.get(k)
    if (ps) for (const P of ps) {
      let c = false, e = 1e9
      for (const r of P.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[i], b = r[j]
        if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c
        if (e > d) e = Math.min(e, segDist(x, z, [a[0], a[1], b[0], b[1]]))
      }
      d = Math.min(d, c ? -1 : e)
    }
    return d
  }
}

// Solid building footprint test (spatial grid). Returns true if (x, y, z) lies inside a building/terminal/hangar/garage
// polygon whose roof sits above y, so cars driving under covered overhangs or canopies never clip visibly through walls.
function buildBuildings(apFeatures, features) {
  const CELL = 64, key = (i, j) => i * 65536 + j
  const G = new Map(), KIND = new Set(['building', 'terminal', 'hangar', 'garage'])
  const addPoly = (ring, holes, h) => {
    const r = ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring
    if (r.length < 3) return
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9
    for (const [x, z] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z }
    const P = { rings: [r, ...holes], x0, x1, z0, z1, h }
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = key(i, j); let a = G.get(k); if (!a) G.set(k, a = []); a.push(P)
      }
  }
  for (const f of apFeatures) if (KIND.has(f.k) && f.closed && f.p?.length > 3) addPoly(f.p, [], f.k === 'terminal' ? (f.h > 8 ? f.h : 22) : f.k === 'hangar' ? Math.max(f.h || 0, 18) : (f.h || 7))
  for (const f of features) if (KIND.has(f.k) && f.ring?.length > 2) addPoly(f.ring, f.holes || [], f.k === 'terminal' ? (f.h > 8 ? f.h : 22) : f.k === 'hangar' ? Math.max(f.h || 0, 18) : (f.h || 7))
  return (x, y, z) => {
    const ps = G.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!ps) return false
    for (let p = 0; p < ps.length; p++) {
      const P = ps[p]
      if (y > P.h + 0.5 || x < P.x0 || x > P.x1 || z < P.z0 || z > P.z1) continue
      let c = false
      for (let ri = 0; ri < P.rings.length; ri++) {
        const r = P.rings[ri]
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const a = r[i], b = r[j]
          if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c
        }
      }
      if (c) return true
    }
    return false
  }
}

export function createTraffic(world, features, apFeatures, opts = {}) {
  const grp = new THREE.Group(); grp.name = 'traffic'
  const tr = { grp, tick() {}, stats: null }
  if (params.get('traffic') === 'off') return tr
  const mobile = !!opts.mobile || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || innerWidth < 700
  const CAP = Math.max(0, Math.min(2500, Number(params.get('cars')) || (mobile ? 450 : 1200)))
  const sd = world.userData.bank.sd

  fetch(new URL('./models/cars/cars.json', import.meta.url)).then((r) => r.json()).then(async (index) => {
    const bin = await (await fetch(new URL('./models/cars/cars.bin', import.meta.url))).arrayBuffer()
    // wait until the page is idle before the (synchronous) graph build, so the first frames aren't held up
    await new Promise((res) => (window.requestIdleCallback ? requestIdleCallback(res, { timeout: 1500 }) : setTimeout(res, 300)))
    start(index, bin)
  }).catch((e) => console.warn('Traffic unavailable', e))

  function start(index, bin) {
    const tb = performance.now()
    // ------------------------------------------------------------ models -> instanced meshes
    const NT = index.length, TL = new Float32Array(NT), TW = new Float32Array(NT), TH = new Float32Array(NT)
    const meshes = [], mat = carMaterial(), lin = new Float32Array(256)
    const c3 = new THREE.Color()
    for (let i = 0; i < 256; i++) { c3.setRGB(i / 255, 0, 0, THREE.SRGBColorSpace); lin[i] = c3.r }
    index.forEach((m, t) => {
      TL[t] = m.len; TW[t] = m.wid; TH[t] = m.hgt
      let o = m.off
      const pos = new Float32Array(bin, o, m.n * 3); o += m.n * 12
      const col8 = new Uint8Array(bin, o, m.n * 3); o += m.n * 3
      const pnt8 = new Uint8Array(bin, o, m.n); o += m.n; o = (o + 3) & ~3
      const idx = new Uint16Array(bin, o, m.m * 3)
      const col = new Float32Array(m.n * 3), paint = new Float32Array(m.n)
      for (let i = 0; i < col.length; i++) col[i] = lin[col8[i]]
      for (let i = 0; i < m.n; i++) paint[i] = pnt8[i]
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3))
      g.setAttribute('aPaint', new THREE.BufferAttribute(paint, 1)); g.setIndex(new THREE.BufferAttribute(idx.slice(), 1))
      meshes.push(makeInstanced(g, mat, CAP))
    })
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
    box.deleteAttribute('uv'); box.setAttribute('color', new THREE.BufferAttribute(new Float32Array(24 * 3).fill(1), 3)); box.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(24).fill(1), 1))
    const far = makeInstanced(box, mat, CAP * 2); meshes.push(far)
    for (const m of meshes) grp.add(m)

    function makeInstanced(g, material, n) {
      const m = new THREE.InstancedMesh(g, material, n)
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage)
      m.frustumCulled = false; m.count = 0; m.renderOrder = 1
      return m
    }

    // night lights: 4 points per car (2 head, 2 tail)
    const LP = new Float32Array(CAP * 12), LC = new Float32Array(CAP * 12)
    for (let i = 0; i < CAP; i++) for (let k = 0; k < 4; k++) LC.set(k < 2 ? [1, 0.92, 0.72] : [1, 0.1, 0.06], i * 12 + k * 3)
    const lg = new THREE.BufferGeometry()
    const lpa = new THREE.BufferAttribute(LP, 3).setUsage(THREE.DynamicDrawUsage)
    lg.setAttribute('position', lpa); lg.setAttribute('aCol', new THREE.BufferAttribute(LC, 3)); lg.setDrawRange(0, 0)
    const lights = new THREE.Points(lg, lightMat); lights.frustumCulled = false; lights.renderOrder = 6; lights.visible = false
    grp.add(lights)

    // ------------------------------------------------------------ road graph
    const ways = features.filter((f) => f.k === 'road' && DRIVE.has(f.hw) && !f.tunnel && f.line.length > 1 && f.nodes?.length === f.line.length && Math.hypot(...f.line[0]) < 4200)
    const terms = [
      ...apFeatures.filter((f) => f.k === 'terminal' && f.p?.length).map((f) => f.p),
      ...features.filter((f) => f.k === 'terminal' && f.ring?.length).map((f) => f.ring),
    ].map((p) => { const n = p.length; return [p.reduce((s, q) => s + q[0], 0) / n, p.reduce((s, q) => s + q[1], 0) / n] })
    // ---- keep cars off the tarmac. Excluded from the graph: segments lying on aprons/taxiways/runways, and airside service roads
    // (OSM highway=service carries no airside tag and the aerodrome boundary isn't in the data, so: service ways mostly within
    // 40 m of pavement; whole service-road networks that are mostly such ways; service roads far from the terminals that
    // pavement surrounds on most sides). Landside roads, expressways and bridges keep their traffic.
    // TODO (later): the excluded airside service roads (tr.airside.ways) could carry airport ground vehicles (tugs, fuel trucks, belt loaders).
    // taxiway overpass decks and ramps are not ground pavement: roads and cars pass under them
    const flatPave = buildAirside(apFeatures, features, mergeRunways(apFeatures)), pave = opts.overpass ? (x, z) => (opts.overpass.isElevated(x, z) ? 41 : flatPave(x, z)) : flatPave
    const inBldg = buildBuildings(apFeatures, features)
    const air = new Set(), densify = (line, step) => {
      const q = []
      for (let i = 0; i < line.length - 1; i++) { const a = line[i], b = line[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) q.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) }
      q.push(line.at(-1)); return q
    }
    const frac = (pts) => { let on = 0, near = 0; for (const p of pts) { const d = pave(p[0], p[1]); if (d < 2) on++; if (d < 40) near++ } return [on / pts.length, near / pts.length] }
    const svc = ways.filter((w) => w.hw === 'service'), isAir = new Set()
    for (const w of svc) if (frac(densify(w.line, 6))[1] >= 0.6) isAir.add(w)
    { // service networks (connected through shared nodes) that are mostly airside are airside as a whole, unless they touch no public road
      const pubN = new Set(); for (const w of ways) if (w.hw !== 'service') for (const id of w.nodes) pubN.add(id)
      const par = new Map(), find = (a) => { while (par.get(a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a) } return a }
      for (const w of svc) for (const id of w.nodes) if (!par.has(id)) par.set(id, id)
      for (const w of svc) for (let i = 1; i < w.nodes.length; i++) par.set(find(w.nodes[i]), find(w.nodes[0]))
      const comps = new Map()
      for (const w of svc) { const r = find(w.nodes[0]); let c = comps.get(r); if (!c) comps.set(r, c = { ws: [], ex: 0, pub: false }); c.ws.push(w); if (isAir.has(w)) c.ex++; if (w.nodes.some((id) => pubN.has(id))) c.pub = true }
      for (const c of comps.values()) if (c.ex / c.ws.length >= 0.25 || (!c.pub && c.ex >= 1)) for (const w of c.ws) air.add(w)
      for (const w of isAir) air.add(w)
      // surrounded by pavement (>= 11 of 16 directions hit it within 360 m) and not near a terminal: airside
      for (const w of svc) {
        if (air.has(w)) continue
        const m = w.line[w.line.length >> 1]
        if (terms.some((t) => Math.hypot(t[0] - m[0], t[1] - m[1]) < 450)) continue
        let hit = 0
        for (let a = 0; a < 16; a++) { const cx = Math.cos(a * Math.PI / 8), cz = Math.sin(a * Math.PI / 8); for (let r = 12; r <= 360; r += 12) if (pave(m[0] + cx * r, m[1] + cz * r) < 2) { hit++; break } }
        if (hit >= 11) air.add(w)
      }
    }
    const airside = { ways: [...air], pavement: 0, segments: 0, total: 0 }
    const occ = new Map()
    for (const w of ways) for (const id of w.nodes) occ.set(id, (occ.get(id) || 0) + 1)
    const nodes = new Map(), E = []
    const node = (id, p) => { let n = nodes.get(id); if (!n) nodes.set(id, n = { x: p[0], z: p[1], out: [] }); return n }
    const unit = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l] }
    for (const w of ways) {
      const base = CLASS[w.hw], link = w.hw.endsWith('_link'), mw = /^(motorway|trunk)$/.test(w.hw)
      const { offs, dirs } = laneOffsets(w), cuts = []
      w.nodes.forEach((id, i) => { if (i === 0 || i === w.nodes.length - 1 || occ.get(id) >= 2) cuts.push(i) })
      for (let c = 0; c < cuts.length - 1; c++) {
        const i0 = cuts[c], i1 = cuts[c + 1], pts = w.line.slice(i0, i1 + 1)
        let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
        if (len < 0.5) continue
        airside.total++
        if (air.has(w)) { airside.segments++; continue }
        if (!mw && !link && !w.bridge && frac(densify(pts, 6))[0] > 0.5) { airside.pavement++; airside.segments++; continue } // lies on an apron / taxiway / runway
        const mid = pts[pts.length >> 1], inTerm = terms.some((t) => Math.hypot(t[0] - mid[0], t[1] - mid[1]) < 430) || TERMINALS.some(([, x, z]) => Math.hypot(x - mid[0], z - mid[1]) < 430)
        let cat = mw && !link ? 0 : link ? 0 : /^(primary|secondary|tertiary|unclassified)/.test(w.hw) ? 1 : 2
        if (inTerm && (w.hw === 'service' || w.hw === 'unclassified' || w.hw === 'residential' || w.hw === 'motorway_link')) cat = 3
        if (cat === 2 && w.oneway && (w.nl || 0) >= 3) cat = 3
        const e0 = {}
        for (const dir of dirs) {
          const a = node(w.nodes[dir > 0 ? i0 : i1], dir > 0 ? pts[0] : pts.at(-1)), b = node(w.nodes[dir > 0 ? i1 : i0], dir > 0 ? pts.at(-1) : pts[0])
          const s0 = dir > 0 ? unit(pts[0], pts[1]) : unit(pts.at(-1), pts.at(-2)), s1 = dir > 0 ? unit(pts.at(-2), pts.at(-1)) : unit(pts[1], pts[0])
          const dist = Math.hypot(mid[0], mid[1]), fadeD = 1 - 0.95 * THREE.MathUtils.smoothstep(dist, 1500, 3300)
          let rho = base[1] * fadeD, rho0 = base[1]
          if (cat === 3) { rho = Math.max(rho, 1.1 * fadeD); rho0 = Math.max(rho0, 1.1) }
          const e = { way: w, i0, i1, dir, a, b, len, offs, nl: offs.length, hw: w.hw, cat, link, mw, vmax: cat === 3 ? 7 : base[0], rho, rho0, s0, s1, rev: null, lanes: [], head: null, tail: null, nx: null, id: E.length }
          e0[dir] = e; E.push(e); a.out.push(e)
        }
        if (e0[1] && e0[-1]) { e0[1].rev = e0[-1]; e0[-1].rev = e0[1] }
      }
    }
    const lane = (e, k) => {
      let L = e.lanes[k]; if (L) return L
      const w = e.way; w.ll ||= {}
      const key = (e.dir > 0 ? 0 : 1) * 16 + k, ll = (w.ll[key] ||= laneLine(w, e.dir, k))   // follows tapers / ramps (markings.js)
      const line = ll.pts, hy = ll.hy, vi = ll.vi, p = [], py = []
      const a = vi ? vi[e.i0] : e.i0, c = vi ? vi[e.i1] : e.i1
      if (e.dir > 0) for (let i = a; i <= c; i++) { p.push(line[i]); py.push(hy ? hy[i] : 0) }
      else for (let i = c; i >= a; i--) { p.push(line[i]); py.push(hy ? hy[i] : 0) }
      const q = [p[0]], qy = [py[0]]
      for (let i = 1; i < p.length; i++) if (Math.hypot(p[i][0] - q.at(-1)[0], p[i][1] - q.at(-1)[1]) > 0.05) { q.push(p[i]); qy.push(py[i]) }
      if (q.length < 2) { q.push([q[0][0] + e.s0[0] * 0.1, q[0][1] + e.s0[1] * 0.1]); qy.push(qy[0]) }
      const n = q.length
      L = { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), cum: new Float32Array(n), dx: new Float32Array(n), dy: new Float32Array(n), dz: new Float32Array(n), len: 0 }
      for (let i = 0; i < n; i++) { L.x[i] = q[i][0]; L.y[i] = qy[i]; L.z[i] = q[i][1]; if (i) L.cum[i] = L.cum[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]) }
      for (let i = 0; i < n - 1; i++) { const d = L.cum[i + 1] - L.cum[i]; L.dx[i] = (L.x[i + 1] - L.x[i]) / d; L.dy[i] = (L.y[i + 1] - L.y[i]) / d; L.dz[i] = (L.z[i + 1] - L.z[i]) / d }
      L.dx[n - 1] = L.dx[n - 2]; L.dy[n - 1] = L.dy[n - 2]; L.dz[n - 1] = L.dz[n - 2]; L.len = L.cum[n - 1]
      return (e.lanes[k] = L)
    }
    // ------------------------------------------------------------ errands
    // For each terminal, and for leaving: the driving distance from the end of every edge (Dijkstra, backwards through the graph).
    const rings = [...apFeatures.filter((f) => f.k === 'terminal' && f.p?.length > 2).map((f) => f.p), ...features.filter((f) => f.k === 'terminal' && f.ring?.length > 2).map((f) => f.ring)]
    const toRing = (x, z) => { let d = 1e9; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = r[j][0], az = r[j][1], bx = r[i][0] - ax, bz = r[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))); d = Math.min(d, Math.hypot(x - ax - t * bx, z - az - t * bz)) } return d }
    const goals = Array.from({ length: EXIT + 1 }, () => [])
    for (const e of E) {
      e.kerb = -1; e.k0 = e.k1 = 0 // the terminal whose kerb this is, and the stretch beside the building
      if (Math.hypot(e.b.x, e.b.z) > OUTSIDE || !e.b.out.length) goals[EXIT].push(e)
      if (e.cat !== 3 || !e.way.oneway || e.nl < 2 || e.len < 25) continue
      const q = densify(e.way.line.slice(e.i0, e.i1 + 1), 8), near = q.map((p) => toRing(p[0], p[1]) < 45)
      const a = near.indexOf(true), b = near.lastIndexOf(true); if (b - a < 4) continue
      const m = q[(a + b) >> 1]; let best = 0, bd = 1e9
      TERMINALS.forEach(([, x, z], i) => { const d = Math.hypot(m[0] - x, m[1] - z); if (d < bd) { bd = d; best = i } })
      if (bd < 260) { e.kerb = best; e.k0 = a / (q.length - 1); e.k1 = b / (q.length - 1); goals[best].push(e) }
    }
    const inE = new Map(); for (const e of E) (inE.get(e.b) || inE.set(e.b, []).get(e.b)).push(e)
    const field = goals.map((g) => {
      const D = new Float32Array(E.length).fill(1e9), heap = []
      const push = (d, id) => { let i = heap.length; heap.push([d, id]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
      const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c } } return t }
      for (const e of g) { D[e.id] = 0; push(0, e.id) }
      while (heap.length) {
        const [d, id] = pop(); if (d > D[id]) continue
        const e = E[id], nd = d + e.len * (e.cat === 2 ? 2.5 : 1) // service roads are nobody's short cut
        for (const p of inE.get(e.a) || []) if (p !== e.rev && nd < D[p.id]) { D[p.id] = nd; push(nd, p.id) }
      }
      return D
    })
    const open = TERMINALS.map((_, i) => i).filter((i) => goals[i].length)
    const heads = (e) => { if (!e.head) { e.head = new Int32Array(e.nl).fill(-1); e.tail = new Int32Array(e.nl).fill(-1) } return e }

    // spawn weights: cars per edge ~ density * lane-km
    const wEdges = E.filter((e) => e.rho > 0.001 && e.len > 8), cumW = new Float64Array(wEdges.length)
    let tot = 0; wEdges.forEach((e, i) => { tot += e.rho * e.len * e.nl; cumW[i] = tot })
    if (!wEdges.length) return
    tr.stats = { airside: { service: airside.ways.length, onPavement: airside.pavement, excludedSegments: airside.segments, segments: airside.total }, kerbs: Object.fromEntries(TERMINALS.map(([k], i) => [k, goals[i].length])), edges: E.length, nodes: nodes.size, cars: 0, buildMs: Math.round(performance.now() - tb) }

    // ------------------------------------------------------------ car state
    const N = CAP
    const alive = new Uint8Array(N), dying = new Uint8Array(N), typ = new Uint8Array(N), eid = new Int32Array(N), lan = new Uint8Array(N)
    const S = new Float32Array(N), V = new Float32Array(N), vf = new Float32Array(N), CL = new Float32Array(N), fade = new Float32Array(N), stuck = new Float32Array(N)
    const nxe = new Int32Array(N), nxl = new Uint8Array(N), turnV = new Float32Array(N), seg = new Int32Array(N)
    const goal = new Uint8Array(N), wait = new Float32Array(N), stopAt = new Float32Array(N) // errand; seconds left at the kerb; where on this edge to stop (< 0: not)
    const ahead = new Int32Array(N), behind = new Int32Array(N), bd = new Float32Array(N), bx = new Float32Array(N), bz = new Float32Array(N)
    const PX = new Float32Array(N), PY = new Float32Array(N), PZ = new Float32Array(N), HX = new Float32Array(N), HY = new Float32Array(N), HZ = new Float32Array(N), COL = new Float32Array(N * 3)
    const free = new Int32Array(N); let nFree = 0; for (let i = N - 1; i >= 0; i--) free[nFree++] = i
    let nAlive = 0, frameNo = 0, recycle = 0
    const pal = PAINT.map(([h, w]) => [new THREE.Color(h), w]), palTot = PAINT.reduce((s, [, w]) => s + w, 0), taxiC = new THREE.Color(TAXI)
    const farC = Object.fromEntries(Object.entries(FAR).map(([k, h]) => [k, new THREE.Color(h)]))
    const mixCum = MIX.map((m) => { let a = 0; return m.map((x) => (a += x)) })
    const W8 = new Float64Array(16), CAND = new Array(16)

    const unlink = (i) => {
      const e = E[eid[i]], k = lan[i], a = ahead[i], b = behind[i]
      if (a >= 0) behind[a] = b; else e.head[k] = b
      if (b >= 0) ahead[b] = a; else e.tail[k] = a
      ahead[i] = behind[i] = -1
    }
    const pushTail = (i, e, k) => { // join the back of lane k of edge e
      heads(e); const t = e.tail[k]
      behind[i] = -1; ahead[i] = t
      if (t >= 0) behind[t] = i; else e.head[k] = i
      e.tail[k] = i
    }
    const insertAt = (i, e, k, s) => { // sorted insert (spawn)
      heads(e); let c = e.tail[k]
      while (c >= 0 && S[c] < s) c = ahead[c]
      // c = first car ahead of s (or -1); the new car goes right behind it
      if (c < 0) { const h = e.head[k]; ahead[i] = -1; behind[i] = h; if (h >= 0) ahead[h] = i; else e.tail[k] = i; e.head[k] = i }
      else { const b = behind[c]; ahead[i] = c; behind[i] = b; behind[c] = i; if (b >= 0) ahead[b] = i; else e.tail[k] = i }
    }
    const pickMix = (cat) => { const c = mixCum[cat], r = Math.random() * c[7]; for (let t = 0; t < 8; t++) if (r < c[t]) return t; return 0 }
    const setColor = (i, t) => {
      let c
      if (t === 2) c = taxiC
      else if (t === 7 || t === 6) c = farC[NAMES[t]]
      else if ((t === 5 || t === 3) && Math.random() < (t === 5 ? 0.7 : 0.4)) c = pal[0][0] // delivery trucks and vans are mostly white
      else { let r = Math.random() * palTot; c = pal[0][0]; for (const [cc, w] of pal) { if (r < w) { c = cc; break } r -= w } }
      COL[i * 3] = c.r; COL[i * 3 + 1] = c.g; COL[i * 3 + 2] = c.b
    }

    // frustum (updated each tick) for spawning out of sight
    const vp = new THREE.Matrix4(), M = vp.elements
    let pxScale = 1000, haveView = false
    const inView = (x, z, pad) => {
      if (!haveView) return false
      const cw = M[3] * x + M[11] * z + M[15]; if (cw <= 0) return false
      const cx = M[0] * x + M[8] * z + M[12], cy = M[1] * x + M[9] * z + M[13]
      return Math.abs(cx) < cw + pad && Math.abs(cy) < cw + pad
    }

    const big = (t) => t === 7 || t === 5 // buses and box trucks keep off two-way service roads (hotel loops, car parks)
    const tight = (e) => e.way.hw === 'service' && !e.way.oneway
    function chooseNext(i) {
      const e = E[eid[i]], k = lan[i], list = e.b.out
      if (e.kerb === goal[i]) goal[i] = EXIT // been there: head home
      const D = field[goal[i]], F = D[e.id] < 1e8 ? D : field[EXIT]
      let n = 0, sum = 0, best = 1e9
      for (let j = 0; j < list.length; j++) { const c = list[j]; if (c !== e.rev) best = Math.min(best, F[c.id] + c.len) }
      for (let j = 0; j < list.length && n < 16; j++) {
        const c = list[j]; if (c === e.rev) continue
        const cosA = e.s1[0] * c.s0[0] + e.s1[1] * c.s0[1]
        let w = cosA < -0.5 ? 0.02 : Math.pow(0.25 + (cosA + 1) / 2, 2)
        w *= best < 1e8 ? Math.exp(-Math.min(30, (F[c.id] + c.len - best) / 60)) : 1 // the way to the errand, or one nearly as short
        if (big(typ[i]) && tight(c)) w *= 0.001
        CAND[n] = c; W8[n++] = w; sum += w
      }
      if (!n || sum <= 0) { nxe[i] = -1; turnV[i] = 3; return }
      let r = Math.random() * sum, j = 0
      for (; j < n - 1; j++) { if (r < W8[j]) break; r -= W8[j] }
      const c = CAND[j], cosA = e.s1[0] * c.s0[0] + e.s1[1] * c.s0[1]
      nxe[i] = c.id
      const kr = e.nl - 1 - k; let k2 = c.nl - 1 - Math.min(kr, c.nl - 1)
      if (c.nl > 1 && Math.random() < 0.18) k2 = Math.max(0, Math.min(c.nl - 1, k2 + (Math.random() < 0.5 ? -1 : 1)))
      nxl[i] = k2
      // some of those arriving at their terminal pull up in the kerb lane for a moment
      if (c.kerb >= 0 && c.kerb === goal[i] && Math.random() < 0.55) nxl[i] = c.nl - 1
      turnV[i] = Math.min(c.vmax * vf[i], cosA > 0.985 ? 99 : cosA > 0.9 ? 12 : cosA > 0.6 ? 8 : cosA > 0 ? 5.5 : 3.5)
    }

    function spawn(anywhere) {
      if (!nFree) return false
      for (let tries = 0; tries < 10; tries++) {
        const r = Math.random() * tot; let lo = 0, hi = wEdges.length - 1
        while (lo < hi) { const m = (lo + hi) >> 1; if (cumW[m] < r) lo = m + 1; else hi = m }
        const e = wEdges[lo], k = (Math.random() * e.nl) | 0, L = lane(e, k), s = Math.random() * L.len
        // not where the camera can see it (unless we've run out of tries)
        let sg = 0; while (sg < L.n - 2 && s > L.cum[sg + 1]) sg++
        const px = L.x[sg] + L.dx[sg] * (s - L.cum[sg]), pz = L.z[sg] + L.dz[sg] * (s - L.cum[sg])
        if (sd(px, pz) > -60) continue
        if (!anywhere && tries < 7 && inView(px, pz, 0.15)) continue
        const t = pickMix(e.cat), len = TL[t]
        if (big(t) && tight(e)) continue
        heads(e)
        // room around it?
        let c = e.tail[k]; while (c >= 0 && S[c] < s) c = ahead[c]
        const b = c >= 0 ? behind[c] : e.head[k]
        if (c >= 0 && S[c] - s < len + CL[c] * 0.5 + 6) continue
        if (b >= 0 && s - S[b] < len + CL[b] * 0.5 + 6) continue
        const i = free[--nFree]
        alive[i] = 1; dying[i] = 0; typ[i] = t; eid[i] = e.id; lan[i] = k; S[i] = s; seg[i] = sg; CL[i] = len
        vf[i] = 0.88 + Math.random() * 0.24; if (t === 7) vf[i] *= 0.92; if (t === 5) vf[i] *= 0.94
        V[i] = Math.min(e.vmax * vf[i], 12) * (0.6 + 0.4 * Math.random()); fade[i] = 0; stuck[i] = 0; bd[i] = BLEND; bx[i] = bz[i] = 0
        goal[i] = open.length && Math.random() < 0.7 ? open[(Math.random() * open.length) | 0] : EXIT; wait[i] = 0; stopAt[i] = -1
        setColor(i, t); insertAt(i, e, k, s); chooseNext(i); nAlive++
        return true
      }
      return false
    }

    function die(i) { if (!dying[i]) { unlink(i); dying[i] = 1 } }
    function release(i) { alive[i] = 0; free[nFree++] = i; nAlive-- }

    // ------------------------------------------------------------ simulation step
    function step(dt) {
      frameNo++
      for (let i = 0; i < N; i++) {
        if (!alive[i]) continue
        if (fade[i] < 1 && !dying[i]) fade[i] = Math.min(1, fade[i] + dt * 2)
        const e = E[eid[i]], k = lan[i], L = lane(e, k), len = L.len
        let s = S[i], v = V[i]
        if (dying[i]) {
          fade[i] -= dt * 1.8; s += v * dt; S[i] = s
          if (fade[i] <= 0 || s > len + 12) { release(i); continue }
        } else {
          // the car ahead: in this lane, else the last car of the lane we're about to enter
          let gap = 1e3, vL = 0
          const a = ahead[i]
          if (a >= 0) { gap = S[a] - s - (CL[a] + CL[i]) * 0.5; vL = V[a] }
          else if (nxe[i] >= 0) {
            const ne = E[nxe[i]], t = ne.tail ? ne.tail[nxl[i]] : -1
            if (t >= 0) { gap = len - s + S[t] - (CL[t] + CL[i]) * 0.5; vL = V[t] }
            // merging: whoever is nearest to the lane ahead goes first, the others follow it as if it were already in their lane
            const d = len - s
            if (d < 60) {
              const q = nxl[i]; ne.cc ||= new Int32Array(ne.nl).fill(-1); ne.cd ||= new Float32Array(ne.nl); ne.cf ||= new Int32Array(ne.nl)
              const c = ne.cc[q], live = c >= 0 && c !== i && ne.cf[q] >= frameNo - 1 && alive[c] && !dying[c] && eid[c] !== eid[i]
              if (live && (ne.cd[q] < d || (ne.cd[q] === d && c < i))) { const g2 = d - ne.cd[q] - (CL[c] + CL[i]) * 0.5; if (g2 < gap) { gap = g2; vL = V[c] } }
              else { ne.cc[q] = i; ne.cd[q] = d; ne.cf[q] = frameNo }
            }
          }
          let v0 = e.vmax * vf[i]
          const dEnd = len - s
          if (dEnd < 80) { const va = Math.sqrt(turnV[i] * turnV[i] + 2 * B_APP * Math.max(0, dEnd)); if (va < v0) v0 = va }
          if (stopAt[i] >= 0) { // pulling up at the kerb: a standing obstacle at the spot, until the wait is over
            const d = stopAt[i] - s
            if (d < 1.5 && v < 0.6) { wait[i] -= dt; stuck[i] = 0; if (wait[i] <= 0) stopAt[i] = -1 }
            if (stopAt[i] >= 0 && d + 2 < gap) { gap = d + 2; vL = 0 }
          }
          const r = v / v0, dv = v - vL
          const sStar = S0 + Math.max(0, v * T_GAP + (v * dv) / (2 * Math.sqrt(A_MAX * B_COMF)))
          const g = Math.max(gap, 0.3)
          let acc = A_MAX * (1 - r * r * r * r - (sStar / g) * (sStar / g))
          acc = acc < -9 ? -9 : acc
          v = Math.max(0, v + acc * dt)
          let ns = s + v * dt
          if (a >= 0) { const lim = S[a] - (CL[a] + CL[i]) * 0.5 - 0.3; if (ns > lim) { ns = Math.max(s, lim); v = Math.min(v, V[a]) } }
          V[i] = v; stuck[i] = v < 0.4 ? stuck[i] + dt : 0
          s = ns; bd[i] += v * dt
          if (stuck[i] > 40) { die(i); S[i] = s; continue }
          if (s > len) {
            if (nxe[i] < 0) { S[i] = s; die(i); continue } // dead end
            const ne = E[nxe[i]], nk = nxl[i], NL = lane(ne, nk)
            // lateral blend: the jump between where this lane ends and the next begins fades out over BLEND metres
            const w0 = bd[i] < BLEND ? 1 - bd[i] / BLEND : 0, q0 = w0 * w0 * (3 - 2 * w0)
            bx[i] = L.x[L.n - 1] - NL.x[0] + bx[i] * q0; bz[i] = L.z[L.n - 1] - NL.z[0] + bz[i] * q0
            if (Math.abs(bx[i]) + Math.abs(bz[i]) > 14) bx[i] = bz[i] = 0
            bd[i] = 0
            unlink(i); eid[i] = ne.id; lan[i] = nk; s -= len; seg[i] = 0; pushTail(i, ne, nk)
            stopAt[i] = ne.kerb >= 0 && ne.kerb === goal[i] && nk === ne.nl - 1 && ne.nl > 1 && Math.random() < 0.6 ? Math.min(NL.len - 6, 12 + NL.len * (ne.k0 + Math.random() * (ne.k1 - ne.k0))) : -1
            wait[i] = 4 + Math.random() * 7; chooseNext(i)
          }
          if (frameNo % 24 === i % 24 && sd(PX[i], PZ[i]) > -25) { S[i] = s; die(i); continue } // reached the data edge
        }
        S[i] = s
        // pose
        const E2 = dying[i] ? e : E[eid[i]], L2 = dying[i] ? L : lane(E2, lan[i])
        let g = seg[i]; if (g > L2.n - 2) g = L2.n - 2; if (g < 0) g = 0
        while (g < L2.n - 2 && s > L2.cum[g + 1]) g++
        seg[i] = g
        const a = s - L2.cum[g]
        let x = L2.x[g] + L2.dx[g] * a, y = L2.y[g] + L2.dy[g] * a, z = L2.z[g] + L2.dz[g] * a, hx = L2.dx[g], hy = L2.dy[g], hz = L2.dz[g]
        const sl = L2.cum[g + 1] - L2.cum[g]
        if (a < 2 && g > 0) { const w = 0.5 * (1 - a / 2); hx += (L2.dx[g - 1] - hx) * w; hy += (L2.dy[g - 1] - hy) * w; hz += (L2.dz[g - 1] - hz) * w }
        else if (sl - a < 2 && g < L2.n - 2) { const w = 0.5 * (1 - (sl - a) / 2); hx += (L2.dx[g + 1] - hx) * w; hy += (L2.dy[g + 1] - hy) * w; hz += (L2.dz[g + 1] - hz) * w }
        const bw = bd[i] < BLEND ? (1 - bd[i] / BLEND) : 0
        if (bw > 0) { const q = bw * bw * (3 - 2 * bw); x += bx[i] * q; z += bz[i] * q }
        const hl = Math.hypot(hx, hz) || 1
        PX[i] = x; PY[i] = y; PZ[i] = z; HX[i] = hx / hl; HY[i] = Math.max(-0.25, Math.min(0.25, hy)); HZ[i] = hz / hl
      }
      // cars drift away from where the density is meant to be: recycle a few that nobody can see, from the thin outskirts
      for (let n = 0; n < 6; n++) {
        const i = recycle++ % N
        if (alive[i] && !dying[i] && Math.random() < 0.12) { const e = E[eid[i]]; if (e.rho < e.rho0 * 0.5 && !inView(PX[i], PZ[i], 0.3)) die(i) }
      }
      // keep the population up (a few per frame; allow spawning in view during the first second so central terminals start populated)
      const want = Math.min(N, CAP)
      for (let n = 0, m = nAlive < want * 0.9 ? 20 : 4; n < m && nAlive < want; n++) if (!spawn(frameNo <= 40)) break
    }

    // ------------------------------------------------------------ render
    const cnt = new Int32Array(NT + 1)
    const lightY = new Float32Array(NT).map((_, t) => (NAMES[t] === 'bus' || NAMES[t] === 'box' ? 0.95 : 0.62))
    let t0 = 0, simAcc = 0, lastStyle = null
    tr.tick = (now, camera, style, viewH) => {
      const dt = t0 ? Math.min(0.1, (now - t0) / 1000) : 0.016
      t0 = now
      camera.updateMatrixWorld(); vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert())
      pxScale = camera.projectionMatrix.elements[5] * viewH * 0.5; haveView = true
      if (style !== lastStyle) { lastStyle = style; shared.uBlue.value = style.blue ? 1 : 0 }
      const night = !!style.night
      simAcc += dt
      if (simAcc > 0.1) simAcc = 0.1
      // fixed 30 Hz steps (half the cost); between steps each car is extrapolated along its heading (x += v * simAcc)
      while (simAcc >= 1 / 30) { simAcc -= 1 / 30; step(1 / 30) }
      cnt.fill(0)
      let nl = 0
      for (let i = 0; i < N; i++) {
        if (!alive[i]) continue
        const f = fade[i]; if (f <= 0.01) continue
        const t = typ[i], adv = V[i] * simAcc, x = PX[i] + HX[i] * adv, hy = HY[i], y = PY[i] + hy * adv, z = PZ[i] + HZ[i] * adv, len = TL[t]
        if (inBldg(x, y, z) || (y <= 0.1 && pave(x, z) < 0)) continue
        const cw = M[3] * x + M[7] * y + M[11] * z + M[15]
        if (cw <= 0.5) continue
        const pad = cw * 0.1 + len * 3 * Math.abs(M[0]) // generous: cars just off-screen stay in
        const cx = M[0] * x + M[4] * y + M[8] * z + M[12], cy = M[1] * x + M[5] * y + M[9] * z + M[13]
        if (cx > cw + pad || cx < -cw - pad || cy > cw + pad || cy < -cw - pad) continue
        const px = len * pxScale / cw
        const hx = HX[i], hz = HZ[i], yBase = y + (y > 0.05 ? 0.09 : 0.02)
        let mesh, arr, n, sx, sy, sz
        if (px >= FULL_PX) { mesh = meshes[t]; n = cnt[t]++; sx = sy = sz = f }
        else {
          mesh = far; n = cnt[NT]++
          const m = Math.max(1, MIN_PX / px) * f; sx = TL[t] * m; sy = TH[t] * m; sz = TW[t] * m
        }
        arr = mesh.instanceMatrix.array
        const o = n * 16
        arr[o] = hx * sx; arr[o + 1] = hy * sx; arr[o + 2] = hz * sx; arr[o + 3] = 0
        arr[o + 4] = -hy * hx * sy; arr[o + 5] = sy; arr[o + 6] = -hy * hz * sy; arr[o + 7] = 0
        arr[o + 8] = -hz * sz; arr[o + 9] = 0; arr[o + 10] = hx * sz; arr[o + 11] = 0
        arr[o + 12] = x; arr[o + 13] = yBase; arr[o + 14] = z; arr[o + 15] = 1
        const ca = mesh.instanceColor.array, c3 = i * 3
        ca[n * 3] = COL[c3]; ca[n * 3 + 1] = COL[c3 + 1]; ca[n * 3 + 2] = COL[c3 + 2]
        if (night && px >= 1.2 && nl < N) {
          const hl = len * 0.5 - 0.1, hw = TW[t] * 0.34, ly = yBase + lightY[t], o2 = nl * 12
          const rx = -hz, rz = hx
          LP[o2] = x + hx * hl + rx * hw; LP[o2 + 1] = ly + hl * hy; LP[o2 + 2] = z + hz * hl + rz * hw
          LP[o2 + 3] = x + hx * hl - rx * hw; LP[o2 + 4] = ly + hl * hy; LP[o2 + 5] = z + hz * hl - rz * hw
          LP[o2 + 6] = x - hx * hl + rx * hw; LP[o2 + 7] = ly - hl * hy + 0.1; LP[o2 + 8] = z - hz * hl + rz * hw
          LP[o2 + 9] = x - hx * hl - rx * hw; LP[o2 + 10] = ly - hl * hy + 0.1; LP[o2 + 11] = z - hz * hl - rz * hw
          nl++
        }
      }
      for (let t = 0; t <= NT; t++) {
        const m = meshes[t], n = cnt[t]
        m.count = n; m.visible = n > 0
        if (n) {
          m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true
          m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, n * 3); m.instanceColor.needsUpdate = true
        }
      }
      lights.visible = night && nl > 0
      if (night && nl) {
        lg.setDrawRange(0, nl * 4); lpa.clearUpdateRanges(); lpa.addUpdateRange(0, nl * 12); lpa.needsUpdate = true
        lightMat.uniforms.uViewH.value = viewH; lightMat.uniforms.uPR.value = viewH / innerHeight
      }
      tr.stats.cars = nAlive; tr.stats.drawn = cnt.reduce((a, b) => a + b, 0)
    }
    if (params.has('debug')) tr.airside = airside
    if (params.has('debug')) tr.onTarmac = (list) => { let n = 0; for (let i = 0; i < N; i++) if (alive[i] && !dying[i] && pave(PX[i], PZ[i]) < -1) { n++; list?.push([Math.round(PX[i]), Math.round(PZ[i]), E[eid[i]].hw, E[eid[i]].way.id, !!E[eid[i]].way.bridge, E[eid[i]].way.layer || 0]) } return n }
    if (params.has('debug')) tr.near = (x, z, r) => { let n = 0; for (let i = 0; i < N; i++) if (alive[i] && Math.hypot(PX[i] - x, PZ[i] - z) < r) n++; return n }
    if (params.has('debug')) tr.audit = () => { // lane-order and spacing check, mean speed
      let pairs = 0, overlap = 0, minGap = 1e9, vs = 0, nv = 0, slow = 0, unordered = 0
      for (let i = 0; i < N; i++) {
        if (!alive[i] || dying[i]) continue
        vs += V[i]; nv++; if (V[i] < 0.5) slow++
        const a = ahead[i]; if (a < 0) continue
        pairs++; const g = S[a] - S[i] - (CL[a] + CL[i]) / 2
        if (S[a] < S[i]) unordered++
        if (g < 0.2) overlap++; if (g < minGap) minGap = g
      }
      const cat = [0, 0, 0, 0], laneKm = [0, 0, 0, 0], inner = [0, 0, 0, 0]
      for (let i = 0; i < N; i++) if (alive[i] && !dying[i]) { cat[E[eid[i]].cat]++; if (Math.hypot(PX[i], PZ[i]) < 2000) inner[E[eid[i]].cat]++ }
      for (const e of E) if (Math.hypot(e.a.x, e.a.z) < 2000) laneKm[e.cat] += e.len * e.nl / 1000
      const bad = []; for (const e of E) for (let k = 0; k < e.nl; k++) { const L = lane(e, k); if (!(L.len > 0) || L.x.some((v) => !(Math.abs(v) < 1e5)) || L.dx.some((v) => !(Math.abs(v) <= 1.01)) || L.y.some((v) => !(v >= -1 && v < 20))) bad.push({ id: e.way.id, k, len: L.len, x: [...L.x].slice(0, 4), y: [...L.y].slice(0, 4), tp: e.way.tp }) }
      for (let i = 0; i < N; i++) if (alive[i] && !(V[i] >= 0)) bad.push({ car: i, way: E[eid[i]].way.id })
      let touching = 0 // cars of different lanes standing in each other (same height, centres under 2.2 m apart)
      for (let i = 0; i < N; i++) if (alive[i] && !dying[i] && !inBldg(PX[i], PY[i], PZ[i])) for (let j = i + 1; j < N; j++) if (alive[j] && !dying[j] && Math.abs(PX[i] - PX[j]) < 2.2 && Math.abs(PZ[i] - PZ[j]) < 2.2 && Math.abs(PY[i] - PY[j]) < 2 && Math.hypot(PX[i] - PX[j], PZ[i] - PZ[j]) < 2.2) touching++
      return { bad, touching, pairs, overlap, minGap, unordered, meanV: vs / nv, slow, cars: nv, cat, inner, laneKm }
    }
    window.__traffic = tr
  }
  return tr
}

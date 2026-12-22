// Life on the ramp. Two parts: the ground crew around every parked plane (belt loaders, baggage carts, fuel, catering, a pushback tug, a power
// unit, cones), which comes and goes in shifts and clears off when the plane moves; and baggage trains and trucks that drive the airside service
// lanes between the gates, waiting for planes. The feed says nothing about any of this: it is made up, but placed where the real ones stand.
import * as THREE from 'three'
import { dims } from './dims.js'

const hyp = Math.hypot, hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x) }
const WHITE = '#eef0f1', DARK = '#3a3e47', GLASS = '#4b5666', YELLOW = '#e9b93a', ORANGE = '#e0733a', GREY = '#9aa0a8', BLUE = '#3f6fa8', STEEL = '#c3c8ce'
// models: boxes [x0, x1, y0, y1, half width, colour, (z offset)]; x is forward, metres
const MODELS = {
  tug: [[-1.5, 1.5, 0.35, 1, 0.75, YELLOW], [-0.9, 0.2, 1, 1.75, 0.6, GLASS], [-1, 0.3, 1.75, 1.85, 0.68, WHITE], [-1.3, 1.3, 0, 0.4, 0.8, DARK]],
  cart: [[-1.5, 1.5, 0.45, 0.65, 0.8, GREY], [-1.45, 1.45, 0.65, 1.5, 0.7, BLUE], [-1.5, 1.5, 1.75, 1.85, 0.82, STEEL], [-1.45, -1.35, 0.6, 1.8, 0.75, STEEL], [1.35, 1.45, 0.6, 1.8, 0.75, STEEL], [-1.1, 1.1, 0, 0.45, 0.6, DARK], [1.5, 2.1, 0.4, 0.5, 0.08, DARK]],
  belt: [[-3.4, 1, 0.4, 1, 0.95, WHITE], [-3, 0.6, 0, 0.45, 0.85, DARK], [-1.9, -0.9, 1, 1.8, 0.4, GLASS, -0.5]],  // the belt itself is added tilted below
  fuel: [[1.6, 3.6, 0.5, 2.4, 1.15, WHITE], [2.6, 3.62, 1.4, 2.2, 1.05, GLASS], [-3.9, 1.4, 1, 2.7, 1.15, STEEL], [-3.6, 1.1, 2.7, 2.95, 0.7, WHITE], [-3.8, 3.4, 0, 0.9, 1, DARK], [-3.92, 1.42, 1.65, 1.95, 1.17, ORANGE]],
  catering: [[2.2, 3.9, 0.5, 2.3, 1.1, WHITE], [3, 3.92, 1.3, 2.1, 1, GLASS], [-3.6, 3.4, 2.75, 5, 1.15, WHITE], [-3.62, 3.42, 3.6, 3.95, 1.17, BLUE], [3.4, 4.6, 2.75, 2.9, 0.9, STEEL], [-2.6, -2.3, 0.9, 2.8, 0.9, STEEL], [1.2, 1.5, 0.9, 2.8, 0.9, STEEL], [-3.6, 3.6, 0, 0.9, 1, DARK]],
  pushback: [[-2.6, 2.6, 0.45, 1.25, 1.3, WHITE], [-2.4, 2.4, 0, 0.6, 1.35, DARK], [-2.3, -1.1, 1.25, 2.1, 0.6, GLASS, -0.55], [-2.62, 2.62, 0.75, 0.95, 1.32, ORANGE], [2.6, 5.2, 0.55, 0.7, 0.09, YELLOW]],
  power: [[-1.3, 1.3, 0.4, 1.6, 0.75, YELLOW], [-1.1, 1.1, 0.7, 1.3, 0.77, DARK], [-1, 1, 0, 0.45, 0.65, DARK]],
  van: [[-2.3, 1.2, 0.45, 2, 0.95, WHITE], [1.2, 2.3, 0.45, 1.2, 0.95, WHITE], [0.3, 1.7, 1.2, 1.85, 0.9, GLASS], [-2, 2, 0, 0.5, 0.97, DARK], [-0.4, 0.4, 2, 2.15, 0.3, ORANGE]],
  cone: [[-0.25, 0.25, 0, 0.08, 0.25, DARK], [-0.13, 0.13, 0.08, 0.75, 0.13, ORANGE], [-0.14, 0.14, 0.38, 0.52, 0.14, WHITE]],
}
function geometry(name) {
  const pos = [], nor = [], col = [], c = new THREE.Color()
  const add = (g, colour) => { g = g.toNonIndexed(); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); c.set(colour); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b) }
  for (const [x0, x1, y0, y1, w, colour, z = 0] of MODELS[name]) add(new THREE.BoxGeometry(x1 - x0, y1 - y0, w * 2).translate((x0 + x1) / 2, (y0 + y1) / 2, z), colour)
  if (name === 'belt') { add(new THREE.BoxGeometry(7.6, 0.28, 0.95).rotateZ(0.2).translate(0.4, 1.75, 0.25), DARK); add(new THREE.BoxGeometry(7.6, 0.34, 0.08).rotateZ(0.2).translate(0.4, 1.8, 0.78), YELLOW) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}

/** ways: airside service lanes ({ line, nodes }); solid(x, z): is there a building or a jet bridge? walls(x, z): a building? */
export function createRamp(ways, solid, walls) {
  const mobile = matchMedia('(hover: none) and (pointer: coarse)').matches, grp = new THREE.Group(); grp.name = 'ramp'
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), CAP = 420, mesh = {}, n = {}
  for (const k of Object.keys(MODELS)) { const m = mesh[k] = new THREE.InstancedMesh(geometry(k), mat, CAP); m.frustumCulled = false; m.renderOrder = 1; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grp.add(m); n[k] = 0 }
  const put = (k, x, y, z, dx, dz, s = 1) => { const i = n[k]; if (i >= CAP || s < 0.02) return; n[k]++; const a = mesh[k].instanceMatrix.array, o = i * 16; a[o] = dx * s; a[o + 1] = 0; a[o + 2] = dz * s; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = s; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = -dz * s; a[o + 9] = 0; a[o + 10] = dx * s; a[o + 11] = 0; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1 }

  // ---------------------------------------------------------------- the crew around a parked plane
  // [model, ahead of the plane's middle, to its right, heading relative to the plane (0 = same way, 1 = towards it from the right, 2 = facing it), share of the time it is there]
  const crew = (L, W) => {
    const f = W > 45 ? 3 : 2, rear = -L * 0.24, l = [
      ['belt', rear, f + 4.2, 1, 0.6], ['tug', rear + 3.9, f + 9.6, 0, 0.6, 'belt'], ['cart', rear, f + 9.6, 0, 0.6, 'belt'], ['cart', rear - 3.7, f + 9.6, 0, 0.6, 'belt'], ['cart', rear - 7.4, f + 9.6, 0, 0.6, 'belt'],
      ['fuel', L * 0.005, W * 0.35, 0, 0.4], ['catering', L * 0.37, f + 5.2, 1, 0.45], ['pushback', L * 0.5 + 5.6, 0, 2, 0.5], ['power', L * 0.43, -f - 2.4, 0, 0.75], ['van', L * 0.2, W * 0.5 + 4, 0, 0.35],
      ['cone', L * 0.5 + 2, 1.6, 0, 1], ['cone', L * 0.02, W * 0.5 + 1.5, 0, 1], ['cone', L * 0.02, -W * 0.5 - 1.5, 0, 1], ['cone', -L * 0.5 - 2, 0, 0, 1],
    ]
    if (W > 45) l.push(['belt', L * 0.2, f + 4.2, 1, 0.5], ['catering', -L * 0.38, f + 5.2, 1, 0.4])
    return l
  }
  const seedOf = (hex) => { let s = 0; for (const c of String(hex)) s = (s * 31 + c.charCodeAt(0)) % 9973; return s + 1 }
  const parked = (p) => (p.mo ? p.mo.live && p.mo.y <= 0 && p.mo.v < 0.1 && !p.mo.lost && !!p.pose : !!p.a.ground && !!p.pose) && !p.hidden
  function dress(p, fleet, now, dt, cam) {
    const m = p.m.position, on = parked(p); let c = p.crew
    if (!c) { if (!on) return; c = p.crew = { seed: seedOf(p.a.hex), since: now, x: 1e9, z: 0, items: [] } }
    if (on && hyp(c.x - m.x, c.z - m.z) > 1) { // a new spot: who fits where
      const [L, W] = dims(p.a.type, p.a.cat), fx = Math.cos(p.m.rotation.y), fz = -Math.sin(p.m.rotation.y); c.x = m.x; c.z = m.z; c.since = now
      if (L < 24) { c.items = []; return }
      const others = fleet.list.filter((q) => q !== p && q.pose && hyp(q.m.position.x - m.x, q.m.position.z - m.z) < 110)
      c.items = crew(L, W).map(([k, a, o, h, share, with_], i) => {
        const x = m.x + fx * a - fz * o, z = m.z + fz * a + fx * o, dx = h === 0 ? fx : h === 1 ? fz : -fx, dz = h === 0 ? fz : h === 1 ? -fx : -fz
        const r = k === 'cone' ? 0.3 : k === 'fuel' || k === 'catering' || k === 'belt' || k === 'pushback' ? 3.6 : 1.6
        const clear = ![-r, 0, r].some((s) => solid(x + dx * s, z + dz * s)) && !others.some((q) => { const [l, w] = dims(q.a.type, q.a.cat), ex = x - q.m.position.x, ez = z - q.m.position.z, ux = Math.cos(q.m.rotation.y), uz = -Math.sin(q.m.rotation.y), al = ex * ux + ez * uz, la = Math.abs(ez * ux - ex * uz); return Math.abs(al) < l / 2 + 4 && la < 7 || al < l * 0.12 + 3 && al > -l * 0.2 && la < w / 2 + 2 })
        return clear ? { k, x, z, dx, dz, share, group: with_ ?? k + (i > 10 ? i : ''), v: 0 } : null
      }).filter(Boolean)
      if (!c.items.some((q) => q.k === 'belt')) c.items = c.items.filter((q) => q.group !== 'belt')
    }
    const near = hyp(cam.x - m.x, cam.y, cam.z - m.z) < 1900 && p.m.scale.x < 1.08 && p.m.visible // beyond that planes are drawn bigger than life and the crew would be specks
    const busy = p.a.remembered ? 0.45 : 1
    for (const q of c.items) {
      // shifts of about five minutes, each kind on its own clock
      const g = seedOf(q.group), slot = Math.floor(now / 290 + hash(c.seed, g)), want = on && (q.share === 1 || hash(c.seed + slot * 7, g) < q.share * busy) ? 1 : 0
      if (q.first === undefined) { q.first = 1; if (now - fleet.born < 30) q.v = want }                          // already at work when the page opens
      q.v += Math.max(-dt / (on ? 5 : 2), Math.min(dt / 5, want - q.v)); if (!near || q.v <= 0) continue
      const e = q.v * q.v * (3 - 2 * q.v), back = q.share === 1 ? 0 : (1 - e) * 11                                  // drives up the last few metres
      put(q.k, q.x - q.dx * back, 0.22, q.z - q.dz * back, q.dx, q.dz, Math.min(1, e * 4))
    }
  }

  // ---------------------------------------------------------------- vehicles on the service lanes
  const nodes = new Map(), link = (a, b, e) => { let l = nodes.get(a); if (!l) nodes.set(a, l = []); l.push(e) }
  for (const w of ways) for (let i = 0; i + 1 < w.line.length; i++) { const p = w.line[i], q = w.line[i + 1], l = hyp(q[0] - p[0], q[1] - p[1]); if (l < 0.05) continue; link(w.nodes[i], 0, { to: w.nodes[i + 1], p, q, l }); if (!w.oneway) link(w.nodes[i + 1], 0, { to: w.nodes[i], p: q, q: p, l }) }
  const all = [...nodes.values()].flat(), total = all.reduce((s, e) => s + e.l, 0), cars = [], KINDS = ['tug', 'tug', 'tug', 'van', 'fuel', 'catering', 'van']
  const start = () => { let r = Math.random() * total; for (const e of all) if ((r -= e.l) <= 0) return e; return all[0] }
  const count = all.length ? Math.min(mobile ? 26 : 60, Math.floor(total / 260)) : 0
  for (let i = 0; i < count; i++) { const e = start(), k = KINDS[i % KINDS.length]; cars.push({ k, tail: k === 'tug' ? 2 + (i % 3) : 0, path: [[...e.p], [...e.q]], S: [0, e.l], s: e.l * 0.5, v: 0, edge: e, vis: 0, still: 0, cruise: 5 + Math.random() * 3, x: e.p[0], z: e.p[1], dx: 1, dz: 0 }) }
  const O = { x: 0, z: 0, dx: 1, dz: 0 }
  const at = (c, s) => { const { path: P, S } = c; let i = S.length - 1; while (i > 1 && S[i - 1] > s) i--; const l = S[i] - S[i - 1] || 1, t = (s - S[i - 1]) / l, p = P[i - 1], q = P[i]; O.x = p[0] + (q[0] - p[0]) * t; O.z = p[1] + (q[1] - p[1]) * t; O.dx = (q[0] - p[0]) / l; O.dz = (q[1] - p[1]) / l; return O }
  function drive(c, fleet, dt, cam) {
    while (c.s + 12 > c.S.at(-1)) { // extend the path: straight on if possible, back only at a dead end
      const e = c.edge, out = nodes.get(e.to) || [], ex = (e.q[0] - e.p[0]) / e.l, ez = (e.q[1] - e.p[1]) / e.l
      let best = null, bw = -1; for (const o of out) { const cos = ((o.q[0] - o.p[0]) * ex + (o.q[1] - o.p[1]) * ez) / o.l; if (cos < -0.8) continue; const w = (0.35 + (cos + 1) / 2) * Math.random(); if (w > bw) { bw = w; best = o } }
      if (!best) { c.gone = true; break }
      c.edge = best; c.path.push([...best.q]); c.S.push(c.S.at(-1) + best.l)
      while (c.S.length > 40 && c.S[1] < c.s - 25) { c.S.shift(); c.path.shift() }
    }
    if (c.gone && c.vis <= 0) { const e = start(); Object.assign(c, { gone: false, path: [[...e.p], [...e.q]], S: [0, e.l], s: 0.1, v: 0, edge: e, still: 0 }) }
    const wall = [3.5, 0, -2.5].some((d) => walls(c.x + c.dx * d, c.z + c.dz * d)) // under a building: out of sight until the other side
    // give way: a plane in the way ahead, or another vehicle
    let want = c.gone ? 2 : c.cruise, inside = false
    for (const p of fleet.list) {
      if (!p.m.visible || (p.mo ? p.mo.y > 0 : !p.a.ground)) continue
      const ex = p.m.position.x - c.x, ez = p.m.position.z - c.z, d2 = ex * ex + ez * ez; if (d2 > 5600) continue
      const [L, W] = dims(p.a.type, p.a.cat), ux = Math.cos(p.m.rotation.y), uz = -Math.sin(p.m.rotation.y), hit = (x, z) => { const a = (x - p.m.position.x) * ux + (z - p.m.position.z) * uz, b = Math.abs((z - p.m.position.z) * ux - (x - p.m.position.x) * uz); return Math.abs(a) < L / 2 + 3 && b < 5 || a < L * 0.14 && a > -L * 0.18 && b < W / 2 + 1 }
      if (hit(c.x, c.z)) inside = true
      else for (const r of [7, 14]) if (hit(c.x + c.dx * r, c.z + c.dz * r)) want = Math.min(want, r < 8 ? 0 : 2)
    }
    for (const o of cars) if (o !== c) { const ex = o.x - c.x, ez = o.z - c.z, a = ex * c.dx + ez * c.dz; if (a > 0 && a < 16 + o.tail * 4 && Math.abs(ez * c.dx - ex * c.dz) < 2.2 && o.dx * c.dx + o.dz * c.dz > -0.3) want = Math.min(want, Math.max(0, (a - 9 - o.tail * 3.8) * 0.8)) }
    c.v += Math.max(-4 * dt, Math.min(1.6 * dt, want - c.v)); c.v = Math.max(0, c.v); c.s = Math.min(c.s + c.v * dt, c.S.at(-1) - 0.01)
    c.still = c.v < 0.2 ? c.still + dt : 0; if (c.still > 25) c.gone = true
    c.vis = Math.max(0, Math.min(1, c.vis + (inside || wall || c.gone ? -dt : dt) / 0.6))
    const h = at(c, c.s); c.x = h.x; c.z = h.z; c.dx = h.dx; c.dz = h.dz
    if (c.vis <= 0 || hyp(cam.x - c.x, cam.y, cam.z - c.z) > 1700) return
    for (let i = 0; i <= c.tail; i++) { const d = c.s - i * 3.75; if (d < 0) break; const a = at(c, Math.max(0.01, d + 0.9)), ax = a.x, az = a.z, b = at(c, Math.max(0, d - 0.9)), l = hyp(ax - b.x, az - b.z); if (l < 0.2) continue; const dx = (ax - b.x) / l, dz = (az - b.z) / l; put(i ? 'cart' : c.k, (ax + b.x) / 2 - dz * 1.7, 0.22, (az + b.z) / 2 + dx * 1.7, dx, dz, i && walls((ax + b.x) / 2, (az + b.z) / 2) ? 0 : c.vis) } // keeps right
  }
  let last = 0, style = null
  return {
    grp, cars, count: n,
    tick(ms, fleet, S, cam) {
      const now = ms / 1000, dt = last ? Math.min(0.1, now - last) : 0.016; last = now; fleet.born ??= now
      if (S !== style) { style = S; mat.color.set(S.blue ? '#7fb0ee' : '#ffffff'); mat.emissive.set(S.blue ? '#2f6cb0' : S.night ? '#10131c' : '#000000') }
      for (const k in n) n[k] = 0
      for (const p of fleet.list) dress(p, fleet, now, dt, cam)
      for (const c of cars) drive(c, fleet, dt, cam)
      for (const k in n) { const m = mesh[k]; m.count = n[k]; m.visible = n[k] > 0; if (n[k]) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n[k] * 16); m.instanceMatrix.needsUpdate = true } }
    },
  }
}

// The AirTrain JFK: an elevated guideway on piers, open stations with canopies, and trains that run the real routes (OSM):
// one line circles the terminals, the other two come in from Jamaica and Howard Beach, pass every terminal and go back out.
import * as THREE from 'three'
import { solveHeights } from './heights.js'
import { clearance } from './passages.js'
import { round } from './roadnet.js'
import { drawBridgeStructure } from './roads.js'
import { strip, cumLen, offsetLine } from './strips.js'
import { LAMP } from './nightlights.js'

const hyp = Math.hypot
const LOOP = [831871502, 257945515, 1359238783, 1359238781, 732951830, 831871509, 831871508, 257945511, 1547234668, 831871503]
const IN = [1547234664, 257945510, 540691263, 38594564, 831871516, 831871513, 25460554, 25489900, 863902085, 540691268, 25489896, 831871511, 831871507, 831871506, 1359238782, 1547234665, 1359238784, 257945516, 831871505, 831871504, 831871512, 404061188, 540691267, 843315144, 404061189, 404061190, 831871514, 831871515, 404061191, 1547234666, 552646582, 1547234667, 25460547, 1547234663]
const ROUTES = [
  { ids: LOOP, closed: true, trains: 3, cars: 2 },
  { ids: [831871521, 38600905, ...IN, 831871522], trains: 5, cars: 3 },                                                                                  // Jamaica
  { ids: [831871525, 1547234671, 1547234672, 25460568, 1547234673, 831871517, ...IN, 831871518, 25460666, 1547234675, 1547234674, 831871526], trains: 4, cars: 3 }, // Howard Beach
]
// OSM marks the stretch past New Terminal One as a tunnel (its roadway will be built over it); it is drawn in the open so the loop can be seen.
const OPEN = new Set([1359238783, 1359238784])

export function prepareRail(rail, roads) {
  const road = clearance(roads.filter((r) => hyp(...r.line[0]) < 4600), (r) => r.w / 2 + 1, 0, 0)
  const used = new Set(ROUTES.flatMap((r) => r.ids)) // crossovers and sidings without trains are left out
  const tracks = rail.tracks.filter((t) => used.has(t.id)).map((t) => ({ ...t, line: t.line.map((p) => [...p]), nodes: [...t.nodes], bridge: t.bridge || OPEN.has(t.id), tunnel: t.tunnel && !OPEN.has(t.id), level: t.tunnel && !OPEN.has(t.id) ? -1 : 9 }))
  round(tracks)
  const info = solveHeights(tracks, { deck: 9.5, grade: 0.06, floor: (x, z, w) => { if (!w.bridge) return 0; const y = road.top(x, z); return y > -1 ? y + 6.4 : 0 } })
  return { tracks, stops: rail.stops, platforms: rail.platforms, info, space: clearance(tracks, () => 2.3, 1.4, 6.5) }
}

const profile = (t, step = 6) => { // points every ~6 m with heights
  const cl = cumLen(t.line), pts = [], hy = []
  for (let i = 0; i < t.line.length; i++) {
    if (i) { const a = t.line[i - 1], c = t.line[i], l = cl[i] - cl[i - 1], n = Math.max(1, Math.round(l / step)); for (let k = 1; k < n; k++) { pts.push([a[0] + (c[0] - a[0]) * k / n, a[1] + (c[1] - a[1]) * k / n]); hy.push(t.hyf ? t.hyf(cl[i - 1] + l * k / n) : 0) } }
    pts.push(t.line[i]); hy.push(t.hyf ? t.hyf(cl[i]) : 0)
  }
  return { pts, hy }
}

export function drawRail(b, rail, roads, lights, indoors = () => false) {
  const road = clearance(roads, (r) => r.w / 2 + 0.6, 0, 0), W = 3.7
  for (const t of rail.tracks) {
    if (t.tunnel) continue
    const { pts, hy } = profile(t); if (pts.length < 2) continue
    drawBridgeStructure(b, pts, W, W, hy, null, (x, z) => road.top(x, z, 0.8) > -1)
    strip(b, pts, W, 12, 0.35, 0, hy, 0.05)
    for (const o of [-0.75, 0.75]) strip(b, offsetLine(pts, o), 0.22, 3, 0.4, 0.5, hy, 0.16)
    b.pwv = 0
  }
  // tunnel mouths: a concrete frame where a track goes under
  for (const t of rail.tracks) if (t.tunnel) for (const [p, q] of [[t.line[0], t.line[1]], [t.line.at(-1), t.line.at(-2)]]) {
    if (!rail.tracks.some((o) => !o.tunnel && [o.line[0], o.line.at(-1)].some((e) => hyp(e[0] - p[0], e[1] - p[1]) < 0.3))) continue
    const l = hyp(q[0] - p[0], q[1] - p[1]) || 1, d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], n = [-d[1], d[0]], at = (s, o) => [p[0] + d[0] * s + n[0] * o, p[1] + d[1] * s + n[1] * o]
    b.box(at(0, -2.9), at(14, -2.9), 0.8, 0, 5.2, 12, 12, 0.3); b.box(at(0, 2.9), at(14, 2.9), 0.8, 0, 5.2, 12, 12, 0.3); b.box(at(0, 0), at(14, 0), 6.6, 4.7, 5.8, 12, 12, 0.5); b.box(at(13, 0), at(14, 0), 5.4, 0, 4.7, 3, 3, 0)
  }
  // stations: platform, canopy on posts, glass wind screens
  for (const ring0 of rail.platforms) {
    const ring = ring0.reduce((s, p, i) => { const q = ring0[(i + 1) % ring0.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) < 0 ? [...ring0].reverse() : ring0
    let y = 0; for (const t of rail.tracks) if (!t.tunnel) { const { pts, hy } = profile(t); pts.forEach((p, i) => { if (ring.some((q) => hyp(q[0] - p[0], q[1] - p[1]) < 14)) y = Math.max(y, hy[i]) }) }
    if (y < 1) continue
    const c = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length]
    // long axis
    let A = [1, 0], best = 0; for (const p of ring) for (const q of ring) { const l = hyp(p[0] - q[0], p[1] - q[1]); if (l > best) { best = l; A = [(q[0] - p[0]) / l, (q[1] - p[1]) / l] } }
    const N = [-A[1], A[0]], half = best / 2, at = (s, o) => [c[0] + A[0] * s + N[0] * o, c[1] + A[1] * s + N[1] * o], blocked = (p) => road.top(p[0], p[1], 0.8) > -1
    const wide = Math.max(...ring.map((p) => Math.abs((p[0] - c[0]) * N[0] + (p[1] - c[1]) * N[1])))
    b.extrude(ring, y - 0.5, 1.5, 12, 12, 0.6, true); b.polygon(ring, y - 0.5, 12, 0.2)
    if (indoors(c)) continue // Terminal 4: the trains stop inside the hall, which is roof enough
    b.box(at(-half - 2, 0), at(half + 2, 0), wide * 2 + 9.5, y + 6, y + 6.7, 14, 13, 0.6)
    b.box(at(-half - 2, 0), at(half + 2, 0), 2.6, y + 6.7, y + 7.3, 6, 6, 0.6)
    for (let s = -half + 4; s <= half - 3; s += 10) b.box(at(s - 0.2, 0), at(s + 0.2, 0), 0.4, y + 1, y + 6, 12, 12, 0.4)
    for (let s = -half + 6; s < half - 12; s += 20) b.box(at(s, 0), at(s + 8, 0), 0.25, y + 1, y + 3.4, 6, 6, 0.6)
    for (const s of [-half * 0.75, -half * 0.25, half * 0.25, half * 0.75]) for (const ds of [0, 6, -6, 11, -11]) { const p = at(s + ds, 0); if (!blocked(p)) { b.box([p[0] - 0.8, p[1]], [p[0] + 0.8, p[1]], 1.6, -0.3, y - 0.5, 12, 12, 0.45); break } }
    for (let s = -half + 8; s < half; s += 16) { const p = at(s, 0); lights.add(p[0], y + 5.7, p[1], LAMP.white, 1.4) }
  }
}

// ---------------------------------------------------------------- trains
const CAR = 17.2, GAP = 0.6, VMAX = 15, ACC = 1.1, DWELL = 14
export function createTrains(rail) {
  const byId = new Map(rail.tracks.map((t) => [t.id, t])), trains = []
  for (const R of ROUTES) {
    const X = [], Y = [], Z = [], hid = []
    let end = null; const list = R.ids.map((id) => byId.get(id))
    if (list.some((t) => !t)) { console.warn('AirTrain: route has unknown track', R.ids.filter((id) => !byId.has(id))); continue }
    let broken = 0
    list.forEach((t, i) => {
      const { pts, hy } = profile(t), next = list[(i + 1) % list.length], near = (p, l) => Math.min(hyp(p[0] - l[0][0], p[1] - l[0][1]), hyp(p[0] - l.at(-1)[0], p[1] - l.at(-1)[1]))
      const flip = end ? hyp(pts[0][0] - end[0], pts[0][1] - end[1]) > hyp(pts.at(-1)[0] - end[0], pts.at(-1)[1] - end[1]) : near(pts[0], next.line) < near(pts.at(-1), next.line)
      if (flip) { pts.reverse(); hy.reverse() }
      if (end && hyp(pts[0][0] - end[0], pts[0][1] - end[1]) > 1) broken++
      pts.forEach((p, k) => { if (X.length && hyp(p[0] - X.at(-1), p[1] - Z.at(-1)) < 0.05) return; X.push(p[0]); Z.push(p[1]); Y.push(hy[k]); hid.push(t.tunnel ? 1 : 0) })
      end = pts.at(-1)
    })
    const S = [0]; for (let i = 1; i < X.length; i++) S.push(S[i - 1] + hyp(X[i] - X[i - 1], Z[i] - Z[i - 1]))
    const len = S.at(-1), stops = []
    for (const p of rail.stops) { let k = -1, bd = 3.5; for (let i = 0; i < X.length; i++) { const d = hyp(X[i] - p[0], Z[i] - p[1]); if (d < bd) { bd = d; k = i } } if (k >= 0) stops.push(S[k]) }
    stops.sort((a, b) => a - b)
    const path = { X, Y, Z, S, hid, len, stops, closed: !!R.closed, broken, id: trains.length }
    for (let i = 0; i < R.trains; i++) trains.push({ path, cars: R.cars, s: len * (i + 0.35) / R.trains, v: VMAX, wait: 0, served: -1, seg: new Int32Array(R.cars * 2) })
  }
  const total = trains.reduce((n, t) => n + t.cars, 0), grp = new THREE.Group(); grp.name = 'airtrain'
  // one car: white body, dark window band, blue stripe, grey roof and skirt
  const parts = [], col = [], P = (x0, x1, y0, y1, z, c) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z * 2).toNonIndexed(); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); const k = new THREE.Color(c); parts.push(...g.attributes.position.array); for (let i = 0; i < 36; i++) col.push(k.r, k.g, k.b) }
  const h = CAR / 2 - GAP / 2
  P(-h + 0.5, h - 0.5, 0.35, 0.9, 1.25, '#4c515c'); P(-h, h, 0.9, 1.75, 1.45, '#f2f4f7'); P(-h, h, 1.2, 1.5, 1.48, '#2f6fc0'); P(-h, h, 2.85, 3.35, 1.45, '#f2f4f7'); P(-h + 0.6, h - 0.6, 3.35, 3.6, 1.15, '#a9b0bb')
  for (const x of [-h + 0.15, -h * 0.5, 0, h * 0.5, h - 0.15]) P(x - 0.15, x + 0.15, 1.75, 2.85, 1.44, '#f2f4f7')
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(parts, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals()
  const bodyM = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), body = new THREE.InstancedMesh(g, bodyM, total)
  const glassM = new THREE.MeshBasicMaterial({ color: '#3a4354' }), glass = new THREE.InstancedMesh(new THREE.BoxGeometry(CAR - GAP - 0.1, 1.1, 2.8).translate(0, 2.3, 0), glassM, total)
  for (const m of [body, glass]) { m.frustumCulled = false; m.renderOrder = 1; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grp.add(m) }
  const at = (p, s, seg, k, o) => {
    if (p.closed) s = ((s % p.len) + p.len) % p.len; else s = Math.max(0, Math.min(p.len - 0.01, s))
    let i = seg[k]; if (i >= p.S.length - 1 || p.S[i] > s) i = 0; while (i < p.S.length - 2 && p.S[i + 1] <= s) i++; seg[k] = i
    const f = (s - p.S[i]) / (p.S[i + 1] - p.S[i]); o.x = p.X[i] + (p.X[i + 1] - p.X[i]) * f; o.y = p.Y[i] + (p.Y[i + 1] - p.Y[i]) * f; o.z = p.Z[i] + (p.Z[i + 1] - p.Z[i]) * f; o.hid = p.hid[i] || p.hid[i + 1]
  }
  const A = {}, B = {}, M = new THREE.Matrix4(), ex = new THREE.Vector3(), ey = new THREE.Vector3(), ez = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
  let last = 0, style = null
  for (const t of trains) { t.x = t.z = 0; t.dx = 1; t.dz = 0; t.tail = [0, 0] }
  const step = (dt) => {
    for (const [ti, t] of trains.entries()) {
      const p = t.path; let lim = VMAX
      if (t.wait > 0) { t.wait -= dt; t.v = 0; continue }
      for (let k = 0; k < p.stops.length; k++) { let d = p.stops[k] + t.cars * CAR / 2 - t.s; if (p.closed) d = ((d % p.len) + p.len) % p.len; if (k === t.served) { if (d > 60 && d < p.len - 60 || d < -60) t.served = -1; continue } if (d < -1) continue; if (d < 0.6) { t.wait = DWELL; t.served = k; break } lim = Math.min(lim, Math.sqrt(2 * ACC * d) + 0.15) }
      if (t.wait > 0) { t.v = 0; continue }
      for (const [oi, o] of trains.entries()) { // keep clear of a train ahead on the same track
        if (o === t) continue
        const dx = o.tail[0] - t.x, dz = o.tail[1] - t.z, d = hyp(dx, dz); if (d > 110) continue
        if ((dx * t.dx + dz * t.dz) / (d || 1) < 0.8 || o.dx * t.dx + o.dz * t.dz < 0.3) continue
        const bx = t.tail[0] - o.x, bz = t.tail[1] - o.z, bd = hyp(bx, bz) || 1; if ((bx * o.dx + bz * o.dz) / bd > 0.8 && oi > ti) continue
        lim = Math.min(lim, Math.sqrt(2 * ACC * Math.max(0, d - 14)))
      }
      t.v = Math.min(lim, t.v + ACC * dt); t.s += t.v * dt
      if (p.closed) { if (t.s > p.len) t.s -= p.len } else if (t.s > p.len) { t.s = t.cars * CAR; t.served = -1 } // off the map (in the clouds): the next train comes in
    }
  }
  const pose = () => {
    let n = 0
    for (const t of trains) for (let c = 0; c < t.cars; c++) {
      const mid = t.s - CAR * (c + 0.5)
      at(t.path, mid + 5.5, t.seg, c * 2, A); at(t.path, mid - 5.5, t.seg, c * 2 + 1, B)
      ex.set(A.x - B.x, A.y - B.y, A.z - B.z).normalize(); ez.crossVectors(ex, UP).normalize(); ey.crossVectors(ez, ex)
      if (c === 0) { t.dx = ex.x; t.dz = ex.z; t.x = A.x + ex.x * 3; t.z = A.z + ex.z * 3 }
      if (c === t.cars - 1) t.tail = [B.x - ex.x * 3, B.z - ex.z * 3]
      if (A.hid || B.hid) continue
      M.makeBasis(ex, ey, ez).setPosition((A.x + B.x) / 2, (A.y + B.y) / 2 + 0.1, (A.z + B.z) / 2); body.setMatrixAt(n, M); glass.setMatrixAt(n++, M)
    }
    body.count = glass.count = n; body.instanceMatrix.needsUpdate = glass.instanceMatrix.needsUpdate = true
  }
  pose()
  return {
    grp, trains,
    tick(now, S) {
      let dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016; last = now
      if (S !== style) { style = S; glassM.color.set(S.night ? '#ffdf9e' : S.blue ? '#1d4f94' : '#3a4354'); bodyM.color.set(S.blue ? '#7fb0ee' : '#ffffff'); bodyM.emissive.set(S.blue ? '#4a88d0' : '#000000'); bodyM.flatShading = !S.blue; bodyM.needsUpdate = true }
      step(dt); pose()
    },
  }
}

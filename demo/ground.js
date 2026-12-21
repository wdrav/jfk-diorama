// Pavement network for planes on the ground: map-matching of ADS-B reports and bounded prediction between them.
//
// Built once from the OSM data: runway centrelines (mergeRunways, straight p0 -> p1, with their widths) and taxiway
// centrelines, joined into one graph (vertices within 2.5 m merge; a taxiway end that touches the side of another
// taxiway, or any taxiway vertex on a runway centreline, splits that way and connects to it). Edges are kept in a grid.
// Each edge knows if it is a runway (type 1) and if it lies in a "runway zone" (rz: within half a width + 8 m of a runway).
//
// plan(p, a, x, z, L, live) is called for every report. A moving ground plane is matched to the nearest edge (distance + heading
// mismatch), and the path it will follow is walked ahead once and stored in p.g (flat [x, z, cumulative m] points): at each
// junction it takes the branch that best continues its heading; it stops short of a runway zone it is not already in
// (hold short), at a dead end, and 30 m before the end of a runway. A plane that isn't near any pavement just goes straight
// (stopping at the edge of an apron it is on). Between reports the plane is at distance travel(dt) along that path: full
// speed for T1 seconds, then braking to a halt over T2 (so it never runs on more than ~8 s of extrapolation), eased into
// any stop point so it never overshoots. A fresh report keeps the plane's drawn distance (`cs`) and sideways gap (`corr`) and
// fades them out, so it glides to the new report along the pavement. Low airborne planes lined up with a runway only get
// their lateral position and heading aligned. Nothing here allocates per frame.
import { mergeRunways } from './markings.js'

const hyp = Math.hypot, D2R = Math.PI / 180
const MAXP = 400 // points per walked path
const MATCH = 40 // m: report -> centreline
const STILL = 15 // m: a stopped plane is only moved this far onto the pavement
const MERGE = 2.5, CELL = 64
const T1_LIVE = 6, T2_LIVE = 4, T1_SNAP = 100, T2_SNAP = 20

const segProj = (px, pz, ax, az, bx, bz) => { // t in [0,1] of the nearest point on a-b
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
  return l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
}
const segDist = (px, pz, ax, az, bx, bz) => {
  const t = segProj(px, pz, ax, az, bx, bz)
  return hyp(ax + (bx - ax) * t - px, az + (bz - az) * t - pz)
}
const headingDeg = (dx, dz) => (Math.atan2(dx, -dz) / D2R + 360) % 360

export function createGround(features, overpass = null) {
  const lift = overpass ? overpass.heightAt : () => 0
  // ------------------------------------------------------------ build
  const rws = mergeRunways(features)
  const tax = features.filter((f) => f.k === 'taxiway' && f.p.length > 1).map((f) => f.p)
  const aprons = features.filter((f) => f.k === 'apron' && f.p.length > 2).map((f) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (const [x, z] of f.p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
    return { p: f.p, x0, z0, x1, z1 }
  })

  const nodeX = [], nodeZ = [], nodeGrid = new Map()
  const node = (x, z) => {
    const ix = Math.floor(x / MERGE), iz = Math.floor(z / MERGE)
    for (let i = ix - 1; i <= ix + 1; i++) for (let j = iz - 1; j <= iz + 1; j++) {
      const l = nodeGrid.get(i * 100003 + j)
      if (l) for (const n of l) if (hyp(nodeX[n] - x, nodeZ[n] - z) < MERGE) return n
    }
    const n = nodeX.length; nodeX.push(x); nodeZ.push(z)
    const k = ix * 100003 + iz; if (!nodeGrid.has(k)) nodeGrid.set(k, []); nodeGrid.get(k).push(n)
    return n
  }
  const edges = [], seen = new Set()
  const edge = (a, b, type) => {
    if (a === b) return
    const k = Math.min(a, b) * 65536 + Math.max(a, b)
    if (seen.has(k)) return
    seen.add(k); edges.push([a, b, type])
  }

  // taxiway ends that touch the side of another taxiway: split it there
  const ins = tax.map(() => []), links = []
  tax.forEach((pl, i) => {
    for (const e of [pl[0], pl.at(-1)]) {
      let best = null, bd = 8
      tax.forEach((q, j) => {
        if (j === i) return
        for (let k = 0; k < q.length - 1; k++) {
          const t = segProj(e[0], e[1], q[k][0], q[k][1], q[k + 1][0], q[k + 1][1])
          const x = q[k][0] + (q[k + 1][0] - q[k][0]) * t, z = q[k][1] + (q[k + 1][1] - q[k][1]) * t, d = hyp(x - e[0], z - e[1])
          if (d < bd) { bd = d; best = { j, k, t, x, z } }
        }
      })
      if (best) { ins[best.j].push(best); links.push([e[0], e[1], best.x, best.z]) }
    }
  })
  // runways first (so their nodes win merges); split where taxiway vertices sit on the centreline
  const rins = rws.map(() => [0]), rlinks = []
  tax.forEach((pl) => pl.forEach((v, m) => {
    const end = m === 0 || m === pl.length - 1
    rws.forEach((r, ri) => {
      const t = segProj(v[0], v[1], r.p0[0], r.p0[1], r.p1[0], r.p1[1]), x = r.p0[0] + (r.p1[0] - r.p0[0]) * t, z = r.p0[1] + (r.p1[1] - r.p0[1]) * t
      if (hyp(x - v[0], z - v[1]) < (end ? 12 : 4)) { rins[ri].push(t * r.len); rlinks.push([v[0], v[1], x, z]) }
    })
  }))
  rws.forEach((r, ri) => {
    const ss = rins[ri].concat([r.len]).sort((a, b) => a - b)
    let prev = node(r.p0[0], r.p0[1])
    for (const s of ss.slice(1)) { const n = node(r.p0[0] + r.u[0] * s, r.p0[1] + r.u[1] * s); edge(prev, n, 1); prev = n }
  })
  tax.forEach((pl, i) => {
    const pts = []
    for (let k = 0; k < pl.length; k++) {
      pts.push(pl[k])
      for (const q of ins[i].filter((q) => q.k === k).sort((a, b) => a.t - b.t)) pts.push([q.x, q.z])
    }
    for (let k = 1; k < pts.length; k++) edge(node(pts[k - 1][0], pts[k - 1][1]), node(pts[k][0], pts[k][1]), 0)
  })
  for (const l of links.concat(rlinks)) edge(node(l[0], l[1]), node(l[2], l[3]), 0)

  const E = edges.length
  const ax = new Float32Array(E), az = new Float32Array(E), bx = new Float32Array(E), bz = new Float32Array(E)
  const ux = new Float32Array(E), uz = new Float32Array(E), elen = new Float32Array(E)
  const na = new Int32Array(E), nb = new Int32Array(E), etype = new Uint8Array(E), rz = new Uint8Array(E)
  const deg = new Int32Array(nodeX.length + 1)
  edges.forEach(([a, b, type], i) => {
    na[i] = a; nb[i] = b; etype[i] = type
    ax[i] = nodeX[a]; az[i] = nodeZ[a]; bx[i] = nodeX[b]; bz[i] = nodeZ[b]
    elen[i] = hyp(bx[i] - ax[i], bz[i] - az[i]) || 1e-6
    ux[i] = (bx[i] - ax[i]) / elen[i]; uz[i] = (bz[i] - az[i]) / elen[i]
    deg[a]++; deg[b]++
    let z = type === 1
    if (!z) for (const r of rws) {
      const lim = r.w / 2 + 8
      if (segDist(ax[i], az[i], r.p0[0], r.p0[1], r.p1[0], r.p1[1]) < lim || segDist(bx[i], bz[i], r.p0[0], r.p0[1], r.p1[0], r.p1[1]) < lim ||
        segDist((ax[i] + bx[i]) / 2, (az[i] + bz[i]) / 2, r.p0[0], r.p0[1], r.p1[0], r.p1[1]) < lim) { z = true; break }
    }
    rz[i] = z ? 1 : 0
  })
  const adjOff = new Int32Array(nodeX.length + 1), adj = new Int32Array(E * 2), fill = new Int32Array(nodeX.length)
  for (let n = 0; n < nodeX.length; n++) adjOff[n + 1] = adjOff[n] + deg[n]
  for (let i = 0; i < E; i++) { adj[adjOff[na[i]] + fill[na[i]]++] = i; adj[adjOff[nb[i]] + fill[nb[i]]++] = i }
  const cells = new Map()
  for (let i = 0; i < E; i++) {
    const i0 = Math.floor(Math.min(ax[i], bx[i]) / CELL), i1 = Math.floor(Math.max(ax[i], bx[i]) / CELL)
    const j0 = Math.floor(Math.min(az[i], bz[i]) / CELL), j1 = Math.floor(Math.max(az[i], bz[i]) / CELL)
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) { const k = a * 100003 + b; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i) }
  }

  // ------------------------------------------------------------ queries
  const M = { e: -1, s: 0, sign: 1, d: 0, qx: 0, qz: 0 }
  // nearest edge to (x, z) within rad m; with a travel direction (tx, tz) its heading counts too (mismatch of > 70 degrees is out)
  function nearest(x, z, tx, tz, rad) {
    const dirKnown = tx !== null
    let best = Infinity; M.e = -1
    const i0 = Math.floor((x - rad) / CELL), i1 = Math.floor((x + rad) / CELL), j0 = Math.floor((z - rad) / CELL), j1 = Math.floor((z + rad) / CELL)
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
      const l = cells.get(a * 100003 + b)
      if (!l) continue
      for (let q = 0; q < l.length; q++) {
        const i = l[q], t = segProj(x, z, ax[i], az[i], bx[i], bz[i])
        const qx = ax[i] + (bx[i] - ax[i]) * t, qz = az[i] + (bz[i] - az[i]) * t, d = hyp(qx - x, qz - z)
        if (d > rad) continue
        let score = d, sign = 1
        if (dirKnown) {
          const dot = ux[i] * tx + uz[i] * tz; sign = dot >= 0 ? 1 : -1
          const ang = Math.acos(Math.min(1, Math.abs(dot))) / D2R
          if (ang > 70) continue
          score += ang * 0.3
        }
        if (score < best) { best = score; M.e = i; M.s = t * elen[i]; M.sign = sign; M.d = d; M.qx = qx; M.qz = qz }
      }
    }
    return M.e >= 0
  }
  function inApron(x, z) {
    for (const ap of aprons) {
      if (x < ap.x0 || x > ap.x1 || z < ap.z0 || z > ap.z1) continue
      let inside = false; const p = ap.p
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside
      }
      if (inside) return true
    }
    return false
  }

  // ------------------------------------------------------------ planning
  const R = { x: 0, z: 0, track: 0 } // result of plan()
  function alloc(p) { return p.g || (p.g = { pts: new Float32Array(MAXP * 3), n: 0, v0: 0, T1: 0, T2: 0, stopD: Infinity, B: 0, cs: 0, yaw0: 0 }) }

  // low and lined up with a runway: put it on the centreline (more so the lower it is) and point it along the runway
  function align(a, x, z, sp) {
    if (!(a.alt_ft < 150) || sp < 20 || a.track == null) return null
    for (const r of rws) {
      const dx = x - r.p0[0], dz = z - r.p0[1], s = dx * r.u[0] + dz * r.u[1], lat = dx * -r.u[1] + dz * r.u[0]
      if (Math.abs(lat) > 80 || s < -700 || s > r.len + 700) continue
      const fwd = headingDeg(r.u[0], r.u[1]); let df = Math.abs(a.track - fwd) % 360; df = Math.min(df, 360 - df)
      let dir = 1
      if (df > 90) { dir = -1; df = 180 - df }
      if (df > 15) continue
      const w = Math.max(0.4, 1 - Math.max(0, a.alt_ft) / 250)
      R.x = x - lat * w * -r.u[1]; R.z = z - lat * w * r.u[0]
      R.track = dir > 0 ? fwd : (fwd + 180) % 360
      return R
    }
    return null
  }

  function plan(p, a, x, z, L, live) {
    if (p.g) { p.g.n = 0; p.g.cs = 0 }
    if (a.remembered || a.parked) return null
    const sp = (a.gs || 0) * 0.5144
    if (!a.ground) return align(a, x, z, sp)
    const hasTr = a.track != null, th = (a.track || 0) * D2R, tx = hasTr ? Math.sin(th) : null, tz = hasTr ? -Math.cos(th) : null
    if (sp < 4) { // stopped (or crawling): just put it on the pavement if it is already nearly on it
      if (!nearest(x, z, tx, tz, STILL)) return null
      R.x = M.qx; R.z = M.qz; R.track = hasTr ? headingDeg(ux[M.e] * M.sign, uz[M.e] * M.sign) : 0
      return R
    }
    const g = alloc(p), pts = g.pts
    g.v0 = sp; g.T1 = live ? T1_LIVE : T1_SNAP; g.T2 = live ? T2_LIVE : T2_SNAP
    const need = sp * (g.T1 + g.T2 / 2) + 2
    g.stopD = Infinity
    let n = 0, cum = 0
    const push = (px, pz) => { // a path point (skipping repeats)
      if (n) { const d = hyp(px - pts[3 * n - 3], pz - pts[3 * n - 2]); if (d < 0.05) return; cum += d }
      pts[3 * n] = px; pts[3 * n + 1] = pz; pts[3 * n + 2] = cum; n++
    }
    if (nearest(x, z, tx, tz, MATCH)) {
      let e = M.e, sgn = M.sign
      push(M.qx, M.qz); R.x = M.qx; R.z = M.qz
      let dx = hasTr ? tx : ux[e] * sgn, dz = hasTr ? tz : uz[e] * sgn
      while (n < MAXP - 2) {
        const nd = sgn > 0 ? nb[e] : na[e]
        push(nodeX[nd], nodeZ[nd])
        if (cum >= need) break
        // the branch that continues the heading best; never into a runway zone from outside one, nor off a runway onto a taxiway
        let bestAny = -2, bestOk = -2, ce = -1, anyBlocked = false, cSgn = 1
        for (let q = adjOff[nd]; q < adjOff[nd + 1]; q++) {
          const c = adj[q]; if (c === e) continue
          const s2 = na[c] === nd ? 1 : -1, cos = ux[c] * s2 * dx + uz[c] * s2 * dz
          if (cos < -0.34) continue
          const blocked = etype[e] === 1 ? etype[c] !== 1 : (rz[c] && !rz[e])
          if (cos > bestAny) { bestAny = cos; anyBlocked = blocked }
          if (!blocked && cos > bestOk) { bestOk = cos; ce = c; cSgn = s2 }
        }
        if (ce < 0 || (anyBlocked && bestAny > 0.87 && bestAny > bestOk)) { // hold short / dead end / runway end
          const margin = etype[e] === 1 ? 30 : bestAny === -2 ? L * 0.4 : L * 0.5 + 2
          g.stopD = Math.max(0, cum - margin)
          break
        }
        e = ce; sgn = cSgn; dx = ux[e] * sgn; dz = uz[e] * sgn
      }
    } else { // not on pavement: straight on, and not out of the apron it is on
      push(x, z); R.x = x; R.z = z
      const dx = tx ?? 0, dz = tz ?? 0
      push(x + dx * need, z + dz * need)
      if (inApron(x, z)) for (let d = 4; d <= need; d += 4) if (!inApron(x + dx * d, z + dz * d)) { g.stopD = Math.max(0, d - 6); break }
    }
    g.n = n
    g.B = Math.min(g.stopD, sp * 4 + 10)
    if (n > 1) R.track = headingDeg(pts[3] - pts[0], pts[4] - pts[1])
    else R.track = a.track || 0
    g.yaw0 = Math.PI / 2 - R.track * D2R
    return R
  }

  // ------------------------------------------------------------ between reports
  // metres along the path after dt seconds: full speed for T1, braking for T2, eased into the stop point
  function travel(g, dt) {
    const { v0, T1, T2 } = g
    let d
    if (dt <= T1) d = v0 * dt
    else if (dt < T1 + T2) { const x = dt - T1; d = v0 * (T1 + x - x * x / (2 * T2)) }
    else d = v0 * (T1 + T2 / 2)
    if (g.stopD < Infinity) {
      const k = g.stopD - g.B
      if (d > k) d = g.B > 0 ? k + g.B * (1 - Math.exp(-(d - k) / g.B)) : k
    }
    return d
  }
  const S = { x: 0, z: 0, yaw: 0 }
  function sample(g, s) { // point and heading at distance s along the path (extended straight at either end)
    const pts = g.pts, n = g.n
    if (n < 2) { S.x = pts[0]; S.z = pts[1]; S.yaw = g.yaw0; return }
    let i = 1
    if (s > 0) while (i < n - 1 && pts[3 * i + 2] < s) i++
    const x0 = pts[3 * i - 3], z0 = pts[3 * i - 2], c0 = pts[3 * i - 1], dx = pts[3 * i] - x0, dz = pts[3 * i + 1] - z0, l = pts[3 * i + 2] - c0
    const t = (s - c0) / l
    S.x = x0 + dx * t; S.z = z0 + dz * t; S.yaw = Math.PI / 2 - Math.atan2(dx, -dz)
  }
  // where the plane is drawn: sample at travel + the fading offset; k = how much of the old gap is left (0..1)
  function at(p, dt, k, out) {
    const g = p.g
    let s = travel(g, dt) + g.cs * k
    s = Math.max(-60, Math.min(s, g.pts[3 * g.n - 1] + 20))
    sample(g, s)
    out.set(S.x + p.corr.x * k, p.ref.y + lift(S.x, S.z) + p.corr.y * k, S.z + p.corr.z * k)
    p.yaw = S.yaw
  }
  // a new report: where on the new path the drawn plane (wx, wz) is, as an offset in distance plus a sideways gap. False if it is far from it
  function blend(p, wx, wy, wz, dt, corr) {
    const g = p.g, pts = g.pts, n = g.n
    if (n < 2 || wy > p.ref.y + 15) return false
    let bd = Infinity, bs = 0, bx = 0, bz = 0
    for (let i = 1; i < n; i++) {
      const x0 = pts[3 * i - 3], z0 = pts[3 * i - 2], dx = pts[3 * i] - x0, dz = pts[3 * i + 1] - z0, l = pts[3 * i + 2] - pts[3 * i - 1]
      let t = ((wx - x0) * dx + (wz - z0) * dz) / (l * l)
      t = Math.max(i === 1 ? -60 / l : 0, Math.min(1, t))
      const qx = x0 + dx * t, qz = z0 + dz * t, d = hyp(qx - wx, qz - wz)
      if (d < bd) { bd = d; bs = pts[3 * i - 1] + t * l; bx = qx; bz = qz }
    }
    if (bd > 80) return false
    g.cs = Math.max(-400, Math.min(400, bs - travel(g, dt)))
    corr.set(wx - bx, wy - p.ref.y - lift(bx, bz), wz - bz)
    return true
  }
  // ------------------------------------------------------------ for motion.js
  // the point on the pavement's centreline a moving plane is really at, or null
  function snap(x, z, dx, dz) { return nearest(x, z, dx, dz, 16) ? [M.qx, M.qz] : null }
  // the way along the pavement from one point to another (the corners in between), or null if there is none about as short as a plane would take
  function route(x0, z0, x1, z1) {
    if (!nearest(x0, z0, null, null, 20)) return null
    const e0 = M.e, s0 = M.s
    if (!nearest(x1, z1, null, null, 20)) return null
    const e1 = M.e, s1 = M.s, max = hyp(x1 - x0, z1 - z0) * 1.6 + 60
    if (e0 === e1) return []
    const D = new Map(), from = new Map(), open = [[s0, na[e0]], [elen[e0] - s0, nb[e0]]]
    for (const [d, n] of open) D.set(n, d)
    let best = null, bd = max
    while (open.length) {
      let k = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i
      const [d, n] = open.splice(k, 1)[0]; if (d > D.get(n) || d >= bd) continue
      if (n === na[e1] && d + s1 < bd) { bd = d + s1; best = n }
      if (n === nb[e1] && d + elen[e1] - s1 < bd) { bd = d + elen[e1] - s1; best = n }
      for (let q = adjOff[n]; q < adjOff[n + 1]; q++) { const c = adj[q], o = na[c] === n ? nb[c] : na[c], v = d + elen[c]; if (v < bd && v < (D.get(o) ?? Infinity)) { D.set(o, v); from.set(o, n); open.push([v, o]) } }
    }
    if (best === null) return null
    const out = []; for (let n = best; n !== undefined; n = from.get(n)) out.unshift([nodeX[n], nodeZ[n]])
    return out
  }
  return { plan, at, blend, nearest, snap, route, lift, nodes: nodeX.length, edges: E, runways: rws }
}

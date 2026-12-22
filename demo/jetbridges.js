// Synthetic jet bridges for gate stands the OSM data has no bridge for (most of Terminal 6, parts of T4 / T5 / T8 / T1 / New T1).
// Pure and deterministic: inferJetBridges(apFeatures, extraFeatures, terminalRings) -> [{ k:'jet_bridge', line:[wall, cab], synthetic:true }]
// drawn by main.js exactly like the OSM ones (a raised tube along `line`, a cab box on a wheeled leg at its last point).
//
// Frame of a stand: the plane's nose end is the way end the fleet puts the gate at (standSnapper() in main.js, repeated here: a bridge cab within 60 m,
// then a terminal outline within 150 m, else the way's last point). The plane flies along d (outer end -> nose) and its centre sits 0.45 L + 6 m
// behind the nose point, so the nose point is ~3-6 m ahead of the plane's nose. `left` = (d.z, -d.x) in the scene's x-east / z-south frame.
// OSM bridges end at the stand's front-left door: 3-7 m behind the nose point (along) and ~6.6 m to the left (median over 63 stands).

export const DOOR = [-9, 4.8]          // cab end [along d, along left] relative to the nose point; checked against parked planes (see jetbridges.spec in the report)
const REACH = 60                       // a stand is a candidate when its nose point is this near a terminal wall
const HAVE = 20                        // an OSM bridge cab this near the nose point or the door point means the stand already has one
const LEN = [8, 50]                    // bridge length range (OSM median 27 m)
const LINK = 78                        // longest fixed walkway from the wall to where the moving bridge starts; only used when no ordinary bridge fits
const ANG = [-179, -45]                // bridge direction in the stand frame (-90 = straight in from the left; -150 = from ahead of the nose, along the fuselage)
const SKEW = 0.12                      // cost per degree away from perpendicular, in metres of bridge length
const MIN_GAP = 12, ROAD_GAP = 2       // clearances: taxiway centre line, road edge

const hyp = Math.hypot
const bbox = (r) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, z] of r) { if (x < a) a = x; if (x > c) c = x; if (z < b) b = z; if (z > d) d = z } return [a, b, c, d] }
const near = (bb, x, z, m) => x > bb[0] - m && x < bb[2] + m && z > bb[1] - m && z < bb[3] + m
const open = (r) => (r.length > 3 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r.slice(0, -1) : r)

function inside([x, z], r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
function segPointDist(a, b, p) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0
  return hyp(a[0] + dx * t - p[0], a[1] + dz * t - p[1])
}
function segCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0
}
// distance between two segments (0 when they cross)
const segDist = (a, b, c, d) => (segCross(a, b, c, d) ? 0 : Math.min(segPointDist(a, b, c), segPointDist(a, b, d), segPointDist(c, d, a), segPointDist(c, d, b)))
const polyDist = (a, b, pl) => { let m = Infinity; for (let i = 0; i < pl.length - 1; i++) m = Math.min(m, segDist(a, b, pl[i], pl[i + 1])); return m }
// is the segment a-b closer than `gap` to the ring's outline, or inside it?
function ringHits(a, b, r, gap) {
  if (inside(a, r) || inside(b, r)) return true
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (segDist(a, b, r[j], r[i]) < gap) return true
  return false
}

// the terminal rings a caller would pass: OSM terminals from the airport file plus the ones only in the extras file, each once
export function terminalRingsOf(apFeatures, extraFeatures) {
  const out = [], seen = new Set()
  const add = (n, ring) => { ring = open(ring); const k = ring.length + ':' + ring[0].join(','); if (ring.length > 2 && !seen.has(k)) { seen.add(k); out.push({ n: n || '', ring }) } }
  for (const f of apFeatures) if (f.k === 'terminal' && f.closed) add(f.n, f.p)
  for (const f of extraFeatures || []) if (f.k === 'terminal' && f.ring) add(f.n, f.ring)
  return out
}
// 'Terminl 8' (sic) -> 'T8' etc., for the report
export function terminalLabel(n) {
  const m = /Term\w*\s+(\d)/.exec(n || '')
  return /New/i.test(n || '') ? 'New T1' : m ? 'T' + m[1] : n || '?'
}

// -> { features, stats: { [terminal]: { considered, existing, blocked: {reason: n}, added } } }
export function inferJetBridgesDetailed(apFeatures, extraFeatures, terminalRings) {
  const rings = terminalRings || terminalRingsOf(apFeatures, extraFeatures)
  const osm = (extraFeatures || []).filter((f) => f.k === 'jet_bridge' && f.line?.length > 1)
  const osmEnds = osm.map((f) => f.line.at(-1))

  // --- stands, nose end as the fleet picks it
  const nearTo = (pts, reach) => (p0, p1) => {
    const d = (q) => pts.reduce((m, [a, b]) => Math.min(m, hyp(a - q[0], b - q[1])), Infinity)
    const d0 = d(p0), d1 = d(p1)
    return Math.min(d0, d1) > reach || Math.abs(d0 - d1) < 15 ? 0 : d0 < d1 ? -1 : 1
  }
  const jb = nearTo(osmEnds, 60)
  const term = nearTo([...apFeatures.filter((f) => f.k === 'terminal').flatMap((f) => f.p), ...(extraFeatures || []).filter((f) => f.k === 'terminal' && f.ring).flatMap((f) => f.ring)], 150)
  const stands = []
  for (const f of [...apFeatures, ...(extraFeatures || [])]) {
    if (f.k !== 'parking_position' || !f.p || f.p.length < 2) continue
    const p0 = f.p[0], p1 = f.p.at(-1), flip = (jb(p0, p1) || term(p0, p1) || 1) < 0
    const a = flip ? p1 : p0, b = flip ? p0 : p1, L = hyp(b[0] - a[0], b[1] - a[1]) || 1
    const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]
    stands.push({ ref: f.ref || '', nose: b, d, left: [d[1], -d[0]], len: L })
  }
  stands.sort((s, t) => s.nose[0] - t.nose[0] || s.nose[1] - t.nose[1] || (s.ref < t.ref ? -1 : 1))

  // --- obstacles
  const walls = rings.map((t) => ({ n: terminalLabel(t.n), ring: t.ring, bb: bbox(t.ring) }))
  const bld = []
  for (const f of apFeatures) if (['building', 'hangar', 'terminal', 'office'].includes(f.k) && f.closed && f.p.length > 3) { const r = open(f.p); bld.push({ ring: r, bb: bbox(r) }) }
  for (const f of extraFeatures || []) if (['terminal', 'hangar', 'tower'].includes(f.k) && f.ring) { const r = open(f.ring); bld.push({ ring: r, bb: bbox(r) }) }
  for (const w of walls) bld.push({ ring: w.ring, bb: w.bb })
  const taxis = apFeatures.filter((f) => f.k === 'taxiway' && f.p.length > 1).map((f) => ({ p: f.p, bb: bbox(f.p) }))
  const roads = (extraFeatures || []).filter((f) => f.k === 'road' && f.line?.length > 1 && !f.bridge && !f.tunnel && !(f.layer > 0)).map((f) => ({ p: f.line, w: f.w || 6, bb: bbox(f.line) }))

  // an aircraft on a stand, as rectangles in its frame: fuselage and wings
  const envelope = (s, p) => {
    const rx = p[0] - s.nose[0], rz = p[1] - s.nose[1]
    return [rx * s.d[0] + rz * s.d[1], rx * s.left[0] + rz * s.left[1]]
  }
  const hitsPlane = (s, a, b, own) => {
    const A = envelope(s, a), B = envelope(s, b)
    const boxes = own ? [[-70, 9, 3.5]] : [[-70, 8, 6], [-36, -12, 21]] // [along min, along max, half width]
    for (const [x0, x1, hw] of boxes) { // segment vs rectangle (clip, slab method)
      let t0 = 0, t1 = 1
      for (const [p, q, lo, hi] of [[A[0], B[0], x0, x1], [A[1], B[1], -hw, hw]]) {
        const dq = q - p
        if (Math.abs(dq) < 1e-9) { if (p < lo || p > hi) { t0 = 2; break } continue }
        let u = (lo - p) / dq, v = (hi - p) / dq
        if (u > v) [u, v] = [v, u]
        t0 = Math.max(t0, u); t1 = Math.min(t1, v)
        if (t0 > t1) break
      }
      if (t0 <= t1) return true
    }
    return false
  }

  const base = (r) => (/^\d+/.exec(r) || [r])[0] // 601 and 601-A are two ways to park at one gate: never both at once
  const stats = {}
  const features = []
  const mine = []
  const row = (n) => (stats[n] ??= { considered: 0, existing: 0, blocked: {}, added: 0 })
  const done = new Set() // Terminal 6's gates that have a bridge
  stands.sort((s, t) => /-/.test(s.ref) - /-/.test(t.ref)) // a gate's main line before its alternatives (601 before 601-A)
  for (const s of stands) {
    const [nx, nz] = s.nose
    // nearest wall point (distance only, to name the terminal and apply the 60 m rule)
    let wd = Infinity, wn = ''
    for (const w of walls) {
      if (!near(w.bb, nx, nz, 95)) continue
      const r = w.ring
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const d = segPointDist(r[j], r[i], s.nose); if (d < wd) { wd = d; wn = w.n } }
    }
    if (wd > (wn === 'T6' ? 95 : REACH) || walls.some((w) => near(w.bb, nx, nz, 0) && inside(s.nose, w.ring))) continue
    const st = row(wn)
    st.considered++
    const door = [nx + s.d[0] * DOOR[0] + s.left[0] * DOOR[1], nz + s.d[1] * DOOR[0] + s.left[1] * DOOR[1]]
    if (osmEnds.some((e) => hyp(e[0] - nx, e[1] - nz) < HAVE || hyp(e[0] - door[0], e[1] - door[1]) < HAVE)) { st.existing++; done.add(wn + base(s.ref)); continue }
    if (wn === 'T6' && done.has(wn + base(s.ref))) { st.blocked['the gate has one'] = (st.blocked['the gate has one'] || 0) + 1; continue }
    const block = (why) => { st.blocked[why] = (st.blocked[why] || 0) + 1 }
    if (mine.some((m) => hyp(m[0] - door[0], m[1] - door[1]) < 12)) { block('next to an added bridge'); continue }

    // local obstacles
    const R = 95, lb = bld.filter((b) => near(b.bb, door[0], door[1], R))
    const lw = walls.filter((w) => near(w.bb, door[0], door[1], LINK + 30))
    const lt = taxis.filter((t) => near(t.bb, door[0], door[1], R))
    const lr = roads.filter((r) => near(r.bb, door[0], door[1], R))
    const others = stands.filter((o) => o !== s && base(o.ref) !== base(s.ref) && hyp(o.nose[0] - nx, o.nose[1] - nz) > 8 && hyp(o.nose[0] - nx, o.nose[1] - nz) < 150)
    if (lb.some((b) => inside(door, b.ring))) { block('cab inside a building'); continue }
    if (lt.some((t) => polyDist(door, door, t.p) < MIN_GAP)) { block('cab on a taxiway'); continue }

    // wall samples: every metre along the wall rings, within reach of the door
    const ws = []
    for (const w of lw) {
      const r = w.ring
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[j], b = r[i], L = hyp(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L))
        for (let k = 0; k <= n; k++) ws.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
      }
    }
    const angOf = (v) => (Math.atan2(v[0] * s.left[0] + v[1] * s.left[1], v[0] * s.d[0] + v[1] * s.d[1]) * 180) / Math.PI
    // plans: a straight run wall -> door, or (when the wall is not on the left of the door) a bend: wall -> knee ahead / to the left of the nose -> door
    let pick = null, why = new Map(), any = false
    for (const long of [false, true]) { // ordinary bridges first; a long walkway only if none fits
    if (pick || long && wn !== 'T6') break // long walkways: only Terminal 6, whose renderings show them
    const plans = []
    if (!long) for (const p of ws) {
      const vx = door[0] - p[0], vz = door[1] - p[1], l = hyp(vx, vz)
      if (l < LEN[0] || l > LEN[1]) continue
      const ang = angOf([vx, vz])
      if (ang < ANG[0] || ang > ANG[1]) continue
      plans.push({ pts: [p, door], cost: l + SKEW * Math.abs(ang + 90) })
    }
    for (let ka = DOOR[0] + 2; ka <= 26; ka += 3) for (let kl = DOOR[1] + 4; kl <= DOOR[1] + 26; kl += 3) {
      const knee = [nx + s.d[0] * ka + s.left[0] * kl, nz + s.d[1] * ka + s.left[1] * kl]
      const l2 = hyp(door[0] - knee[0], door[1] - knee[1]), ang = angOf([door[0] - knee[0], door[1] - knee[1]])
      if (l2 < 6 || ang < -165 || ang > -55) continue
      let best = null, bd = Infinity
      for (const p of ws) { const d = hyp(p[0] - knee[0], p[1] - knee[1]); if (d < bd) { bd = d; best = p } }
      if (!best || bd < 5 || bd > LINK) continue
      const far = bd + l2 > 42; if (far !== long) continue // a fixed walkway out to a rotunda, then the bridge
      plans.push({ pts: [best, knee, door], far, cost: bd + l2 + SKEW * Math.abs(ang + 90) + (far ? 60 : 12) })
      if (far) for (let i = 0; i < ws.length; i += 5) { const p = ws[i], d = hyp(p[0] - knee[0], p[1] - knee[1]); if (d < bd + 14 && d < LINK) plans.push({ pts: [p, knee, door], far, cost: d + l2 + SKEW * Math.abs(ang + 90) + 62 }) }
    }
    plans.sort((x, y) => x.cost - y.cost || x.pts[0][0] - y.pts[0][0] || x.pts[0][1] - y.pts[0][1])
    if (!plans.length) continue
    any = true
    const others_ = [...osm.map((f) => f.line), ...features.map((f) => f.line)]
    const no = (r) => why.set(r, (why.get(r) || 0) + 1)
    for (const c of plans.slice(0, 2500)) {
      const q = c.pts, n = q.length
      const u0 = [(q[1][0] - q[0][0]) / hyp(q[1][0] - q[0][0], q[1][1] - q[0][1]), (q[1][1] - q[0][1]) / hyp(q[1][0] - q[0][0], q[1][1] - q[0][1])]
      const ue = [(q[n - 1][0] - q[n - 2][0]) / hyp(q[n - 1][0] - q[n - 2][0], q[n - 1][1] - q[n - 2][1]), (q[n - 1][1] - q[n - 2][1]) / hyp(q[n - 1][0] - q[n - 2][0], q[n - 1][1] - q[n - 2][1])]
      const out = [q[0][0] + u0[0] * 0.8, q[0][1] + u0[1] * 0.8]
      if (lb.some((b) => inside(out, b.ring))) { no('starts into a building'); continue }
      const segs = q.slice(1).map((e, i) => [i ? q[i] : [q[0][0] + u0[0] * 1.5, q[0][1] + u0[1] * 1.5], i === n - 2 ? [e[0] + ue[0] * 0.8, e[1] + ue[1] * 0.8] : e])
      let bad = null
      for (const [a0, b0] of segs) {
        if (lb.some((b) => ringHits(a0, b0, b.ring, 1.2))) bad = 'crosses a building'
        else if (hitsPlane(s, a0, b0, true)) bad = 'crosses its own aircraft'
        else if (others.some((o) => hitsPlane(o, a0, b0, false))) bad = "crosses another stand's aircraft"
        else if (lt.some((t) => polyDist(a0, b0, t.p) < MIN_GAP)) bad = 'crosses a taxiway'
        else if (lr.some((r) => polyDist(a0, b0, r.p) < r.w / 2 + ROAD_GAP)) bad = 'crosses a road'
        else if (others_.some((l) => polyDist(a0, b0, l) < 3)) bad = 'crosses another bridge'
        if (bad) break
      }
      if (bad) { no(bad); continue }
      pick = c; break
    }
    }
    if (!any) { block('no wall point within reach of the left door'); continue }
    if (!pick) { const top = [...why.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]; block(top ? top[0] : 'no usable run'); continue }
    const r1 = (v) => Math.round(v * 10) / 10
    features.push({ k: 'jet_bridge', line: pick.pts.map((p) => [r1(p[0]), r1(p[1])]), synthetic: true, far: !!pick.far, ref: s.ref || undefined })
    mine.push(door)
    st.added++; done.add(wn + base(s.ref))
  }
  return { features, stats }
}

export const inferJetBridges = (apFeatures, extraFeatures, terminalRings) => inferJetBridgesDetailed(apFeatures, extraFeatures, terminalRings).features

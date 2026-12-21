// Taxiway overpasses: the OSM taxiway ways tagged bridge=yes rise on aircraft-grade ramps, cross as a deck and come back down.
// Pure data: zones are one polyline each (ramp + deck + ramp, ~5 m points) with a height per point; markings.js draws them,
// ground.js lifts planes by heightAt, traffic.js treats the ground under an elevated zone as not pavement.

const hyp = Math.hypot
export const DECK = 5.5, GRADE = 0.03, WIDTH = 23, STEP = 5
const smooth01 = (t) => { const c = t < 0 ? 0 : t > 1 ? 1 : t; return c * c * (3 - 2 * c) }

// one side of a bridge: the points of the same-ref ground ways chained from `from`, up to `max` metres (stops at a fork or a dead end)
function walk(from, br, ground, max) {
  const out = [], used = new Set([br])
  let cur = from, len = 0
  while (len < max) {
    const nb = []
    for (const f of ground) {
      if (used.has(f) || f.ref !== br.ref) continue
      if (hyp(f.p[0][0] - cur[0], f.p[0][1] - cur[1]) < 0.5) nb.push([f, f.p])
      else if (hyp(f.p.at(-1)[0] - cur[0], f.p.at(-1)[1] - cur[1]) < 0.5) nb.push([f, [...f.p].reverse()])
    }
    if (nb.length !== 1) break
    used.add(nb[0][0])
    for (const q of nb[0][1].slice(1)) {
      const d = hyp(q[0] - cur[0], q[1] - cur[1])
      if (len + d >= max) { const t = (max - len) / d; out.push([cur[0] + (q[0] - cur[0]) * t, cur[1] + (q[1] - cur[1]) * t]); return out }
      out.push(q); len += d; cur = q
    }
  }
  return out
}

function densify(pts, step) {
  const o = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / step)
    for (let k = 1; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n])
    o.push(b)
  }
  return o
}

export function buildOverpasses(features) {
  const tw = features.filter((f) => f.k === 'taxiway' && f.p?.length > 1)
  const ground = tw.filter((f) => !f.bridge), zones = []
  const R = DECK / GRADE
  const len = (p) => { let l = 0; for (let i = 1; i < p.length; i++) l += hyp(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return l }
  for (const br of tw.filter((f) => f.bridge)) {
    const a = walk(br.p[0], br, ground, R).reverse(), c = walk(br.p.at(-1), br, ground, R)
    const raw = [...a, ...br.p, ...c], s0 = len(a.concat([br.p[0]])), s1 = s0 + len(br.p)
    const pts = densify(raw, STEP), hy = new Float32Array(pts.length)
    const ra = Math.min(R, s0), rc = Math.min(R, len(c.length ? [br.p.at(-1), ...c] : [br.p.at(-1)]))   // a side that ends early ramps down over what there is
    let s = 0
    for (let i = 0; i < pts.length; i++) {
      if (i) s += hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
      hy[i] = s < s0 ? DECK * (1 - smooth01((s0 - s) / ra)) : s > s1 ? DECK * (1 - smooth01((s - s1) / rc)) : DECK
    }
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z) }
    zones.push({ pts, hy, W: WIDTH, s0, s1, box: [x0 - WIDTH / 2, z0 - WIDTH / 2, x1 + WIDTH / 2, z1 + WIDTH / 2] })
  }
  const heightAt = (x, z) => {
    let h = 0
    for (const zn of zones) {
      const [x0, z0, x1, z1] = zn.box
      if (x < x0 || x > x1 || z < z0 || z > z1) continue
      const p = zn.pts
      let bd = zn.W / 2, bh = 0
      for (let i = 0; i < p.length - 1; i++) {
        const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][1] - p[i][1], l2 = dx * dx + dz * dz || 1
        const t = Math.max(0, Math.min(1, ((x - p[i][0]) * dx + (z - p[i][1]) * dz) / l2)), d = hyp(x - p[i][0] - dx * t, z - p[i][1] - dz * t)
        if (d < bd) { bd = d; bh = zn.hy[i] + (zn.hy[i + 1] - zn.hy[i]) * t }
      }
      if (bh > h) h = bh
    }
    return h
  }
  return { zones, heightAt, isElevated: (x, z) => heightAt(x, z) > 0.5 }
}

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('overpass.js') && process.argv[2] === '--check') {
  const { readFileSync } = await import('node:fs')
  const ap = JSON.parse(readFileSync(new URL('./data/jfk_airport.json', import.meta.url)))
  const ov = buildOverpasses(ap.features)
  console.log('zones', ov.zones.length)
  let ok = ov.zones.length === 4
  for (const z of ov.zones) {
    let g = 0, mx = 0
    for (let i = 0; i < z.pts.length - 1; i++) { g = Math.max(g, Math.abs(z.hy[i + 1] - z.hy[i]) / hyp(z.pts[i + 1][0] - z.pts[i][0], z.pts[i + 1][1] - z.pts[i][1])); mx = Math.max(mx, z.hy[i]) }
    const L = z.pts.reduce((t, p, i) => t + (i ? hyp(p[0] - z.pts[i - 1][0], p[1] - z.pts[i - 1][1]) : 0), 0)
    let s = 0, m = null
    for (let i = 1; i < z.pts.length && !m; i++) { const d = hyp(z.pts[i][0] - z.pts[i - 1][0], z.pts[i][1] - z.pts[i - 1][1]); if (s + d >= (z.s0 + z.s1) / 2) { const t = ((z.s0 + z.s1) / 2 - s) / d; m = [z.pts[i - 1][0] + (z.pts[i][0] - z.pts[i - 1][0]) * t, z.pts[i - 1][1] + (z.pts[i][1] - z.pts[i - 1][1]) * t] } s += d }
    const hm = ov.heightAt(...m), hf = ov.heightAt(m[0] + 3000, m[1] + 3000)
    console.log(`  deck ${(z.s1 - z.s0).toFixed(1)} m at (${m.map(Math.round)}), zone ${L.toFixed(0)} m, max hy ${mx.toFixed(2)}, max grade ${g.toFixed(3)}, ends ${z.hy[0].toFixed(2)} / ${z.hy.at(-1).toFixed(2)}, heightAt mid ${hm.toFixed(2)} far ${hf}`)
    ok = ok && Math.abs(hm - DECK) < 0.01 && hf === 0 && Math.abs(mx - DECK) < 0.01 && g <= 0.05
  }
  console.log(ok ? 'OK' : 'FAIL'); if (!ok) process.exit(1)
}

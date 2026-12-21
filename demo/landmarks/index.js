// The hand-built terminals. Each module exports: default build(b, opts) drawing origin-relative geometry with b.tri / b.quad(…, kind[, shade]),
// ORIGIN (its scene position [x, z]), REPLACES ([[vertexCount, [cx, cz]], …]: the OSM rings it supersedes) and PRISMS() (scene-coordinate
// [ring, height] pairs for roof / shadow logic). main.js draws every module listed here; ?lm=off turns them all off, ?lm=twa,t8 picks some.
import * as twa from './twa.js'
import * as t1 from './t1.js'
import * as nt1 from './nt1.js'
import * as t4 from './t4.js'
import * as t5 from './t5.js'
import * as t6 from './t6.js'
import * as t8 from './t8.js'

export const LANDMARKS = { twa, t1, nt1, t4, t5, t6, t8 }

// A builder that moves everything by (dx, dz), keeping the optional shade argument (kit.js placed() drops it).
export function placedShaded(b, dx, dz) {
  const P = ([x, y, z]) => [x + dx, y, z + dz]
  return { tri: (p, q, r, k, s) => b.tri(P(p), P(q), P(r), k, s), quad: (p, q, r, t, k, s) => b.quad(P(p), P(q), P(r), P(t), k, s) }
}

// Which modules are on: all, unless ?lm=off or ?lm=name,name
export function activeLandmarks(query) {
  const v = query.get('lm')
  if (v == null) return Object.entries(LANDMARKS)
  if (v === 'off') return []
  const want = new Set(v.split(','))
  return Object.entries(LANDMARKS).filter(([n]) => want.has(n))
}

// Where a terminal's name sign floats when the footprint centre isn't a good spot (T4's centre is in the apron between its two
// concourses): name -> () => [x, z, topHeight] in scene coordinates. main.js uses these only while the landmark set is on.
const mid = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]
export const SIGNS = {
  'Terminal 4': () => { const [r, h] = t4.PRISMS()[1]; return [...mid(r), h] }, // the headhouse hall rectangle
}

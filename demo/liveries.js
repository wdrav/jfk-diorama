// Real airline paint on measured aircraft, from Open Liveries (github.com/majonesmax/open-liveries:
// data CC0, code MIT), vendored at ../vendor/open-liveries and served here as ./ol/.
//
// For an aircraft from the ADS-B feed:
//   1. scheme: its registration's own scheme (specials, retro jets, regionals flying for a mainline), else its
//      callsign's operator's scheme (Endeavor -> Delta Connection), else its airline's default scheme.
//   2. shape:  the measured outline for its ICAO type (A21N, B38M, E75L ...).
//   Not fully recognised? Unsupported type -> the airline's paint on the nearest same-family shape; missing type -> inferred
//   (registration, airline's usual jet, ADS-B size category); unknown airline -> the right shape in a plain white scheme.
//   GA and helicopters stay procedural. Approximate matches carry userData.why / .approx for the flight panel.
//   3. model:  Open Liveries' three.js example builds the aircraft from the shape and paints it with the
//      renderer's textures (SVG drawn into canvases). One model per (scheme, shape, gear), cloned per aircraft.
import { compact, simpler, silhouette } from './compact.js'
import * as THREE from 'three'
import { renderTexture, schemeOn } from './ol/renderer/dist/index.js'
import { buildMeasuredAircraft } from './ol/examples/svg-viewer/js/three/measured-model.js'
import { finishMask, finishPainter, isMetal } from './ol/examples/svg-viewer/js/three/finish.js'

const ROOT = './ol/'
const json = (p) => fetch(ROOT + p).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status} ${p}`))))

// Small canvases: the planes are a few dozen pixels long in a miniature. Width in px per texture.
const SIZE = { fuselage: 1024, fin: 512, engine: 128, winglet: 64, finish: 512 }

async function svgTexture(svg, width) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = Math.max(1, Math.round((width * image.naturalHeight) / image.naturalWidth))
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.NoColorSpace // the demo draws authored colours as-is (ColorManagement off)
    t.anisotropy = 4
    return t
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function texturesFor(scheme, shape, drawnOn) {
  const tex = (part, w, opts = {}) => svgTexture(renderTexture(scheme, part, { shape, drawnOn, ...opts }), w)
  const [fuselage, finLeft, finRight, engine, wingletLeft, wingletRight] = await Promise.all([
    tex('fuselage', SIZE.fuselage), tex('fin', SIZE.fin, { side: 'left' }), tex('fin', SIZE.fin, { side: 'right' }),
    svgTexture(renderTexture(scheme, 'engine', { shape }), SIZE.engine),
    tex('winglet', SIZE.winglet, { side: 'left' }), tex('winglet', SIZE.winglet, { side: 'right' }),
  ])
  const fuselageFinish = isMetal(scheme)
    ? await svgTexture(renderTexture(finishMask(scheme), 'fuselage', { shape, drawnOn, logo: finishPainter() }), SIZE.finish)
    : undefined
  return { fuselage, finLeft, finRight, engine, wingletLeft, wingletRight, fuselageFinish }
}

export async function createLiveries() {
  const ix = await json('index.json')
  const cache = new Map()
  const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key) }
  const livery = (id) => once(`l:${id}`, () => json(`liveries/${id}.json`))
  const shape = (id) => once(`s:${id}`, () => json(`shapes/${id}.json`))
  const defaultOf = (icao) => ix.schemes.find((s) => s.airline === icao && s.default)?.id
  const shapeFor = (type) => (ix.shapes.find((s) => s.id === type) ?? ix.shapes.find((s) => s.types.includes(type)))?.id

  const airframeFile = (icao) => (ix.airframeFiles.includes(icao) ? once(`a:${icao}`, () => json(`airframes/${icao}.json`).catch(() => null)) : Promise.resolve(null))

  // Fallbacks for aircraft that aren't fully recognised. Families are ordered by size (and ceo/neo kept adjacent),
  // so "nearest" in the list is the closest sibling that has a measured shape. cls = size class, for matching ADS-B category.
  const FAMILIES = [
    { cls: 'narrow', t: ['A318', 'A319', 'A19N', 'A320', 'A20N', 'A321', 'A21N'] },
    { cls: 'narrow', t: ['B731', 'B732', 'B733', 'B734', 'B735', 'B736', 'B737', 'B37M', 'B738', 'B38M', 'B739', 'B39M', 'B3XM'] },
    { cls: 'narrow', t: ['B752', 'B753'] },
    { cls: 'narrow', t: ['B721', 'B722', 'B712', 'DC91', 'DC93', 'DC95', 'MD81', 'MD82', 'MD83', 'MD87', 'MD88', 'MD90'] },
    { cls: 'narrow', t: ['BCS1', 'A221', 'BCS3', 'A223'] },
    { cls: 'heavy', t: ['A332', 'A333', 'A338', 'A339', 'A343', 'A342', 'A345', 'A346'] },
    { cls: 'heavy', t: ['A358', 'A359', 'A35K'] },
    { cls: 'heavy', t: ['A388'] },
    { cls: 'heavy', t: ['B741', 'B742', 'B743', 'B744', 'B74S', 'B748'] },
    { cls: 'heavy', t: ['B762', 'B763', 'B764'] },
    { cls: 'heavy', t: ['B772', 'B77L', 'B77W', 'B773', 'B778', 'B779'] },
    { cls: 'heavy', t: ['B788', 'B789', 'B78X'] },
    { cls: 'heavy', t: ['DC10', 'MD11'] },
    { cls: 'regional', t: ['E135', 'E145', 'E45X', 'E170', 'E75S', 'E75L', 'E175', 'E275', 'E190', 'E195', 'E290', 'E295'] },
    { cls: 'regional', t: ['CRJ1', 'CRJ2', 'CRJ7', 'CRJ9', 'CRJX'] },
    { cls: 'regional', t: ['AT42', 'AT43', 'AT45', 'AT46', 'AT72', 'AT73', 'AT75', 'AT76'] },
    { cls: 'regional', t: ['DH8A', 'DH8B', 'DH8C', 'DH8D'] },
  ]
  const familyOf = (type) => FAMILIES.find((f) => f.t.includes(type))
  const classOf = (type) => familyOf(type)?.cls ?? 'other'
  /** Category -> size classes that can plausibly carry it, and a typical type for each category. */
  const CAT_CLASSES = { A2: ['regional'], A3: ['regional', 'narrow'], A4: ['narrow', 'heavy'], A5: ['heavy'] }
  const CAT_TYPE = { A2: 'E75L', A3: 'B738', A4: 'B752', A5: 'B77W' }
  const fits = (type, cat) => !CAT_CLASSES[cat] || CAT_CLASSES[cat].includes(classOf(type))

  /** The closest sibling of `type` (same family) that has a measured shape: { type, shapeId } or null. */
  function nearestSibling(type) {
    const f = familyOf(type)
    if (!f) return null
    const i = f.t.indexOf(type)
    const near = f.t.map((t, j) => ({ t, j })).filter(({ t }) => t !== type && shapeFor(t))
      .sort((a, b) => Math.abs(a.j - i) - Math.abs(b.j - i) || a.j - b.j)[0]
    return near ? { type: near.t, shapeId: shapeFor(near.t) } : null
  }

  /** The airline's own measured type, when the feed doesn't say: registration -> airframes, else its commonest. */
  async function inferType(ac, scheme) {
    const airline = scheme.split('/')[0], cat = ac.cat
    const file = await airframeFile(airline)
    const frames = file?.airframes ?? []
    const mine = ac.reg && frames.find((f) => f.registration === ac.reg && f.type && shapeFor(f.type))
    if (mine) return { type: mine.type, how: 'registration' }
    const tally = new Map()
    const add = (t, n) => { if (t && shapeFor(t) && fits(t, cat)) tally.set(t, (tally.get(t) || 0) + n) }
    for (const f of frames) add(f.type, 1)
    const dflt = ix.schemes.find((s) => s.airline === airline && s.default)
    add(dflt?.drawnOn, 1000) // the default scheme's own shape is the best guess at the airline's usual jet
    add(ix.schemes.find((s) => s.id === scheme)?.drawnOn, 500)
    const best = [...tally].sort((a, b) => b[1] - a[1])[0]
    if (best) return { type: best[0], how: 'airline fleet guess' }
    const t = CAT_TYPE[cat]
    return t ? { type: t, how: 'size guess' } : null
  }

  // A plain scheme in Open Liveries' own format: white fuselage, grey belly, plain white tail, grey wings.
  const GENERIC = 'GENERIC/plain'
  const GENERIC_SCHEME = {
    id: GENERIC, airline: 'GENERIC', name: 'Plain white', kind: 'standard', confidence: 'low',
    palette: { white: { hex: '#F1F2F4' }, belly: { hex: '#A9AFB8' }, wingGray: { hex: '#B9BEC6' }, lip: { hex: '#C9CDD2' } },
    finish: 'gloss',
    fuselage: {
      base: 'white', radome: { color: 'white' }, windows: 'plain',
      areas: [{ name: 'grey belly', color: 'belly', points: [[0.03, -0.55], [0.5, -0.5], [0.78, -0.55], [0.8, -1], [0.03, -1]], smooth: true }],
    },
    fin: { base: 'white', mirrored: true },
    wings: { top: 'wingGray', under: 'wingGray' },
    engines: { cowling: 'white', inletLip: 'lip' },
  }

  /**
   * Which scheme and shape an aircraft gets, and why; null when it should keep the procedural model.
   * Exact: { scheme, shapeId, why: 'registration' | 'operator' | 'airline' }. Approximate matches add `approx`, a short
   * phrase for the flight panel, and set `why` to the rule used: 'family A21N->A321', 'type from registration',
   * 'airline fleet guess', 'size guess' or 'generic livery'.
   */
  async function resolve(ac) {
    const cat = ac.cat
    if (cat === 'A1' || cat === 'A7' || cat === 'B1' || cat === 'B2') return null // light planes and helicopters stay procedural
    const icao = /^[A-Z]{3}\d/.test(ac.cs || '') ? ac.cs.slice(0, 3) : null
    let scheme = ac.reg && ix.registrations[ac.reg], why = 'registration'
    if (!scheme && icao && ix.operators[icao]) { scheme = ix.operators[icao].wears; why = 'operator' }
    if (!scheme && icao) { scheme = defaultOf(icao) ?? ix.schemes.find((s) => s.airline === icao && s.kind === 'standard' && s.commonest)?.id; why = 'airline' }
    const type = ac.type || null
    const exact = type && shapeFor(type)
    if (exact) {
      if (scheme) return { scheme, shapeId: exact, why }
      return { scheme: GENERIC, shapeId: exact, why: 'generic livery', approx: 'airline not recognised, plain paint' }
    }
    if (type) { // a type we have no outline for
      const sib = nearestSibling(type)
      if (!sib) return null // business jets, turboprops, GA: no airliner stand-in
      if (!scheme) return { scheme: GENERIC, shapeId: sib.shapeId, why: 'generic livery', approx: `airline not recognised, plain paint on ${sib.type} shape` }
      return { scheme, shapeId: sib.shapeId, why: `family ${type}->${sib.type}`, approx: `${sib.type} family` }
    }
    if (!scheme) return null // no type and no airline: nothing to go on
    const guess = await inferType(ac, scheme)
    if (!guess) return null
    const shapeId = shapeFor(guess.type)
    const approx = guess.how === 'registration' ? `type from registration, ${guess.type}` : guess.how === 'size guess' ? `type unknown, size guess ${guess.type}` : `type unknown, ${guess.type}`
    return { scheme, shapeId, why: guess.how === 'registration' ? 'type from registration' : guess.how, approx }
  }

  /** The scheme to paint: itself, or its airline's default when it's described in words only. */
  async function drawable(id) {
    if (id === GENERIC) return GENERIC_SCHEME
    const l = await livery(id)
    if (l.fuselage) return l
    const d = defaultOf(l.airline)
    if (d && d !== id) { const dl = await livery(d); if (dl.fuselage) return dl }
    return l.fin ? l : null
  }

  /** A template model (nose +x, origin at the fuselage middle), cached; clone it per aircraft. */
  function template(r, gear) {
    return once(`m:${r.scheme}|${r.shapeId}|${gear}`, async () => {
      const [base, sh] = await Promise.all([drawable(r.scheme), shape(r.shapeId)])
      if (!base) return null
      const measuredId = shapeFor(base.drawnOn)
      const drawnOn = measuredId ? await shape(measuredId) : undefined
      const textures = await texturesFor(base, sh, drawnOn)
      const make = (detail) => {
        const built = buildMeasuredAircraft(schemeOn(base, sh), sh, textures, { gear, detail })
        built.rotation.y = Math.PI // Open Liveries' nose points to -x; the demo's to +x (left side stays left)
        built.traverse((o) => {
          if (!o.isMesh) return
          // No env map here, and metal only shows what it reflects: a metallic or bare-metal scheme (American's silver
          // mica, ...) would render near-black. Paint every surface as matte, so silver shows as its authored colour.
          for (const m of [o.material].flat()) {
            if (m.metalnessMap || m.roughnessMap) { m.metalnessMap = null; m.roughnessMap = null; m.needsUpdate = true }
            m.metalness = 0; m.roughness = 0.6
          }
        })
        const g = new THREE.Group(); g.add(built); return [g, built]
      }
      // two versions, each a few meshes instead of ~70: main.js shows the simple one while the plane is small on screen
      const rest = () => new Promise((r) => setTimeout(r, 8)) // let a frame through between steps
      await rest(); const [full, built] = make(0.3), holder = new THREE.Group()
      const box = new THREE.Box3().setFromObject(full), size = box.getSize(new THREE.Vector3()); await rest()
      const hi = await compact(full, rest); await rest(); const lo = await simpler(hi, 0.45, rest); hi.name = 'hi'; lo.name = 'lo'; hi.visible = false
      const shadow = await once(`shadow:${r.shapeId}|${gear}`, async () => silhouette(lo, 0.8))
      holder.add(hi, lo)
      holder.userData = {
        size: Math.max(size.x, size.z), shadow,
        // centre height above the ground: the measured gear's ground line, else the belly
        clearance: gear && built.userData.ground !== undefined ? -built.userData.ground : -box.min.y,
        cabin: sh.cabin, cockpit: sh.cockpit, // window rows, for the night lights
        name: base.name, airline: ix.airlines[base.airline]?.name, special: base.kind !== 'standard',
      }
      return holder
    })
  }

  return {
    resolve,
    async model(ac) {
      const r = await resolve(ac)
      if (!r) return null
      const t = await template(r, !!ac.ground)
      if (!t) return null
      const m = t.clone(true)
      m.userData = { ...t.userData, scheme: r.scheme, why: r.why, approx: r.approx ?? null }
      return m
    },
    airline: (icao) => ix.airlines[icao]?.name,
  }
}

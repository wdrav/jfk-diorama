// Real airline paint on measured aircraft, from Open Liveries (github.com/majonesmax/open-liveries:
// data CC0, code MIT), vendored at ../vendor/open-liveries and served here as ./ol/.
//
// For an aircraft from the ADS-B feed:
//   1. scheme: its registration's own scheme (specials, retro jets, regionals flying for a mainline), else its
//      callsign's operator's scheme (Endeavor -> Delta Connection), else its airline's default scheme.
//   2. shape:  the measured outline for its ICAO type (A21N, B38M, E75L ...).
//   3. model:  Open Liveries' three.js example builds the aircraft from the shape and paints it with the
//      renderer's textures (SVG drawn into canvases). One model per (scheme, shape, gear), cloned per aircraft.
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

  /** Which scheme and shape an aircraft gets, and why; null when there's no airline scheme or measured type. */
  function resolve(ac) {
    const icao = /^[A-Z]{3}\d/.test(ac.cs || '') ? ac.cs.slice(0, 3) : null
    let scheme = ac.reg && ix.registrations[ac.reg], why = 'registration'
    if (!scheme && icao && ix.operators[icao]) { scheme = ix.operators[icao].wears; why = 'operator' }
    if (!scheme && icao) { scheme = defaultOf(icao); why = 'airline' }
    const shapeId = ac.type && shapeFor(ac.type)
    return scheme && shapeId ? { scheme, shapeId, why } : null
  }

  /** The scheme to paint: itself, or its airline's default when it's described in words only. */
  async function drawable(id) {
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
      const built = buildMeasuredAircraft(schemeOn(base, sh), sh, textures, { gear, detail: 0.3 }) // a miniature: ~7k vertices, not 77k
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
      const holder = new THREE.Group()
      holder.add(built)
      const box = new THREE.Box3().setFromObject(holder), size = box.getSize(new THREE.Vector3())
      holder.userData = {
        size: Math.max(size.x, size.z),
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
      const r = resolve(ac)
      if (!r) return null
      const t = await template(r, !!ac.ground)
      if (!t) return null
      const m = t.clone(true)
      m.userData = { ...t.userData, scheme: r.scheme, why: r.why }
      return m
    },
    airline: (icao) => ix.airlines[icao]?.name,
  }
}

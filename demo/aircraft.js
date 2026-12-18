// Procedural low-poly aircraft, built per ICAO type code (the approach Tiny SFO and tiny-runways both use:
// no downloaded model files, just dimensions + a few shape flags per type).
import * as THREE from 'three'

// [length m, span m, engines, layout]  layout: w = wing jets, r = rear jets, p = props, h = helicopter
export const TYPES = {
  A319: [33.8, 35.8, 2, 'w'], A320: [37.6, 35.8, 2, 'w'], A20N: [37.6, 35.8, 2, 'w'], A321: [44.5, 35.8, 2, 'w'], A21N: [44.5, 35.8, 2, 'w'],
  BCS1: [35.0, 35.1, 2, 'w'], BCS3: [38.7, 35.1, 2, 'w'], A221: [35.0, 35.1, 2, 'w'], A223: [38.7, 35.1, 2, 'w'],
  B737: [33.6, 35.8, 2, 'w'], B738: [39.5, 35.8, 2, 'w'], B38M: [39.5, 35.9, 2, 'w'], B739: [42.1, 35.8, 2, 'w'], B39M: [42.2, 35.9, 2, 'w'],
  B752: [47.3, 38.0, 2, 'w'], B753: [54.4, 38.0, 2, 'w'], B763: [54.9, 47.6, 2, 'w'], B764: [61.4, 51.9, 2, 'w'],
  B772: [63.7, 60.9, 2, 'w'], B77W: [73.9, 64.8, 2, 'w'], B788: [56.7, 60.1, 2, 'w'], B789: [62.8, 60.1, 2, 'w'], B78X: [68.3, 60.1, 2, 'w'],
  A332: [58.8, 60.3, 2, 'w'], A333: [63.7, 60.3, 2, 'w'], A339: [63.7, 64.0, 2, 'w'], A359: [66.8, 64.8, 2, 'w'], A35K: [73.8, 64.8, 2, 'w'],
  A388: [72.7, 79.8, 4, 'w'], B744: [70.7, 64.4, 4, 'w'], B748: [76.3, 68.4, 4, 'w'],
  E170: [29.9, 26.0, 2, 'w'], E75L: [31.7, 26.0, 2, 'w'], E75S: [31.7, 26.0, 2, 'w'], E190: [36.2, 28.7, 2, 'w'],
  CRJ2: [26.8, 21.2, 2, 'r'], CRJ7: [32.5, 23.2, 2, 'r'], CRJ9: [36.2, 24.9, 2, 'r'], E145: [29.9, 20.0, 2, 'r'], E135: [26.3, 20.0, 2, 'r'],
  CL35: [20.9, 21.0, 2, 'r'], C68A: [19.0, 22.0, 2, 'r'], E55P: [15.6, 16.2, 2, 'r'], GLF4: [26.9, 23.7, 2, 'r'],
  DH8D: [32.8, 28.4, 2, 'p'], AT76: [27.2, 27.1, 2, 'p'], B190: [17.6, 17.7, 2, 'p'], BE20: [13.3, 16.6, 2, 'p'], SW4: [18.1, 17.4, 2, 'p'], PA44: [8.4, 11.8, 2, 'p'],
  C172: [8.3, 11.0, 1, 'p'], C182: [8.8, 11.0, 1, 'p'], C72R: [8.3, 11.0, 1, 'p'], C170: [7.6, 11.0, 1, 'p'], P28A: [7.3, 10.7, 1, 'p'], P28R: [7.6, 10.8, 1, 'p'],
  SR20: [7.9, 11.7, 1, 'p'], SR22: [7.9, 11.7, 1, 'p'], DA40: [8.0, 11.9, 1, 'p'], T206: [8.6, 11.0, 1, 'p'],
  B407: [12.7, 10.7, 1, 'h'], EC35: [12.2, 10.2, 1, 'h'], A139: [16.7, 13.8, 2, 'h'], R44: [11.7, 10.1, 1, 'h'],
}
const BY_CATEGORY = { A1: [8.5, 11, 1, 'p'], A2: [16, 17, 2, 'p'], A3: [38, 35, 2, 'w'], A4: [47, 38, 2, 'w'], A5: [65, 62, 2, 'w'], A7: [12, 10.5, 1, 'h'] }

// Simplified, logo-free airline colours: [body, tail, belly/accent]
const LIVERIES = {
  UAL: ['#f2f4f7', '#1b3b7a', '#5b7ab8'], SWA: ['#304cb2', '#304cb2', '#e8b22d'], FFT: ['#f4f6f4', '#2e7d4f', '#2e7d4f'],
  AAL: ['#c9ced4', '#3b6cb4', '#c33b3b'], DAL: ['#f4f5f7', '#9e1f2f', '#14284b'], JBU: ['#f4f5f7', '#0c3c80', '#3f7ad6'],
  SKW: ['#f4f5f7', '#2d3f63', '#9aa6ba'], RPA: ['#f4f5f7', '#2d3f63', '#9aa6ba'], ENY: ['#c9ced4', '#3b6cb4', '#c33b3b'],
  EDV: ['#f4f5f7', '#9e1f2f', '#14284b'], ASA: ['#f4f5f7', '#01426a', '#3aa0c8'], NKS: ['#f2d200', '#1a1a1a', '#1a1a1a'],
  FDX: ['#f4f5f7', '#4d148c', '#ff6200'], UPS: ['#5a3a22', '#5a3a22', '#f2b51c'], BAW: ['#f4f5f7', '#1b2f5f', '#c8102e'],
  AFR: ['#f4f5f7', '#0a2b78', '#e2001a'], DLH: ['#f4f5f7', '#05164d', '#f9b000'], EJA: ['#f4f5f7', '#1a2a44', '#c0a062'],
  EPI: ['#f4f5f7', '#4a5a6a', '#a0aab4'], CXK: ['#f4f5f7', '#7a2030', '#7a2030'], LYM: ['#f4f5f7', '#2a6040', '#2a6040'],
}
const GA = ['#f6f6f2', '#c0392b', '#c0392b']
export const livery = (cs) => LIVERIES[(cs || '').slice(0, 3)] || (/^N\d/.test(cs || '') ? GA : ['#f2f4f7', '#7d8894', '#a3adb8'])

export function dims(type, cat) {
  return TYPES[type] || BY_CATEGORY[cat] || BY_CATEGORY.A3
}

const mats = new Map()
const mat = (c) => {
  if (!mats.has(c)) mats.set(c, new THREE.MeshLambertMaterial({ color: c, flatShading: true }))
  return mats.get(c)
}

// A swept, tapered slab (wing / stabiliser). Built along z (span), chord along x.
function wing(span, chord, sweep, taper, thick) {
  const g = new THREE.BoxGeometry(chord, thick, span, 1, 1, 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), t = Math.abs(z) / (span / 2)
    p.setX(i, p.getX(i) * (1 - taper * t) - Math.abs(z) * sweep)
  }
  g.computeVertexNormals()
  return g
}

// Model nose points along +x, up is +y, origin at the centre of the fuselage.
export function buildAircraft(type, cat, callsign) {
  const [L, S, n, layout] = dims(type, cat)
  const [body, tail, accent] = livery(callsign)
  const g = new THREE.Group()
  const r = layout === 'h' ? L * 0.13 : Math.max(0.6, L * 0.055)

  if (layout === 'h') {
    const cab = new THREE.Mesh(new THREE.SphereGeometry(r * 1.6, 8, 6), mat(body)); cab.scale.set(1.4, 1, 1); g.add(cab)
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.25, r * 0.4, L * 0.55, 5), mat(tail))
    boom.rotation.z = Math.PI / 2; boom.position.x = -L * 0.35; g.add(boom)
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(S / 2, S / 2, 0.15, 16), new THREE.MeshLambertMaterial({ color: '#333', transparent: true, opacity: 0.35 }))
    rotor.position.y = r * 1.8; rotor.userData.spin = true; g.add(rotor)
    return finish(g, L, S)
  }

  const fus = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L * 0.72, 10), mat(body))
  fus.rotation.z = Math.PI / 2; g.add(fus)
  const nose = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(body))
  nose.rotation.z = -Math.PI / 2; nose.scale.set(1, 1.6, 1); nose.position.x = L * 0.36; g.add(nose)
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r, L * 0.2, 10), mat(body))
  cone.rotation.z = Math.PI / 2; cone.position.set(-L * 0.46, r * 0.25, 0); g.add(cone)
  const belly = new THREE.Mesh(new THREE.BoxGeometry(L * 0.7, r * 0.5, r * 1.6), mat(accent))
  belly.position.y = -r * 0.62; g.add(belly)

  const jet = layout !== 'p'
  const w = new THREE.Mesh(wing(S, L * (jet ? 0.16 : 0.13), jet ? 0.5 : 0.05, 0.55, r * 0.18), mat(body))
  w.position.set(layout === 'p' && n === 1 ? L * 0.1 : L * 0.02, layout === 'r' || !jet ? r * 0.55 : -r * 0.4, 0); g.add(w)
  const hs = new THREE.Mesh(wing(S * 0.35, L * 0.09, jet ? 0.55 : 0.1, 0.5, r * 0.12), mat(body))
  const tTail = layout === 'r'
  hs.position.set(-L * 0.44, tTail ? r * 3.2 : r * 0.3, 0); g.add(hs)
  const fin = new THREE.Mesh(wing(L * 0.15, L * 0.13, jet ? 0.9 : 0.4, 0.45, r * 0.12), mat(tail))
  fin.rotation.x = Math.PI / 2; fin.position.set(-L * 0.4, r + L * 0.075, 0); g.add(fin)

  if (layout === 'w') {
    const eng = new THREE.CylinderGeometry(r * 0.42, r * 0.36, L * 0.1, 8)
    const spots = n === 4 ? [0.32, 0.6] : [0.33]
    for (const f of spots) for (const s of [-1, 1]) {
      const e = new THREE.Mesh(eng, mat(accent))
      e.rotation.z = Math.PI / 2; e.position.set(L * 0.09 - f * S * 0.25, -r * 0.95, s * f * S * 0.5); g.add(e)
    }
  } else if (layout === 'r') {
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.4, L * 0.13, 8), mat(accent))
      e.rotation.z = Math.PI / 2; e.position.set(-L * 0.3, r * 0.5, s * r * 1.5); g.add(e)
    }
  } else if (n === 2) {
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.35, L * 0.16, 6), mat(body))
      e.rotation.z = Math.PI / 2; e.position.set(L * 0.1, r * 0.3, s * S * 0.2); g.add(e)
    }
  }
  return finish(g, L, S)
}

function finish(g, L, S) {
  g.userData.size = Math.max(L, S)
  return g
}

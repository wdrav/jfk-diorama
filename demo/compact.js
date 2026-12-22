// Open Liveries builds an aircraft from ~70 meshes with a material each. In a scene with 70 planes, each with a shadow, that is 10,000 draw
// calls. compact() turns one into a few meshes: everything that is just a colour becomes one mesh with vertex colours, and parts that share a texture
// are joined. simpler() derives the version for planes that are small on screen, silhouette() the shadow. All three run while the scene is
// moving, so they work on plain arrays and hand back control between steps (`rest`).
import * as THREE from 'three'

function join(parts, colour, uv) { // parts: [{ mesh, m (matrix relative to the root) }]
  let nv = 0, ni = 0
  for (const { mesh: { geometry: g } } of parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count }
  const P = new Float32Array(nv * 3), Q = new Float32Array(nv * 3), U = uv && new Float32Array(nv * 2), C = colour && new Float32Array(nv * 3), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), N = new THREE.Matrix3()
  let o = 0, k = 0
  for (const { mesh, m } of parts) {
    const g = mesh.geometry, p = g.attributes.position.array, n = g.attributes.normal.array, t = U && g.attributes.uv?.array, c = mesh.material.color, e = m.elements, f = N.getNormalMatrix(m).elements, count = g.attributes.position.count
    for (let i = 0, a = o * 3; i < count * 3; i += 3, a += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2]; P[a] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[a + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[a + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
      const u = n[i], v = n[i + 1], w = n[i + 2], X = f[0] * u + f[3] * v + f[6] * w, Y = f[1] * u + f[4] * v + f[7] * w, Z = f[2] * u + f[5] * v + f[8] * w, l = Math.sqrt(X * X + Y * Y + Z * Z) || 1; Q[a] = X / l; Q[a + 1] = Y / l; Q[a + 2] = Z / l
      if (C) { C[a] = c.r; C[a + 1] = c.g; C[a + 2] = c.b }
    }
    if (t) U.set(t.length === count * 2 ? t : t.subarray(0, count * 2), o * 2)
    const x = g.index?.array, m0 = x ? g.index.count : count, flip = m.determinant() < 0
    for (let i = 0; i < m0; i += 3) { const a = x ? x[i] : i, b = x ? x[i + 1] : i + 1, d = x ? x[i + 2] : i + 2; I[k++] = o + a; I[k++] = o + (flip ? d : b); I[k++] = o + (flip ? b : d) }
    o += count
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); if (U) g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); if (C) g.setAttribute('color', new THREE.BufferAttribute(C, 3))
  g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere()
  return g
}
// Fewer triangles: vertices within the same small box (`cell` metres) become one, kept apart where the paint has a seam or the two faces of a wing would merge.
function simplify(g, cell, shape = false) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, t = shape ? null : g.attributes.uv?.array, c = shape ? null : g.attributes.color?.array, count = g.attributes.position.count, key = new Map(), to = new Uint32Array(count), keep = []
  for (let i = 0; i < count; i++) {
    const a = i * 3, side = shape ? 0 : n[a + 1] > 0.35 ? 0 : n[a + 1] < -0.35 ? 1 : n[a + 2] > 0 ? 2 : 3
    let k = ((Math.round(p[a] / cell) + 512) * 1024 + Math.round(p[a + 1] / cell) + 512) * 1024 + Math.round(p[a + 2] / cell) + 512
    k = k * 4 + side; if (t) k = k * 16 + (Math.floor(t[i * 2] * 3.99) & 3) * 4 + (Math.floor(t[i * 2 + 1] * 3.99) & 3); else if (c) k = k * 64 + (Math.round(c[a] * 3) * 16 + Math.round(c[a + 1] * 3) * 4 + Math.round(c[a + 2] * 3))
    let j = key.get(k); if (j === undefined) { key.set(k, j = keep.length); keep.push(i) } to[i] = j
  }
  const x = g.index.array, I = [], seen = new Set(), M = keep.length
  for (let i = 0; i < x.length; i += 3) { const a = to[x[i]], b = to[x[i + 1]], d = to[x[i + 2]]; if (a === b || b === d || a === d) continue; const lo = Math.min(a, b, d), hi = Math.max(a, b, d), k = (lo * M + a + b + d - lo - hi) * M + hi; if (seen.has(k)) continue; seen.add(k); I.push(a, b, d) }
  const out = new THREE.BufferGeometry()
  for (const [name, a] of Object.entries(g.attributes)) { if (shape && name !== 'position') continue; const s = a.itemSize, src = a.array, A = new Float32Array(M * s); for (let j = 0; j < M; j++) for (let k = 0; k < s; k++) A[j * s + k] = src[keep[j] * s + k]; out.setAttribute(name, new THREE.BufferAttribute(A, s)) }
  out.setIndex(I); out.computeBoundingSphere(); return out
}
const solid = (m) => { m.userData.solid = true; return m } // never drawn as wireframe (main.js, blueprint)
let plainHi = null, plainLo = null // one shared material for all the plain parts of all planes
/** root -> a group of a few meshes that looks the same. */
export async function compact(root, rest) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), flat = [], tex = new Map(), out = new THREE.Group()
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return
    const m = o.material, q = { mesh: o, m: inv.clone().multiply(o.matrixWorld) }
    if (Array.isArray(m) || m.transparent || m.alphaTest > 0) { const k = o.clone(false); q.m.decompose(k.position, k.quaternion, k.scale); k.updateMatrix(); k.userData.special = true; out.add(k) } // special ones stay as they are
    else if (m.map) { const k = m.map.uuid + m.side + m.color.getHex(); (tex.get(k) || tex.set(k, []).get(k)).push(q) } else flat.push(q)
  })
  const add = (geometry, material) => out.add(new THREE.Mesh(geometry, solid(material)))
  if (flat.length) add(join(flat, true, false), plainHi ??= new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, metalness: 0, roughness: 0.6 }))
  await rest()
  for (const l of tex.values()) add(join(l, false, true), l[0].mesh.material)
  out.traverse((o) => { o.matrixAutoUpdate = false })
  return out
}
/** The version for planes that are small on screen: `cell` metres of detail given up, simpler lighting. */
export async function simpler(group, cell, rest) {
  const out = new THREE.Group()
  for (const o of group.children) {
    const m = o.material; if (o.userData.special) { const k = o.clone(false); k.updateMatrix(); out.add(k); continue }
    out.add(new THREE.Mesh(simplify(o.geometry, cell), m === plainHi ? (plainLo ??= solid(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))) : solid(new THREE.MeshLambertMaterial({ map: m.map, color: m.color, side: m.side })))); await rest()
  }
  out.traverse((o) => { o.matrixAutoUpdate = false })
  return out
}
/** One bare geometry of the whole plane, for its shadow. */
export function silhouette(group, cell) {
  const parts = group.children.map((o) => { let g = o.geometry; if (o.userData.special) { g = g.clone().applyMatrix4(o.matrix); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]) } return simplify(g, cell, true) }); let nv = 0, ni = 0; for (const g of parts) { nv += g.attributes.position.count; ni += g.index.count }
  const P = new Float32Array(nv * 3), I = new Uint32Array(ni); let o = 0, k = 0
  for (const g of parts) { P.set(g.attributes.position.array, o * 3); for (const i of g.index.array) I[k++] = i + o; o += g.attributes.position.count }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g
}

#!/usr/bin/env python3
"""Bakes Kenney's Car Kit (CC0, https://kenney.nl/assets/car-kit) into the compact car models the page loads.

  python3 scripts/bake_cars.py "/path/to/kenney_car-kit"        (the unzipped pack: it has Models/GLB format/)

The pack's GLBs sample colours from an external palette (Textures/colormap.png). This script reads each vertex's UV,
looks the colour up in that palette and stores it as a vertex colour, so the page needs no texture. It also:
  - rotates the models to front = +x, up = +y, centred on the car's middle, and stretches them to real-world size
    (the pack's cars are chunky: length x width x height are set per type, see TYPES);
  - replaces the detailed wheels with 8-sided prisms (a third of the vertices);
  - flags the body-paint vertices (their colour becomes a grey shading ratio, tinted per car at run time);
  - adds a procedural city bus (the pack has none).
Output (demo/models/cars/): cars.bin (per model: positions f32 x3, colours u8 x3, paint u8, indices u16), cars.json
(the index) and License.txt (Kenney's).  Needs numpy and Pillow.
"""
import json, math, os, shutil, struct, sys
import numpy as np
from PIL import Image

KIT = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Downloads/kenney_car-kit')
GLB = os.path.join(KIT, 'Models', 'GLB format')
OUT = os.path.join(os.path.dirname(__file__), '..', 'demo', 'models', 'cars')
cm = np.asarray(Image.open(os.path.join(GLB, 'Textures', 'colormap.png')).convert('RGB'))

# name: (file, length m, width m, height m, paint palette cells (col, row) of colormap.png in 64x128 px cells)
TYPES = {
    'sedan':  ('sedan', 4.8, 1.85, 1.45, {(6, 1)}),
    'suv':    ('suv', 5.0, 1.95, 1.75, {(3, 1)}),
    'taxi':   ('taxi', 5.0, 1.9, 1.5, {(4, 1)}),
    'van':    ('van', 5.2, 2.0, 1.95, {(7, 1)}),
    'pickup': ('truck', 5.6, 2.0, 1.9, {(3, 1)}),
    'box':    ('delivery', 8.5, 2.45, 3.3, {(3, 1)}),
    'police': ('police', 5.0, 1.9, 1.5, set()),
}

def read_glb(path):
    d = open(path, 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n]); off = 20 + n
    bl = struct.unpack('<I', d[off:off + 4])[0]
    return j, d[off + 8:off + 8 + bl]

def acc(j, b, i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
    nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']]
    o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(b, dtype=dt, count=a['count'] * nc, offset=o).reshape(-1, nc)

def prims(j, b, node):
    out = []
    t = np.array(node.get('translation', [0, 0, 0]), float)
    for p in j['meshes'][node['mesh']]['primitives']:
        P = acc(j, b, p['attributes']['POSITION']).astype(float) + t
        U = acc(j, b, p['attributes']['TEXCOORD_0'])
        I = acc(j, b, p['indices']).reshape(-1).astype(np.int64)
        out.append((P, U, I))
    return out

def prism(cx, cy, cz, r, w, sides=8):
    """a wheel: axis along z, radius r, width w. -> verts [(x,y,z,(rgb))], tris"""
    V, T = [], []
    tyre, hub = (45, 45, 50), (150, 152, 165)
    for s in (-1, 1):   # rim ring per side (tyre colour)
        for k in range(sides):
            a = 2 * math.pi * (k + 0.5) / sides
            V.append((cx + r * math.cos(a), cy + r * math.sin(a), cz + s * w / 2, tyre))
    for k in range(sides):
        k2 = (k + 1) % sides
        T += [(k, k2, sides + k2), (k, sides + k2, sides + k)]
    for s in (-1, 1):   # outer faces: dark ring + lighter hub
        base = len(V)
        for k in range(sides):
            a = 2 * math.pi * (k + 0.5) / sides
            V.append((cx + r * math.cos(a), cy + r * math.sin(a), cz + s * w / 2, tyre))
        c = len(V); V.append((cx, cy, cz + s * (w / 2 + 0.01), hub))
        for k in range(sides):
            k2 = (k + 1) % sides
            T.append((c, base + k, base + k2) if s > 0 else (c, base + k2, base + k))
    return V, T

def box(x0, x1, y0, y1, z0, z1, col):
    V = [(x, y, z, col) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    # vertex index = x*4 + y*2 + z
    q = lambda a, b, c, d: [(a, b, c), (a, c, d)]
    T = q(0, 1, 3, 2) + q(4, 6, 7, 5) + q(0, 4, 5, 1) + q(2, 3, 7, 6) + q(0, 2, 6, 4) + q(1, 5, 7, 3)
    return V, T

def orient(V, T):
    """make every triangle's winding match its geometric outward side (flat shading needs consistent winding): flip those pointing at the centroid"""
    P = np.array([v[:3] for v in V]); c = P.mean(0); out = []
    for a, b, d in T:
        n = np.cross(P[b] - P[a], P[d] - P[a]); m = (P[a] + P[b] + P[d]) / 3
        out.append((a, b, d) if np.dot(n, m - c) >= 0 else (a, d, b))
    return out

def merge(parts):
    V, T = [], []
    for pv, pt in parts:
        o = len(V); V += pv; T += [(a + o, b + o, c + o) for a, b, c in pt]
    return V, T

def bake_kenney(key):
    f, L, W, H, pal = TYPES[key]
    j, b = read_glb(os.path.join(GLB, f + '.glb'))
    body, wheels = [], []
    for node in j['nodes']:
        if 'mesh' not in node: continue
        (wheels if node['name'].startswith('wheel') and node['name'] != 'wheel-back' else body).append(node)  # 'wheel-back' = the SUV's spare
    P, C, F, I = [], [], [], []
    for node in body:
        for p, u, idx in prims(j, b, node):
            px = np.clip((u[:, 0] * 512).astype(int), 0, 511); py = np.clip((u[:, 1] * 512).astype(int), 0, 511)
            col = cm[py, px].astype(float)
            fl = np.array([(x // 64, y // 128) in pal for x, y in zip(px, py)])
            I.append(idx + sum(len(q) for q in P)); P.append(p); C.append(col); F.append(fl)
    P = np.vstack(P); C = np.vstack(C); F = np.concatenate(F); I = np.concatenate(I).reshape(-1, 3)
    # Kenney: front +z, left +x. Ours: front +x, right +z, up +y
    zmin, zmax = P[:, 2].min(), P[:, 2].max()
    xmin, xmax = P[:, 0].min(), P[:, 0].max()
    sx, sy, sz = L / (zmax - zmin), H / P[:, 1].max(), W / (xmax - xmin)
    cz, cx = (zmin + zmax) / 2, (xmin + xmax) / 2
    Q = np.stack([(P[:, 2] - cz) * sx, P[:, 1] * sy, -(P[:, 0] - cx) * sz], 1)
    # paint: grey shading ratio against the mean luminance of the paint vertices
    lum = C @ np.array([0.299, 0.587, 0.114])
    if F.any():
        m = lum[F].mean(); g = np.clip(lum / m * 0.9, 0.55, 1.0) * 255
        C[F] = np.stack([g[F]] * 3, 1)
    V = [(*Q[i], tuple(int(v) for v in C[i])) for i in range(len(Q))]
    paint = [bool(x) for x in F]
    T = [tuple(int(x) for x in t) for t in I]
    # the winding flips with the handedness-preserving rotation? (rotation: no) but keep indices as they are
    wv = []
    for node in wheels:
        for p, u, idx in prims(j, b, node):
            c = p.mean(0); r = (p[:, 1].max() - p[:, 1].min()) / 2
            wx = (c[2] - cz) * sx; wz = -(c[0] - cx) * sz
            wz = math.copysign(W / 2 - 0.2, wz)   # outer face just inside the body's side
            rr = 0.48 if key == 'box' else 0.34   # real tyre radius
            wv.append(prism(wx, rr, wz, rr, 0.24))
    pv, pt = merge([(V, T)] + wv)
    paint += [False] * (len(pv) - len(V))
    return dict(V=pv, T=pt, paint=paint, L=L, W=W, H=H)

def bake_bus():
    L, W, H = 12.2, 2.55, 3.2
    white, glass, blue, yel, dark = (238, 240, 244), (38, 52, 78), (28, 84, 190), (250, 200, 40), (60, 62, 70)
    parts = [box(-L / 2, L / 2, 0.42, H, -W / 2, W / 2, white),
             box(-L / 2 + 0.4, L / 2 - 0.15, 1.55, 2.75, -W / 2 - 0.03, W / 2 + 0.03, glass),     # side windows
             box(L / 2 - 0.05, L / 2 + 0.03, 1.4, 2.9, -W / 2 + 0.2, W / 2 - 0.2, glass),          # windscreen
             box(-L / 2 - 0.03, -L / 2 + 0.05, 1.8, 2.7, -W / 2 + 0.3, W / 2 - 0.3, glass),        # rear window
             box(-L / 2, L / 2, 0.95, 1.2, -W / 2 - 0.03, W / 2 + 0.03, blue),                      # MTA stripes
             box(-L / 2, L / 2, 1.2, 1.32, -W / 2 - 0.03, W / 2 + 0.03, yel),
             box(-L / 2 + 0.2, L / 2 - 0.2, 0.28, 0.45, -W / 2 + 0.1, W / 2 - 0.1, dark),           # skirt
             box(-2.2, -0.6, H, H + 0.3, -0.7, 0.7, (200, 204, 212))]                              # roof AC
    out = []
    for V, T in parts: out.append((V, orient(V, T)))
    for ax in (L / 2 - 2.3, -L / 2 + 2.9):
        for s in (-1, 1): out.append(prism(ax, 0.5, s * (W / 2 - 0.18), 0.5, 0.3))
    V, T = merge(out)
    return dict(V=V, T=T, paint=[False] * len(V), L=L, W=W, H=H)

def main():
    os.makedirs(OUT, exist_ok=True)
    models = {k: bake_kenney(k) for k in TYPES}
    models['bus'] = bake_bus()
    blob = bytearray(); index = []
    for name, m in models.items():
        V, T = m['V'], m['T']
        off = len(blob)
        blob += np.array([v[:3] for v in V], '<f4').tobytes()
        blob += np.array([v[3] for v in V], 'u1').tobytes()
        blob += np.array(m['paint'], 'u1').tobytes()
        while len(blob) % 4: blob += b'\0'
        blob += np.array(T, '<u2').reshape(-1).tobytes()
        while len(blob) % 4: blob += b'\0'
        index.append(dict(name=name, off=off, n=len(V), m=len(T), len=m['L'], wid=m['W'], hgt=m['H']))
        print(f"{name:7s} {len(V):5d} verts {len(T):5d} tris  {m['L']} x {m['W']} x {m['H']} m")
    open(os.path.join(OUT, 'cars.bin'), 'wb').write(blob)
    json.dump(index, open(os.path.join(OUT, 'cars.json'), 'w'), separators=(',', ':'))
    shutil.copy(os.path.join(KIT, 'License.txt'), os.path.join(OUT, 'License.txt'))
    print('cars.bin', len(blob), 'bytes')

main()

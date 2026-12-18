// A small world map for the selected flight: the great-circle path from origin to destination, zoomed to fit,
// with the aircraft where it is now. Land: Natural Earth 1:110m (public domain), data/world_land.json.
const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI

// points along the great circle from a to b ([lat, lon]), longitudes unwrapped so the line never jumps 360°
function greatCircle([la1, lo1], [la2, lo2], n = 96) {
  const v = (la, lo) => [Math.cos(rad(la)) * Math.cos(rad(lo)), Math.cos(rad(la)) * Math.sin(rad(lo)), Math.sin(rad(la))]
  const A = v(la1, lo1), B = v(la2, lo2), w = Math.acos(Math.min(1, Math.max(-1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])))
  const pts = []
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = Math.sin(w) || 1, a = w ? Math.sin((1 - t) * w) / s : 1 - t, b = w ? Math.sin(t * w) / s : t
    const x = a * A[0] + b * B[0], y = a * A[1] + b * B[1], z = a * A[2] + b * B[2]
    let lon = deg(Math.atan2(y, x)); const lat = deg(Math.atan2(z, Math.hypot(x, y)))
    if (pts.length) { const prev = pts.at(-1)[1]; while (lon - prev > 180) lon -= 360; while (lon - prev < -180) lon += 360 }
    pts.push([lat, lon])
  }
  return pts
}
export function distanceKm([la1, lo1], [la2, lo2]) {
  const h = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export function createMiniMap(el, land) {
  const canvas = document.createElement('canvas'), cap = document.createElement('div')
  cap.className = 'mm-cap'; el.append(canvas, cap)
  const ctx = canvas.getContext('2d')
  const rings = land.rings.map((r) => { // with bounds, for skipping off-screen rings cheaply
    let x0 = 180, x1 = -180, y0 = 90, y1 = -90
    for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    return { r, x0, x1, y0, y1 }
  })
  let colors = { sea: '#b4c0e2', land: '#f3e6cf', coast: '#d8c4a8', grid: 'rgba(255,255,255,0.35)', route: '#ff6b4a', text: '#1d2733' }
  let shown = null, anim = 0

  function draw(progress) {
    const s = shown, dpr = Math.min(devicePixelRatio, 2), W = el.clientWidth, H = el.clientHeight - cap.offsetHeight
    canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.height = H + 'px'
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    // fit the route (and the aircraft) with a margin; equirectangular, x squeezed by cos(mid-latitude)
    const pts = [...s.path, s.plane ? [s.plane[0], unwrap(s.plane[1], s.path[0][1])] : s.path[0]]
    let [la0, la1, lo0, lo1] = [90, -90, 1e9, -1e9]
    for (const [la, lo] of pts) { la0 = Math.min(la0, la); la1 = Math.max(la1, la); lo0 = Math.min(lo0, lo); lo1 = Math.max(lo1, lo) }
    const latC = (la0 + la1) / 2, lonC = (lo0 + lo1) / 2, cx = Math.cos(rad(Math.max(-70, Math.min(70, latC))))
    const spanX = Math.max((lo1 - lo0) * cx, 26) * 1.35, spanY = Math.max(la1 - la0, 13) * 1.35
    const k = Math.min(W / spanX, H / spanY)
    const P = (la, lo) => [W / 2 + (lo - lonC) * cx * k, H / 2 - (la - latC) * k]
    ctx.fillStyle = colors.sea; ctx.fillRect(0, 0, W, H)
    // graticule every 15°
    ctx.strokeStyle = colors.grid; ctx.lineWidth = 0.5; ctx.beginPath()
    for (let lo = Math.floor((lonC - 200) / 15) * 15; lo < lonC + 200; lo += 15) { const [x] = P(0, lo); ctx.moveTo(x, 0); ctx.lineTo(x, H) }
    for (let la = -75; la <= 75; la += 15) { const [, y] = P(la, 0); ctx.moveTo(0, y); ctx.lineTo(W, y) }
    ctx.stroke()
    // land, repeated east and west so routes across the date line still have coasts
    const viewLo0 = lonC - W / 2 / (cx * k), viewLo1 = lonC + W / 2 / (cx * k), viewLa0 = latC - H / 2 / k, viewLa1 = latC + H / 2 / k
    ctx.fillStyle = colors.land; ctx.strokeStyle = colors.coast; ctx.lineWidth = 0.75
    for (const off of [-360, 0, 360]) for (const g of rings) {
      if (g.x1 + off < viewLo0 || g.x0 + off > viewLo1 || g.y1 < viewLa0 || g.y0 > viewLa1) continue
      ctx.beginPath()
      g.r.forEach(([lo, la], i) => { const [x, y] = P(la, lo + off); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y) })
      ctx.closePath(); ctx.fill(); ctx.stroke()
    }
    // the route: drawn in over the first half-second; dashed when it may be out of date
    const n = Math.max(2, Math.round(s.path.length * progress))
    ctx.strokeStyle = colors.route; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.setLineDash(s.stale ? [4, 4] : [])
    ctx.globalAlpha = s.stale ? 0.7 : 1
    ctx.beginPath(); s.path.slice(0, n).forEach(([la, lo], i) => { const [x, y] = P(la, lo); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y) }); ctx.stroke()
    ctx.setLineDash([]); ctx.globalAlpha = 1
    // airports
    ctx.font = '600 10px system-ui, sans-serif'; ctx.textBaseline = 'middle'
    for (const [ap, end] of [[s.from, 0], [s.to, 1]]) {
      const [la, lo] = s.path[end ? s.path.length - 1 : 0], [x, y] = P(la, lo)
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = colors.route; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill()
      const left = x > W - 40
      ctx.fillStyle = colors.text; ctx.textAlign = left ? 'right' : 'left'
      ctx.fillText(ap, x + (left ? -7 : 7), y - 8)
    }
    // the aircraft, pointing along its track
    if (s.plane) {
      const [x, y] = P(s.plane[0], unwrap(s.plane[1], s.path[0][1]))
      ctx.save(); ctx.translate(x, y); ctx.rotate(rad(s.plane[2] || 0))
      ctx.fillStyle = colors.text; ctx.beginPath()
      ctx.moveTo(0, -7); ctx.lineTo(1.4, -2); ctx.lineTo(6, 1); ctx.lineTo(6, 2.4); ctx.lineTo(1.4, 1); ctx.lineTo(1, 5)
      ctx.lineTo(2.8, 6.4); ctx.lineTo(2.8, 7.4); ctx.lineTo(0, 6.6); ctx.lineTo(-2.8, 7.4); ctx.lineTo(-2.8, 6.4); ctx.lineTo(-1, 5)
      ctx.lineTo(-1.4, 1); ctx.lineTo(-6, 2.4); ctx.lineTo(-6, 1); ctx.lineTo(-1.4, -2); ctx.closePath(); ctx.fill()
      ctx.restore()
    }
  }
  const unwrap = (lo, ref) => { while (lo - ref > 180) lo -= 360; while (lo - ref < -180) lo += 360; return lo }

  return {
    /** from/to: { iata, lat, lon }; plane: [lat, lon, track]; stale: the route may not be today's */
    show({ from, to, plane, stale, caption }) {
      shown = { from: from.iata, to: to.iata, path: greatCircle([from.lat, from.lon], [to.lat, to.lon]), plane, stale }
      cap.innerHTML = caption
      el.classList.add('on')
      const t0 = performance.now()
      cancelAnimationFrame(anim)
      const step = () => { const p = Math.min(1, (performance.now() - t0) / 600); draw(1 - (1 - p) ** 3); if (p < 1) anim = requestAnimationFrame(step) }
      step()
    },
    hide() { shown = null; cancelAnimationFrame(anim); el.classList.remove('on') },
    setColors(c) { colors = { ...colors, ...c }; if (shown) draw(1) },
    redraw() { if (shown) draw(1) },
  }
}

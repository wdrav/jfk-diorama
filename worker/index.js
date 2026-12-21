// JFK Diorama on Cloudflare: the static site is served by Workers Static Assets (dist/, built by scripts/build_site.sh);
// this Worker only handles /api/*, which it hands to one Durable Object ("jfk") so every visitor shares the same
// feed polling, parked-plane memory and tracks. A port of scripts/serve.py - keep the two in step.
//
//   GET /api/live   -> adsb.fi + adsb.lol around JFK, merged by ICAO hex (the fresher position wins), plus remembered
//                      parked planes. Cached 2 s, so any number of visitors stays inside adsb.fi's 1 request/s limit.
//   GET /api/tracks -> {hex: [[t, x, z, alt_ft, ground], ...]}: each plane's path since we started tracking it.
//
//   POST /api/ingest -> a relay pushes merged aircraft here (Authorization: Bearer INGEST_KEY, a Worker secret).
//                      The ADS-B feeds refuse Cloudflare's network (adsb.fi and adsb.one: 403 bot protection;
//                      adsb.lol: 429 on Cloudflare's shared IPs; airplanes.live: API key), so scripts/serve.py runs on
//                      a home connection with RELAY_URL/RELAY_KEY set and pushes every ~3 s. While pushes are fresh
//                      the Worker doesn't call the feeds itself; without them it falls back to polling them directly.
//
// While anyone has visited in the last 15 min, an alarm samples the feeds every 5 s so tracks keep growing between
// page loads; then it stops (no visitors, no polling). Parked-plane memory and tracks are saved to the object's storage.
import { DurableObject } from 'cloudflare:workers'
import STANDS from './stands.json'

const JFK = [40.6413, -73.7781], RADIUS_NM = 10
const FEEDS = {
  'adsb.fi': `https://opendata.adsb.fi/api/v3/lat/${JFK[0]}/lon/${JFK[1]}/dist/${RADIUS_NM}`,
  'adsb.lol': `https://api.adsb.lol/v2/lat/${JFK[0]}/lon/${JFK[1]}/dist/${RADIUS_NM}`,
}
const EVERY = { 'adsb.fi': 2, 'adsb.lol': 10 } // seconds between requests to each feed (adsb.lol answers 429 if pushed)
const BACKOFF = 30, KEEP = 60, GROUND_KM = 5    // after an error wait 30 s; reuse a feed's last good reply up to 60 s
const TRACK_CAP = 2400, TRACK_FORGET = 15 * 60, TRACK_BEAT = 60
const REMEMBER_H = 3, STAND_M = 45, SAME_STAND_M = 30
// SAVE_S: tracks are written to storage every 5 min (one row per moving plane per save, ~20k rows/day; every minute
// came close to the free plan's 100k rows written per day). A restart loses at most the last 5 min of paths.
const SAMPLE_S = 5, IDLE_S = 15 * 60, SAVE_S = 300, PUSH_FRESH_S = 20 // a relay push counts as current for 20 s
const EDGE_CACHE_S = 3 // /api/live is cached this long in each Cloudflare location, so visitors share one object call
const UA = { 'User-Agent': 'jfk-diorama (personal, non-commercial; https://github.com/wdrav/jfk-diorama)' }

// local metres around JFK (x east, z south), as scripts/fetch_data.py proj()
const KX = 111320 * Math.cos((JFK[0] * Math.PI) / 180), r1 = (v) => Math.round(v * 10) / 10
const proj = (lat, lon) => [r1((lon - JFK[1]) * KX), r1(-(lat - JFK[0]) * 110540)]
function slim(a) { // as fetch_data.py slim()
  const ground = a.alt_baro === 'ground', [x, z] = proj(a.lat, a.lon)
  return { hex: a.hex, cs: (a.flight || '').trim(), reg: a.r ?? null, type: a.t ?? null, desc: a.desc ?? null, cat: a.category ?? null,
    x, z, alt_ft: ground ? 0 : typeof a.alt_baro === 'number' ? a.alt_baro : a.alt_geom || 0, ground, gs: a.gs ?? null,
    track: a.track ?? a.true_heading ?? 0, vs: ground ? 0 : a.baro_rate ?? a.geom_rate ?? 0, src: a.type ?? null }
}
const atStand = (x, z) => STANDS.some(([sx, sz]) => (x - sx) ** 2 + (z - sz) ** 2 < STAND_M ** 2)
const json = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

export class Feed extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.feeds = Object.fromEntries(Object.keys(FEEDS).map((n) => [n, { t: 0, ac: null, next: 0 }]))
    this.cache = { t: 0, body: null }
    this.memory = {}; this.tracks = new Map(); this.dirty = new Set(); this.saved = Date.now() / 1000; this.memDirty = false
    this.ideas = []; this.ideaRate = new Map(); this.voteRate = new Set()
    ctx.blockConcurrencyWhile(async () => { // pick up where a restarted object left off
      this.memory = (await ctx.storage.get('memory')) || {}
      this.ideas = (await ctx.storage.get('ideas')) || []
      const now = Date.now() / 1000
      for (const [k, tr] of await ctx.storage.list({ prefix: 'tr:' }))
        if (now - tr.heard < TRACK_FORGET) this.tracks.set(k.slice(3), tr)
    })
  }

  async fetch(request) {
    const path = new URL(request.url).pathname, now = Date.now() / 1000
    if (path === '/api/ingest') return this.ingest(request)
    if (path === '/api/ideas') return request.method === 'POST' ? this.postIdea(request) : this.listIdeas()
    if (path === '/api/ideas/vote' && request.method === 'POST') return this.voteIdea(request)
    this.lastVisit = now
    // the alarm only samples when no relay is pushing (pushes already update tracks); each alarm is a billed request
    if (!this.relayFresh() && !(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + SAMPLE_S * 1000)
    try {
      if (path === '/api/live') return json(await this.live())
      if (path === '/api/tracks') return json(this.tracksBody())
      return json('{"error":"not found"}', 404)
    } catch (e) {
      return json(JSON.stringify({ error: String(e?.message || e) }), 502)
    }
  }

  relayFresh() { return !!this.pushed && Date.now() / 1000 - this.pushed.t < PUSH_FRESH_S }

  async alarm() { // keep tracks growing while someone is (or was recently) watching; then stop polling
    const now = Date.now() / 1000
    if (now - (this.lastVisit || 0) > IDLE_S || this.relayFresh()) { await this.save(true); return } // idle, or the relay took over
    try { await this.live() } catch { /* both feeds down: try again next time */ }
    if (now - this.saved > SAVE_S) await this.save()
    await this.ctx.storage.setAlarm(Date.now() + SAMPLE_S * 1000)
  }

  async feed(name) { // this feed's aircraft: fresh if due, else its last good reply (aged), else null
    const f = this.feeds[name], now = Date.now() / 1000
    if (now >= f.next) {
      f.next = now + EVERY[name] // claim the slot before awaiting, so overlapping calls don't double-fetch
      try {
        const r = await fetch(FEEDS[name], { headers: UA, signal: AbortSignal.timeout(8000) })
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        Object.assign(f, { t: now, ac: (await r.json()).ac || [] })
      } catch (e) {
        console.log(`${name}: ${e} (retry in ${BACKOFF} s)`); f.next = now + BACKOFF
      }
    }
    return f.ac === null || now - f.t > KEEP ? [name, null, 0] : [name, f.ac, now - f.t]
  }

  live() { // one fetch at a time; everyone waiting shares its result
    if (this.cache.body && Date.now() / 1000 - this.cache.t < 2) return this.cache.body
    return (this.inflight ||= this._live().finally(() => { this.inflight = null }))
  }

  async ingest(request) { // a relay's push: already merged and slimmed (serve.py's format), ages as of `captured`
    const key = this.env.INGEST_KEY
    if (request.method !== 'POST' || !key || request.headers.get('Authorization') !== `Bearer ${key}`) return json('{"error":"forbidden"}', 403)
    const d = await request.json().catch(() => null)
    if (!Array.isArray(d?.aircraft)) return json('{"error":"bad body"}', 400)
    this.pushed = { t: Date.now() / 1000, captured: Number(d.captured) || Date.now() / 1000, aircraft: d.aircraft, feeds: d.feeds || ['relay'] }
    this.cache = { t: 0, body: null }
    await this.live() // tracks and parked memory update with every push, visitors or not
    if (Date.now() / 1000 - this.saved > SAVE_S) await this.save()
    return json('{"ok":true}')
  }

  async _live() {
    const now0 = Date.now() / 1000, seen = {}
    let feedsUsed
    if (this.pushed && now0 - this.pushed.t < PUSH_FRESH_S) { // a relay is pushing: use it, age its reports
      const extra = Math.max(0, now0 - this.pushed.captured)
      for (const a of this.pushed.aircraft) if (a?.hex && Number.isFinite(a.x) && Number.isFinite(a.z)) seen[a.hex] = { ...a, age: Math.round(((a.age || 0) + extra) * 10) / 10 }
      feedsUsed = this.pushed.feeds
    }
    const results = feedsUsed ? [] : await Promise.all(Object.keys(FEEDS).map((n) => this.feed(n)))
    if (!feedsUsed && results.every(([, ac]) => ac === null)) throw new Error('no relay push and both feeds failed')
    for (const [name, ac, stale] of results) for (const a of ac || []) {
      if (a.lat === undefined) continue
      const age = (a.seen_pos ?? a.seen ?? 0) + stale, r = { ...slim(a), feed: name, age: Math.round(age * 10) / 10 }
      if (r.ground && Math.hypot(r.x, r.z) > GROUND_KM * 1000) continue // on the ground at another airport
      if (!seen[a.hex] || age < seen[a.hex].age) seen[a.hex] = r
    }
    const now = Date.now() / 1000
    this.track(seen, now)
    const ghosts = this.remember(seen, now)
    const body = JSON.stringify({ origin: JFK, captured: now, live: true, feeds: feedsUsed || results.filter(([, ac]) => ac).map(([n]) => n),
      aircraft: [...Object.values(seen), ...ghosts] })
    this.cache = { t: now, body }
    return body
  }

  track(heard, now) { // append positions (only if the plane moved, changed ground state, or a minute passed)
    for (const [h, a] of Object.entries(heard)) {
      let tr = this.tracks.get(h)
      if (!tr) this.tracks.set(h, (tr = { heard: now, pts: [] }))
      tr.heard = now
      const pts = tr.pts, t = Math.round(now - a.age), pt = [t, Math.round(a.x), Math.round(a.z), Math.round(a.alt_ft || 0), a.ground ? 1 : 0]
      const q = pts.at(-1)
      if (q && (t <= q[0] || (pt[4] === q[4] && (pt[1] - q[1]) ** 2 + (pt[2] - q[2]) ** 2 < 64 && t - q[0] < TRACK_BEAT))) continue
      pts.push(pt); this.dirty.add(h)
      if (pts.length > TRACK_CAP) { // thin the older half (keeping the start and ground/air changes) rather than lose the start
        const half = pts.length >> 1, old = pts.slice(0, half)
        pts.splice(0, half, ...old.filter((q, i) => i % 2 === 0 || q[4] !== old[i - 1]?.[4] || q[4] !== (old[i + 1] ?? pts[half])[4]))
      }
    }
    for (const [h, tr] of this.tracks) if (now - tr.heard > TRACK_FORGET) { this.tracks.delete(h); this.dirty.add(h) }
  }

  tracksBody() {
    const out = {}
    for (const [h, tr] of this.tracks) if (tr.pts.length > 1) out[h] = tr.pts
    return JSON.stringify(out)
  }

  remember(heard, now) { // parked-plane memory: see serve.py remember()
    const m = this.memory
    for (const [h, a] of Object.entries(heard)) {
      if (a.ground && (a.gs || 0) < 3 && atStand(a.x, a.z)) { m[h] = { a, t: now - a.age }; this.memDirty = true }
      else if (m[h]) { delete m[h]; this.memDirty = true } // moving or airborne: it's not at its gate any more
    }
    const ground = Object.values(heard).filter((b) => b.ground)
    for (const h of Object.keys(m)) {
      if (heard[h]) continue
      const k = m[h]
      if (now - k.t > REMEMBER_H * 3600 || ground.some((b) => (b.x - k.a.x) ** 2 + (b.z - k.a.z) ** 2 < SAME_STAND_M ** 2)) { delete m[h]; this.memDirty = true }
    }
    return Object.entries(m).filter(([h]) => !heard[h]).map(([, k]) => ({ ...k.a, remembered: true, age: Math.round(now - k.t) }))
  }

  listIdeas() {
    const ideas = [...this.ideas].sort((a, b) => (b.votes - a.votes) || (b.ts - a.ts))
    return json(JSON.stringify({ ideas }))
  }

  async postIdea(request) {
    const ip = request.headers.get('CF-Connecting-IP') || 'anon', now = Date.now()
    const last = this.ideaRate.get(ip) || 0
    if (now - last < 30_000) return json(JSON.stringify({ error: 'Please wait 30 seconds between submissions.' }), 429)
    let body
    try { body = await request.json() } catch { return json('{"error":"Invalid JSON"}', 400) }
    const text = String(body?.text || '').replace(/\s+/g, ' ').trim()
    const name = String(body?.name || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Anonymous'
    if (text.length < 3 || text.length > 400) return json(JSON.stringify({ error: 'Please enter 3–400 characters.' }), 400)
    const idea = { id: crypto.randomUUID().slice(0, 8), text, name, ts: Math.floor(now / 1000), votes: 1 }
    this.ideas.push(idea)
    if (this.ideas.length > 200) {
      this.ideas.sort((a, b) => (b.votes - a.votes) || (b.ts - a.ts))
      this.ideas.length = 200
    }
    this.ideaRate.set(ip, now)
    this.voteRate.add(`${ip}:${idea.id}`)
    await this.ctx.storage.put('ideas', this.ideas)
    return json(JSON.stringify({ idea }), 201)
  }

  async voteIdea(request) {
    const ip = request.headers.get('CF-Connecting-IP') || 'anon'
    let body
    try { body = await request.json() } catch { return json('{"error":"Invalid JSON"}', 400) }
    const id = String(body?.id || ''), idea = this.ideas.find((x) => x.id === id)
    if (!idea) return json('{"error":"Idea not found"}', 404)
    const key = `${ip}:${id}`
    if (this.voteRate.has(key)) return json(JSON.stringify({ idea }))
    this.voteRate.add(key)
    idea.votes = (idea.votes || 0) + 1
    await this.ctx.storage.put('ideas', this.ideas)
    return json(JSON.stringify({ idea }))
  }

  async save(all = false) { // tracks changed since the last save (one key per plane, small values), and the parked memory
    this.saved = Date.now() / 1000
    const keys = all ? [...this.tracks.keys(), ...this.dirty] : [...this.dirty]; this.dirty.clear()
    const put = {}, del = []
    for (const h of new Set(keys)) { const tr = this.tracks.get(h); if (tr) put['tr:' + h] = tr; else del.push('tr:' + h) }
    const entries = Object.entries(put)
    for (let i = 0; i < entries.length; i += 100) await this.ctx.storage.put(Object.fromEntries(entries.slice(i, i + 100)))
    for (let i = 0; i < del.length; i += 100) await this.ctx.storage.delete(del.slice(i, i + 100))
    if (this.memDirty) { await this.ctx.storage.put('memory', this.memory); this.memDirty = false }
  }
}

export default {
  async fetch(request, env) { // static files never reach here (assets are matched first); everything else is /api or 404
    const { pathname } = new URL(request.url)
    const object = () => env.FEED.get(env.FEED.idFromName('jfk')).fetch(request)
    if (pathname === '/api/live' && request.method === 'GET') { // shared per location for a few seconds (Cache API)
      const cache = caches.default, key = new Request(new URL('/api/live', request.url).toString())
      const hit = await cache.match(key)
      if (hit) return new Response(hit.body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Edge-Cache': 'hit' } })
      const r = await object()
      if (r.ok) {
        const body = await r.text()
        await cache.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${EDGE_CACHE_S}` } }))
        return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Edge-Cache': 'miss' } })
      }
      return r
    }
    if (pathname.startsWith('/api/')) return object()
    return env.ASSETS.fetch(request)
  },
}

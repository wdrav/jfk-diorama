// Recommendation board modal (GET /api/ideas, POST /api/ideas, POST /api/ideas/vote).
// All user text is inserted with textContent so markup is never interpreted.
const btn = document.getElementById('ideas-btn')
const modal = document.getElementById('ideas-modal')
const closeBtn = document.getElementById('ideas-close')
const form = document.getElementById('ideas-form')
const nameIn = document.getElementById('ideas-name')
const textIn = document.getElementById('ideas-text')
const submitBtn = document.getElementById('ideas-submit')
const msg = document.getElementById('ideas-msg')
const list = document.getElementById('ideas-list')

const VOTED_KEY = 'jfkdiorama-voted'
const voted = new Set(JSON.parse(localStorage.getItem(VOTED_KEY) || '[]'))
const saveVoted = () => { try { localStorage.setItem(VOTED_KEY, JSON.stringify([...voted])) } catch {} }

function ago(ts) {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - ts)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function render(ideas) {
  list.replaceChildren()
  if (!ideas.length) {
    const empty = document.createElement('div')
    empty.className = 'idea-empty'
    empty.textContent = 'No recommendations yet. Be the first to suggest something!'
    list.appendChild(empty)
    return
  }
  for (const item of ideas) {
    const row = document.createElement('div')
    row.className = 'idea-item'
    const vote = document.createElement('button')
    vote.type = 'button'
    vote.className = 'idea-vote' + (voted.has(item.id) ? ' on' : '')
    vote.disabled = voted.has(item.id)
    vote.setAttribute('aria-label', `Upvote (${item.votes})`)
    vote.textContent = `▲ ${item.votes}`
    vote.addEventListener('click', () => upvote(item.id, vote))

    const body = document.createElement('div')
    body.className = 'idea-body'
    const text = document.createElement('div')
    text.className = 'idea-text'
    text.textContent = item.text
    const meta = document.createElement('div')
    meta.className = 'idea-meta'
    meta.textContent = `${item.name || 'Anonymous'} · ${ago(item.ts)}`
    body.append(text, meta)
    row.append(vote, body)
    list.appendChild(row)
  }
}

async function load() {
  try {
    const r = await fetch('./api/ideas')
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const data = await r.json()
    render(data.ideas || [])
  } catch {
    list.replaceChildren()
    const err = document.createElement('div')
    err.className = 'idea-empty'
    err.textContent = 'Recommendations are unavailable right now.'
    list.appendChild(err)
  }
}

async function upvote(id, el) {
  if (voted.has(id)) return
  voted.add(id); saveVoted()
  el.classList.add('on'); el.disabled = true
  try {
    const r = await fetch('./api/ideas/vote', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    if (r.ok) {
      const { idea } = await r.json()
      if (idea) el.textContent = `▲ ${idea.votes}`
    }
  } catch {}
}

function open() {
  modal.classList.add('on')
  modal.setAttribute('aria-hidden', 'false')
  msg.textContent = ''
  load()
  setTimeout(() => textIn.focus(), 50)
}

function close() {
  modal.classList.remove('on')
  modal.setAttribute('aria-hidden', 'true')
}

btn?.addEventListener('click', open)
closeBtn?.addEventListener('click', close)
modal?.addEventListener('click', (e) => { if (e.target === modal) close() })
addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal?.classList.contains('on')) close() })

form?.addEventListener('submit', async (e) => {
  e.preventDefault()
  const text = textIn.value.trim(), name = nameIn.value.trim()
  if (text.length < 3) { msg.textContent = 'Please write at least 3 characters.'; msg.className = 'idea-msg err'; return }
  submitBtn.disabled = true; msg.textContent = 'Sending…'; msg.className = 'idea-msg'
  try {
    const r = await fetch('./api/ideas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, name }),
    })
    const data = await r.json().catch(() => ({}))
    if (!r.ok) { msg.textContent = data.error || 'Could not save recommendation.'; msg.className = 'idea-msg err'; return }
    if (data.idea?.id) { voted.add(data.idea.id); saveVoted() }
    textIn.value = ''
    msg.textContent = 'Thanks! Your recommendation is on the board.'
    msg.className = 'idea-msg ok'
    await load()
  } catch {
    msg.textContent = 'Network error. Please try again.'
    msg.className = 'idea-msg err'
  } finally {
    submitBtn.disabled = false
  }
})

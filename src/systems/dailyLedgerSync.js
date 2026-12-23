// Two tabs of one office share the daily done/blocked tally in localStorage. Each tab keeps the
// increments it made itself and merges them into what is on disk, so no tab overwrites another's.
// An event is recognised by its key, or by a later key the same still-showing status was written
// under. Tabs open together can also receive one event under different sequence numbers, so such a
// tab's count for the same agent close in time is taken to be the same event.
// There is no cross-tab lock: a write lost to a simultaneous one is put back on the storage event.

export const SAME_EVENT_MS = 45_000       // how long a finished session stays in the scan
export const FIRST_SIGHT_MS = 5 * 60_000  // a status a tab first meets may be as old as its expiry
const KEPT_EVENTS = 500
const KEPT_RECENT = 100
const KEPT_KEYS = 20
const KEEP_OWN_MS = 10 * 60_000

const TAB_ID = Math.random().toString(36).slice(2, 10)
const LOADED_AT = Date.now()
let own = []
let aliases = []
let serial = 0

export function recordIncrement(kind, { eventKey, agentId, dayKey, at, firstSight }) {
  own.push({
    kind, agentId, dayKey, at,
    id: eventKey || `${TAB_ID}.${++serial}:${agentId}`,
    windowMs: firstSight ? FIRST_SIGHT_MS : SAME_EVENT_MS,
    onDisk: false,
  })
}

// The same done/blocked status, written again under a new key.
export function recordAlias(kind, { eventKey, agentId, dayKey, at }) {
  if (eventKey) aliases.push({ kind, agentId, dayKey, at, id: eventKey })
}

const sanitizeCounts = (counts) => Object.fromEntries(
  Object.entries(counts || {}).filter(([, n]) => Number.isFinite(n) && n >= 0))
const strings = (list) => (Array.isArray(list) ? list.filter(v => typeof v === 'string') : [])
const records = (list) => (Array.isArray(list) ? list : [])
  .filter(r => r && typeof r.agentId === 'string' && Number.isFinite(r.at))
  .map(r => ({
    id: r.id, agentId: r.agentId, at: r.at, tabs: strings(r.tabs),
    ...(strings(r.ids).length && { ids: strings(r.ids) }),
    ...(Number.isFinite(r.last) && { last: r.last }),
    ...(r.left && typeof r.left === 'object' && { left: { ...r.left } }),
  }))

const knows = (r, id) => r.id === id || !!r.ids?.includes(id)
const addKey = (r, id) => { if (!knows(r, id)) r.ids = [...(r.ids || []), id].slice(-KEPT_KEYS) }
// A tab that was gone before this page loaded cannot have been sent the same event as this page.
const overlapped = (r) => r.tabs.some(t => !(r.left?.[t] <= LOADED_AT))

// `disk` is the ledger as read from storage (any shape), `local` this tab's ledger for today.
// `leaving`: the page is being hidden for good (reload, close, navigation).
export function mergeLedger(kind, disk, local, leaving = false) {
  const shared = disk?.dayKey === local.dayKey
  const source = shared ? disk : local
  const counts = sanitizeCounts(source.counts)
  const seen = new Set(strings(source.seenEventKeys))
  let recent = shared ? records(disk.recent) : []
  const now = Date.now()

  own = own.filter(e => e.dayKey >= local.dayKey && !(e.onDisk && now - e.at > KEEP_OWN_MS))
  aliases = aliases.filter(e => e.dayKey >= local.dayKey && now - e.at <= KEEP_OWN_MS)
  for (const e of own) {
    if (e.kind !== kind || e.dayKey !== local.dayKey) continue
    const present = seen.has(e.id)
    if (present && shared) e.onDisk = true
    let match = recent.find(r => r.id === e.id) || recent.find(r => knows(r, e.id))
      || (!present && recent.find(r => r.agentId === e.agentId && !r.tabs.includes(TAB_ID)
        && overlapped(r) && Math.abs(r.at - e.at) <= e.windowMs))
    // Folded by another tab into an event this tab counted separately: it saw both happen.
    const split = !!match && match.id !== e.id
      && own.some(o => o !== e && o.kind === kind && o.claim === match.id)
    if (split) {
      match.ids = match.ids?.filter(id => id !== e.id)
      match = null
    }
    if (match) {
      if (!match.tabs.includes(TAB_ID)) match.tabs.push(TAB_ID)
      addKey(match, e.id)
      e.claim = match.id
    } else if (!present || !shared || split) {
      // Without a shared file `local` already holds this count.
      if (shared) counts[e.agentId] = (counts[e.agentId] || 0) + 1
      recent.push({ id: e.id, agentId: e.agentId, at: e.at, tabs: [TAB_ID] })
      e.claim = e.id
    }
    seen.add(e.id)
  }
  for (const e of aliases) {
    if (e.kind !== kind || e.dayKey !== local.dayKey || recent.some(r => knows(r, e.id))) continue
    const latest = recent.filter(r => r.agentId === e.agentId).sort((x, y) => y.at - x.at)[0]
    if (!latest) continue
    addKey(latest, e.id)
    latest.last = e.at
  }
  for (const r of recent) {
    if (!r.tabs.includes(TAB_ID)) continue
    if (leaving) r.left = { ...r.left, [TAB_ID]: now }
    else if (r.left) delete r.left[TAB_ID]
    if (r.left && !Object.keys(r.left).length) delete r.left
  }
  recent = recent.filter(r => now - (r.last || r.at) <= FIRST_SIGHT_MS).slice(-KEPT_RECENT)

  const merged = { dayKey: local.dayKey, counts }
  if (kind === 'done' || seen.size) merged.seenEventKeys = [...seen].slice(-KEPT_EVENTS)
  if (recent.length) merged.recent = recent
  return merged
}

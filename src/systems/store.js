import { create } from 'zustand'
import characters from '../config/characters.json'
import officeExperience from '../config/officeExperience.json'
import { sanitizeObservedActivity, VALID_ROLES as ROLE_IDS } from '../utils/statusContract.mjs'
import { HOME_POSITIONS, OVERFLOW_POSITIONS, clampToFloor, avoidOverlap, visuallyOverlapping } from './movementSystem.js'
import { randomBubble, setNameResolver, behaviorLabel, t as i18nT } from '../i18n'
import { generateContextBubble } from './contextBubble'
import { rng } from './rng.js'
import { detectProjectMode } from './platformDetect'
import { STATUS_COLORS } from './constants.js'
import { classifyTask, familyToBehavior, decideBehavior } from './classify.js'
import { FEED_ORIGINS } from './rosterModel.js'
import { PET_TYPES, nextPetType } from './petState.js'
import { pruneRecentPicks } from './behaviorEngine.js'  // AVO-180: prune on eviction
import { isValidTheme, DEFAULT_THEME } from './theme.js'
import { recordEpisode, isNewBlockedEpisode } from './recurringFailure.js'
import { AGENT_CARRY_FIELDS } from '../utils/statusFields.js'
import {
  createDoorClaimState,
  queuedDestinations,
  releaseAgentDoorClaims as releaseAllAgentDoorClaims,
  releaseDoorClaims,
  renewDoorClaims,
  requestDoorClaims,
} from './doorClaims.js'
import { mergeLedger, recordAlias, recordIncrement } from './dailyLedgerSync.js'

export { STATUS_COLORS }

function grantedDoorJourneyForAgent(doorTraffic, agentId) {
  return Object.values(doorTraffic.requests).find(
    (request) => request.agentId === agentId && request.state === 'granted',
  ) || null
}

function releaseQueuedDoorRequests(doorTraffic, agentId) {
  let next = doorTraffic
  const canceledJourneyIds = []
  for (const request of Object.values(doorTraffic.requests)) {
    if (request.agentId === agentId && request.state === 'queued') {
      canceledJourneyIds.push(request.journeyId)
      next = releaseDoorClaims(next, { agentId, journeyId: request.journeyId })
    }
  }
  return { doorTraffic: next, canceledJourneyIds }
}

// ─── Store working-bubble fallback (AC-S1b / AC-C1) ───────────────────────────────────────────
// The store's sigChanged path previously called randomBubble('working-status') unconditionally
// on every real status/task change — effectively ~100% emission on every hook event. That is
// the SECOND working-bubble emitter counted by AC-C1. Apply the same 0.20 chance gate + anti-
// repeat as behaviorEngine (AC-S1b) so both paths are gated identically.
// blocked-status and done-status are EXEMPT from the gate (those states deserve voice; honesty).
const _storeRecentPicks = new Map()

function _pickWithAntiRepeat(poolKey, agentId) {
  const pool = i18nT(`bubbles.${poolKey}`)
  if (!Array.isArray(pool) || pool.length === 0) return null
  const recent = _storeRecentPicks.get(agentId) || []
  const filtered = pool.length > recent.length
    ? pool.filter((m) => !recent.includes(m))
    : pool
  return (filtered.length > 0 ? filtered : pool)[Math.floor(rng() * (filtered.length > 0 ? filtered : pool).length)]
}

// `compose` supplies the role/tool line for a working update; the gate and ring cover it too.
function _storeFallbackBubble(agentId, status, compose) {
  // blocked and done always emit a bubble (no gate); working is gated at 0.20.
  if (status === 'blocked') return randomBubble('blocked-status')
  if (status === 'done')    return randomBubble('done-status')
  if (status === 'idle' || status === 'awaiting-approval') return null
  // working: apply 0.20 chance gate (AC-S1b / AC-C1)
  if (rng() >= 0.20) return null
  // Anti-repeat ring (last 2 picks per agent)
  if (!_storeRecentPicks.has(agentId)) _storeRecentPicks.set(agentId, [])
  const recent = _storeRecentPicks.get(agentId)
  const picked = compose?.(recent) || _pickWithAntiRepeat('working-status', agentId)
  if (picked !== null && picked !== undefined) {
    recent.push(picked)
    if (recent.length > 2) recent.shift()
  }
  return picked ?? null
}

// The line for a real status/task change, or null for silence.
function _statusUpdateBubble(update, ext) {
  const { agentId, status, hint, skill } = update
  const compose = (recent) => generateContextBubble(agentId, update, ext, recent)
  if (status === 'idle') return compose()
  // Real states and one-off events always speak; only working chatter is rationed.
  const alwaysSpeaks = status === 'blocked' || status === 'awaiting-approval' || status === 'done'
    || hint === 'error' || Boolean(skill)
  if (alwaysSpeaks) return compose() || _storeFallbackBubble(agentId, status)
  return _storeFallbackBubble(agentId, status, compose)
}

// Exported for tests only.
export function __clearStoreFallbackPicks() { _storeRecentPicks.clear() }
export { _storeFallbackBubble as __storeFallbackBubble }

// ─── Persistence helpers ───
const PERSIST_KEY = 'office-state'
let _lastPersistedSnapshot = null
// R6 (low, hygiene-review follow-up): once the finding-3 dedup skips a write, `_savedAt` also
// stops advancing for as long as content stays unchanged — so the 4h loadPersistedState cutoff
// silently became "4h since the last CONTENT CHANGE" instead of "4h since the tab was last
// open", and a long-quiet-but-open office could lose its agent positions on an unrelated reload.
// Cheap fix: still write (refreshing only `_savedAt`) at least once per SAVEDAT_REFRESH_MS even
// when content is unchanged, so a quiet tab's freshness clock keeps advancing with real time.
const SAVEDAT_REFRESH_MS = 30 * 60 * 1000  // 30 min
let _lastSavedAtWriteAt = 0

// Pure decision extracted for testability (mirrors persistedSnapshotKey/salvageStalePersistedState
// above): given the new snapshot's key, the last-written key, and elapsed time since the last
// actual write, should savePersistedState write now?
export function shouldWritePersistedSnapshot(key, lastKey, now, lastWriteAt, refreshMs = SAVEDAT_REFRESH_MS) {
  if (key !== lastKey) return true
  return now - lastWriteAt >= refreshMs
}

function getLocalDayKey(now = Date.now()) {
  const date = new Date(now)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function createDailyDoneLedger(now = Date.now(), seed = {}) {
  return {
    dayKey: getLocalDayKey(now),
    counts: seed.counts && typeof seed.counts === 'object' ? { ...seed.counts } : {},
    seenEventKeys: Array.isArray(seed.seenEventKeys) ? [...seed.seenEventKeys] : [],
  }
}

function ensureCurrentDailyDoneLedger(ledger, now = Date.now()) {
  const dayKey = getLocalDayKey(now)
  if (!ledger || ledger.dayKey !== dayKey) return createDailyDoneLedger(now)
  return createDailyDoneLedger(now, ledger)
}

function createDailyBlockedLedger(now = Date.now(), seed = {}) {
  return {
    dayKey: getLocalDayKey(now),
    counts: seed.counts && typeof seed.counts === 'object' ? { ...seed.counts } : {},
  }
}

function ensureCurrentDailyBlockedLedger(ledger, now = Date.now()) {
  const dayKey = getLocalDayKey(now)
  if (!ledger || ledger.dayKey !== dayKey) return createDailyBlockedLedger(now)
  return createDailyBlockedLedger(now, ledger)
}

function buildDoneEventKey(update, meta) {
  if (!update?.agentId) return null
  if (meta?.eventKey) return `${meta.eventKey}:${update.agentId}`
  if (meta?.source && meta?.seq) return `${meta.source}:${meta.seq}:${update.agentId}`
  return null
}

export function createPersistedState(state) {
  const data = {
    _savedAt: Date.now(),
    agents: {},
    // Don't persist transient state (mood, externalStatus, statusSource, activeWorkflow)
    dailyDoneLedger: ensureCurrentDailyDoneLedger(state.dailyDoneLedger),
    dailyBlockedLedger: ensureCurrentDailyBlockedLedger(state.dailyBlockedLedger),
  }
  for (const [id, a] of Object.entries(state.agents)) {
    // Skip session-carrying dynamic worktree agents ('slug~role'). They are
    // ephemeral — created per-session by applyExternalStatus, not present in
    // the static roster, and never restored by initAgents. Persisting them
    // bloats the localStorage snapshot and leaves orphaned entries after short
    // sessions end. The discriminator mirrors applyExternalStatus: a non-null
    // `session` field is ONLY ever set by the dynamic-creation branch.
    if (a.session) continue
    data.agents[id] = {
      // Don't persist status — it's transient, driven only by external hooks
      behavior: a.behavior,
      expression: a.expression,
      deskItemCount: a.deskItemCount,
      position: a.position,
      facing: a.facing,
    }
  }
  return data
}

// Dedup key for change-detection: excludes `_savedAt`, which createPersistedState stamps
// fresh (Date.now()) on every call even when agents/ledgers are byte-identical. Comparing
// full JSON (including _savedAt) meant the "did anything actually change" guard in
// savePersistedState never matched two calls, so every 2s autosave tick wrote to
// localStorage regardless of whether office state had changed.
export function persistedSnapshotKey(data) {
  if (!data || typeof data !== 'object') return ''
  const { _savedAt, ...content } = data
  return JSON.stringify(content)
}

// Called when the persisted blob is older than the 4h staleness cutoff below. The cutoff
// exists to stop a long-stale office layout (agent positions/behavior) from snapping back
// after the tab was closed for hours — that part is intentionally dropped here. Daily
// ledgers are NOT dropped: validatePersistedDailyDoneLedger / validatePersistedDailyBlockedLedger
// already reset a ledger whose dayKey isn't today, so passing them through can only ever
// preserve a genuinely SAME-DAY tally across the closed-tab gap — it can't resurrect an old one.
// Without this, closing the tab for >4h on the same day silently reset "done today" to zero.
export function salvageStalePersistedState(data) {
  if (!data || typeof data !== 'object') return null
  return {
    dailyDoneLedger: data.dailyDoneLedger,
    dailyBlockedLedger: data.dailyBlockedLedger,
  }
}

// R4 fix (review follow-up): pure extraction of loadPersistedState's fresh/stale decision
// (raw localStorage string + now → resolved data or null), so the stale branch is directly
// unit-testable without a window/localStorage shim. A mutation that changed the stale branch
// to `return null` (discarding same-day ledgers wholesale, reintroducing finding 4) is now
// visible to a plain function-call test, not just to the DOM-dependent wrapper below.
export function resolvePersisted(raw, now = Date.now()) {
  if (!raw) return null
  try {
    const data = JSON.parse(raw)
    const isStale = now - (data._savedAt || 0) > 4 * 60 * 60 * 1000
    return isStale ? salvageStalePersistedState(data) : data
  } catch { return null }
}

function loadPersistedState() {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(PERSIST_KEY)
    const data = resolvePersisted(raw)
    // Only seed the dedup snapshot for a FRESH blob — `salvageStalePersistedState` never
    // includes `agents` (see its own doc comment), while a fresh return always does (set
    // unconditionally by createPersistedState). A salvaged/stale result's content differs from
    // the raw blob, so the next savePersistedState call must persist rather than being deduped
    // against the old save. Also seed `_lastSavedAtWriteAt` from the loaded `_savedAt` so the
    // SAVEDAT_REFRESH_MS throttle continues counting across a reload instead of writing once
    // immediately (its `_lastSavedAtWriteAt` would otherwise still be this module's initial 0).
    if (data && 'agents' in data) {
      _lastPersistedSnapshot = persistedSnapshotKey(data)
      _lastSavedAtWriteAt = data._savedAt || 0
    }
    return data
  } catch { return null }
}

// What is on disk now — another tab may have written since we did.
function readDisk() {
  try {
    const data = JSON.parse(localStorage.getItem(PERSIST_KEY))
    return data && typeof data === 'object' ? data : null
  } catch { return null }  // corrupt or blocked storage: this tab's own tally stands
}

const mergeLedgers = (disk, data, leaving) => ({
  dailyDoneLedger: mergeLedger('done', disk?.dailyDoneLedger, data.dailyDoneLedger, leaving),
  dailyBlockedLedger: mergeLedger('blocked', disk?.dailyBlockedLedger, data.dailyBlockedLedger, leaving),
})

const sameLedgers = (disk, merged) => Object.keys(merged)
  .every(name => JSON.stringify(disk?.[name]) === JSON.stringify(merged[name]))

// Show what the other tabs counted. A day change is left to updateTime, which also resets desks.
function adoptLedgers({ dailyDoneLedger: done, dailyBlockedLedger: blocked }) {
  const s = useOfficeStore.getState()
  const sameCounts = (a, b) => Object.keys({ ...a, ...b }).every(id => a[id] === b[id])
  const patch = {}
  if (done.dayKey === s.dailyDoneLedger.dayKey && (!sameCounts(done.counts, s.dailyDoneLedger.counts)
    || done.seenEventKeys.some(k => !s.dailyDoneLedger.seenEventKeys.includes(k)))) {
    patch.dailyDoneLedger = { dayKey: done.dayKey, counts: done.counts, seenEventKeys: done.seenEventKeys }
  }
  if (blocked.dayKey === s.dailyBlockedLedger.dayKey && !sameCounts(blocked.counts, s.dailyBlockedLedger.counts)) {
    patch.dailyBlockedLedger = { dayKey: blocked.dayKey, counts: blocked.counts }
  }
  if (Object.keys(patch).length) useOfficeStore.setState(patch)
}

function savePersistedState(state, leaving = false) {
  if (typeof window === 'undefined') return
  try {
    const data = createPersistedState(state)
    const disk = readDisk()
    const merged = mergeLedgers(disk, data, leaving)
    Object.assign(data, merged)
    adoptLedgers(merged)
    const key = persistedSnapshotKey(data)
    const now = data._savedAt
    if (!shouldWritePersistedSnapshot(key, _lastPersistedSnapshot, now, _lastSavedAtWriteAt)
      && sameLedgers(disk, merged)) return
    localStorage.setItem(PERSIST_KEY, JSON.stringify(data))
    _lastPersistedSnapshot = key
    _lastSavedAtWriteAt = now
  } catch { /* quota exceeded — the tally stays in memory and is merged on a later save */ }
}

// Another tab wrote: merge at once, rewriting only the ledgers and only if disk lacks something
// of ours, so two tabs never keep answering each other.
function syncLedgersWithDisk() {
  try {
    const disk = readDisk()
    if (!disk) return
    const merged = mergeLedgers(disk, createPersistedState(useOfficeStore.getState()))
    adoptLedgers(merged)
    if (!sameLedgers(disk, merged)) localStorage.setItem(PERSIST_KEY, JSON.stringify({ ...disk, ...merged }))
  } catch { /* quota exceeded — the next save merges again */ }
}

// ─── Validation for persisted data ───
const VALID_FACINGS = new Set(['up', 'down', 'left', 'right'])
const DESK_ITEM_KEYS = ['coffee', 'sticky', 'books']

function isValidPosition(pos) {
  return pos && typeof pos.x === 'number' && typeof pos.y === 'number'
    && isFinite(pos.x) && isFinite(pos.y)
}

// Deep-validate a persisted deskItemCount: localStorage is attacker/corruption-reachable,
// and the value flows straight into the growth math (count[item] = (count[item]||0)+1).
// A string value would string-concat ("lots"+1), a negative would underflow, and unknown
// keys would persist forever. Rebuild a clean {coffee,sticky,books} object with only
// finite non-negative integers, dropping any extra keys.
function validateDeskItemCount(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return undefined
  const clean = {}
  for (const key of DESK_ITEM_KEYS) {
    const v = saved[key]
    clean[key] = (typeof v === 'number' && Number.isFinite(v) && v >= 0) ? Math.floor(v) : 0
  }
  return clean
}

export function validatePersistedAgent(saved) {
  if (!saved) return null
  return {
    // status is NOT persisted — always starts as 'idle', driven by external hooks
    behavior: typeof saved.behavior === 'string' ? saved.behavior : undefined,
    expression: typeof saved.expression === 'string' ? saved.expression : undefined,
    deskItemCount: validateDeskItemCount(saved.deskItemCount),
    position: isValidPosition(saved.position) ? saved.position : undefined,
    facing: VALID_FACINGS.has(saved.facing) ? saved.facing : undefined,
  }
}

export function validatePersistedDailyDoneLedger(saved, now = Date.now()) {
  if (!saved || typeof saved !== 'object') return null
  const dayKey = typeof saved.dayKey === 'string' ? saved.dayKey : null
  if (!dayKey) return null

  // Reconcile the day AT VALIDATION TIME, not via a later tick. loadPersistedState's
  // staleness window is 4 hours, so a ledger saved late yesterday is loaded early today
  // with yesterday's dayKey. Returning it verbatim seeds the store with a stale-day
  // ledger; until updateTime's next 60s rollover runs, PixelOffice's Sprint Kanban
  // (totalDoneToday) and the inspector's "done today" display YESTERDAY's counts.
  // If the persisted day is not today, the counts/event keys belong to a finished day —
  // return a fresh empty ledger for today rather than carrying the stale tally.
  if (dayKey !== getLocalDayKey(now)) return createDailyDoneLedger(now)

  const counts = {}
  for (const [agentId, value] of Object.entries(saved.counts || {})) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      counts[agentId] = value
    }
  }

  const seenEventKeys = Array.isArray(saved.seenEventKeys)
    ? saved.seenEventKeys.filter((value) => typeof value === 'string').slice(-500)
    : []

  return {
    dayKey,
    counts,
    seenEventKeys,
  }
}

export function validatePersistedDailyBlockedLedger(saved, now = Date.now()) {
  if (!saved || typeof saved !== 'object') return null
  const dayKey = typeof saved.dayKey === 'string' ? saved.dayKey : null
  if (!dayKey) return null
  if (dayKey !== getLocalDayKey(now)) return createDailyBlockedLedger(now)

  const counts = {}
  for (const [agentId, value] of Object.entries(saved.counts || {})) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      counts[agentId] = value
    }
  }
  return { dayKey, counts }
}

// ─── Cached init-time computations (avoid redundant calls) ───
const _persisted = loadPersistedState()

const _mode = (() => {
  if (typeof window === 'undefined') return 'agentcortex'
  return detectProjectMode()
})()

// ─── Custom agent profiles (cached — URL params don't change) ───
// Supported via: ?agents=Alice:dev,Bob:qa  OR  window.__office_config__.agents
// Both given: the per-page URL wins for the name; the config still supplies the color.
const PROFILE_NAME_CAP = 40  // code points, ellipsis included
// Every roster's ids; a worktree key ('<branch>~dev') counts by its role.
const PROFILE_ROLE_IDS = new Set(Object.values(characters).flat().map((c) => c.id))
const isProfileKey = (key) => PROFILE_ROLE_IDS.has(key.slice(key.lastIndexOf('~') + 1))

function profileName(value) {
  if (typeof value !== 'string') return undefined
  const chars = Array.from(value.trim())
  if (chars.length <= PROFILE_NAME_CAP) return chars.join('') || undefined
  return `${chars.slice(0, PROFILE_NAME_CAP - 1).join('')}…`
}

const _customProfiles = (() => {
  // No prototype: a lookup of 'constructor' or 'toString' must find nothing.
  const profiles = Object.create(null)
  if (typeof window === 'undefined') return profiles
  const cfg = window.__office_config__?.agents
  if (cfg && typeof cfg === 'object') {
    for (const [id, override] of Object.entries(cfg)) {
      if (!isProfileKey(id)) continue
      const color = typeof override?.color === 'string' ? override.color : undefined
      profiles[id] = { name: profileName(override?.name), color }
    }
  }
  const params = new URLSearchParams(window.location.search)
  const agentsParam = params.get('agents')
  if (agentsParam) {
    for (const entry of agentsParam.split(',')) {
      const [rawName, role] = entry.split(':').map(s => s.trim())
      const name = profileName(rawName)
      if (name && role && isProfileKey(role)) profiles[role] = { ...profiles[role], name }
    }
  }
  return profiles
})()

// ─── Activity log helpers ───
let _activityId = 0
// `origin` separates REAL hook/workflow events from organic officeLife theater so the activity
// feed can filter out the 8–50 fake behavior entries/min that would otherwise drown (and evict,
// via the 50-cap) the genuine ones. Default 'organic'; real callers override (see call sites).
function mkActivity(entry) {
  return { id: ++_activityId, timestamp: Date.now(), origin: 'organic', ...entry }
}
// The feed reads a SEPARATE `eventFeed` buffer filled at WRITE time with FEED_ORIGINS-only entries
// (the single source of truth, shared with rosterModel) — filtering the shared activityLog only at
// read time let organic events (8-50/min) evict real ones from the 50-slot ring before the feed
// ever saw them (the cap-before-filter bug).
const pushFeed = (eventFeed, entry) =>
  FEED_ORIGINS.has(entry.origin) ? [entry, ...eventFeed].slice(0, 30) : eventFeed

// Monotonic id for handoff animations. MUST NOT be Date.now(): two handoffs added
// in the same millisecond (multiple agents picking 'pass-document' on the same tick,
// or an event handler firing pass-document for several participants) would share an
// id — colliding the React key in <FlyingDocuments> and causing removeHandoff() to
// delete BOTH animations when one completes.
let _handoffId = 0

// Behaviors worth logging to the activity feed (skip mundane ones like idle)
const LOGGABLE_BEHAVIORS = new Set([
  'typing', 'reading-screen', 'writing-notes', 'whiteboard', 'research',
  'deploy-button', 'shield-verify', 'meeting', 'chat', 'pass-document',
  'goto-coffee-machine', 'nap', 'scratch-head', 'desk-slam',
])

// Valid base roles — used by setHelpers to reject unknown parentRole values.
const VALID_ROLES = new Set(ROLE_IDS)

// The office character a helper belongs to: the session-qualified lead when the server named
// one, else the base role. Scene, list and lead marker must all read it through here.
export const helperLeadId = (h) => h.parentId || h.parentRole
export function helperCounts(helpers) {
  const counts = {}
  for (const h of helpers) counts[helperLeadId(h)] = (counts[helperLeadId(h)] || 0) + 1
  return counts
}

// Static lookup tables for applyExternalStatus — hoisted to module scope so they
// are NOT reallocated on every update inside the per-update loop. behaviorMap maps
// a work status to its visual behavior/expression; roleItems maps a base role to
// the desk item its growth accumulates. Both are pure constants.
const STATUS_BEHAVIOR_MAP = {
  working:  { behavior: { Bash: 'typing', Read: 'reading-screen', Grep: 'research', Glob: 'research' }, expression: 'focused' },
  blocked:  { behavior: 'scratch-head', expression: 'confused' },
  done:     { behavior: 'thumbs-up', expression: 'happy' },
  planning: { behavior: 'gantt-chart', expression: 'focused' },  // AVO-101: plan mode
  // AVO-167: waiting on a human is neither focused work nor the 'confused' of a real block —
  // the honest expression is neutral. decideBehavior supplies the behavior ('await-approval');
  // this entry exists so the expression does not stay frozen on whatever preceded the wait.
  'awaiting-approval': { behavior: 'await-approval', expression: 'normal' },
}
const ROLE_GROWTH_ITEMS = {
  pm: 'sticky', arch: 'books', dev: 'coffee',
  qa: 'sticky', ops: 'coffee', res: 'books',
  gate: 'sticky', designer: 'sticky',
}

// AVO-184: build the externalStatus entry for ONE update. Pure given (prevExt, u, now); returns
// the entry PLUS the `sigChanged` flag the per-update loop reuses to gate bubble/activity/no-op
// writes. Byte-identical to the prior inline construction — extraction only.
//
// `changedAt` = when this agent's status/task last MEANINGFULLY changed. Stamped only on a real
// signature change — NOT on every poll refresh (expiresAt moves each tick, so deriving "since" from
// it always read ~now → the "0s everywhere" bug). Carry the prior stamp forward on a same-signature
// refresh so the roster shows "since last change". label/hint excluded — cosmetic, they flap.
//
// AVO-106: activeFileAt stamps when the active FILE last changed, INDEPENDENT of sigChanged (task
// carries the TOOL name, not the file — editing a.js then b.js is task='Edit' both times, so
// sigChanged stays false while the file changes). Deliberately NOT folded into sigChanged so it
// never re-pops a bubble.
//
// AVO-146: iterate AGENT_CARRY_FIELDS for the free-carry fields. activeFile is excluded here because
// it carries a DERIVED companion (activeFileAt) and must be written as a pair. task/label/hint/
// reasonCode all use `u.<field> || null` (same as the prior inline literals).
//
// expiresAt — working/blocked: 5 min (long-running tool calls can take >30s with no hook event
// between PreToolUse and PostToolUse; a shorter expiry flickered the workflow banner). done: 10s
// (brief celebration then back to idle).
//
// 2026-09-26 correction: this used to say the 120s staleness sweep (inferStatus.js
// STALENESS_TIMEOUT) "clears a static external status first, so 5 min is a rarely-reached
// backstop" — that was true only when NO heartbeat/polling channel was confirming liveness.
// Since the client-runtime-hygiene fix, a confirmed-unchanged (304) poll response refreshes
// that 120s timer (see inferStatus.js `shouldRefreshStalenessOnProbe`), so in the common
// SSE/heartbeat-active case the 120s sweep no longer fires while a session is genuinely alive —
// THIS 5-min `expiresAt` is now the actual backstop that clears a truly-dead hook (independent
// of the 120s timer; a 304 does not touch this field). The 120s sweep still fires first only
// when no heartbeat channel is confirming liveness at all (e.g. every status channel silent).
//
// rem-honest-office-events finding #2: `isInferred` (true for meta.source === 'idle-gap-infer')
// keeps `changedAt` UNCHANGED even though the status literally differs (working→thinking is a
// heuristic re-interpretation of silence, not a fresh real signal) — otherwise a work-claim gate's
// `recentSignal(es, now)` check reads the inferred flip as legitimate freshness. carryFields is
// unaffected: idleGapInfer.js now carries the prior entry's fields forward in `u` itself, so this
// function needs no special-casing there.
function buildExtEntry(prevExt, u, now, isInferred = false) {
  const sigChanged = !prevExt || prevExt.status !== u.status || (prevExt.task || '') !== (u.task || '')
  const nextActiveFile = u.activeFile || null
  const nextActiveFileKey = (nextActiveFile && u.activeFileKey) || null
  // Two files can share a base name; the key tells them apart.
  const fileChanged = !prevExt || (prevExt.activeFile || null) !== nextActiveFile ||
    (prevExt.activeFileKey || null) !== nextActiveFileKey
  const activeFileAt = nextActiveFile == null
    ? null
    : (fileChanged ? now : (Number.isFinite(prevExt.activeFileAt) ? prevExt.activeFileAt : now))
  const carryFields = {}
  for (const f of AGENT_CARRY_FIELDS) {
    if (f === 'activeFile') continue  // handled separately with its activeFileAt stamp
    carryFields[f] = u[f] || null
  }
  const entry = {
    status: u.status,
    ...carryFields,
    activeFile: nextActiveFile,
    activeFileAt,
    ...(nextActiveFileKey ? { activeFileKey: nextActiveFileKey } : {}),
    // AVO-244: a guess about silence keeps the expiry the last real signal set.
    expiresAt: isInferred && Number.isFinite(prevExt?.expiresAt) ? prevExt.expiresAt
      : u.status === 'done' ? now + 10000 : now + 300000,
    changedAt: (sigChanged && !isInferred) ? now : (Number.isFinite(prevExt?.changedAt) ? prevExt.changedAt : now),
  }
  return { entry, sigChanged }
}

const sessionPrefix = (id) => id.slice(0, id.lastIndexOf('~') + 1)

// One activity row per approval request. The mark outlives clearExternalStatus (a stale sweep is
// not an answer), so the same request read again adds nothing; a real non-waiting status ends it.
// It is kept as slug~role also while one session is shown and its agents have bare names, so a
// second session cannot take it. A different tool while still waiting is a new request.
function noteApproval(approvals, u, sessionSlug) {
  const key = u.agentId.includes('~') || !sessionSlug ? u.agentId : `${sessionSlug}~${u.agentId}`
  const mark = approvals[key]
  const waiting = u.status === 'awaiting-approval'
  if (!waiting && !mark) return { approvals, isNewRequest: false }
  const next = { ...approvals }
  if (waiting) next[key] = { task: u.task || mark?.task || null }
  else delete next[key]
  return { approvals: next, isNewRequest: waiting && (!mark || Boolean(u.task && mark.task && u.task !== mark.task)) }
}

// Drop the requests a complete snapshot shows to be over. Of several sessions only the most urgent
// role is sent (blocked, then waiting by name), so a request it may be hiding stays. `oneRole`: the
// source has one role at a time, so a new role ends the old one's request.
function dropEndedApprovals(approvals, updates, meta) {
  const multi = meta.source === 'multi-session'
  if (!multi && !meta.sessionSlug) return approvals
  const shown = new Map(updates.map((u) => [sessionPrefix(u.agentId), u]))
  const kept = Object.entries(approvals).filter(([key]) => {
    const prefix = sessionPrefix(key)
    if (!prefix) return true
    if (!multi) {
      return prefix === `${meta.sessionSlug}~` && (!meta.oneRole || updates.some((u) => key === prefix + u.agentId))
    }
    const top = shown.get(prefix)
    return top && (key === top.agentId || top.status === 'blocked' ||
      (top.status === 'awaiting-approval' && key > top.agentId))
  })
  return kept.length === Object.keys(approvals).length ? approvals : Object.fromEntries(kept)
}

// AVO-184: resolve an agent's visual (behavior + expression) for ONE update. Pure given the update,
// the active workflow, the prior agent, and the inGroup flag. Byte-identical to the prior inline
// resolution — extraction only.
//
// #A2.1: decideBehavior is the single resolver for animation choice — priority status (blocked/done)
// > workflow phase > role override > family default. For working it gives MCP/verb/role/phase-aware
// results; for blocked/done it returns scratch-head/thumbs-up, so STATUS_BEHAVIOR_MAP supplies only
// the expression for those. During a group event officeLife owns behavior/expression, so the agent's
// current values are preserved (the inGroup guard).
function resolveAgentVisual(u, activeWorkflow, prevAgent, inGroup) {
  const bm = STATUS_BEHAVIOR_MAP[u.status] || {}
  const bmBehavior = decideBehavior({ task: u.task, role: u.agentId, status: u.status, workflow: activeWorkflow })
  const nextBehavior = inGroup ? prevAgent.behavior : (bmBehavior || prevAgent.behavior)
  const nextExpression = inGroup ? prevAgent.expression : (bm.expression || prevAgent.expression)
  return { nextBehavior, nextExpression }
}

// AVO-184: assemble the integration-channel patch (statusSource / integrationSource / activeWorkflow)
// folded into applyExternalStatus's single set(). Pure given (s, meta, ext). Each field is applied
// ONLY when meta carries it AND the value actually differs, so an unchanged field is omitted (no
// spurious subscriber invalidation). clearSourceIfEmpty (a multi-session eviction that left zero
// external agents) reverts to 'organic' and takes precedence over meta.statusSource. Byte-identical
// to the prior inline construction — extraction only.
function assembleIntegrationPatch(s, meta, ext) {
  const patch = {}
  const revertToOrganic = meta.clearSourceIfEmpty && Object.keys(ext).length === 0
  if (revertToOrganic) {
    if (s.statusSource !== 'organic') patch.statusSource = 'organic'
    if (s.integrationSource !== null) patch.integrationSource = null
  } else {
    if (meta.statusSource !== undefined && meta.statusSource !== s.statusSource) {
      patch.statusSource = meta.statusSource
    }
    if (meta.integrationSource !== undefined && (meta.integrationSource || null) !== s.integrationSource) {
      patch.integrationSource = meta.integrationSource || null
    }
  }
  if (meta.hasWorkflow && (meta.workflow ?? null) !== s.activeWorkflow) {
    patch.activeWorkflow = meta.workflow ?? null
  }
  return patch
}

// Every OTHER agent's claimed standing spot, for group-target deconfliction (AVO-156/157
// follow-up). Resolution mirrors movementSystem.getOccupiedPositions: a walker's journey
// END > a group destination > the current leg target > the standing position. Excluding
// only in-group agents (the old behavior) let event actors be parked on BYSTANDERS.
function collectClaimedSpots(agents, excludeIds, doorTraffic) {
  const spots = queuedDestinations(doorTraffic, excludeIds)
  for (const oid of Object.keys(agents)) {
    if (excludeIds.has(oid)) continue
    const a = agents[oid]
    const pos = a.journeyTarget || a.groupTarget || a.targetPosition || a.position
    if (pos) spots.push(pos)
  }
  return spots
}


// Identifies one painting of a speech bubble, so a delayed cleanup removes only its own.
let _bubbleId = 0
const paintBubble = (bubble) => (bubble ? { bubble, bubbleId: ++_bubbleId } : { bubble: null })

const initAgents = (mode) => {
  const roster = characters[mode] || characters.agentcortex
  const agents = {}
  for (const c of roster) {
    const home = HOME_POSITIONS[c.id] || { x: 300, y: 250 }
    const saved = validatePersistedAgent(_persisted?.agents?.[c.id])
    const custom = _customProfiles[c.id]
    agents[c.id] = {
      ...c,
      name: custom?.name || c.name,
      color: custom?.color || c.color,
      behavior: saved?.behavior || 'idle',
      expression: saved?.expression || 'normal',
      bubble: null,
      status: 'idle',  // always start idle — external hooks drive status
      returnHomeOnIdle: false,
      deskItemCount: saved?.deskItemCount || { coffee: 0, sticky: 0, books: 0 },
      position: saved?.position || { ...home },
      targetPosition: saved?.position || { ...home },
      isMoving: false,
      facing: saved?.facing || 'down',
      inGroupEvent: false,
      groupTarget: null,
    }
  }
  return agents
}

const _initNow = new Date()  // one Date for hour/minute/weekday so the initial clock can't straddle a boundary
export const useOfficeStore = create((set) => ({
  mode: _mode,
  agents: initAgents(_mode),
  hour: _initNow.getHours(),
  minute: _initNow.getMinutes(),
  weekday: _initNow.getDay(),  // AVO-201: local 0=Sunday; moves with hour/minute in updateTime
  activeEvent: null,
  isPaused: typeof window !== 'undefined' && (() => { try { return localStorage.getItem('office-paused') === 'true' } catch { return false } })(),
  // View mode: the OFFICE scene is the primary view at every size; the roster is an OPTIONAL
  // manual toggle (a glanceable list), never an automatic size-based switch. Persisted per user.
  rosterMode: typeof window !== 'undefined' && (() => { try { return localStorage.getItem('office-view') === 'roster' } catch { return false } })(),
  // Subagent helper-huddle: ephemeral helper figures clustered at a parent role's desk when
  // it dispatches subagents. Kept OUT of `agents` (no eviction / overflow / name tag / ring).
  helpers: [],  // [{ id: 'role#hash', parentRole, label, expiresAt }]
  reducedMotion: typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false,
  // #45: user toggle to disable the heavy weather animations (rain/cloud drift/lightning) that
  // spike CPU on low-end devices / IDE webviews. Defaults ON; persisted per user via a dedicated
  // localStorage key (same lightweight pattern as isPaused/rosterMode — NOT the main snapshot).
  // When OFF, PixelOffice feeds WallWindow reducedMotion=true so weather degrades to static
  // decoration (the mood signal stays; the per-frame animation stops). prefers-reduced-motion
  // already forces static regardless of this toggle.
  weatherEffects: typeof window === 'undefined' ? true : (() => { try { return localStorage.getItem('office-weather') !== 'off' } catch { return true } })(),
  // AVO-111: time-of-day color-grade tint on/off. Default ON (it's the want-to-open feel); first
  // run defaults OFF under prefers-reduced-motion / prefers-contrast:more (the grade is ambient
  // luminance modulation those users opt out of). Persisted via a dedicated localStorage key (same
  // lightweight pattern as weatherEffects). OFF → PixelOffice renders NO tint rect, pinning the
  // office to the clear midday baseline = maximum status legibility.
  lightingEnabled: typeof window === 'undefined' ? true : (() => {
    try {
      const v = localStorage.getItem('avo.lighting.enabled')
      if (v === null) return !(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
        || window.matchMedia?.('(prefers-contrast: more)')?.matches)
      return v !== 'off'
    } catch { return true }
  })(),
  // AVO-122: ambient soundscape on/off. Default OFF (audio is the most intrusive output — opt-in
  // only); forced OFF under prefers-reduced-motion regardless of a stale 'on'. Persisted via a
  // dedicated localStorage key. The ambientSound.js engine subscribes to this flag and creates its
  // AudioContext only inside the toggle-ON user gesture (autoplay-safe). Mirrors initSoundscapeEnabled.
  soundscapeEnabled: typeof window === 'undefined' ? false : (() => {
    try {
      const v = localStorage.getItem('avo.sound.enabled')
      if (v === null) return false
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false
      return v === 'on'
    } catch { return false }
  })(),
  // #39: ambient office pet (signal-driven barometer). Default ON; persisted via a dedicated
  // localStorage key (same lightweight pattern as weatherEffects). OFF → no pet rendered (zero cost).
  officePet: typeof window === 'undefined' ? true : (() => { try { return localStorage.getItem('office-pet') !== 'off' } catch { return true } })(),
  // #39 types: cosmetic pet skin ('cat' | 'vacuum' | 'dog'). Persisted; cosmetic only (never changes
  // the honest mode logic). Validated against PET_TYPES on read so a junk localStorage value can't
  // select a missing sprite.
  petType: typeof window === 'undefined' ? 'cat' : (() => { try { const v = localStorage.getItem('office-pet-type'); return PET_TYPES.includes(v) ? v : 'cat' } catch { return 'cat' } })(),
  // AVO-123: office theme (lightweight overlay tint). Persisted via a dedicated localStorage key
  // (same pattern as petType/lighting). Validated vs the theme registry; unknown → default.
  theme: typeof window === 'undefined' ? DEFAULT_THEME : (() => { try { const v = localStorage.getItem('avo.theme'); return isValidTheme(v) ? v : DEFAULT_THEME } catch { return DEFAULT_THEME } })(),
  showWorkflow: false,
  // Diagnostic counter: how many times the AgentCharacter RAF watchdog had to restart a
  // stalled walk loop. A silent restart hides the underlying stall; surfacing a count lets
  // dev builds notice if frames are being dropped (tab throttling, HMR, etc.). Transient —
  // never persisted.
  watchdogRestarts: 0,
  // AVO-187: transient, physical-door ownership. Never persisted or rendered.
  doorTraffic: createDoorClaimState(),

  // POINT 2: live on-screen scale of the office SVG (the `meet` fit ratio = min(w/800, h/560)).
  // PixelOffice measures it on resize; AgentCharacter reads it to counter-scale name/status
  // labels so glance-text stays readable while the office shrinks. Transient — never persisted
  // (savePersistedState whitelists fields and this is not one), same as watchdogRestarts.
  sceneScale: 1,
  // #47: the ACTIVE office svg viewBox in scene units, so overlays stay inside the *visible* scene.
  // Default office = `0 0 800 560` → {minX:0, minY:0, w:800, h:560}; PANEL mode crops to a
  // sub-window (e.g. `40 135 580 300`), where a literal 0..800 × 0..560 clamp targets the wrong
  // edges: BehaviorBubble reads the x-range for its edge clamp, the bubble flip and AgentInspector
  // read the y-range (2026-09-19 review, REV-01/02). PixelOffice publishes the live bounds.
  // Transient — never persisted.
  sceneBounds: { minX: 0, minY: 0, w: 800, h: 560 },

  // `keepBubble`: a face-only change; whatever is being said stays, with its own cleanup timer.
  setAgentBehavior: (id, behavior, expression, bubble, { keepBubble = false } = {}) =>
    set((s) => {
      const current = s.agents[id]
      if (!current) return s
      const prev = current.behavior
      const nextBubble = keepBubble ? current.bubble : bubble || null
      const nextExpression = expression || current.expression
      // Skip the write entirely when behavior + expression + bubble all match the
      // current agent. officeLife's 14:00 drowsiness handler re-sets the SAME
      // behavior (setAgentBehavior(id, s.agents[id].behavior, 'tired', null)) and
      // its 30s revert re-sets behavior again — and the watchdog re-arms behaviors.
      // Without this guard each such call spreads the agent and replaces s.agents,
      // synchronously waking that agent's AgentCharacter subscription for no change.
      // A repeated line still counts as a new painting: the older timer must not cut it short.
      if (prev === behavior && current.expression === nextExpression && current.bubble === nextBubble && (keepBubble || !nextBubble)) {
        return s
      }
      // Status is driven only by external integration (hooks), not by organic behaviors
      const agents = {
        ...s.agents,
        [id]: { ...current, behavior, expression: nextExpression, ...(keepBubble ? {} : paintBubble(nextBubble)) },
      }
      // Log notable behavior changes to activity feed
      if (behavior !== prev && LOGGABLE_BEHAVIORS.has(behavior)) {
        const msg = bubble || behaviorLabel(behavior)
        const entry = mkActivity({ type: 'behavior', agentId: id, message: msg })
        return { agents, activityLog: [entry, ...s.activityLog].slice(0, 50) }
      }
      return { agents }
    }),

  // Group event: lock agent into event behavior + set movement target
  setAgentGroupEvent: (id, { behavior, expression, bubble, groupTarget }) =>
    set((s) => {
      if (!s.agents[id]) return s
      let gt = null
      const claimed = collectClaimedSpots(s.agents, new Set([id]), s.doorTraffic)
      if (groupTarget) {
        // Clamp to floor, then push the target clear of EVERY other agent's claimed
        // standing spot — in-group or not. The old occupied set held only in-group agents,
        // so an event actor could be parked right on a BYSTANDER quietly working at their
        // desk (nightly soak catch 2026-06-10: an event participant standing 23px from a
        // non-participant at dev's chair for the whole event — a full visual stack).
        gt = avoidOverlap(clampToFloor(groupTarget), claimed)
      } else {
        // React-in-place participant (spiller, caller, dog-reactor): the event FREEZES them
        // wherever they stand, so that spot has to survive the event's duration on two axes —
        // vs the map and vs other agents. Clamp first, then side-step, mirroring the
        // groupTarget branch above. R1: `pickParticipants` never selects tracked working/blocked
        // agents -- true since AVO-191, and NOT true before (the picker fell back to the full
        // roster whenever fewer than 2 were available, so this comment asserted a guarantee the
        // producer did not enforce). Pinned by tests/eventParticipantR1.test.js.
        //
        // Scope of that guarantee, stated precisely rather than as a blanket "R1-safe": it covers
        // the callers that go through `pickParticipants`. The `lunch-nap` path does NOT -- it
        // filters on `!inGroupEvent` alone and never reads externalStatus, so it can still hand
        // this branch an agent that is genuinely working. Tracked as AVO-194.
        //
        // The clamp used to run only on the overlap path, so an event that caught an agent
        // mid-transit THROUGH furniture with nobody nearby froze it inside that furniture
        // (nightly soak catch 2026-08-16: `ops` walked (115,175)->(95,108)->(89,103), all
        // isOnObstacle, and was parked at (89,103) — which also landed 25px from `gate` at
        // its HOME, tripping the group-stack rule too). Pinned by
        // tests/reactInPlaceRestValidity.test.js.
        const myPos = s.agents[id].position
        if (myPos) {
          const seed = clampToFloor({ x: myPos.x, y: myPos.y })
          if (claimed.some(p => visuallyOverlapping(seed, p))) {
            gt = avoidOverlap(seed, claimed)
          } else if (seed.x !== myPos.x || seed.y !== myPos.y) {
            // Only publish a target when the clamp actually moved them; an agent already
            // standing somewhere valid keeps `gt === null` and simply stays put.
            gt = seed
          }
        }
      }
      return {
        agents: {
          ...s.agents,
          [id]: {
            ...s.agents[id],
            behavior, expression, ...paintBubble(bubble),
            inGroupEvent: true,
            groupTarget: gt,
          },
        },
      }
    }),

  clearAgentGroupEvent: (id) =>
    set((s) => {
      if (!s.agents[id]) return s
      return {
        agents: {
          ...s.agents,
          [id]: { ...s.agents[id], inGroupEvent: false, groupTarget: null },
        },
      }
    }),

  // AVO-106: set/clear the co-editing pair overlay. No-op when unchanged so the renderer doesn't
  // wake on every poll that re-confirms the same pair. Pure overlay — touches nothing but pairLink.
  setPairLink: (link) =>
    set((s) => {
      const cur = s.pairLink
      if (link == null) return cur == null ? s : { pairLink: null }
      if (cur && cur.a === link.a && cur.b === link.b && cur.file === link.file) return s
      return { pairLink: { a: link.a, b: link.b, file: link.file } }
    }),

  clearReturnHomeIntent: (id) =>
    set((s) => {
      const current = s.agents[id]
      if (!current?.returnHomeOnIdle) return s
      return {
        agents: { ...s.agents, [id]: { ...current, returnHomeOnIdle: false } },
      }
    }),

  recordWatchdogRestart: () => set((s) => ({ watchdogRestarts: s.watchdogRestarts + 1 })),

  // POINT 2: store the measured office `meet` scale. No-op when unchanged so resize ticks that
  // re-measure the same value don't wake subscribers (AgentCharacter) for nothing.
  setSceneScale: (scale) => set((s) => (s.sceneScale === scale ? s : { sceneScale: scale })),
  // #47: publish the active viewBox; no-op (preserve object identity) when unchanged so
  // subscribers don't re-render on every poll.
  setSceneBounds: (minX, minY, w, h) => set((s) => {
    const b = s.sceneBounds
    return (b.minX === minX && b.minY === minY && b.w === w && b.h === h)
      ? s
      : { sceneBounds: { minX, minY, w, h } }
  }),

  // ─── Subagent helper-huddle ───
  // HELPER_TTL = 60s safety window: a missed SubagentStop self-heals via pruneHelpers, so a
  // desk never accumulates stale helpers. The authoritative list is re-sent by the hook each
  // poll (refreshing TTL), so a live SubagentStop removes the helper next tick regardless.
  setHelpers: (list, now = Date.now()) =>
    set((s) => {
      // (a) reject entries with an invalid parentRole; (b) de-dupe by id (last wins)
      // so a doubled id never renders twice; (c) cap at 64 after dedup.
      const seen = new Map()
      for (const h of (Array.isArray(list) ? list : [])) {
        if (!h || typeof h.id !== 'string' || typeof h.parentRole !== 'string') continue
        if (!VALID_ROLES.has(h.parentRole)) continue
        seen.set(h.id, h)  // last entry for a given id wins
      }
      const helpers = [...seen.values()]
        .slice(0, 64)  // hard bound — never let a runaway payload balloon the slice
        .map(h => ({
          id: h.id,
          parentRole: h.parentRole,
          ...(typeof h.parentId === 'string' ? { parentId: h.parentId } : {}),
          label: typeof h.label === 'string' ? h.label : null,
          expiresAt: now + 60_000,
        }))
      // Most payloads carry an empty list: returning the same state wakes no subscriber.
      if (!helpers.length && !s.helpers.length) return s
      return { helpers }
    }),
  pruneHelpers: (now = Date.now()) =>
    set((s) => {
      const kept = s.helpers.filter(h => h.expiresAt > now)
      return kept.length === s.helpers.length ? s : { helpers: kept }
    }),
  clearHelpers: () => set((s) => (s.helpers.length ? { helpers: [] } : s)),

  // Batch version: apply group events to multiple agents in one state update
  setMultipleAgentGroupEvents: (updates) =>
    set((s) => {
      const agents = { ...s.agents }
      // Deconflict gather targets so participants never stack on one cell (the reported "4 agents
      // piled up, one disappeared" — SVG paints opaque sprites in y-order, so an exact overlap fully
      // hides the lower agent). Clamp to floor, then push each target clear of the visual ellipse of
      // (a) every spot already assigned in THIS batch AND (b) every NON-participant's claimed
      // standing spot — the old code seeded `assigned` empty, so a gather formed right on top of a
      // bystander quietly working beside the gather area (same hole as setAgentGroupEvent's, caught
      // by the nightly soak 2026-06-10). One chokepoint covers every gather event.
      const batchIds = new Set(updates.map(u => u.id))
      const assigned = collectClaimedSpots(agents, batchIds, s.doorTraffic)
      for (const { id, behavior, expression, bubble, groupTarget } of updates) {
        if (!agents[id]) continue
        let gt = null
        if (groupTarget) {
          gt = avoidOverlap(clampToFloor(groupTarget), assigned)
          assigned.push(gt)
        } else {
          // React-in-place batch participant: clamp, then side-step if frozen overlapping
          // someone (mirrors setAgentGroupEvent). Either way their spot is CLAIMED so later
          // batch entries can't be assigned on top of them (batch ids are excluded from the
          // outsider seed above — without this push they'd be invisible). The claimed spot
          // must be the one they will ACTUALLY occupy, so it is pushed post-clamp.
          const myPos = agents[id].position
          if (myPos) {
            const seed = clampToFloor({ x: myPos.x, y: myPos.y })
            if (assigned.some(p => visuallyOverlapping(seed, p))) {
              gt = avoidOverlap(seed, assigned)
            } else if (seed.x !== myPos.x || seed.y !== myPos.y) {
              gt = seed
            }
            assigned.push(gt || myPos)
          }
        }
        agents[id] = {
          ...agents[id],
          behavior, expression, ...paintBubble(bubble),
          inGroupEvent: true,
          groupTarget: gt,
        }
      }
      return { agents }
    }),

  // With `bubbleId`, clear only that painting; without, whatever is showing (event cleanup).
  clearBubble: (id, bubbleId) =>
    set((s) => {
      const current = s.agents[id]
      if (!current) return s
      if (bubbleId !== undefined && current.bubbleId !== bubbleId) return s
      // Skip when the bubble is already null. clearBubble is fired from many
      // deferred timers (AgentCharacter's scheduleDeferred, officeLife event
      // cleanup) that often run after the bubble has already been replaced or
      // cleared — an unconditional spread would wake the agent's subscription
      // and replace s.agents for a no-op.
      if (current.bubble === null) return s
      return {
        agents: { ...s.agents, [id]: { ...current, bubble: null } },
      }
    }),

  setAgentTarget: (id, targetPosition, facing) =>
    set((s) => {
      if (!s.agents[id]) return s
      return {
        agents: {
          ...s.agents,
          [id]: { ...s.agents[id], targetPosition, isMoving: true, facing: facing || s.agents[id].facing },
        },
      }
    }),

  // Journey END of a multi-waypoint walk (AVO-156). `targetPosition` only ever holds the
  // CURRENT LEG (a corridor/door node), so other agents' destination pickers were blind to
  // where a walker would actually LAND — two walks could claim the same spot (forensic
  // capture 2026-06-10). AgentCharacter publishes this at every walk start and the abort
  // sites pass null; setAgentArrived clears it on final arrival. Consumed by
  // movementSystem.getOccupiedPositions, never rendered.
  setAgentJourney: (id, journeyTarget) =>
    set((s) => {
      const agent = s.agents[id]
      if (!agent) return s
      // Coordinate-equality no-op guard (NOT reference equality — two {x,y} literals are
      // never ===): repeated publishes of the same dest (e.g. the groupTarget effect
      // re-running) must not re-allocate the agent and wake its subscribers.
      const prev = agent.journeyTarget || null
      const next = journeyTarget || null
      if (prev === next || (prev && next && prev.x === next.x && prev.y === next.y)) return s
      return {
        agents: {
          ...s.agents,
          [id]: { ...agent, journeyTarget: journeyTarget || null },
        },
      }
    }),

  requestAgentDoorClaims: (agentId, journeyId, doorIds, now = Date.now(), destination = null) => {
    let status = 'queued'
    set((s) => {
      const result = requestDoorClaims(s.doorTraffic, { agentId, journeyId, doorIds, now, destination })
      status = result.status
      return result.state === s.doorTraffic ? s : { doorTraffic: result.state }
    })
    return status
  },

  renewAgentDoorClaims: (agentId, journeyId, now = Date.now()) =>
    set((s) => {
      const doorTraffic = renewDoorClaims(s.doorTraffic, { agentId, journeyId, now })
      return doorTraffic === s.doorTraffic ? s : { doorTraffic }
    }),

  releaseAgentDoorClaims: (agentId, journeyId = null) =>
    set((s) => {
      const doorTraffic = journeyId
        ? releaseDoorClaims(s.doorTraffic, { agentId, journeyId })
        : releaseAllAgentDoorClaims(s.doorTraffic, agentId)
      return doorTraffic === s.doorTraffic ? s : { doorTraffic }
    }),

  acknowledgeAgentDoorCancellations: (id, journeyIds) =>
    set((s) => {
      const agent = s.agents[id]
      if (!agent?.doorCancelJourneyIds?.length) return s
      const acknowledged = new Set(journeyIds || [])
      const remaining = agent.doorCancelJourneyIds.filter((journeyId) => !acknowledged.has(journeyId))
      if (remaining.length === agent.doorCancelJourneyIds.length) return s
      return { agents: { ...s.agents, [id]: { ...agent, doorCancelJourneyIds: remaining } } }
    }),

  // Stop an abandoned walk at the last rendered position instead of snapping to the
  // unfinished leg target. Callers may pass a live ref value, so copy it before storing.
  abortAgentMovement: (id, position, journeyId = null) =>
    set((s) => {
      const agent = s.agents[id]
      const stoppedAt = position || agent?.position
      if (!agent || !stoppedAt) return s
      const activeDoorJourney = grantedDoorJourneyForAgent(s.doorTraffic, id)
      if (activeDoorJourney && activeDoorJourney.journeyId !== journeyId) return s
      const doorTraffic = agent.removeAfterDoorAbort
        ? releaseAllAgentDoorClaims(s.doorTraffic, id)
        : journeyId
        ? releaseDoorClaims(s.doorTraffic, { agentId: id, journeyId })
        : releaseAllAgentDoorClaims(s.doorTraffic, id)
      if (agent.removeAfterDoorAbort) {
        const agents = { ...s.agents }
        delete agents[id]
        pruneRecentPicks(id)
        _storeRecentPicks.delete(id)
        const recurringFailureLog = { ...(s.recurringFailureLog || {}) }
        delete recurringFailureLog[id]
        return {
          doorTraffic,
          agents,
          recurringFailureLog,
          ...(s.selectedAgent === id ? { selectedAgent: null } : {}),
        }
      }
      return {
        doorTraffic,
        agents: {
          ...s.agents,
          [id]: {
            ...agent,
            position: { ...stoppedAt },
            targetPosition: { ...stoppedAt },
            isMoving: false,
            journeyTarget: null,
            doorAbortJourneyId: null,
          },
        },
      }
    }),

  setAgentArrived: (id, journeyId = null) =>
    set((s) => {
      if (!s.agents[id]) return s
      const activeDoorJourney = grantedDoorJourneyForAgent(s.doorTraffic, id)
      if (activeDoorJourney && activeDoorJourney.journeyId !== journeyId) return s
      const doorTraffic = journeyId
        ? releaseDoorClaims(s.doorTraffic, { agentId: id, journeyId })
        : releaseAllAgentDoorClaims(s.doorTraffic, id)
      return {
        doorTraffic,
        agents: {
          ...s.agents,
          [id]: { ...s.agents[id], isMoving: false, position: { ...s.agents[id].targetPosition }, journeyTarget: null, doorAbortJourneyId: null },
        },
      }
    }),

  // Snap the agent onto its current target AND set the next waypoint target in ONE set().
  // A multi-waypoint path fires onWaypointReached on every intermediate point, which used
  // to call setAgentArrived + setAgentTarget back-to-back — two store writes, two full
  // subscriber wake-ups per waypoint. They are a single logical "advance to next leg"
  // transition, so merge them: snap position to the just-reached target, then immediately
  // retarget. One set() spreads the agent once instead of twice.
  advanceAgentWaypoint: (id, nextTarget, facing) =>
    set((s) => {
      const agent = s.agents[id]
      if (!agent) return s
      return {
        agents: {
          ...s.agents,
          [id]: {
            ...agent,
            position: { ...agent.targetPosition },
            targetPosition: nextTarget,
            isMoving: true,
            facing: facing || agent.facing,
          },
        },
      }
    }),

  updateTime: () => {
    set((s) => {
      const now = new Date()
      const next = { hour: now.getHours(), minute: now.getMinutes(), weekday: now.getDay() }
      // Roll the daily-done ledger over at the local midnight boundary. Without this,
      // the ledger is only rolled inside applyExternalStatus — so if no external status
      // arrives after midnight, PixelOffice's Sprint Kanban (totalDoneToday) and the
      // inspector's "done today" keep summing YESTERDAY's counts until the next hook
      // event. updateTime runs every minute, making the rollover traffic-independent.
      //
      // Detect the rollover by comparing the day KEY directly. ensureCurrentDailyDoneLedger
      // unconditionally allocates a fresh ledger object (it spreads counts + seenEventKeys),
      // so the old `rolled.dayKey !== s.dailyDoneLedger.dayKey` test built and then DISCARDED
      // a full ledger clone every single minute just to read one string off it. getLocalDayKey
      // is a pure string compute — the clone is now built only on the actual day boundary.
      const todayKey = getLocalDayKey(now.getTime())
      if (todayKey !== s.dailyDoneLedger?.dayKey) {
        const agents = {}
        for (const [id, a] of Object.entries(s.agents)) {
          agents[id] = a ? { ...a, deskItemCount: { coffee: 0, sticky: 0, books: 0 } } : a
        }
        return {
          ...next,
          dailyDoneLedger: createDailyDoneLedger(now.getTime()),
          dailyBlockedLedger: createDailyBlockedLedger(now.getTime()),
          agents,
        }
      }
      return next
    })
  },

  setActiveEvent: (event) => set((s) => {
    if (!event) return { activeEvent: event }
    const entry = mkActivity({ type: 'event', agentId: null, message: event.id || event.name || 'event', origin: 'event' })
    return { activeEvent: event, activityLog: [entry, ...s.activityLog].slice(0, 50), eventFeed: pushFeed(s.eventFeed, entry) }
  }),
  // Guard against a no-op clear — clearActiveEvent is called on every officeLife
  // teardown/HMR (releaseAllGroupEvents) and after every event-cleanup timer, often
  // when activeEvent is already null. An unconditional set() still synchronously
  // wakes every activeEvent subscriber (PixelOffice, ControlPanel, ActivityFeed,
  // WhiteboardAnimation). Skip the write when the state would not change.
  clearActiveEvent: () => set((s) => (s.activeEvent === null ? {} : { activeEvent: null })),
  togglePause: () => set((s) => {
    const next = !s.isPaused
    try { if (typeof window !== 'undefined') localStorage.setItem('office-paused', String(next)) } catch {}
    return { isPaused: next }
  }),
  toggleRosterMode: () => set((s) => {
    const next = !s.rosterMode
    try { if (typeof window !== 'undefined') localStorage.setItem('office-view', next ? 'roster' : 'office') } catch {}
    return { rosterMode: next }
  }),
  // #45: flip the weather-animation preference and persist it. 'off' is stored explicitly so the
  // default (no key) reads as ON.
  toggleWeatherEffects: () => set((s) => {
    const next = !s.weatherEffects
    try { if (typeof window !== 'undefined') localStorage.setItem('office-weather', next ? 'on' : 'off') } catch {}
    return { weatherEffects: next }
  }),
  // AVO-111: flip the time-of-day lighting preference and persist it ('off' stored explicitly so a
  // default-absent key reads ON). OFF pins the office to the clear midday baseline (max legibility).
  toggleLighting: () => set((s) => {
    const next = !s.lightingEnabled
    try { if (typeof window !== 'undefined') localStorage.setItem('avo.lighting.enabled', next ? 'on' : 'off') } catch {}
    return { lightingEnabled: next }
  }),
  // AVO-122: flip the ambient-soundscape preference and persist it ('on'/'off'; absent reads OFF).
  // The flag flip runs inside the ControlPanel click handler, so ambientSound.js's store
  // subscription fires synchronously within the user gesture → its AudioContext is autoplay-allowed.
  toggleSoundscape: () => set((s) => {
    const next = !s.soundscapeEnabled
    try { if (typeof window !== 'undefined') localStorage.setItem('avo.sound.enabled', next ? 'on' : 'off') } catch {}
    return { soundscapeEnabled: next }
  }),
  // #39: flip the office-pet preference and persist it ('off' stored explicitly so default reads ON).
  toggleOfficePet: () => set((s) => {
    const next = !s.officePet
    try { if (typeof window !== 'undefined') localStorage.setItem('office-pet', next ? 'on' : 'off') } catch {}
    return { officePet: next }
  }),
  // #39 types: cycle cat → vacuum → dog → cat (cosmetic), persisted.
  cyclePetType: () => set((s) => {
    const next = nextPetType(s.petType)
    try { if (typeof window !== 'undefined') localStorage.setItem('office-pet-type', next) } catch {}
    return { petType: next }
  }),
  // #39 types: select a specific skin (settings popover radiogroup). Validated vs PET_TYPES; persisted.
  setPetType: (type) => set((s) => {
    if (!PET_TYPES.includes(type) || type === s.petType) return s
    try { if (typeof window !== 'undefined') localStorage.setItem('office-pet-type', type) } catch {}
    return { petType: type }
  }),
  // AVO-123: select office theme (settings popover radiogroup). Validated vs the theme registry; persisted.
  setTheme: (id) => set((s) => {
    if (!isValidTheme(id) || id === s.theme) return s
    try { if (typeof window !== 'undefined') localStorage.setItem('avo.theme', id) } catch {}
    return { theme: id }
  }),
  triggerWorkflow: () => set({ showWorkflow: true }),
  endWorkflow: () => set({ showWorkflow: false }),

  // ─── External status integration ───
  // AVO-199: all experience state is transient and outside the persistence whitelist.
  experienceFlags: { ...officeExperience },
  officeCalm: { mode: 'unknown', eligibleSince: null },
  observedActivity: null,
  setObservedActivity: (value) => set((s) => {
    const next = sanitizeObservedActivity(value)
    const prev = s.observedActivity
    return prev?.state === next?.state && prev?.expiresAt === next?.expiresAt
      ? {} : { observedActivity: next }
  }),
  // AVO-243: last health answer from the server ({ watching, hook, skipped }), or null. Transient.
  officeHealth: null,
  setOfficeHealth: (next) => set((s) => (
    JSON.stringify(s.officeHealth) === JSON.stringify(next) ? {} : { officeHealth: next }
  )),
  externalStatus: {},          // { [agentId]: { status, task, label, expiresAt, reasonCode, activeFile, activeFileAt } }
  // AVO-106: pair-overlay — { a, b, file } when two distinct agents are co-EDITING the byte-identical
  // file (derived by officeLife from externalStatus), else null. PURE OVERLAY: the renderer draws a
  // faint desk-to-desk link; it NEVER moves an agent or touches status/behavior (R1 — a tracked desk
  // is never modulated). Transient (not in the persist whitelist).
  pairLink: null,
  // AVO-117: per-(agentId)(reasonCode) rolling list of blocked-EPISODE timestamps. Transient
  // (savePersistedState whitelists fields and this is not one — like watchdogRestarts/externalStatus);
  // a live-window signal, reset on reload. Drives the recurring-failure sign + notification.
  recurringFailureLog: {},
  hasEverReceivedStatus: false, // true once ANY external status has been applied
  statusSource: 'organic',     // 'organic' | 'external' | 'fallback'
  integrationSource: null,     // e.g. claude-cli | codex-cli | codex-app | webhook
  activeWorkflow: null,        // workflow name for banner display
  tokens: null,                // AVO-108: { ctx, out, model } latest token usage, or null
  effort: null,                // AVO-102: model effort level (low|medium|high|xhigh|max), or null
  integrationHealth: {
    state: 'idle',             // idle | online | degraded | offline
    lastSuccessAt: null,
    lastErrorAt: null,
    consecutiveFailures: 0,
  },
  dailyDoneLedger: validatePersistedDailyDoneLedger(_persisted?.dailyDoneLedger) || createDailyDoneLedger(),
  dailyBlockedLedger: validatePersistedDailyBlockedLedger(_persisted?.dailyBlockedLedger) || createDailyBlockedLedger(),

  applyExternalStatus: (updates, meta = {}) =>
    set((s) => {
      const now = meta.now || Date.now()
      const ext = { ...s.externalStatus }
      const agents = { ...s.agents }
      let doorTraffic = s.doorTraffic
      // Authoritative static roster for the active mode — the SAME source initAgents
      // uses to seed s.agents. This is the only stable way to tell a dynamic worktree
      // agent apart from a static one: dynamic agents may carry session:null (postMessage/
      // hash callers), so the `.session` field cannot be used as the discriminator, and
      // s.agents itself is unreliable because it accumulates dynamic agents from prior calls.
      const staticRosterIds = new Set((characters[s.mode] || characters.agentcortex).map(c => c.id))
      const activities = []
      // Preserve the dailyDoneLedger object identity when this update neither rolls the
      // day nor records a fresh 'done'. ensureCurrentDailyDoneLedger ALWAYS allocates a
      // new object (it spreads counts/seenEventKeys), so the previous unconditional clone
      // gave the store a brand-new `dailyDoneLedger` — and a brand-new `.counts` — on
      // EVERY incoming SSE/poll message, even a pure 'working' tick that touches no
      // counts. That re-fired PixelOffice's `s.dailyDoneLedger?.counts` selector and
      // AgentInspector's `s.dailyDoneLedger` subscription for nothing. Clone-on-write:
      // on a same-day update keep s.dailyDoneLedger by reference until a count is
      // actually about to be incremented (the `if (shouldCount)` branch below clones it).
      const rolledLedger = ensureCurrentDailyDoneLedger(s.dailyDoneLedger, now)
      const rolledBlockedLedger = ensureCurrentDailyBlockedLedger(s.dailyBlockedLedger, now)
      // `dayChanged` triggers when EITHER ledger has rolled (the previously stored
      // dayKey differs from today's). Independent drift defense: if the blocked ledger
      // is somehow stuck on yesterday while done is fresh (or vice versa — only possible
      // via direct setState in tests or future code that touches one without the other),
      // we still roll both atomically and reset desk items. The OR keeps cross-midnight
      // applyExternalStatus correct even when one ledger was touched after midnight
      // before the other had a chance to be updated by updateTime's 60s tick.
      const dayChanged = (
        s.dailyDoneLedger.dayKey !== rolledLedger.dayKey ||
        !s.dailyBlockedLedger || s.dailyBlockedLedger.dayKey !== rolledBlockedLedger.dayKey
      )
      // `dailyDoneLedger` starts as the rolled ledger (a new object) on a day change, or
      // the existing reference on a same-day update. `ledgerMutated` tracks whether the
      // final returned value differs from s.dailyDoneLedger so an unchanged ledger keeps
      // its identity.
      let dailyDoneLedger = dayChanged ? rolledLedger : s.dailyDoneLedger
      let ledgerMutated = dayChanged
      // Parallel clone-on-write for the blocked transition counter. Same `dayChanged`
      // gate above guarantees atomic rollover.
      let dailyBlockedLedger = dayChanged ? rolledBlockedLedger : s.dailyBlockedLedger
      let blockedLedgerMutated = dayChanged
      // Approval requests that already have their activity row: agentId → { task }.
      let approvals = dropEndedApprovals(s.approvalRequests, updates, meta)
      if (dayChanged) {
        for (const id of Object.keys(agents)) {
          if (agents[id]) agents[id] = { ...agents[id], deskItemCount: { coffee: 0, sticky: 0, books: 0 } }
        }
      }
      // A slot is taken while any agent stands on it, is headed for it, or holds it while queued
      // for a door. Built on the first spawn only, then kept in step (no per-update rescan).
      let slotSpots = null
      const takenSpots = () => slotSpots ||= [
        ...Object.values(agents).flatMap(a => [a.position, a.journeyTarget || a.groupTarget || a.targetPosition]),
        ...queuedDestinations(doorTraffic, new Set()),
      ].filter(Boolean)
      let dynamicAgentCount = Object.keys(agents).filter(id => !staticRosterIds.has(id)).length

      // AVO-117: accumulate blocked-episode timestamps across this payload's updates.
      let rfLog = s.recurringFailureLog || {}
      // AVO-143: track whether ANY agent entry was actually reassigned this update.
      // A pure poll re-apply (same status/task on every agent) keeps every per-agent
      // object identity AND the top-level s.agents identity, so per-agent subscribers
      // and Object-level selectors stop re-firing every tick. dayChanged already
      // reassigned every entry above, so it seeds the flag.
      let agentsMutated = dayChanged
      for (const u of updates) {
        const previousStatus = ext[u.agentId]?.status || agents[u.agentId]?.status || 'idle'
        let createdThisUpdate = false
        if (!agents[u.agentId]) {
          // Dynamic worktree agent — clone base role's visual style, place in overflow spot
          const baseRole = u.agentId.includes('~') ? u.agentId.split('~').pop() : u.agentId
          // Visual-style donor: the matching static role, then 'dev', then ANY static
          // roster agent. The final fallback matters for non-agentcortex modes: the
          // 'lightweight' roster is planner/worker/checker, so a fallback-count or hash
          // message routed to a VALID_ROLES id ('dev', 'qa', …) finds neither s.agents
          // [baseRole] nor s.agents['dev'] — without an any-roster fallback the agent was
          // silently dropped and a '#count=N' hash did nothing in lightweight mode.
          const baseAgent = s.agents[baseRole] || s.agents['dev']
            || Object.values(s.agents).find(a => a && !a.session) || null
          if (!baseAgent) continue
          // Place the agent in the LOWEST free overflow slot.
          let overflowIdx = OVERFLOW_POSITIONS.findIndex(
            slot => !takenSpots().some(spot => visuallyOverlapping(slot, spot)))
          // All slots full — wrap deterministically by dynamic-agent count so overflow
          // beyond OVERFLOW_POSITIONS.length still spreads instead of pinning to slot 0.
          if (overflowIdx < 0) overflowIdx = dynamicAgentCount % OVERFLOW_POSITIONS.length
          const pos = { ...OVERFLOW_POSITIONS[overflowIdx] }
          takenSpots().push(pos)
          dynamicAgentCount++
          agents[u.agentId] = {
            ...baseAgent,
            id: u.agentId,
            session: u.session || null,
            position: { ...pos },
            targetPosition: { ...pos },
            isMoving: false,
            status: 'idle',
            returnHomeOnIdle: false,
            bubble: null,
            inGroupEvent: false,
            // Fresh, OWN deskItemCount — `...baseAgent` would otherwise (a) seed the
            // dynamic agent with the base role's accumulated growth (e.g. inherit dev's
            // 5 coffee cups at spawn) and (b) ALIAS the same object reference, so a
            // pre-first-growth mutation of one would silently affect the other. Each
            // worktree agent is a distinct worker and must start its desk empty.
            deskItemCount: { coffee: 0, sticky: 0, books: 0 },
            groupTarget: null,
          }
          createdThisUpdate = true
          agentsMutated = true
        }
        // AVO-184: buildExtEntry owns the externalStatus entry + sigChanged (byte-identical to the
        // prior inline build; full rationale in its module-scope doc). prevExt stays in scope below
        // for isNewBlockedEpisode.
        const prevExt = ext[u.agentId]
        const { entry: extEntry, sigChanged } = buildExtEntry(prevExt, u, now, meta.source === 'idle-gap-infer')
        ext[u.agentId] = extEntry
        // Before the unchanged-status skip below: a rewrite of a showing done/block has a new key.
        if (previousStatus === u.status && (u.status === 'done' || u.status === 'blocked')) {
          const ledger = u.status === 'done' ? dailyDoneLedger : dailyBlockedLedger
          recordAlias(u.status, {
            eventKey: buildDoneEventKey(u, meta), agentId: u.agentId, dayKey: ledger.dayKey, at: now,
          })
        }
        // AVO-117: record a blocked EPISODE only on a real edge (pure isNewBlockedEpisode owns the
        // rule: transition INTO blocked from a non-blocked-family state, or a reason-change while
        // blocked, with a SPECIFIC reason). A poll re-read OR an idle-gap blocked↔awaiting-approval
        // flap of the SAME stuck state does NOT increment — no false recurrence (EPISODE-EDGE).
        if (isNewBlockedEpisode(prevExt, { status: u.status, reasonCode: u.reasonCode })) {
          rfLog = recordEpisode(rfLog, { agentId: u.agentId, reasonCode: u.reasonCode, now })
        }
        // Immediately set behavior + expression to match work status. Behavior/
        // expression/bubble are all folded into a SINGLE object spread below —
        // the previous code re-spread agents[u.agentId] up to three times per
        // update (status, then bubble, then deskItemCount), allocating three
        // objects where one suffices.
        // Don't overwrite behavior/expression during group events (officeLife controls those)
        const prevAgent = agents[u.agentId]
        const inGroup = prevAgent.inGroupEvent
        // rem-honest-office-events finding #3: a REAL tracked status (anything other than
        // idle/done — working/blocked/awaiting-approval/thinking) arriving for an agent
        // currently locked in an officeLife group event means the agent has genuinely
        // started/resumed real work. The group event's pose must not keep hiding that — release
        // the lock so the real status drives behavior/expression, same as a never-grouped agent.
        // An idle/done update (the agent is still genuinely available) leaves the group lock
        // untouched — officeLife still owns behavior/expression for that case (unchanged
        // contract, see tests/avo184-equivalence.test.js J2b).
        const releasedFromGroup = inGroup && u.status !== 'idle' && u.status !== 'done'
        const effectiveInGroup = inGroup && !releasedFromGroup
        // AVO-184: resolveAgentVisual owns behavior/expression resolution (decideBehavior +
        // STATUS_BEHAVIOR_MAP expression + the inGroup guard); byte-identical, see its module doc.
        // AVO-143: on a pure poll re-apply these resolve to the agent's CURRENT values, so the no-op
        // guard below can skip the re-allocation entirely and keep the agent's identity (no re-render).
        const { nextBehavior, nextExpression } = resolveAgentVisual(u, s.activeWorkflow, prevAgent, effectiveInGroup)
        if (
          !createdThisUpdate && !dayChanged && !sigChanged && !prevAgent.removeAfterDoorAbort &&
          !releasedFromGroup &&
          u.status === prevAgent.status &&
          nextBehavior === prevAgent.behavior &&
          nextExpression === prevAgent.expression
        ) {
          continue
        }
        agentsMutated = true
        const nextAgent = {
          ...prevAgent,
          status: u.status,
          behavior: nextBehavior,
          expression: nextExpression,
          ...(releasedFromGroup ? { inGroupEvent: false, groupTarget: null } : {}),
          ...(prevAgent.removeAfterDoorAbort ? { removeAfterDoorAbort: false, doorAbortJourneyId: null } : {}),
        }
        // Bubble fires only on a REAL status/task change (sigChanged) — NOT on every poll re-apply.
        // A status file re-written each tick (changed timestamp/seq/expiry but SAME status+task) passes
        // transport dedup and re-runs this; without the guard, every active agent re-popped a fresh
        // bubble at once → the reported "every character suddenly speaks for no reason / refresh feel".
        // Same principle as `changedAt` above (cf. the earlier 0s-everywhere fix). An unchanged re-apply
        // now keeps the prior bubble, which clears on its own doSchedule timer.
        // rem-honest-office-events finding #2: an idle-gap-inferred status change is a heuristic
        // re-interpretation of silence, not a fresh real signal — it must not pop a new speech
        // bubble (the status ring + behavior pose already carry the visualization).
        const isInferredUpdate = meta.source === 'idle-gap-infer'
        if (sigChanged && !effectiveInGroup && !isInferredUpdate) {
          // Silence clears the previous line: it described the state that just ended.
          Object.assign(nextAgent, paintBubble(_statusUpdateBubble(u, ext) || null))
        }
        agents[u.agentId] = nextAgent
        // Log activity inline (single loop instead of two). Tag origin so the feed can trust it:
        // idle-gap-inferred statuses are heuristic (not real hook events) → 'inferred'.
        // sigChanged guard: only log on a REAL status/task change, not on every poll re-apply — else a
        // persisting `blocked`/`done` (re-written each tick with a new timestamp) floods the feed with
        // duplicate entries (the activity→eventFeed path prepends without dedup). Same class as the bubble fix.
        if (sigChanged && (u.status === 'done' || u.status === 'blocked' || (u.status === 'working' && u.label))) {
          activities.push(mkActivity({
            type: 'status', agentId: u.agentId, status: u.status, message: u.label || u.status,
            origin: meta.source === 'idle-gap-infer' ? 'inferred' : 'hook',
          }))
        }
        if (meta.source !== 'idle-gap-infer') {
          const noted = noteApproval(approvals, u, meta.sessionSlug)
          approvals = noted.approvals
          if (noted.isNewRequest) {
            // The message is the tool name only; the wording is chosen at render (language switch).
            activities.push(mkActivity({
              type: 'status', agentId: u.agentId, status: u.status, message: u.task || '', origin: 'hook',
            }))
          }
        }
        if (u.status === 'done') {
          const eventKey = buildDoneEventKey(u, meta)
          const isFreshDoneTransition = previousStatus !== 'done'
          const isUnseenEvent = eventKey ? !dailyDoneLedger.seenEventKeys.includes(eventKey) : true
          const shouldCount = isFreshDoneTransition && isUnseenEvent

          if (shouldCount) {
            // Clone-on-write: the FIRST counted 'done' in this update upgrades
            // `dailyDoneLedger` from the shared s.dailyDoneLedger reference to a fresh
            // object (with fresh `counts`) so the in-place increments below never mutate
            // store state. Subsequent counted dones in the same update reuse the clone.
            if (!ledgerMutated) {
              dailyDoneLedger = {
                dayKey: dailyDoneLedger.dayKey,
                counts: { ...dailyDoneLedger.counts },
                seenEventKeys: [...dailyDoneLedger.seenEventKeys],
              }
              ledgerMutated = true
            }
            dailyDoneLedger.counts[u.agentId] = (dailyDoneLedger.counts[u.agentId] || 0) + 1
            recordIncrement('done', {
              eventKey, agentId: u.agentId, dayKey: dailyDoneLedger.dayKey, at: now, firstSight: !prevExt,
            })
            if (eventKey) {
              dailyDoneLedger.seenEventKeys = [...dailyDoneLedger.seenEventKeys, eventKey].slice(-500)
            }
            // Growth system: accumulate desk items on fresh, deduplicated done events.
            // `nextAgent` is the fresh per-update clone created above and is owned by
            // this iteration — mutate its deskItemCount in place instead of re-spreading
            // the whole agent a fourth time.
            const baseRole = u.agentId.includes('~') ? u.agentId.split('~').pop() : u.agentId
            const growthItem = ROLE_GROWTH_ITEMS[baseRole] || 'coffee'
            const count = { ...nextAgent.deskItemCount }
            count[growthItem] = (count[growthItem] || 0) + 1
            nextAgent.deskItemCount = count
          }
        } else if (u.status === 'blocked') {
          // Transition counter: only the first 'blocked' tick in a contiguous run counts.
          // Two consecutive blocked updates from polling/SSE for the same stuck tool call
          // should not double-count. No eventKey dedup — blocked has no PostToolUse-style
          // anchor to key on, and a same-call working↔blocked flap is rare enough that the
          // simpler transition rule is acceptable.
          if (previousStatus !== 'blocked') {
            if (!blockedLedgerMutated) {
              dailyBlockedLedger = {
                dayKey: dailyBlockedLedger.dayKey,
                counts: { ...dailyBlockedLedger.counts },
              }
              blockedLedgerMutated = true
            }
            dailyBlockedLedger.counts[u.agentId] = (dailyBlockedLedger.counts[u.agentId] || 0) + 1
            recordIncrement('blocked', {
              eventKey: buildDoneEventKey(u, meta), agentId: u.agentId,
              dayKey: dailyBlockedLedger.dayKey, at: now, firstSight: !prevExt,
            })
          }
        }
      }
      // Multi-session reconciliation: scanAndMerge emits the COMPLETE set of active
      // worktree agents on every tick. When a worktree session ends, its composite
      // 'slug~role' agent simply stops appearing in the payload — nothing else signals
      // its departure. Without reconciliation, that dynamic agent lingers as a phantom
      // worker for up to its 5-min expiresAt window. So on a multi-session update, drop
      // any dynamic (session-carrying) agent that this payload no longer includes.
      // Scoped to source==='multi-session' only: single-session and external channels
      // legitimately deliver one agent at a time and must NOT evict the others.
      let evictedSelected = false
      if (meta.source === 'multi-session') {
        const present = new Set(updates.map(u => u.agentId))
        const evicted = []
        for (const id of Object.keys(agents)) {
          const a = agents[id]
          // A dynamic agent is identified solely by a non-null `session` slug — only
          // applyExternalStatus's dynamic-creation branch ever sets that field; static
          // roster agents (initAgents) never have it. The agent may have been created in
          // a PRIOR applyExternalStatus call (so it now lives in s.agents too) — that is
          // exactly the case we must reconcile, so do not gate on s.agents membership.
          if (a && a.session && !present.has(id)) {
            delete ext[id]
            agentsMutated = true
            const queuedRelease = releaseQueuedDoorRequests(doorTraffic, id)
            doorTraffic = queuedRelease.doorTraffic
            const active = grantedDoorJourneyForAgent(doorTraffic, id)
            if (active) {
              agents[id] = {
                ...a,
                doorAbortJourneyId: active.journeyId,
                doorCancelJourneyIds: [...new Set([...(a.doorCancelJourneyIds || []), ...queuedRelease.canceledJourneyIds])],
                removeAfterDoorAbort: true,
              }
            } else {
              delete agents[id]
              evicted.push(id)
              // If the inspector had this now-deleted dynamic agent selected, the id would
              // dangle forever: AgentInspector renders nothing (its `agent` lookup is null)
              // but selectedAgent stays set, so a future click on the SAME id toggles the
              // panel off instead of open. Drop the selection when its target is evicted.
              if (s.selectedAgent === id) evictedSelected = true
            }
          }
        }
        // AVO-180: prune transient per-agent MODULE state for evicted dynamic agents so these Maps
        // don't grow unbounded across many short-lived worktree sessions (mirrors idleGapInfer's
        // eviction prune). rfLog is cloned before deleting so we never mutate an already-published
        // recurringFailureLog object held by a prior subscriber.
        if (evicted.length > 0) {
          let rfCloned = false
          for (const id of evicted) {
            pruneRecentPicks(id)
            _storeRecentPicks.delete(id)
            doorTraffic = releaseAllAgentDoorClaims(doorTraffic, id)
            if (rfLog[id]) {
              if (!rfCloned) { rfLog = { ...rfLog }; rfCloned = true }
              delete rfLog[id]
            }
          }
        }
      }
      const log = activities.length > 0
        ? [...activities, ...s.activityLog].slice(0, 50)
        : s.activityLog
      // Feed buffer: status activities are all hook/inferred origin (feed-worthy) → keep them in the
      // separate eventFeed where organic theater can't evict them.
      const feedLog = activities.length > 0
        ? [...activities.filter((a) => FEED_ORIGINS.has(a.origin)), ...s.eventFeed].slice(0, 30)
        : s.eventFeed
      // AVO-184: assembleIntegrationPatch owns the integration-channel field writes (statusSource /
      // integrationSource / activeWorkflow), coalesced into THIS single set() so one incoming message
      // wakes subscribers once (zustand fires listeners synchronously per set(), independent of React
      // 18 batching). Byte-identical; full rationale (omit-when-unchanged, clearSourceIfEmpty
      // precedence) lives in its module-scope doc.
      const integrationPatch = assembleIntegrationPatch(s, meta, ext)
      return {
        // AVO-143: when nothing reassigned an agent entry, hand back the ORIGINAL
        // s.agents reference so Object-level subscribers don't re-fire on a pure
        // poll re-apply (the `{ ...s.agents }` working copy is discarded).
        externalStatus: ext, agents: agentsMutated ? agents : s.agents,
        doorTraffic,
        activityLog: log, eventFeed: feedLog, dailyDoneLedger, dailyBlockedLedger,
        recurringFailureLog: rfLog,
        approvalRequests: approvals,
        hasEverReceivedStatus: meta.skipHintDismiss ? s.hasEverReceivedStatus : true,
        ...(evictedSelected ? { selectedAgent: null } : {}),
        ...integrationPatch,
      }
    }),

  clearExternalStatus: (agentId) =>
    set((s) => {
      // Reset a static agent to the SAME baseline initAgents seeds: status/behavior 'idle',
      // expression 'normal', no bubble. applyExternalStatus drives behavior+expression from
      // status (typing/scratch-head/thumbs-up + focused/confused/happy); clearing only
      // status/expression left behavior frozen at the work value, producing an inconsistent
      // pair (e.g. behavior:'scratch-head' + expression:'normal') until the next organic
      // tick. It also mirrors applyExternalStatus's inGroup guard: officeLife owns
      // behavior/expression/bubble during a group event, so an external status that
      // expires mid-event must NOT wipe the in-progress meeting animation.
      const resetStaticAgent = (a, doorAbortJourneyId = null, canceledJourneyIds = []) => {
        const doorCancelJourneyIds = [...new Set([...(a.doorCancelJourneyIds || []), ...canceledJourneyIds])]
        if (a.inGroupEvent) {
          const shouldResumeGroup = a.groupTarget && (doorAbortJourneyId || canceledJourneyIds.length > 0)
          return {
            ...a,
            status: 'idle',
            returnHomeOnIdle: true,
            doorAbortJourneyId,
            doorCancelJourneyIds,
            groupTarget: shouldResumeGroup ? { ...a.groupTarget } : a.groupTarget,
          }
        }
        return { ...a, status: 'idle', behavior: 'idle', expression: 'normal', bubble: null, returnHomeOnIdle: true, doorAbortJourneyId, doorCancelJourneyIds }
      }
      // Authoritative dynamic/static discriminator — the SAME one applyExternalStatus uses.
      // A `.session` check alone is wrong: a fallback-count or hash message routes to a
      // VALID_ROLES id ('dev', 'qa', …) with session:null, but in a non-agentcortex mode
      // (e.g. 'lightweight' = planner/worker/checker) such an id is NOT in the roster, so
      // applyExternalStatus spawns it as a DYNAMIC overflow agent. If clearExternalStatus
      // keyed only on `.session` it would treat that agent as static and merely idle it —
      // leaving a phantom overflow character lingering forever. Anything outside the static
      // roster is dynamic and must be DELETED on clear, regardless of `.session`.
      const staticRosterIds = new Set((characters[s.mode] || characters.agentcortex).map(c => c.id))
      const isDynamic = (id, a) => Boolean(a && a.session) || !staticRosterIds.has(id)
      // AVO-193 hygiene fix: applyExternalStatus's multi-session eviction path and
      // abortAgentMovement's removeAfterDoorAbort branch both prune _storeRecentPicks
      // (bubble anti-repeat ring) and recurringFailureLog for every agent id they delete.
      // clearExternalStatus's two eviction sites below did not — that leaked a stale
      // recurringFailureLog row and bubble-cooldown entry per expired dynamic agent.
      // Same cleanup, applied at delete-time here too.
      let recurringFailureLog = s.recurringFailureLog || {}
      const pruneEvictedId = (id) => {
        pruneRecentPicks(id)
        _storeRecentPicks.delete(id)
        if (recurringFailureLog[id]) {
          const next = { ...recurringFailureLog }
          delete next[id]
          recurringFailureLog = next
        }
      }
      // Drop a dangling inspector selection when its target dynamic agent is deleted —
      // a deleted id left in selectedAgent makes a future same-id click toggle the
      // panel off instead of open (see applyExternalStatus reconciliation for the
      // matching guard).
      if (agentId) {
        const ext = { ...s.externalStatus }
        delete ext[agentId]
        const agents = { ...s.agents }
        let doorTraffic = s.doorTraffic
        let evictedSelected = false
        if (agents[agentId]) {
          // Dynamic agents disappear when they expire; static roster agents go idle.
          if (isDynamic(agentId, agents[agentId])) {
            const queuedRelease = releaseQueuedDoorRequests(doorTraffic, agentId)
            doorTraffic = queuedRelease.doorTraffic
            const active = grantedDoorJourneyForAgent(doorTraffic, agentId)
            if (active) {
              agents[agentId] = {
                ...agents[agentId],
                doorAbortJourneyId: active.journeyId,
                doorCancelJourneyIds: [...new Set([...(agents[agentId].doorCancelJourneyIds || []), ...queuedRelease.canceledJourneyIds])],
                removeAfterDoorAbort: true,
              }
            } else {
              delete agents[agentId]
              doorTraffic = releaseAllAgentDoorClaims(doorTraffic, agentId)
              if (s.selectedAgent === agentId) evictedSelected = true
              pruneEvictedId(agentId)
            }
          } else {
            const queuedRelease = releaseQueuedDoorRequests(doorTraffic, agentId)
            doorTraffic = queuedRelease.doorTraffic
            const active = grantedDoorJourneyForAgent(doorTraffic, agentId)
            agents[agentId] = resetStaticAgent(agents[agentId], active?.journeyId || null, queuedRelease.canceledJourneyIds)
          }
        }
        const selectionPatch = evictedSelected ? { selectedAgent: null } : {}
        if (Object.keys(ext).length === 0) {
          // Office went quiet → reset L2 scalars (updateStoreMood is NOT called on clear, so the
          // anchor would otherwise stay pinned in an idle office).
          return { externalStatus: ext, observedActivity: null, agents, doorTraffic, recurringFailureLog, statusSource: 'organic', integrationSource: null, activeWorkflow: null, teamPulse: 0, focusAnchor: null, reluctant: {}, ...selectionPatch }
        }
        return { externalStatus: ext, observedActivity: null, agents, doorTraffic, recurringFailureLog, ...selectionPatch }
      }
      // Clear all
      const agents = { ...s.agents }
      let doorTraffic = s.doorTraffic
      let evictedSelected = false
      for (const id of Object.keys(s.externalStatus)) {
        if (agents[id]) {
          if (isDynamic(id, agents[id])) {
            const queuedRelease = releaseQueuedDoorRequests(doorTraffic, id)
            doorTraffic = queuedRelease.doorTraffic
            const active = grantedDoorJourneyForAgent(doorTraffic, id)
            if (active) {
              agents[id] = {
                ...agents[id],
                doorAbortJourneyId: active.journeyId,
                doorCancelJourneyIds: [...new Set([...(agents[id].doorCancelJourneyIds || []), ...queuedRelease.canceledJourneyIds])],
                removeAfterDoorAbort: true,
              }
            } else {
              delete agents[id]
              doorTraffic = releaseAllAgentDoorClaims(doorTraffic, id)
              if (s.selectedAgent === id) evictedSelected = true
              pruneEvictedId(id)
            }
          } else {
            const queuedRelease = releaseQueuedDoorRequests(doorTraffic, id)
            doorTraffic = queuedRelease.doorTraffic
            const active = grantedDoorJourneyForAgent(doorTraffic, id)
            agents[id] = resetStaticAgent(agents[id], active?.journeyId || null, queuedRelease.canceledJourneyIds)
          }
        }
      }
      return {
        externalStatus: {}, observedActivity: null, agents, doorTraffic, recurringFailureLog, statusSource: 'organic', integrationSource: null, activeWorkflow: null,
        teamPulse: 0, focusAnchor: null, reluctant: {},
        ...(evictedSelected ? { selectedAgent: null } : {}),
      }
    }),

  // ─── Mood system ───
  mood: 'normal',  // normal | rushing | frustrated | stuck | smooth | intense | idle (transient, not persisted)
  setMood: (mood) => set({ mood }),

  // ─── L2 derived team-affect (spec living-office-events.md; transient, NOT persisted) ───
  // Set only by moodEngine.updateStoreMood. UNTRACKED agents use these to honestly reflect the
  // 1-2 lit desks' real activity; a TRACKED agent is never modulated by them (enforced at the
  // doSchedule call site, R1). Reset to 0/null when the external-status set empties (below).
  teamPulse: 0,        // 0..1 real-signal density — the room "leans in" proportionally
  focusAnchor: null,   // agentId of the hottest live desk — idle agents orient toward it
  setTeamSignals: ({ teamPulse, focusAnchor }) => set((s) =>
    (s.teamPulse === teamPulse && s.focusAnchor === focusAnchor) ? {} : { teamPulse, focusAnchor }
  ),
  // The ONLY path that sets `facing` without a walk (today facing is a walk side-effect only).
  // Guarded: never fight movement/group events, and no-op when unchanged (idle-only orientation).
  setAgentFacing: (id, dir) => set((s) => {
    const a = s.agents[id]
    if (!a || a.isMoving || a.inGroupEvent || a.facing === dir) return {}
    return { agents: { ...s.agents, [id]: { ...a, facing: dir } } }
  }),

  // ─── L3 reluctant participant (spec living-office-events.md Phase 3; transient, NOT persisted) ───
  // When a set-piece fires, a TRACKED (working/blocked) agent that is NOT in the scene becomes a
  // brief "reluctant participant": a sub-dominant glance/⏳ tell shows the team's life happening
  // AROUND it while it stays heads-down. This is a PURE OVERLAY keyed by a per-agent expiry
  // timestamp — it NEVER touches status/behavior/bubble/position, so it cannot freeze or falsify a
  // real desk (R1). Map: { [agentId]: untilTs }.
  reluctant: {},
  setReluctant: (ids, until) => set((s) => {
    const next = { ...s.reluctant }
    let changed = false
    for (const id of ids) {
      const a = s.agents[id]
      const es = s.externalStatus[id]
      // Only a genuinely-working/blocked, non-group agent can be "reluctant" (it has real work to be
      // torn from). Never an idle/done/untracked agent (nothing to be reluctant about).
      if (a && !a.inGroupEvent && es && (es.status === 'working' || es.status === 'blocked')) {
        next[id] = until
        changed = true
      }
    }
    return changed ? { reluctant: next } : {}
  }),
  clearReluctant: () => set((s) => (Object.keys(s.reluctant).length ? { reluctant: {} } : {})),

  // Same-value guards on the integration-channel setters. setActiveWorkflow is
  // still called standalone from applyMessage's workflow-only branch (a workflow-
  // only hash); a repeated identical workflow string would otherwise wake every
  // activeWorkflow subscriber (PixelOffice banner, AgentInspector) for no change.
  // setStatusSource/setIntegrationSource are folded into applyExternalStatus for
  // the hot SSE/poll path but remain exported for direct callers — guard them too.
  setStatusSource: (source) => set((s) => (s.statusSource === source ? {} : { statusSource: source })),
  setIntegrationSource: (source) =>
    set((s) => {
      const next = source || null
      return s.integrationSource === next ? {} : { integrationSource: next }
    }),
  setActiveWorkflow: (name) =>
    set((s) => {
      const next = name ?? null
      return s.activeWorkflow === next ? {} : { activeWorkflow: next }
    }),
  // AVO-108: presence-update — callers only pass a non-null token object, so a turn with no
  // fresh read (Stop, external channels) leaves the last value intact. No-op on equal values
  // to avoid waking subscribers when ctx/out/model are unchanged.
  setTokens: (t) =>
    set((s) => {
      if (!t) return {}
      const cur = s.tokens
      if (cur && cur.ctx === t.ctx && cur.out === t.out && cur.model === t.model) return {}
      return { tokens: t }
    }),
  // AVO-102: presence-update effort level (no-op on unchanged value to avoid waking subscribers).
  setEffort: (level) =>
    set((s) => (!level || s.effort === level ? {} : { effort: level })),
  markIntegrationProbe: ({ ok }) =>
    set((s) => {
      const h = s.integrationHealth
      // Cap at 3 so once 'offline' is reached, further failures are no-ops (no re-render).
      const failures = ok ? 0 : Math.min(h.consecutiveFailures + 1, 3)
      const nextState = ok ? 'online' : (failures >= 3 ? 'offline' : 'degraded')
      // Skip update when nothing material changed — avoids re-rendering ControlPanel on
      // failed probes once already offline; successful checks renew freshness even on304.
      const now = Date.now()
      if (nextState === h.state && failures === h.consecutiveFailures
        && (!ok || h.lastSuccessAt === now)) return {}
      return {
        integrationHealth: {
          state: nextState,
          lastSuccessAt: ok ? now : h.lastSuccessAt,
          lastErrorAt: ok ? h.lastErrorAt : now,
          consecutiveFailures: failures,
        },
      }
    }),

  // Handoff animation state
  handoffs: [],
  // `opts.subtle: true` — request the calmer visual variant used by AVO-105
  // workflow handoffs (no sparkle trail, reduced rotation, no scale pulse).
  // Organic handoffs (officeLife's pass-document behavior) leave it undefined
  // and keep the original flashier animation.
  addHandoff: (from, to, opts = {}) =>
    set((s) => {
      const entry = {
        id: ++_handoffId,
        from,
        to,
        startTime: Date.now(),
        subtle: !!opts.subtle,
      }
      const next = [...s.handoffs, entry]
      // Also record the handoff in the activity feed — it's the cross-agent "A→B" moment the
      // feed otherwise can't show (handoffs were never logged before). Workflow handoffs
      // (opts.subtle, real phase transitions) are feed-worthy → 'event'; organic pass-document
      // theater stays 'organic' so it doesn't flood the feed.
      const act = mkActivity({
        type: 'handoff', agentId: from, from, to, message: `${from}→${to}`,
        origin: opts.subtle ? 'event' : 'organic',
      })
      return {
        handoffs: next.length > 20 ? next.slice(-20) : next,
        activityLog: [act, ...s.activityLog].slice(0, 50),
        eventFeed: pushFeed(s.eventFeed, act),
      }
    }),
  removeHandoff: (id) =>
    set((s) => ({
      handoffs: s.handoffs.filter(h => h.id !== id),
    })),

  // ─── Activity Log (for Activity Feed) ───
  approvalRequests: {},  // transient, see noteApproval
  activityLog: [],  // [{ id, timestamp, type, agentId, message, origin }] — ALL events (incl. organic)
  // Separate bounded buffer of FEED-WORTHY events only (hook/event/inferred). The roster feed reads
  // THIS, so the organic theater flooding activityLog can never evict a real event before it shows.
  eventFeed: [],

  // ─── Selected agent for inspect popover ───
  selectedAgent: null,
  setSelectedAgent: (id) => set((s) => ({ selectedAgent: s.selectedAgent === id ? null : id })),
  clearSelectedAgent: () => set({ selectedAgent: null }),
}))

// ─── Register custom name resolver for i18n ───
setNameResolver((charId) => _customProfiles[charId]?.name || null)

// ─── Auto-persist on state changes (throttled) ───
let _persistTimer = null
const _unsubscribePersist = useOfficeStore.subscribe(() => {
  if (_persistTimer) return
  _persistTimer = setTimeout(() => {
    _persistTimer = null
    savePersistedState(useOfficeStore.getState())
  }, 2000)
})

// HMR: drop the pending persist timer AND the subscription on hot-replacement so an
// orphaned timer doesn't fire against a stale closure and a duplicate subscription
// doesn't accumulate (each HMR cycle would otherwise add another live subscriber).
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    if (_persistTimer) { clearTimeout(_persistTimer); _persistTimer = null }
    _unsubscribePersist()
    if (_pageHideHandler && typeof window !== 'undefined') {
      window.removeEventListener('pagehide', _pageHideHandler)
      _pageHideHandler = null
    }
    if (_storageHandler && typeof window !== 'undefined') {
      window.removeEventListener('storage', _storageHandler)
      _storageHandler = null
    }
  })
}

// ─── Cross-tab pause sync ───
// Keep a module-scope reference so the HMR dispose path can remove it.
// Without this, each HMR cycle re-registers a NEW listener while the old
// one remains live — duplicate listeners accumulate and fire redundantly.
let _storageHandler = null
// Save at once and say these counts belong to a page that is going away (see dailyLedgerSync).
let _pageHideHandler = null
if (typeof window !== 'undefined') {
  _storageHandler = (e) => {
    if (e.key === PERSIST_KEY && e.newValue) syncLedgersWithDisk()
    if (e.key === 'office-paused') {
      const paused = e.newValue === 'true'
      if (useOfficeStore.getState().isPaused !== paused) {
        useOfficeStore.setState({ isPaused: paused })
      }
    }
  }
  window.addEventListener('storage', _storageHandler)
  _pageHideHandler = () => savePersistedState(useOfficeStore.getState(), true)
  window.addEventListener('pagehide', _pageHideHandler)
}

/**
 * Status Integration — connects external platforms to the office visualization
 *
 * Supported channels:
 * 1. URL params — ?command=/implement&phase=implementing&active=dev (initial state)
 * 2. postMessage — from parent frame (artifact/embedded mode)
 * 3. BroadcastChannel — cross-tab same-origin (CLI opens browser)
 * 4. window.__office_status__ polling — CLI/Antigravity global injection
 *
 * Protocol: { type: 'office-status', agents: [...], activeCount, workflow, source }
 * Legacy:   { type: 'office-vibe', agent, command, phase } (auto-converted)
 */

import { routeExternalAgents, distributeFallbackCount, routeTaskToAgent } from './agentRouter.js'
import { pushEventBatch, setMoodOverride, resetMood } from '../systems/moodEngine.js'
import { VALID_ROLES, VALID_STATUSES, VALID_MOODS, EFFORT_LEVELS, STATUS_POLL_INTERVAL } from '../systems/constants.js'
import { sanitizeCarryFields } from '../utils/statusFields.js'
import { sanitizeActiveFileKey, sanitizeObservedActivity } from '../utils/statusContract.mjs'

// Only this module's actual same-origin API callbacks can mint this capability.
// It is deliberately not represented by a payload field or source string.
const API_TRANSPORT = Symbol('api-transport')
const TRANSPORT_META = Symbol('api-transport-meta')
let transportGeneration = 0

function nextTransportGeneration() { return ++transportGeneration }

function apiTransportContext(generation) {
  return { [API_TRANSPORT]: true, generation }
}

function attachTransportMeta(msg, context, observedActivity) {
  if (!msg || !context?.[API_TRANSPORT]) return msg
  Object.defineProperty(msg, TRANSPORT_META, {
    value: { generation: context.generation, observedActivity },
    configurable: true,
  })
  if (observedActivity) msg.observedActivity = observedActivity
  return msg
}

// ─── Message normalization ─────────────────────────────────────────────

function phaseToStatus(phase) {
  if (!phase) return 'working'
  if (/done|complete|finish/i.test(phase)) return 'done'
  if (/block|stuck|error|fail/i.test(phase)) return 'blocked'
  return 'working'
}

// Stamp `source` + `_seq` defaults onto a message object. Both call sites
// (normalizeStatusMessage's office-status and office-vibe branches) pass an
// object they JUST allocated and exclusively own — the office-status branch
// builds `validated` via a spread, the office-vibe branch passes an inline
// literal. Re-spreading here (`{ ...raw, ... }`) allocated a SECOND full object
// per incoming SSE/poll message on top of the one the caller already built.
// Mutate the caller-owned object in place instead: same result, one allocation.
function withStatusEnvelope(raw, fallbackSource = 'external') {
  if (raw.source == null) raw.source = fallbackSource
  if (raw._seq == null) raw._seq = String(Date.now())
  return raw
}

const CAP = 200  // max string length for untrusted fields from in-browser channels
const SLUG_CAP = 64  // max length for a session slug prefix in a composite role id
const AGENT_CAP = 50  // max office-status agents accepted from untrusted channels

function capStr(v) { return typeof v === 'string' ? v.slice(0, CAP) : null }

// A role id is either a bare VALID_ROLE ('dev') or a multi-session composite
// 'slug~role' produced by scanAndMerge (e.g. 'feat-x~dev'). The base role — the
// segment after the LAST '~' — must be a VALID_ROLE. The slug may itself contain
// '~', so split on the last separator only. Returns the canonicalized role id
// (slug capped) or null when the base role is invalid.
function sanitizeRoleId(role) {
  if (typeof role !== 'string' || role.length === 0) return null
  const sep = role.lastIndexOf('~')
  if (sep === -1) {
    return VALID_ROLES.includes(role) ? role : null
  }
  const slug = role.slice(0, sep)
  const base = role.slice(sep + 1)
  if (!slug || !VALID_ROLES.includes(base)) return null
  return `${slug.slice(0, SLUG_CAP)}~${base}`
}

function sanitizeAgent(a, fromApi = false) {
  if (!a || typeof a !== 'object') return null
  const role = sanitizeRoleId(a.role)
  if (!role || !VALID_STATUSES.includes(a.status)) return null
  // Preserve session — multi-session merged agents carry their worktree slug here
  // and applyExternalStatus / routeExternalAgents both depend on it. Cap it: the
  // slug originates from a filename and is not fully trusted.
  const session = typeof a.session === 'string' ? a.session.slice(0, SLUG_CAP) : null
  // AVO-146: iterate AGENT_CARRY_FIELDS via sanitizeCarryFields — semantics identical to the
  // prior inline logic (capStr for task/label/hint/activeFile; enum-validate for reasonCode).
  const carry = sanitizeCarryFields(a)
  // Only the same-origin API can vouch for a file key; other channels compare full paths.
  const activeFileKey = fromApi ? sanitizeActiveFileKey(a.activeFileKey) : null
  return { role, status: a.status, session, ...carry, ...(activeFileKey ? { activeFileKey } : {}) }
}

// AVO-108: validate a token-usage object from any channel. Returns {ctx,out,model} with
// non-negative integer counts and a capped model string, or undefined for anything malformed.
export function sanitizeTokens(t) {
  if (!t || typeof t !== 'object') return undefined
  const ctx = Number(t.ctx), out = Number(t.out)
  if (!Number.isFinite(ctx) || !Number.isFinite(out)) return undefined
  return {
    ctx: Math.max(0, Math.floor(ctx)),
    out: Math.max(0, Math.floor(out)),
    model: typeof t.model === 'string' ? t.model.slice(0, 40) : null,
  }
}

// Subagent helper-huddle: validate a helpers array from untrusted channels.
// Each entry must have string id + string parentRole (must be one of the 8 VALID_ROLES) +
// optional string label. Caps at 64 entries. Returns the validated array (may be empty),
// or undefined when the field is absent (not an array at all).
// parentId (which session's lead) is kept only for `trusted` API/SSE payloads, where the server
// derived it; a browser message cannot claim one.
export function sanitizeHelpers(raw, trusted = false) {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) return undefined
  return raw
    .filter(h => h && typeof h === 'object'
      && typeof h.id === 'string' && h.id.length > 0
      && typeof h.parentRole === 'string' && VALID_ROLES.includes(h.parentRole))
    .slice(0, 64)
    .map(h => {
      const parentId = trusted ? sanitizeRoleId(h.parentId) : null
      return {
        id: h.id.slice(0, CAP),
        parentRole: h.parentRole,
        ...(parentId?.endsWith(`~${h.parentRole}`) ? { parentId } : {}),
        label: typeof h.label === 'string' ? h.label.slice(0, CAP) : undefined,
      }
    })
}

/**
 * Normalize any incoming message to the unified office-status format
 */
export function normalizeStatusMessage(raw, transportContext = null) {
  if (!raw || typeof raw !== 'object') return null

  // New protocol — validate envelope so untrusted in-browser channels (postMessage,
  // BroadcastChannel, window.__office_status__) cannot inject unbounded strings into the store.
  if (raw.type === 'office-status') {
    const agents = []
    const seenRoles = new Set()
    if (Array.isArray(raw.agents)) {
      for (const rawAgent of raw.agents.slice(0, AGENT_CAP)) {
        const agent = sanitizeAgent(rawAgent, transportContext?.[API_TRANSPORT] === true)
        if (!agent || seenRoles.has(agent.role)) continue
        seenRoles.add(agent.role)
        agents.push(agent)
      }
    }
    // Count active agents with a plain loop — `.filter(...).length` allocates a
    // throwaway intermediate array on every SSE message just to read its length.
    let activeCount = 0
    for (const a of agents) {
      if (a.status === 'working' || a.status === 'blocked' || a.status === 'planning' || a.status === 'awaiting-approval') activeCount++
    }
    const validated = {
      ...raw,
      agents,
      activeCount,
      workflow: capStr(raw.workflow),
      // Cap `source` — it is spread uncapped from `raw` and untrusted in-browser
      // channels (postMessage, BroadcastChannel, window.__office_status__) reach this
      // branch directly. Without the cap a crafted office-status message injects an
      // unbounded `source` string into the store (setIntegrationSource) and into every
      // isHookOrigin() comparison. Mirrors the agent/task/workflow capping already done
      // here and the slug capping R79 added for office-vibe. capStr falls back to null
      // when `source` is absent so withStatusEnvelope still applies its fallbackSource.
      source: capStr(raw.source) || undefined,
      mood: VALID_MOODS.includes(raw.mood) ? raw.mood : undefined,
      // AVO-108: validate the token-usage object — untrusted channels reach this branch, so
      // a crafted `tokens` must not inject unbounded strings / non-numbers into the store.
      tokens: sanitizeTokens(raw.tokens),
      // AVO-102: effort level — only the 5 known ordinal values pass.
      effort: EFFORT_LEVELS.includes(raw.effort) ? raw.effort : undefined,
      // Subagent helper-huddle: validate helpers array — each entry must have string id,
      // string parentRole (one of the 8 base roles), and optional string label.
      // Capped at 64 entries; malformed array or wrong parentRole → omit the field entirely.
      helpers: sanitizeHelpers(raw.helpers, transportContext?.[API_TRANSPORT] === true),
    }
    // Which session a one-session payload shows. Only the server's scan can say.
    delete validated.sessionSlug
    if (transportContext?.[API_TRANSPORT] === true && typeof raw.sessionSlug === 'string') {
      validated.sessionSlug = raw.sessionSlug.slice(0, SLUG_CAP)
    }
    if (validated.source === undefined) delete validated.source
    if (validated.mood === undefined) delete validated.mood
    if (validated.tokens === undefined) delete validated.tokens
    if (validated.effort === undefined) delete validated.effort
    if (validated.helpers === undefined) delete validated.helpers
    // Raw metadata is always removed, including unknown fields copied through by spread.
    // The API sanitizer can restore only its exact safe shape when invoked with the
    // unforgeable context held by the actual same-origin poll/SSE callbacks below.
    delete validated.observedActivity
    const msg = withStatusEnvelope(validated)
    if (transportContext?.[API_TRANSPORT]) {
      return attachTransportMeta(msg, transportContext,
        sanitizeObservedActivity(raw.observedActivity) || null)
    }
    return msg
  }

  // Legacy office-vibe → convert (uses agentRouter for command→role mapping).
  // Cap task/workflow here too — office-vibe is reachable from untrusted channels
  // (postMessage, ?command= URL param) and must not bypass the CAP that the
  // office-status branch enforces via sanitizeAgent/capStr.
  if (raw.type === 'office-vibe') {
    // Sanitize raw.agent through the SAME sanitizeRoleId the office-status branch uses.
    // Without this, a crafted office-vibe { agent: '<8KB>~dev' } passes a bare slug~role
    // composite straight into the store as an unbounded dynamic agent id (used as a React
    // key, persisted in dailyDoneLedger). sanitizeRoleId caps the slug at SLUG_CAP and
    // rejects invalid bare roles (which then correctly fall through to command routing).
    const sanitizedRole = sanitizeRoleId(raw.agent)
    return withStatusEnvelope({
      type: 'office-status',
      agents: [{
        role: sanitizedRole || routeTaskToAgent(raw.command) || null,
        task: capStr(raw.command),
        status: phaseToStatus(raw.phase),
        label: null,
      }],
      workflow: capStr(raw.workflow),
      // Cap the fallback source: office-vibe is reachable from untrusted channels
      // (postMessage, ?source= URL param via inferFromParams) and raw.source flows
      // straight into withStatusEnvelope's `source` field uncapped otherwise.
    }, capStr(raw.source) || 'legacy')
  }

  return null
}

// ─── applyMessage decision helpers (pure — extracted for direct testing) ──
// These encode the routing/skip decisions made inside startStatusIntegration's
// applyMessage/handleIncoming. They are pure (no DOM, no store) so they can be
// unit-tested without an EventSource/window mocking harness.

// Only hook-origin sources share a clock (both produced by Date.now() on the same
// machine). External sources (postMessage, BroadcastChannel, window global, URL
// hash) have independent clocks and must not poison the stale-drop high-water mark.
const HOOK_ORIGIN = new Set(['claude-cli', 'codex-cli', 'multi-session', 'file-watcher'])

export function isHookOrigin(source) {
  return HOOK_ORIGIN.has(source)
}

// Producers whose status file holds exactly one current representative
// (office-status-gemini.js, antigravityWatcher.mjs): each API delivery replaces what they
// owned before. The name counts only on API transport; a browser message can claim any source.
const SINGLE_REPRESENTATIVE_SOURCES = new Set(['gemini-cli', 'antigravity'])

// True when the message's _seq comes from this machine's clock (stale-drop applies).
function sharesHookClock(msg) {
  return isHookOrigin(msg.source) ||
    (Boolean(msg[TRANSPORT_META]) && SINGLE_REPRESENTATIVE_SOURCES.has(msg.source))
}

// Which of `updates` represent a REAL status/task change vs the prior externalStatus snapshot.
// Used to gate the moodEngine feed: a poll/heartbeat that re-delivers unchanged statuses (new ETag
// from a cosmetic re-write) must not push repeated events into the sliding-window mood/teamPulse
// (false 'rushing'/'intense' + pinned teamPulse → bad weather/lean-in cascade). Mirrors the
// sigChanged gate in store.applyExternalStatus. Pure → directly testable.
export function changedUpdates(prevExt, updates) {
  const prev = prevExt || {}
  return (updates || []).filter((u) => {
    const p = prev[u.agentId]
    return !p || p.status !== u.status || (p.task || '') !== (u.task || '')
  })
}

// True when replacing `pending` with `incoming` would skip a finished or blocked agent. The
// daily ledgers and feed count those transitions, so such a message is applied, not overwritten.
// (awaiting-approval is counted by neither, so it stays debounced.)
const TERMINAL_STATUSES = new Set(['done', 'blocked'])
function losesTerminalStatus(pending, incoming) {
  return (pending.agents || []).some((a) => TERMINAL_STATUSES.has(a.status)
    && !(incoming.agents || []).some((b) => b.role === a.role && b.status === a.status))
}

// A 'multi-session' payload is an AUTHORITATIVE full snapshot produced by scanAndMerge from
// ALL active worktree sessions. Its `_seq` is the MAX of the contributing sessions' seqs —
// NOT a monotonic clock. When the session holding the highest seq exits, the merged `_seq`
// legitimately DROPS, so the normal hook-origin seq stale-drop would wrongly discard that
// exit-reconcile and leave the departed worktree's agent on screen until its 5-min expiry.
// These payloads are deduped by content (SSE wire-bytes / poll ETag+body) at the transport
// layer, so exempting them from the seq stale-drop is safe — they always apply, but identical
// content still can't spam. (It stays hook-origin for the non-hook-origin eviction guard.)
export function isAuthoritativeSnapshotSource(source) {
  return source === 'multi-session'
}

/**
 * "Hooks not installed" signal — when true, applyExternalStatus must NOT dismiss the
 * setup prompt (hasEverReceivedStatus stays false).
 *
 * _hint:'no-hooks' is authoritative: scanAndMerge sets it precisely when EVERY
 * contributing session is file-watcher, surviving the multi-session merge that
 * rewrites source to 'multi-session' (a plain source==='file-watcher' check would
 * miss that case). The source check still covers file-watcher messages that never
 * pass through scanAndMerge (e.g. direct postMessage).
 */
export function shouldSkipHintDismiss(msg) {
  if (!msg || typeof msg !== 'object') return false
  return msg._hint === 'no-hooks' || msg.source === 'file-watcher'
}

// A numeric _seq is a same-machine monotonic clock value. Colon-joined or otherwise
// non-numeric seqs (external channels, hash-bridge) must fail this guard so they are
// never compared against hook-origin seqs for stale-drop.
export function isNumericSeq(seq) {
  return typeof seq === 'string' && /^\d+$/.test(seq)
}

// R1 fix: whether a poll-probe result should refresh the staleness timer below. `unchanged` is
// set only for a 304 from pollFileStatusOnce's GET /api/status — the server's GET handler
// (server.mjs handleStatus) recomputes scanAndMerge() fresh on every request, so a 304 is proof
// the server just re-derived the SAME state from live session files, not a cached echo.
// Refreshing staleness on it prevents this 120s STALENESS_TIMEOUT sweep from firing EARLY —
// before the fix, a single long tool call with no intermediate hook writes (e.g. a multi-minute
// test run) hit this 120s timeout and showed the agent as idle while it was still genuinely
// working. This does NOT make the honesty guarantee unbounded, though: each externalStatus
// entry carries its own `expiresAt` (buildExtEntry in store.js, now+300000), independently
// re-checked every 5s by the expiryInterval below — that field is untouched by a 304 (only a
// delivered, applied message renews it). So a hook that goes fully silent still goes idle within
// ~300–305s regardless of this timer, same as before the fix — the fix only removes the
// premature 120s cutoff that used to fire well before that pre-existing 5-min backstop.
export function shouldRefreshStalenessOnProbe(result) {
  return Boolean(result && result.unchanged)
}

// What the staleness sweep should do after STALENESS_TIMEOUT of no updates.
// - 'clear-external': an external source is showing → clear external status (which also
//   resets activeWorkflow + statusSource back to organic).
// - 'clear-workflow': statusSource is already organic but an activeWorkflow lingers. This
//   happens when a workflow-only message (e.g. a `#workflow=Build+Feature` hash with no role
//   keys) calls setActiveWorkflow WITHOUT any external agents — statusSource never left
//   'organic', so the external-clear path is skipped and the green banner would otherwise
//   stay pinned over an idle office forever. Clear just the orphaned workflow.
// - 'noop': nothing stale to clear.
export function stalenessSweepAction(statusSource, activeWorkflow) {
  if (statusSource !== 'organic') return 'clear-external'
  if (activeWorkflow != null) return 'clear-workflow'
  return 'noop'
}

// ─── URL params (one-time on load) ─────────────────────────────────────

export function inferFromParams() {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  const command = params.get('command') || params.get('cmd')
  const phase = params.get('phase')
  const active = params.get('active')
  const workflow = params.get('workflow')

  if (!command && !phase && !active) return null

  return fromBrowser(normalizeStatusMessage({
    type: 'office-vibe',
    agent: active || null,
    command: command || null,
    phase: phase || null,
    source: params.get('source') || null,
    workflow,
  }))
}

// Source names that belong to local producers. A browser channel cannot prove it is one, and a
// claimed hook source with a future _seq would get real hook updates dropped as stale.
const PRODUCER_SOURCES = new Set(['claude-cli', 'codex-cli', 'gemini-cli', 'antigravity', 'multi-session', 'file-watcher'])

function fromBrowser(msg, fallbackSource = 'external') {
  if (msg && PRODUCER_SOURCES.has(msg.source)) msg.source = fallbackSource
  return msg
}

// ─── postMessage listener (artifact/embedded) ──────────────────────────

function listenForStatusUpdates(callback) {
  const handler = (event) => {
    // Accept same-origin messages (any source) or messages from parent frame (for embedded/artifact mode).
    // Note: cross-origin parent frames CAN send status updates — this is intentional for embedding,
    // and the impact is limited to visual changes (character animations/mood). No sensitive data exposed.
    const sameOrigin = event.origin === window.location.origin
    const fromParent = event.source === window.parent
    if (!sameOrigin && !fromParent) return
    const msg = fromBrowser(normalizeStatusMessage(event.data))
    if (msg) callback(msg)
  }
  window.addEventListener('message', handler)
  return () => window.removeEventListener('message', handler)
}

// ─── BroadcastChannel (cross-tab same-origin) ──────────────────────────

function listenBroadcastChannel(callback) {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const bc = new BroadcastChannel('agent-office')
  bc.onmessage = (e) => {
    const msg = fromBrowser(normalizeStatusMessage(e.data))
    if (msg) callback(msg)
  }
  return () => bc.close()
}

// ─── Global polling (CLI injects window.__office_status__) ─────────────

// Compute a content signature for the window global payload. The documented
// window.__office_status__ shape has no _seq field; the CLI mutates the object
// in place so data._seq never changes and raw-_seq dedup delivers only once.
// Dedupe on a JSON signature of the fields that actually change: agents,
// workflow, helpers, tokens, effort, and mood. Agents is the primary signal;
// the rest are secondary but must also trigger delivery when they change alone
// (e.g. a helpers-only SubagentStart delta where agents + workflow are the same).
// We operate on a shallow copy so we never mutate the externally-owned global.
export function _globalPayloadSig(data) {
  try {
    return JSON.stringify({
      agents: data.agents,
      workflow: data.workflow ?? null,
      helpers: data.helpers ?? null,
      tokens: data.tokens ?? null,
      effort: data.effort ?? null,
      mood: data.mood ?? null,
    })
  } catch {
    return String(data._seq ?? '')
  }
}

function startPolling(callback, intervalMs = 2000) {
  let lastSig = null
  const timer = setInterval(() => {
    const data = window.__office_status__
    if (!data) return
    // Work on a shallow copy so normalizeStatusMessage (and withStatusEnvelope)
    // never mutate the externally-owned global object.
    const copy = { ...data }
    const sig = _globalPayloadSig(copy)
    if (sig !== lastSig) {
      lastSig = sig
      const msg = fromBrowser(normalizeStatusMessage(copy))
      if (msg) callback(msg)
    }
  }, intervalMs)
  return () => clearInterval(timer)
}

// ─── File polling via /api/status (CLI hook writes ~/.claude/office-status.json)
// This is the primary channel for real CLI integration

export function createFilePollingState() {
  return {
    lastEtag: null,
    lastSeq: null,
    lastBody: null,    // raw JSON text — dedup fallback when ETag is absent (mirrors SSE wire-byte dedup)
    consecutive404: 0,
    skipTick: 0,       // separate tick counter for backoff cadence (not consecutive404)
    inFlight: false,
    idlePolls: 0,      // consecutive polls with no new data (drives adaptive interval)
  }
}

export async function pollFileStatusOnce(fetchImpl, state, callback) {
  if (state.inFlight) return { ok: true, skipped: true, reason: 'in-flight' }
  // Back off when server is unreachable: skip 2 of every 3 ticks after 10 consecutive failures.
  // Uses a separate skipTick counter (incremented on every call including skips) so the
  // recovery poll fires unconditionally every 3rd tick regardless of consecutive404 value.
  // If consecutive404 drove the modulo instead, it would freeze at 11 (11%3=2, never advances)
  // and recovery polls would never run.
  if (state.consecutive404 > 10) {
    state.skipTick = (state.skipTick || 0) + 1
    if (state.skipTick % 3 !== 0) return { ok: false, skipped: true, reason: 'backoff' }
  }

  state.inFlight = true
  const transportContext = apiTransportContext(nextTransportGeneration())
  const clearObservation = (failed = true) => {
    try { callback(null, { ...transportContext, failed }) } catch {
      console.warn('[Office] Status polling callback failed', {
        operation: 'clear-observation',
        code: 'STATUS_OBSERVATION_CLEAR_CALLBACK_FAILED',
      })
    }
  }
  try {
    const headers = {}
    if (state.lastEtag) headers['If-None-Match'] = state.lastEtag
    const resp = await fetchImpl('/api/status', { headers })
    if (resp.status === 304) { state.consecutive404 = 0; state.skipTick = 0; return { ok: true, unchanged: true } }
    if (!resp.ok) {
      clearObservation()
      if (resp.status === 404) {
        state.consecutive404 = Math.min(state.consecutive404 + 1, 30)
      } else {
        // Non-404 errors (401, 500, etc.) — don't back off, just skip this cycle
        state.consecutive404 = 0; state.skipTick = 0
      }
      return { ok: false, status: resp.status }
    }

    state.consecutive404 = 0; state.skipTick = 0
    const prevEtag = state.lastEtag
    const { lastBody: prevBody, lastSeq: prevSeq } = state
    state.lastEtag = resp.headers.get('ETag')

    let rawBody, data
    try {
      rawBody = await resp.text()
      data = JSON.parse(rawBody)
    } catch {
      // Restore the previous ETag so a *changed* body (e.g. recovered valid JSON)
      // is re-fetched on the next poll. An unchanged malformed body harmlessly yields
      // 304 — but if the server recovers, the hash differs and no 304 occurs.
      state.lastEtag = prevEtag
      clearObservation()
      return { ok: false, parseError: true }
    }
    if (!data) {
      // A confirmed empty scan: forget the last body so the same one counts as new again.
      // Agents are left to their own expiry.
      state.lastEtag = state.lastBody = state.lastSeq = null
      clearObservation(false)
      return { ok: true, empty: true }
    }
    // Dedup: prefer ETag (server-authoritative), then raw body text (mirrors SSE wire-byte
    // dedup — guards against same-ms _seq collision when ETag is intermittently absent).
    const etagChanged = state.lastEtag && state.lastEtag !== prevEtag
    if (!etagChanged && rawBody === state.lastBody) return { ok: true, duplicate: true }

    state.lastBody = rawBody
    state.lastSeq = data._seq || null
    const msg = normalizeStatusMessage(data, transportContext)
    // Invoke callback OUTSIDE the main catch so store/rendering exceptions don't
    // masquerade as network failures and trip the consecutive404 backoff counter.
    let accepted
    if (msg) { try { accepted = callback(msg, transportContext) } catch {} }
    else clearObservation(false)
    if (accepted === false) {
      // Not delivered: a kept ETag would answer the next poll with 304 and lose this state.
      Object.assign(state, { lastEtag: prevEtag, lastBody: prevBody, lastSeq: prevSeq })
      return { ok: true, rejected: true }
    }
    return { ok: true, delivered: Boolean(msg) }
  } catch {
    clearObservation()
    state.consecutive404 = Math.min(state.consecutive404 + 1, 30)
    return { ok: false, networkError: true }
  } finally {
    state.inFlight = false
  }
}

function startFilePolling(callback, baseIntervalMs = 1000, onProbe = null) {
  // Skip file polling when /api/status can't work:
  // - file:// protocol (no server)
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol
    if (proto === 'file:') {
      console.info('[Office] Skipping API polling (file:// protocol). Use URL hash or postMessage instead.')
      return () => {}
    }
  }

  const pollingState = createFilePollingState()
  let currentIntervalMs = baseIntervalMs
  let timer = null
  let stopped = false

  function schedulePoll() {
    if (stopped) return
    timer = setTimeout(async () => {
      const result = await pollFileStatusOnce(fetch, pollingState, (m, context) => (stopped ? undefined : callback(m, context)))
      if (!stopped && onProbe && result) onProbe(result)
      // Adaptive interval: double after 5 consecutive idle polls, reset on activity.
      // Idle = unchanged (304/dup/parse-error), active = delivered a new message.
      // parseError counts as idle so a server persistently returning malformed JSON
      // doesn't get hammered at 1s rate indefinitely.
      if (stopped) return
      if (result?.delivered) {
        pollingState.idlePolls = 0
        currentIntervalMs = baseIntervalMs
      } else if (result?.unchanged || result?.duplicate || result?.empty || result?.parseError) {
        pollingState.idlePolls = (pollingState.idlePolls || 0) + 1
        if (pollingState.idlePolls >= 5) {
          currentIntervalMs = Math.min(currentIntervalMs * 2, Math.max(8000, baseIntervalMs))
        }
      }
      schedulePoll()
    }, currentIntervalMs)
  }

  schedulePoll()
  return () => { stopped = true; clearTimeout(timer) }
}

// ─── Office health (/api/health) ───────────────────────────────────────
// Explains an empty office (another folder, clock ahead) and names an outdated hook.

const HEALTH_FIRST_DELAY_MS = 2000
const HEALTH_INTERVAL_MS = 60_000

// `watching` is null when the server will not name the folder (the home folder or above it).
export function sanitizeOfficeHealth(data) {
  if (!data || !data.hook || !data.skipped) return null
  if (data.watching !== null && typeof data.watching !== 'string') return null
  const count = (v) => (Number.isInteger(v) && v > 0 ? v : 0)
  return {
    watching: data.watching === null ? null : data.watching.slice(0, CAP),
    hook: {
      packaged: capStr(data.hook.packaged),
      seen: capStr(data.hook.seen),
      outdated: data.hook.outdated === true,
    },
    skipped: {
      otherProject: count(data.skipped.otherProject),
      futureClock: count(data.skipped.futureClock),
    },
  }
}

// Failures are silent and keep the last known value; readers treat it as unknown while the
// status API is offline.
function startHealthPolling(onHealth) {
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') return () => {}
  let timer = null
  let stopped = false
  async function read() {
    try {
      const resp = await fetch('/api/health')
      if (resp.ok) {
        const health = sanitizeOfficeHealth(await resp.json())
        if (health && !stopped) onHealth(health)
      }
    } catch { /* unreachable or not JSON: nothing new is known */ }
    if (!stopped) timer = setTimeout(read, HEALTH_INTERVAL_MS)
  }
  timer = setTimeout(read, HEALTH_FIRST_DELAY_MS)
  return () => { stopped = true; clearTimeout(timer) }
}

// SSE listener for /api/status/stream — receives push updates instead of polling.
// Falls back to HTTP polling if EventSource is unavailable or the endpoint errors.
// onGiveUp is called with no arguments when the SSE connection permanently fails
// (5 consecutive errors with no successful event), so the caller can restore fast polling.
// onOpen is called with no arguments the moment the underlying connection's network-level
// 'open' event fires — this is the earliest genuine proof the endpoint is reachable (a real
// EventSource only fires 'open' once the server has responded; if the server is down it never
// fires, 'error' does instead). R1 fix: the caller uses this (not "startSSEListening returned a
// cleanup function", which happens synchronously for every attempt including ones about to fail)
// to decide when it is safe to drop from fast polling down to the slow heartbeat cadence.
function startSSEListening(callback, onProbe = null, onGiveUp = null, onOpen = null) {
  if (typeof EventSource === 'undefined') return null
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol
    if (proto === 'file:') return null
  }

  let es = null
  let reconnectTimer = null
  let stabilityTimer = null  // hoisted so cleanup can always cancel it
  let reconnectDelay = 2000
  let stopped = false
  let consecutiveErrors = 0
  let lastSseData = null  // dedup on exact wire bytes; _seq is not unique across same-ms processes
  const MAX_CONSECUTIVE_ERRORS = 5
  // After this many ms of uptime the error streak resets, even if no events arrived.
  // Fixes the R24 regression where quiet servers (no tool calls) never sent a 'status'
  // event after the initial snapshot, so consecutiveErrors could never decay.
  const MIN_STABLE_MS = 10_000

  function connect() {
    if (stopped) return
    // Reset wire-dedup on every new connection so the reconnect snapshot is always delivered.
    // Without this, a state that round-trips (working→done→working same labels) during an
    // outage would produce byte-identical wire bytes and be silently dropped.
    lastSseData = null
    es = new EventSource('/api/status/stream')

    es.addEventListener('open', () => {
      // R1 fix: tell the caller the connection is genuinely live BEFORE the MIN_STABLE_MS
      // stability wait below — the caller needs this to switch off fast polling safely.
      if (onOpen) onOpen()
      // Schedule streak reset after MIN_STABLE_MS of connection uptime.
      // Fires regardless of whether the server has sent any events — covers quiet
      // servers where no tool calls are in flight for extended periods.
      clearTimeout(stabilityTimer)
      stabilityTimer = setTimeout(() => {
        if (!stopped && es) {
          consecutiveErrors = 0
          reconnectDelay = 2000
          // Emit success probe so integrationHealth transitions back to 'online'
          // after a quiet reconnect (server alive but no tool calls firing events).
          if (onProbe) onProbe({ ok: true })
        }
      }, MIN_STABLE_MS)
    })

    es.addEventListener('status', (e) => {
      const context = apiTransportContext(nextTransportGeneration())
      try {
        // Dedup: server fires broadcastSSE on both POST and file-watcher; the same
        // merged payload can arrive twice with identical wire bytes. Dedup on the raw
        // data string (not _seq) so two distinct events that share a _seq due to
        // same-millisecond hook writes are both delivered.
        if (e.data === lastSseData) return
        lastSseData = e.data
        const data = JSON.parse(e.data)
        const msg = normalizeStatusMessage(data, context)
        if (msg) callback(msg, context)
        else callback(null, context)
        if (onProbe) onProbe({ ok: true, delivered: Boolean(msg) })
      } catch {
        callback(null, context)
      }
    })

    es.onerror = () => {
      clearTimeout(stabilityTimer)
      // Capture and null-out es before closing — onerror can fire multiple times
      // for the same connection; calling .close() on a nulled variable throws TypeError.
      const dead = es
      es = null
      if (dead) { try { dead.close() } catch {} }
      if (stopped) return
      // Report failure probe so integrationHealth transitions to degraded/offline.
      // Without this, health stays frozen at 'online' during outages when SSE is active,
      // because the success-only 'status' handler is the only path that called onProbe.
      if (onProbe) onProbe({ ok: false })
      consecutiveErrors++
      if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
        // Endpoint is permanently unavailable — stop reconnecting and signal caller
        stopped = true
        if (onGiveUp) onGiveUp()
        return
      }
      // Exponential backoff: 2s → 4s → 8s → 16s → cap at 30s
      reconnectTimer = setTimeout(connect, reconnectDelay)
      reconnectDelay = Math.min(reconnectDelay * 2, 30_000)
    }
  }

  connect()

  return () => {
    stopped = true
    clearTimeout(reconnectTimer)
    clearTimeout(stabilityTimer)
    if (es) { es.close(); es = null }
  }
}

// ─── URL hash monitoring (passive, no platform cooperation needed) ──────
// Platforms or users can set: #dev=working&workflow=Build+Feature&qa=testing
// This works in artifacts, iframes, and direct browser — no postMessage required

export function buildHashStatusMessage(hash) {
  const rawHash = typeof hash === 'string' ? hash.replace(/^#/, '') : ''
  if (!rawHash) return null

  const params = new URLSearchParams(rawHash)
  const agents = []
  for (const role of VALID_ROLES) {
    const val = params.get(role)
    if (!val) continue
    const isStatus = VALID_STATUSES.includes(val)
    agents.push({
      role,
      // Cap task — the URL hash is fully attacker-controllable and this payload
      // is delivered to applyExternalStatus WITHOUT passing through the
      // sanitizeAgent/capStr path that office-status messages get. Without this
      // cap a crafted #dev=<1MB> hash injects an unbounded string into the store.
      task: isStatus ? null : capStr(val),
      status: isStatus ? val : 'working',
      label: null,
    })
  }

  // Parse the count ONCE. A literal '#count=0' yields the string '0' — truthy, so a
  // raw `!params.get('count')` guard would treat it as a valid count message. parseInt
  // gives 0 (= "no active agents"), which makes the message inert: applyMessage's
  // `activeCount > 0` branch is skipped. An inert message must not be delivered at all —
  // delivering it still triggers resetStalenessTimer(), so a stray '#count=0' would keep
  // a stale external status alive for another 2 minutes. Only treat count as present
  // when it parses to a positive integer.
  const parsedCount = parseInt(params.get('count'), 10)
  const hasCount = Number.isFinite(parsedCount) && parsedCount > 0

  if (agents.length === 0 && !params.get('workflow') && !hasCount) return null

  return {
    type: 'office-status',
    agents,
    activeCount: hasCount ? parsedCount : 0,
    workflow: capStr(params.get('workflow')),
    source: capStr(params.get('source')) || 'hash-bridge',
    _seq: `hash:${rawHash}`,
  }
}

function listenHashChanges(callback) {
  function parseHash() {
    return fromBrowser(buildHashStatusMessage(window.location.hash), 'hash-bridge')
  }

  // Check initial hash
  const initial = parseHash()
  if (initial) callback(initial)

  const handler = () => {
    const msg = parseHash()
    if (msg) callback(msg)
  }
  window.addEventListener('hashchange', handler)
  return () => window.removeEventListener('hashchange', handler)
}

// There is deliberately NO page-title channel (removed 2026-09-19, review REV-03): a page sees only
// its own title, which the office never sets, so the only reachable effect was self-feedback into a
// fabricated `working`. Guarded by tests/noTitleStatusChannel.test.js.

// ─── Master integration orchestrator ───────────────────────────────────

const STALENESS_TIMEOUT = 120000 // 2 minutes
const DEBOUNCE_MS = 150  // keep low — tool calls are 1-2s apart, debounce must not eat them

/**
 * Start all status integration channels
 * @param {object} store - Zustand store (useOfficeStore)
 * @returns {Function} cleanup function
 */
export function startStatusIntegration(store) {
  // Reset mood state in case of HMR or React Strict Mode double-invoke
  resetMood()
  let torn = false  // set on cleanup; guards late callbacks after teardown
  let debounceTimer = null
  let stalenessTimer = null
  let pendingMsg = null
  let latestTransportGeneration = 0
  let acceptedGeneration = 0  // newest API body accepted; an older one is rejected whole
  let sseLive = false
  let lastAppliedSeq = null  // cross-channel stale-drop: tracks highest numeric _seq applied
  let apiOwnedAgentIds = new Set()
  let apiRepresentation = null

  function applyMessage(msg) {
    if (torn) return
    // Only track numeric _seq from hook-origin sources as the high-water mark.
    // External sources (window global, hash-bridge, postMessage) have independent clocks
    // and would poison the guard if their _seq were treated as comparable to hook seqs.
    if (msg._seq && /^\d+$/.test(String(msg._seq)) && sharesHookClock(msg) && !isAuthoritativeSnapshotSource(msg.source)) lastAppliedSeq = msg._seq
    const s = store.getState()
    const transportMeta = msg[TRANSPORT_META]
    if (transportMeta) {
      // The generation is assigned when a poll starts or an SSE event is delivered.
      // Never let an older in-flight poll restore proof superseded by newer transport data.
      if (transportMeta.generation >= latestTransportGeneration) {
        s.setObservedActivity?.(transportMeta.observedActivity)
      }
    } else {
      s.setObservedActivity?.(null)
    }

    // Set mood override BEFORE feeding events so pushEventBatch's updateStoreMood sees it
    if (msg.mood) {
      setMoodOverride(msg.mood, msg.moodDuration || 60000)
    }

    // AVO-108: token usage is session-level (independent of agent routing). Apply it directly
    // — presence semantics in setTokens preserve the last value when a message carries none.
    if (msg.tokens) s.setTokens(msg.tokens)
    // AVO-102: effort level (also session-level) drives the thinking aura.
    if (msg.effort) s.setEffort(msg.effort)
    // Subagent helper-huddle: helpers is present-or-absent (not presence-semantic like tokens).
    // Explicit helpers:[] (empty array) must clear the slice — a stopped turn removes helpers.
    // When the field is absent (undefined after normalizeStatusMessage deleted it), do NOT
    // clear — the hook re-sends the authoritative list each poll, and store TTL self-heals.
    if (msg.helpers !== undefined) s.setHelpers(msg.helpers)

    // Route agents
    const updates = routeExternalAgents(msg.agents || [])
    const fallbackUpdates = updates.length === 0 && msg.activeCount > 0
      ? distributeFallbackCount(msg.activeCount).map(id => ({ agentId: id, status: 'working', task: null, label: null }))
      : []
    const snapshotAgentIds = new Set((updates.length > 0 ? updates : fallbackUpdates).map(update => update.agentId))

    if (transportMeta) {
      // Only known filesystem scan representations have snapshot ownership semantics.
      // Other API payloads (including POST-backed manual integrations) may be incremental.
      const isMultiSnapshot = msg.source === 'multi-session' && Number.isInteger(msg.sessionCount) && msg.sessionCount > 1
      const isSingleRepresentative = SINGLE_REPRESENTATIVE_SOURCES.has(msg.source)
      const isSingleFileSnapshot = isSingleRepresentative ||
        ['codex-cli', 'claude-cli', 'file-watcher'].includes(msg.source)
      const nextRepresentation = isMultiSnapshot ? 'multi' : isSingleFileSnapshot ? `single:${msg.source}` : null
      if (nextRepresentation) {
        const representationChanged = apiRepresentation !== null && apiRepresentation !== nextRepresentation
        if (representationChanged || isSingleRepresentative) {
          // Bare roles and worktree~role IDs are different store identities. Retire the
          // prior file-snapshot identities at a representation boundary, and on every
          // single-representative delivery (the role itself can change there). Multi-role
          // file payloads and API/manual sources outside this allowlist are incremental.
          for (const agentId of apiOwnedAgentIds) {
            if (!snapshotAgentIds.has(agentId)) s.clearExternalStatus?.(agentId)
          }
        }
        if (isMultiSnapshot || representationChanged || isSingleRepresentative) {
          apiOwnedAgentIds = snapshotAgentIds
        } else {
          for (const agentId of snapshotAgentIds) apiOwnedAgentIds.add(agentId)
        }
        apiRepresentation = nextRepresentation
      } else {
        // A trusted API delivery with an unrecognized/manual source takes ownership of
        // only the roles it names; do not later clear those entries as stale file-hook data.
        for (const agentId of snapshotAgentIds) apiOwnedAgentIds.delete(agentId)
      }
    } else {
      // A manual channel update takes ownership of the specific roles it names. Keep
      // unrelated API-owned roles tracked so the next API snapshot can still retire them.
      for (const update of updates.length > 0 ? updates : fallbackUpdates) {
        apiOwnedAgentIds.delete(update.agentId)
      }
    }

    // "Hooks not installed" signal — keep the setup prompt visible (see shouldSkipHintDismiss).
    const skipHintDismiss = shouldSkipHintDismiss(msg)

    // The integration-channel fields (statusSource, integrationSource, activeWorkflow)
    // are passed through applyExternalStatus's meta so the whole update lands in ONE
    // store set() instead of four. `hasWorkflow` is a separate flag because `workflow`
    // can legitimately be null — `'workflow' in msg` is the presence test, distinct
    // from a workflow value of null.
    const hasWorkflow = 'workflow' in msg

    if (updates.length > 0) {
      const prevExt = s.externalStatus // pre-apply snapshot (s captured at top, before this set())
      s.applyExternalStatus(updates, {
        source: msg.source || 'external',
        seq: msg._seq || null,
        skipHintDismiss,
        statusSource: 'external',
        integrationSource: msg.source || 'external',
        hasWorkflow,
        workflow: msg.workflow ?? null,
        sessionSlug: msg.sessionSlug,
        oneRole: SINGLE_REPRESENTATIVE_SOURCES.has(msg.source),
      })

      // Feed mood engine ONLY for agents whose status/task ACTUALLY changed. A poll/heartbeat that
      // re-delivers the same statuses (new ETag from a cosmetic re-write) must NOT push repeated
      // events into the sliding-window mood/teamPulse — that falsely trips 'rushing'/'intense' and
      // pins teamPulse high, cascading to weather + the L2 lean-in + real-seed. Same change-gate as
      // the bubble/feed/changedAt guards in applyExternalStatus.
      const changed = changedUpdates(prevExt, updates)
      if (changed.length) {
        pushEventBatch(changed.map(u => ({ role: u.agentId, status: u.status, task: u.task, hint: u.hint || null })))
      }
    } else if (msg.activeCount > 0) {
      const prevExt = s.externalStatus
      s.applyExternalStatus(fallbackUpdates, {
        skipHintDismiss,
        statusSource: 'fallback',
        integrationSource: msg.source || 'fallback',
        hasWorkflow,
        workflow: msg.workflow ?? null,
      })

      // Feed mood engine for the count-only path too. A count-only message (e.g. a
      // '#count=8' hash, with no role keys) produces zero routed agents but N active
      // workers — without this the mood engine never sees those events and mood stays
      // permanently 'idle' even while the office shows 8 busy characters.
      const changedFallback = changedUpdates(prevExt, fallbackUpdates)
      if (changedFallback.length) {
        pushEventBatch(changedFallback.map(u => ({ role: u.agentId, status: u.status, task: null, hint: null })))
      }
    } else if (msg.source === 'multi-session') {
      // Empty multi-session payload — every worktree session's agents are all 'done'
      // (or idle), so scanAndMerge's merge produced zero working/blocked representatives.
      // applyExternalStatus's reconciliation block (gated on source==='multi-session')
      // must still run: it evicts the dynamic 'slug~role' agents spawned by prior ticks.
      // Without this call, those phantom workers linger with their stale 'working' status
      // and 5-min expiresAt — the office shows finished worktree sessions as still busy.
      // updates is empty → `present` is empty → ALL session-carrying agents are evicted,
      // which is correct: an all-done multi-session payload means none are active.
      // If the eviction leaves zero external agents, transition statusSource back to
      // 'organic' immediately. Otherwise the store keeps statusSource:'external' (a green
      // "live" dot) over an empty office for up to STALENESS_TIMEOUT (2 min) until the
      // staleness timer fires clearExternalStatus. clearExternalStatus only flips to
      // 'organic' when it itself empties externalStatus — here applyExternalStatus does the
      // emptying. `clearSourceIfEmpty` makes applyExternalStatus decide this INSIDE its own
      // reducer (it knows the post-eviction externalStatus), so the source/workflow reset
      // lands in the SAME set() — no second store write, no extra subscriber wake-up.
      s.applyExternalStatus([], {
        source: 'multi-session',
        seq: msg._seq || null,
        skipHintDismiss,
        clearSourceIfEmpty: true,
        hasWorkflow,
        workflow: msg.workflow ?? null,
      })
    } else if (hasWorkflow) {
      // No agent updates and no fallback count, but the message still carries a
      // workflow field (e.g. a workflow-only hash). Apply it as a standalone single
      // set() — the prior code reached this via the trailing setActiveWorkflow call.
      s.setActiveWorkflow(msg.workflow ?? null)
    }

    resetStalenessTimer()
  }

  function handleIncoming(msg, transportContext = null) {
    if (torn) return
    const trustedTransport = transportContext?.[API_TRANSPORT] === true
    if (trustedTransport) {
      // A failed GET says nothing new while the stream is delivering.
      if (!msg && transportContext.failed && sseLive) return
      if (msg && transportContext.generation < acceptedGeneration) return false
      latestTransportGeneration = Math.max(latestTransportGeneration, transportContext.generation)
      if (!msg) {
        if (transportContext.generation >= latestTransportGeneration) {
          store.getState().setObservedActivity?.(null)
        }
        return
      }
    } else if (msg) {
      // A browser-origin update invalidates proof immediately, and invalidates any
      // older pending or in-flight API receipt so it cannot resurrect that proof.
      latestTransportGeneration = Math.max(latestTransportGeneration, nextTransportGeneration())
      store.getState().setObservedActivity?.(null)
      // The pending message keeps its transport meta (ownership and clock still apply);
      // the generation bump above already stops its proof from being restored.
      if (pendingMsg?.[TRANSPORT_META]) delete pendingMsg.observedActivity
    }
    if (!msg) return
    // Drop cross-channel stale deliveries. Compare against both lastAppliedSeq (already
    // committed to the store) AND pendingMsg._seq (queued but not yet applied). Without
    // the pendingMsg check, a burst of 3 messages in the 150ms window lets a stale
    // heartbeat body (lower seq) clobber a fresher SSE push already in the debounce slot,
    // because lastAppliedSeq hasn't been updated until applyMessage actually runs.
    // Stale-drop only applies to hook-origin messages — they share the same clock.
    // External channels (postMessage, BroadcastChannel, window global, URL hash) have
    // independent clocks and must not be stale-dropped against or used to stale-drop hooks.
    const hookOriginMsg = sharesHookClock(msg)
    if (isNumericSeq(msg._seq) && hookOriginMsg) {
      // Clock-skew tolerance: if the incoming seq is more than 5 minutes behind the
      // high-water mark, treat it as a clock reset (NTP large correction, manual change,
      // or a new hook process group) and accept the message rather than freezing updates
      // indefinitely. Small backward steps (NTP ±seconds) are still dropped — correct.
      const SKEW_TOLERANCE_MS = 300_000
      if (isNumericSeq(lastAppliedSeq)) {
        const gap = Number(lastAppliedSeq) - Number(msg._seq)
        if (gap > SKEW_TOLERANCE_MS) {
          // Flush the queued pendingMsg before resetting: it was legitimately queued and
          // may be newer than the skew-tripping message (e.g. hook A queued, straggler B
          // trips the reset). Discarding A silently would be a lost update. Apply it now
          // so the office reflects A's state, then accept B as the new pending.
          if (pendingMsg && sharesHookClock(pendingMsg)) {
            if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null }
            applyMessage(pendingMsg)
          }
          lastAppliedSeq = null
          pendingMsg = null
          if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null }
        } else if (gap > 0 && !isAuthoritativeSnapshotSource(msg.source)) {
          return  // genuine stale drop within tolerance window
          // (multi-session snapshots are exempt — their merged _seq drops legitimately on
          //  session exit; see isAuthoritativeSnapshotSource. Content-dedup prevents spam.)
        }
      }
      // Only compare against a hook-origin pendingMsg: a non-hook-origin pending (e.g.
      // window global with an independent clock) must not evict a legitimate hook message.
      if (pendingMsg && sharesHookClock(pendingMsg) && isNumericSeq(pendingMsg._seq) && Number(msg._seq) < Number(pendingMsg._seq) && !isAuthoritativeSnapshotSource(msg.source)) return
    }
    // Passive/non-hook-origin messages must not evict a queued hook-origin message from the
    // debounce slot: a hash-change within the 150ms window would otherwise
    // discard a fresher SSE/file-poll delivery whose seq comparison block was skipped.
    if (!hookOriginMsg && pendingMsg && sharesHookClock(pendingMsg) && isNumericSeq(pendingMsg._seq)) return false
    if (trustedTransport) acceptedGeneration = transportContext.generation
    if (pendingMsg && losesTerminalStatus(pendingMsg, msg)) applyMessage(pendingMsg)
    pendingMsg = msg
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      if (pendingMsg) {
        applyMessage(pendingMsg)
        pendingMsg = null
      }
    }, DEBOUNCE_MS)
  }

  // R2-1 fix: tracks whether the GET-polling channel's OWN most recent probe succeeded,
  // independent of anything SSE reports. `null` until a poller has reported at least once.
  // Read by handleSSEProbe below to decide whether an SSE-side failure is even worth forwarding.
  let pollProbeOk = null

  // Probe callback for the GET-polling channels (fast poller + heartbeat poller's own tracking).
  // Polling is unconditionally authoritative for health when it's the one reporting — every
  // result (success or failure) is forwarded to markIntegrationProbe.
  function handlePollProbe(result) {
    if (torn || result.skipped) return
    if (shouldRefreshStalenessOnProbe(result)) resetStalenessTimer()
    pollProbeOk = Boolean(result.ok)
    store.getState().markIntegrationProbe({ ok: pollProbeOk })
  }

  // Probe callback for the SSE channel (open/stability success, message delivery, or onerror).
  // R2-1 fix: while an active GET poller's most recent probe succeeded, polling is the
  // authoritative transport for health at that moment — an SSE-side failure (e.g. one of a
  // retry attempt's 5 give-up errors, landing back-to-back within the poller's own backed-off
  // interval) must not flap `integrationHealth` to 'degraded'/'offline' underneath a poller that
  // is demonstrably still working. Only forward the SSE failure when polling isn't ITSELF
  // currently confirming health (no poller running, or the poller's own last result also
  // failed) — offline still fires correctly when both channels are actually down.
  function handleSSEProbe(result) {
    if (torn || result.skipped) return
    sseLive = Boolean(result.ok)
    if (result.ok) {
      store.getState().markIntegrationProbe({ ok: true })
      return
    }
    if (polling.active && pollProbeOk === true) return
    // Both channels are failing: drop the proof, including one still in flight.
    handleIncoming(null, apiTransportContext(nextTransportGeneration()))
    store.getState().markIntegrationProbe({ ok: false })
  }

  function resetStalenessTimer() {
    if (stalenessTimer) clearTimeout(stalenessTimer)
    stalenessTimer = setTimeout(() => {
      const s = store.getState()
      const action = stalenessSweepAction(s.statusSource, s.activeWorkflow)
      if (action === 'clear-external') {
        s.clearExternalStatus()
      } else if (action === 'clear-workflow') {
        // Orphaned workflow-only banner (e.g. a `#workflow=X` hash) — statusSource stayed
        // 'organic' so clearExternalStatus never ran; clear the lingering banner directly.
        s.setActiveWorkflow(null)
      }
    }, STALENESS_TIMEOUT)
  }

  // Expiry checker — clears 'done' agents after their expiresAt + prunes stale helpers
  const expiryInterval = setInterval(() => {
    const s = store.getState()
    const now = Date.now()
    // Prune helpers whose TTL has expired (60s safety window). A missed SubagentStop
    // self-heals here rather than accumulating stale helper figures at the desk.
    s.pruneHelpers()
    // Iterate keys directly — Object.entries() allocates a [id,ext] pairs array
    // on every 5s expiry tick. Both id and ext are read in place below.
    const ext0 = s.externalStatus
    for (const id of Object.keys(ext0)) {
      const ext = ext0[id]
      if (ext.expiresAt && now > ext.expiresAt) {
        // Re-read fresh state: a new applyExternalStatus call may have renewed
        // expiresAt between the snapshot above and this clear — don't clobber it.
        const current = store.getState().externalStatus[id]
        if (current && now > current.expiresAt) {
          store.getState().clearExternalStatus(id)
        }
      }
    }
    // Reverting to 'organic' is owned by clearExternalStatus: its single-id branch
    // already sets statusSource:'organic' + activeWorkflow:null + integrationSource:null
    // once it removes the LAST external entry. Re-doing it here would be redundant
    // (the work is done) and incomplete (it never clears integrationSource), leaving
    // an inconsistent state where statusSource flips back but the stale source label
    // lingers. Let clearExternalStatus be the sole owner of the organic transition.
  }, 5000)

  // Apply initial state from URL params
  const initial = inferFromParams()
  if (initial) applyMessage(initial)

  // Try SSE first; fall back to 1s polling if SSE isn't available.
  // When SSE is active, reduce HTTP polling to a 10s heartbeat (catches missed pushes).
  // If SSE permanently gives up (5 consecutive errors), restart file polling at the fast rate.
  // Object ref so the giveup/retry closures always see the current cleanup function,
  // regardless of when SSE gives up relative to polling startup.
  const polling = { cleanup: null, active: false }
  let sseCleanupRef = null
  let sseRetryTimer = null
  // R2 fix: how long to wait before trying SSE again after it permanently gives up. Each
  // retry that fails again still has to burn through startSSEListening's own ~2s→4s→8s→16s
  // exponential backoff (MAX_CONSECUTIVE_ERRORS=5) before giving up a second time, so a
  // fully-down endpoint retries roughly every ~90s total — not a reconnect storm.
  const SSE_RETRY_INTERVAL_MS = 60_000

  // Heartbeat failure probe: only treat genuine reachability failures as health-down.
  // parseError (malformed 200) and non-404 HTTP errors (500/401) mean the server answered —
  // they are proof of life and must not drive integrationHealth offline. networkError and
  // 404 are the only cases where the endpoint is truly unreachable. `unchanged` (304) still
  // refreshes staleness (R1 fix), regardless of the health-signal decision below. Also tracks
  // `pollProbeOk` on EVERY result (not just forwarded failures) — R2-1's SSE gate needs to know
  // this poller's true last-known state even for results this function itself doesn't forward.
  function heartbeatProbe(result) {
    if (torn || result.skipped) return
    if (shouldRefreshStalenessOnProbe(result)) resetStalenessTimer()
    pollProbeOk = Boolean(result.ok)
    if (result.ok) {
      // A successful heartbeat confirms the server is still reachable even when the
      // body is unchanged (304). Refresh health freshness without touching observation
      // metadata; only a new trusted body can replace or clear that summary.
      store.getState().markIntegrationProbe({ ok: true })
      return
    }
    if (result.networkError || result.status === 404) store.getState().markIntegrationProbe({ ok: false })
  }

  function startFastPolling() {
    if (polling.active) return
    polling.active = true
    polling.cleanup = startFilePolling(handleIncoming, STATUS_POLL_INTERVAL, handlePollProbe)
  }

  function startHeartbeatPolling() {
    // Unconditionally replace whatever poller is currently running (e.g. the fast poller
    // left over from a prior SSE give-up) — this is also the reconnect-success path, not
    // just first-connect, so it must not skip when polling.active is already true.
    if (polling.cleanup) polling.cleanup()
    polling.active = true
    polling.cleanup = startFilePolling(handleIncoming, 10_000, heartbeatProbe)
  }

  function handleSSEGiveUp() {
    // SSE permanently failed — stop the slow heartbeat poller and restart at fast rate.
    // Guard against teardown races: if the component is already unmounted (torn=true),
    // a concurrent SSE giveup must not spawn a new poller that leaks outside cleanup.
    if (torn) return
    sseCleanupRef = null
    if (polling.cleanup) { polling.cleanup(); polling.active = false }
    startFastPolling()
    // R2 fix: previously SSE was abandoned forever once it gave up, leaving the client on
    // 1s/8s-backoff polling for the rest of the page's life even after the server recovered.
    // Retry the SSE connection on a slow interval; a successful reconnect switches back down
    // to the heartbeat cadence via handleSSEOpen (R1 fix — not here, and not merely on getting
    // a cleanup function back from the retry attempt).
    clearTimeout(sseRetryTimer)
    sseRetryTimer = setTimeout(() => {
      sseRetryTimer = null
      connectSSE()
    }, SSE_RETRY_INTERVAL_MS)
  }

  // R1 fix: `startSSEListening` returns a cleanup function synchronously for ANY attempt,
  // including one that is about to fail its very first round-trip — "got a cleanup function"
  // is not "the connection is live". Only `handleSSEOpen` (wired to the network-level 'open'
  // event) is allowed to drop the client into the slow 10s heartbeat cadence; `connectSSE`
  // itself only ever ensures the FAST poller is running as a safe default. Without this
  // distinction, every retry attempt (including ones doomed to fail again) immediately killed
  // the fast poller in favor of a 10s poller that hadn't ticked yet, and each of the retry's 5
  // give-up errors called `handleSSEProbe({ok:false})` with no compensating fast-poll success in
  // between. R2-1 further hardened this: even WITH the fast poller surviving the retry, its
  // cadence can be backed off to 8s by then, so a retry's 3 errors can still land faster than
  // the poller ticks — handleSSEProbe now separately gates SSE-sourced failures against the
  // poller's own last-known health (see its doc comment above) so health doesn't flap offline
  // underneath a poller that is demonstrably still working.
  function connectSSE() {
    if (torn) return
    sseCleanupRef = startSSEListening(handleIncoming, handleSSEProbe, handleSSEGiveUp, handleSSEOpen)
    if (!polling.active) startFastPolling()
  }

  function handleSSEOpen() {
    if (torn) return
    sseLive = true
    startHeartbeatPolling()
  }

  connectSSE()

  // Start all listeners (active + passive channels)
  const cleanups = [
    listenForStatusUpdates(handleIncoming),           // postMessage (artifact/embedded)
    listenBroadcastChannel(handleIncoming),           // cross-tab (CLI opens browser)
    startPolling(handleIncoming),                     // window global (CLI injection)
    listenHashChanges(handleIncoming),                // URL hash (passive, any platform)
    startHealthPolling((health) => store.getState().setOfficeHealth?.(health)),
    () => { if (polling.cleanup) polling.cleanup() }, // /api/status fallback
    () => {                                           // SSE push channel (+ pending retry)
      clearTimeout(sseRetryTimer)
      if (sseCleanupRef) sseCleanupRef()
    },
  ]

  return () => {
    torn = true
    cleanups.forEach(fn => fn())
    if (debounceTimer) clearTimeout(debounceTimer)
    if (stalenessTimer) clearTimeout(stalenessTimer)
    clearInterval(expiryInterval)
    resetMood()
  }
}

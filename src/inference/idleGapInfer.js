/**
 * #C — Idle-gap inference: close Pixel Agents' admitted heuristic gap.
 *
 * When an agent's status has not received a hook update for a long time,
 * infer a non-emitted Claude/Codex thinking state that the office should
 * still visualize:
 *
 *   working + no update for ≥ 45s   →  status = 'thinking'
 *       (Claude is in extended thinking, no PreToolUse fires meanwhile)
 *
 * Conservative on purpose: a normal 30-60s Bash test can produce no
 * intermediate events. The 45s threshold catches genuinely stalled work
 * while a 30s threshold (e.g. Pixel Agents-style) would misfire on every
 * test run. A blocked status remains blocked until a real lifecycle event
 * changes it; elapsed time alone cannot prove that permission is pending.
 *
 * Reversibility: any real hook event flows through `applyExternalStatus`
 * which simply overwrites the status; the inferred state has no marker
 * to clean up. Thrashing is prevented structurally: inference only fires
 * for 'working', so once a tick flips the status to 'thinking' the branch
 * no longer matches.
 *
 * lastUpdatedAt tracking: zustand subscribe captures every state change
 * to `agents`. We stamp the current time whenever an agent's status or
 * task field changes (not on position/behavior — those tick organically).
 *
 * Polling cadence: 10s. Coarser than #8 (5s) since the working threshold is
 * 45s, so fewer chances are needed and we save wakeups.
 *
 * rem-honest-office-events (2026-09-26): the update now carries the agent's own prior
 * externalStatus fields (task/label/activeFile/reasonCode/skill/hint) forward instead of
 * sending {agentId, status} alone — otherwise store.js's buildExtEntry wipes them to null on
 * every inferred tick. store.js also keeps `changedAt` unchanged and skips the new-bubble pop
 * for `source: 'idle-gap-infer'` updates, since a heuristic re-interpretation of silence is not
 * a fresh real signal.
 */

import { AGENT_CARRY_FIELDS } from '../utils/statusFields.js'

const WORKING_GAP_MS = 45_000   // 45s → thinking
const POLL_INTERVAL_MS = 10_000

// Map of agentId → last meaningful update timestamp. Survives across
// reactivity because the polling loop keeps a stable reference.
const lastUpdatedAt = new Map()

// rem-honest-office-events finding #2: an inferred update used to send ONLY {agentId, status}.
// store.js's buildExtEntry writes `u[f] || null` for every AGENT_CARRY_FIELDS entry, so
// task/label/activeFile/reasonCode/skill/hint were WIPED to null on every inference — even
// though nothing about the agent's real task changed, only how long it has been silent. Carry
// the agent's own prior externalStatus fields through so an inferred status change looks like
// exactly what it is: the SAME task, now visualized as a stall, not a fresh unrelated update.
function inferredUpdate(agentId, status, prevExt) {
  const u = { agentId, status }
  if (prevExt) {
    for (const f of AGENT_CARRY_FIELDS) {
      if (prevExt[f] != null) u[f] = prevExt[f]
    }
    if (prevExt.activeFileKey) u.activeFileKey = prevExt.activeFileKey
  }
  return u
}

function tick(store, opts, now = Date.now) {
  const t0 = now()
  const state = store.getState()
  const agents = state.agents
  const externalStatus = state.externalStatus || {}
  const updates = []
  for (const id of Object.keys(agents)) {
    const a = agents[id]
    if (!a) continue
    // Seed lastUpdatedAt for agents we havent seen before.
    if (!lastUpdatedAt.has(id)) {
      lastUpdatedAt.set(id, t0)
      continue
    }
    const elapsed = t0 - lastUpdatedAt.get(id)
    if (a.status === 'working' && elapsed >= opts.workingGapMs) {
      updates.push(inferredUpdate(id, 'thinking', externalStatus[id]))
    }
    // Once applyExternalStatus changes the status to 'thinking', the working
    // branch no longer matches on the next tick.
  }
  if (updates.length > 0) {
    // Route through applyExternalStatus so the inferred state passes through
    // the same pipeline as real hooks: behavior selection (decideBehavior with
    // classifyStatus mapping COGNITION/GATE families), mood engine event, etc.
    // The source marker tells downstream observers this was inferred.
    state.applyExternalStatus(updates, {
      source: 'idle-gap-infer',
      // No mood event for inferred — we dont want classifyStatus 'thinking' to
      // count toward rushing/frustrated/stuck patterns.
      hasWorkflow: false,
    })
    // Reset clocks for the inferred agents so we dont immediately re-infer.
    const t1 = opts.now()
    for (const u of updates) lastUpdatedAt.set(u.agentId, t1)
  }
}

/**
 * Internal: stamp lastUpdatedAt whenever an agent's status or task changes — not on
 * position/behavior, which movement rewrites many times a second. Values are compared per
 * agent, never joined into one string: a task may contain any character.
 */
function subscribeAgentUpdates(store, now = Date.now) {
  const seen = new Map()  // agentId → { status, task } last observed
  let prevAgents
  let prevExternal
  const scan = (state, stamp) => {
    const agents = state?.agents ?? {}
    // AVO-173: in production `task` lives on externalStatus, not on the agents slice, so a tool
    // change with status staying 'working' must reset the clock too.
    const externalStatus = state?.externalStatus
    if (agents === prevAgents && externalStatus === prevExternal) return
    prevAgents = agents
    prevExternal = externalStatus
    for (const id in agents) {
      const status = agents[id]?.status
      const task = externalStatus?.[id]?.task ?? agents[id]?.task ?? ''
      const last = seen.get(id)
      if (last && last.status === status && last.task === task) continue
      seen.set(id, { status, task })
      if (stamp) lastUpdatedAt.set(id, now())
    }
    // An evicted id may be reused by a later session: forget its clock now.
    for (const id of seen.keys()) {
      if (id in agents) continue
      seen.delete(id)
      lastUpdatedAt.delete(id)
    }
  }
  // The first scan only records, so the initial roster is not treated as newly changed.
  scan(store.getState(), false)
  return store.subscribe((state) => scan(state, true))
}

/**
 * Start idle-gap inference. Returns a stop function that clears both
 * the polling interval and the agent subscription.
 *
 * Options:
 *   workingGapMs   — gap before inferring 'thinking' (default 45000)
 *   intervalMs     — polling interval (default 10000)
 *   now            — clock injector for deterministic tests (default Date.now)
 */
export function startIdleGapInference(store, options = {}) {
  const opts = {
    workingGapMs: options.workingGapMs ?? WORKING_GAP_MS,
    intervalMs:   options.intervalMs   ?? POLL_INTERVAL_MS,
    now:          options.now           ?? Date.now,
  }
  if (typeof store?.getState !== 'function' || typeof store?.subscribe !== 'function') {
    return () => {}
  }
  if (typeof setInterval === 'undefined') {
    return () => {}
  }
  const unsubscribe = subscribeAgentUpdates(store, opts.now)
  // Seed lastUpdatedAt for all current agents so the very first tick doesnt
  // immediately fire on the agents that have been sitting idle since app boot.
  const t0 = opts.now()
  const seed = store.getState().agents
  if (seed) for (const id of Object.keys(seed)) lastUpdatedAt.set(id, t0)
  const intervalId = setInterval(() => tick(store, opts, opts.now), opts.intervalMs)
  return function stopIdleGapInference() {
    if (typeof clearInterval !== 'undefined') clearInterval(intervalId)
    if (typeof unsubscribe === 'function') unsubscribe()
    // Prune Map entries for agents no longer present in the store so
    // evicted/worktree agents don't accumulate across spawned instances (fix #3).
    const currentAgents = store.getState?.()?.agents ?? {}
    for (const agentId of lastUpdatedAt.keys()) {
      if (!(agentId in currentAgents)) lastUpdatedAt.delete(agentId)
    }
  }
}

/** Test helper: wipe internal state. */
export function _resetIdleGapState() {
  lastUpdatedAt.clear()
}

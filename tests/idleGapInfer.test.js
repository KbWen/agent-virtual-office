/**
 * #C — idle-gap inference tests.
 *
 * Covers:
 *   - working + ≥45s gap → status='thinking'
 *   - blocked remains blocked without new lifecycle evidence
 *   - non-stalled (< threshold) → no inference
 *   - hook update during stall resets the clock (no inference triggered)
 *   - infer routes through applyExternalStatus with source='idle-gap-infer'
 *   - already-inferred agents don't re-infer (no thrash)
 *   - stop function unsubscribes + clears interval
 *   - SSR / invalid store safety
 *
 * Uses fake timers + a minimal zustand-like store shim (real store would
 * pull in officeLife + behaviorEngine ticks which we don't want here).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  startIdleGapInference,
  _resetIdleGapState,
} from '../src/inference/idleGapInfer.js'
import { useOfficeStore } from '../src/systems/store.js'

// Minimal store shim — mimics zustand by putting applyExternalStatus IN state.
function makeStore(initialAgents = {}) {
  const applyExternalStatus = vi.fn((updates, meta) => {
    const agents = { ...state.agents }
    for (const u of updates) agents[u.agentId] = { ...(agents[u.agentId] || {}), status: u.status }
    state = { ...state, agents }
    notify()
  })
  let state = { agents: { ...initialAgents }, applyExternalStatus }
  const listeners = new Set()
  const notify = () => { for (const l of listeners) l(state) }
  return {
    getState: () => state,
    subscribe: (l) => { listeners.add(l); return () => listeners.delete(l) },
    setAgents: (next) => { state = { ...state, agents: { ...next } }; notify() },
    setAgentStatus: (id, status) => {
      state = { ...state, agents: { ...state.agents, [id]: { ...(state.agents[id] || {}), status } } }
      notify()
    },
    applyExternalStatus,  // expose at top level for assertions
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-05-29T13:00:00Z'))
  _resetIdleGapState()
})

afterEach(() => { vi.useRealTimers() })

describe('idleGapInfer — working → thinking inference', () => {
  it('working agent with no update for 45s → thinking', () => {
    const store = makeStore({ dev: { status: 'working', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(45000)
    expect(store.applyExternalStatus).toHaveBeenCalledTimes(1)
    expect(store.applyExternalStatus.mock.calls[0][0]).toEqual([{ agentId: 'dev', status: 'thinking' }])
    expect(store.applyExternalStatus.mock.calls[0][1].source).toBe('idle-gap-infer')
    stop()
  })

  it('working <45s does NOT infer', () => {
    const store = makeStore({ dev: { status: 'working', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(40000)
    expect(store.applyExternalStatus).not.toHaveBeenCalled()
    stop()
  })

  it('hook update during stall resets the clock — no inference', () => {
    const store = makeStore({ dev: { status: 'working', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(30000)
    // Simulate a real hook tick: status stays working but task changes (= real signal)
    store.setAgentStatus('dev', 'working')
    store.setAgents({ ...store.getState().agents, dev: { status: 'working', task: 'Read' } })
    vi.advanceTimersByTime(30000) // 30s more — total 60s but only 30s since last update
    expect(store.applyExternalStatus).not.toHaveBeenCalled()
    stop()
  })

  it('AVO-173: a tool change on externalStatus (production shape) resets the clock — no false thinking', () => {
    // Production: `task` lives on externalStatus[id], NOT on agents[id] (store.js applyExternalStatus
    // writes only status/behavior/expression to the agents slice). A tool change (Bash→Read) with
    // status staying 'working' must reset the clock so a busy agent is not mislabelled 'thinking'.
    // Fails before the fix (computeSig read agents[id].task, always undefined → no reset → infers).
    const apply = vi.fn()
    let state = {
      agents: { dev: { status: 'working' } },
      externalStatus: { dev: { task: 'Bash' } },
      applyExternalStatus: apply,
    }
    const listeners = new Set()
    const store = {
      getState: () => state,
      subscribe: (l) => { listeners.add(l); return () => listeners.delete(l) },
    }
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(30000)
    // Real hook tick: status unchanged on the agents slice, the TOOL changes on externalStatus only.
    state = { ...state, externalStatus: { dev: { task: 'Read' } } }
    for (const l of listeners) l(state)
    vi.advanceTimersByTime(30000) // 60s total, but only 30s since the tool change
    expect(apply).not.toHaveBeenCalled()
    stop()
  })

  it('keeps the same-file key on an inferred update (AVO-255)', () => {
    const prev = { task: 'Edit', activeFile: 'index.js', activeFileKey: '0123456789abcdef' }
    const store = makeStore({ dev: { status: 'working' } })
    const state = store.getState
    store.getState = () => ({ ...state(), externalStatus: { dev: prev } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(46000)
    expect(store.applyExternalStatus.mock.calls[0][0][0]).toMatchObject(prev)
    stop()
  })

  it('configurable threshold respected', () => {
    const store = makeStore({ dev: { status: 'working', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 500, workingGapMs: 5000 })
    vi.advanceTimersByTime(5000)
    expect(store.applyExternalStatus).toHaveBeenCalledTimes(1)
    stop()
  })
})

describe('idleGapInfer — blocked status needs lifecycle evidence', () => {
  it('keeps a blocked agent and its reason blocked beyond multiple 90s gaps', () => {
    const store = makeStore({ dev: { status: 'blocked', task: 'Bash', reasonCode: 'blocked-unknown' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(270000)
    expect(store.applyExternalStatus).not.toHaveBeenCalled()
    expect(store.getState().agents.dev).toMatchObject({ status: 'blocked', reasonCode: 'blocked-unknown' })
    stop()
  })

  it('blocked status does not trigger working → thinking inference', () => {
    const store = makeStore({ dev: { status: 'blocked', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(46000)
    // 45s exceeds workingGap but agent is blocked not working
    expect(store.applyExternalStatus).not.toHaveBeenCalled()
    stop()
  })
})

describe('idleGapInfer — no-op for non-target statuses', () => {
  it.each(['idle', 'done', 'thinking', 'awaiting-approval'])(
    'status=%s never triggers inference (already inferred or non-target)',
    (status) => {
      const store = makeStore({ dev: { status } })
      const stop = startIdleGapInference(store, { intervalMs: 1000 })
      vi.advanceTimersByTime(120000)
      expect(store.applyExternalStatus).not.toHaveBeenCalled()
      stop()
    }
  )
})

describe('idleGapInfer — multi-agent independence', () => {
  it('one working agent crosses threshold; another doesnt — only one infers', () => {
    const store = makeStore({
      dev: { status: 'working', task: 'Bash' },
      qa: { status: 'working', task: 'Read' },
    })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(30000) // not yet
    // Update qa to reset its clock
    store.setAgents({ ...store.getState().agents, qa: { status: 'working', task: 'Edit' } })
    vi.advanceTimersByTime(20000) // dev: 50s total, qa: 20s since update
    // dev should infer thinking, qa should not
    const calls = store.applyExternalStatus.mock.calls.filter(c => c[1]?.source === 'idle-gap-infer')
    expect(calls.length).toBe(1)
    expect(calls[0][0]).toEqual([{ agentId: 'dev', status: 'thinking' }])
    stop()
  })
})

describe('idleGapInfer — no thrash on inferred state', () => {
  it('after thinking inference, subsequent polls dont re-infer', () => {
    const store = makeStore({ dev: { status: 'working', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(45000) // First inference
    expect(store.applyExternalStatus).toHaveBeenCalledTimes(1)
    // Force agent status back to thinking (simulating applyExternalStatus result)
    store.setAgents({ ...store.getState().agents, dev: { status: 'thinking' } })
    vi.advanceTimersByTime(60000) // Another minute
    expect(store.applyExternalStatus).toHaveBeenCalledTimes(1) // still just 1
    stop()
  })
})

describe('idleGapInfer — lifecycle safety', () => {
  it('stop function clears interval — no further inferences', () => {
    const store = makeStore({ dev: { status: 'working', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    stop()
    vi.advanceTimersByTime(120000)
    expect(store.applyExternalStatus).not.toHaveBeenCalled()
  })

  it('invalid store argument returns no-op stop', () => {
    expect(() => startIdleGapInference(null)).not.toThrow()
    expect(() => startIdleGapInference({ getState: 'no' })).not.toThrow()
    const stop = startIdleGapInference({ getState: () => ({ agents: {} }) }) // missing subscribe
    expect(() => stop()).not.toThrow()
  })
})

describe('idleGapInfer — applyExternalStatus call meta', () => {
  it('marks source as idle-gap-infer and disables workflow meta', () => {
    const store = makeStore({ dev: { status: 'working', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(45000)
    const meta = store.applyExternalStatus.mock.calls[0][1]
    expect(meta.source).toBe('idle-gap-infer')
    expect(meta.hasWorkflow).toBe(false)
    stop()
  })
})

// ─── rem-honest-office-events finding #2: carry externalStatus fields forward ──────────────
// Production shape: task/label/reasonCode/etc. live on state.externalStatus[id], not
// state.agents[id] (AVO-173). Before the fix, the inferred update sent only {agentId, status},
// which store.js's buildExtEntry then wrote as `u[f] || null` for every carry field — wiping
// task/label/reasonCode/activeFile/skill to null even though nothing about the real task changed.
describe('idleGapInfer — carries externalStatus fields forward on inference (finding #2)', () => {
  it('an inferred working→thinking update carries task/label/reasonCode/activeFile/skill forward', () => {
    const apply = vi.fn()
    const state = {
      agents: { dev: { status: 'working' } },
      externalStatus: { dev: { task: 'Bash', label: 'Running tests', reasonCode: 'permission-denied', activeFile: 'foo.js', skill: 'tdd' } },
      applyExternalStatus: apply,
    }
    const listeners = new Set()
    const store = {
      getState: () => state,
      subscribe: (l) => { listeners.add(l); return () => listeners.delete(l) },
    }
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(45000)
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply.mock.calls[0][0]).toEqual([{
      agentId: 'dev', status: 'thinking',
      task: 'Bash', label: 'Running tests', reasonCode: 'permission-denied', activeFile: 'foo.js', skill: 'tdd',
    }])
    stop()
  })

  it('an agent with no prior externalStatus entry infers {agentId, status} only (no crash, no phantom fields)', () => {
    const store = makeStore({ dev: { status: 'working', task: 'Bash' } })  // no externalStatus at all
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(45000)
    expect(store.applyExternalStatus.mock.calls[0][0]).toEqual([{ agentId: 'dev', status: 'thinking' }])
    stop()
  })
})

// ─── Fix 3: stop() prunes evicted agent entries from lastUpdatedAt ────
describe('idleGapInfer — stop() prunes evicted agents (fix #3)', () => {
  it('stop() removes Map entries for agents no longer in the store', () => {
    // Start with two agents, then evict one before stopping.
    // After stop(), a second inference instance with only the remaining agent
    // should not carry phantom state from the evicted agent.
    const store = makeStore({
      dev: { status: 'working', task: 'Bash' },
      qa:  { status: 'working', task: 'Test' },
    })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(10000)

    // Evict 'qa' — store no longer has it
    store.setAgents({ dev: store.getState().agents.dev })
    stop()
    // The pruning in stopIdleGapInference() should have removed 'qa'.
    // Now start a fresh instance — it should seed only 'dev' and not re-infer 'qa'.
    const store2 = makeStore({ dev: { status: 'working', task: 'Bash' } })
    const stop2 = startIdleGapInference(store2, { intervalMs: 1000 })
    vi.advanceTimersByTime(45000)
    // Only dev should infer; qa phantom should not appear
    const inferCalls = store2.applyExternalStatus.mock.calls.filter(c => c[1]?.source === 'idle-gap-infer')
    expect(inferCalls.length).toBeGreaterThanOrEqual(1)
    const inferredIds = inferCalls.flatMap(c => c[0].map(u => u.agentId))
    expect(inferredIds).not.toContain('qa')
    stop2()
  })

  it('stop() is safe when no agents remain in the store', () => {
    const store = makeStore({ dev: { status: 'working', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    // Evict all agents
    store.setAgents({})
    expect(() => stop()).not.toThrow()
  })
})

describe('idle-gap inference — a guess never extends expiry (AVO-244)', () => {
  const apply = (updates, meta) => useOfficeStore.getState().applyExternalStatus(updates, meta)
  const expiresAt = () => useOfficeStore.getState().externalStatus.dev.expiresAt
  const inferred = { source: 'idle-gap-infer', hasWorkflow: false }

  beforeEach(() => useOfficeStore.setState({ externalStatus: {} }))

  it('keeps the expiry the last real signal set', () => {
    apply([{ agentId: 'dev', status: 'working', task: 'Bash' }])
    const real = expiresAt()
    vi.advanceTimersByTime(60_000)
    apply([{ agentId: 'dev', status: 'thinking', task: 'Bash' }], inferred)
    expect(useOfficeStore.getState().externalStatus.dev.status).toBe('thinking')
    expect(expiresAt()).toBe(real)
  })

  it('a later real signal still moves it', () => {
    apply([{ agentId: 'dev', status: 'working', task: 'Bash' }])
    apply([{ agentId: 'dev', status: 'thinking', task: 'Bash' }], inferred)
    vi.advanceTimersByTime(60_000)
    apply([{ agentId: 'dev', status: 'working', task: 'Edit' }])
    expect(expiresAt()).toBe(Date.now() + 300_000)
  })

  it('gets the normal expiry when there is no earlier entry', () => {
    apply([{ agentId: 'dev', status: 'thinking' }], inferred)
    expect(expiresAt()).toBe(Date.now() + 300_000)
  })
})

// BUG-23: the old `id:status:task;` string signature split on any ';' inside a task.
describe('idleGapInfer — task text never changes how agents are told apart', () => {
  it.each([';', '|', '=', '\n', ':'])('a task change after %j still resets the clock', (sep) => {
    const store = makeStore({ dev: { status: 'working', task: `grep a${sep}b` } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(30000)
    store.setAgents({ dev: { status: 'working', task: `grep a${sep}c` } })
    vi.advanceTimersByTime(30000)
    expect(store.applyExternalStatus).not.toHaveBeenCalled()
    stop()
  })

  it('a task that looks like another agent\'s signature does not hide that agent\'s changes', () => {
    const store = makeStore({
      qa: { status: 'working', task: 'Read' },
      dev: { status: 'working', task: 'x;qa:working:y' },
    })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(30000)
    store.setAgents({ ...store.getState().agents, qa: { status: 'working', task: 'Edit' } })
    vi.advanceTimersByTime(20000)
    const inferred = store.applyExternalStatus.mock.calls.flatMap((c) => c[0].map((u) => u.agentId))
    expect(inferred).toEqual(['dev'])
    stop()
  })

  it('an id evicted and reused starts a fresh clock', () => {
    const store = makeStore({ 'wt~dev': { status: 'working', task: 'Bash' } })
    const stop = startIdleGapInference(store, { intervalMs: 1000 })
    vi.advanceTimersByTime(40000)
    store.setAgents({})
    vi.advanceTimersByTime(100000)
    store.setAgents({ 'wt~dev': { status: 'working', task: 'Bash' } })
    vi.advanceTimersByTime(44000)
    expect(store.applyExternalStatus).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2000)
    expect(store.applyExternalStatus).toHaveBeenCalledTimes(1)
    stop()
  })
})

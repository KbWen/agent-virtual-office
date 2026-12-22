import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Timestamps here MUST be built with the local-time constructor `new Date(y, m, d, …)`.
// The ledger derives `dayKey` from the LOCAL date, so a fixed-offset ISO literal
// (`…T12:00:00+08:00`) only lands on the hardcoded '2026-04-08' dayKey on machines whose
// TZ is UTC+8 — elsewhere it silently rolls the ledger to the previous/next day and the
// day-rollover and replay-guard cases fail. Reported from a UTC-7 host in #201.

const { countAgentDoneToday, inspectorTaskLabel, stateDurationLabel } = await import('../src/components/agentInspectorModel.js')
const { useOfficeStore } = await import('../src/systems/store.js')

describe('inspectorTaskLabel — task line for the inspector', () => {
  it('prefers the rich human label when present', () => {
    expect(inspectorTaskLabel({ label: '✏️ 改 App.jsx', task: 'Edit' })).toBe('✏️ 改 App.jsx')
    expect(inspectorTaskLabel({ label: '❌ npm test failed', task: 'Bash' })).toBe('❌ npm test failed')
  })

  it('collapses a label-less raw MCP task (hash-bridge channel) instead of echoing the wire form', () => {
    expect(inspectorTaskLabel({ task: 'mcp__notion__create_page' })).toMatch(/^notion::/)
    expect(inspectorTaskLabel({ task: 'mcp__Claude_Preview__preview_eval' }))
      .toBe('Claude_Preview::preview_eval')
  })

  it('collapses a label-less built-in task to its short name', () => {
    expect(inspectorTaskLabel({ task: 'NotebookEdit' })).toBe('Notebook')
  })

  it('returns null when there is no external status or neither label nor task', () => {
    expect(inspectorTaskLabel(null)).toBeNull()
    expect(inspectorTaskLabel(undefined)).toBeNull()
    expect(inspectorTaskLabel({})).toBeNull()
    expect(inspectorTaskLabel({ status: 'working' })).toBeNull()
  })
})

async function renderInspectorWithMocks(overrides = {}) {
  vi.resetModules()
  vi.doMock('../src/utils/formatTime', () => ({
    formatTimeAgo: () => '1m',
  }))

  vi.doMock('../src/systems/store.js', () => {
    const mockState = {
      selectedAgent: 'dev',
      agents: {
        dev: {
          id: 'dev',
          color: '#ff66aa',
          status: 'working',
          behavior: 'typing',
          isMoving: false,
          position: { x: 120, y: 180 },
          targetPosition: { x: 120, y: 180 },
        },
      },
      externalStatus: {},
      statusSource: 'organic',
      integrationSource: null,
      activityLog: [],
      eventFeed: [],
      dailyDoneLedger: {
        dayKey: '2026-04-08',
        counts: {},
        seenEventKeys: [],
      },
      mood: 'smooth',
      activeWorkflow: 'Review',
      clearSelectedAgent: () => {},
      // REV-01: the inspector clamps inside the live viewBox; full office here.
      sceneBounds: { minX: 0, minY: 0, w: 800, h: 560 },
      ...overrides,
    }

    return {
      STATUS_COLORS: {
        idle: '#999',
        working: '#00f',
        done: '#0a0',
        blocked: '#f00',
        planning: '#8B7FD6',
      },
      useOfficeStore: (selector) => selector(mockState),
    }
  })

  vi.doMock('../src/i18n.js', () => ({
    charName: () => 'Developer',
    agentDisplayName: () => 'Developer',
    behaviorLabel: () => 'Typing',
    useLocale: () => 'en',
    t: (path, fallback) => {
      const labels = {
        'statusLabels.working': 'Working',
        'moodLabels.smooth': 'Smooth',
        'inspector.doneToday': 'Done today',
        'inspector.mood': 'Mood',
        'inspector.activeWorkflow': 'Workflow',
      }
      return labels[path] ?? fallback ?? path
    },
  }))

  const { renderToStaticMarkup } = await import('react-dom/server')
  const { default: AgentInspector } = await import('../src/components/AgentInspector.jsx')

  return renderToStaticMarkup(
    React.createElement(
      'svg',
      null,
      React.createElement(AgentInspector),
    ),
  )
}

describe('AgentInspector', () => {
  beforeEach(() => {
    const state = useOfficeStore.getState()
    useOfficeStore.setState({
      selectedAgent: 'dev',
      mood: 'smooth',
      activeWorkflow: 'Review',
      externalStatus: {},
      statusSource: 'organic',
      integrationSource: null,
      activityLog: [],
      dailyDoneLedger: {
        dayKey: '2026-04-08',
        counts: {},
        seenEventKeys: [],
      },
      agents: {
        ...state.agents,
        dev: {
          ...state.agents.dev,
          status: 'working',
          behavior: 'typing',
          isMoving: false,
          position: { x: 120, y: 180 },
          targetPosition: { x: 120, y: 180 },
        },
      },
    })
  })

  it('counts only same-day done events for the selected agent', () => {
    const now = new Date(2026, 3, 8, 18, 0, 0).getTime()

    expect(countAgentDoneToday([
      { agentId: 'dev', type: 'status', status: 'done', timestamp: now - 1_000, message: 'Finished step' },
      { agentId: 'dev', type: 'status', status: 'done', timestamp: now - 3_600_000, message: 'Another done' },
      { agentId: 'dev', type: 'status', status: 'working', timestamp: now - 2_000, message: 'Still working' },
      { agentId: 'qa', type: 'status', status: 'done', timestamp: now - 2_000, message: 'Other agent' },
      { agentId: 'dev', type: 'status', status: 'done', timestamp: new Date(2026, 3, 7, 23, 0, 0).getTime(), message: 'Yesterday' },
    ], 'dev', now)).toBe(2)
  })

  it('reads same-day done counts from the durable ledger when available', () => {
    const now = new Date(2026, 3, 8, 18, 0, 0).getTime()

    expect(countAgentDoneToday({
      dayKey: '2026-04-08',
      counts: { dev: 3, qa: 1 },
      seenEventKeys: ['claude-cli:101:dev'],
    }, 'dev', now)).toBe(3)
  })

  it('records status metadata on activity log entries created from external status updates', () => {
    useOfficeStore.getState().applyExternalStatus([
      { agentId: 'dev', status: 'done', label: 'Finished step', task: 'Edit' },
    ])

    expect(useOfficeStore.getState().activityLog[0]).toMatchObject({
      agentId: 'dev',
      type: 'status',
      status: 'done',
      message: 'Finished step',
    })
  })

  it('dedupes replayed done events when counting durable same-day completions', () => {
    useOfficeStore.setState({
      externalStatus: {
        dev: { status: 'done', task: 'Edit', label: 'Finished step', expiresAt: Date.now() + 10_000 },
      },
      dailyDoneLedger: {
        dayKey: '2026-04-08',
        counts: { dev: 1 },
        seenEventKeys: ['claude-cli:9001:dev'],
      },
    })

    useOfficeStore.getState().applyExternalStatus([
      { agentId: 'dev', status: 'done', label: 'Finished step', task: 'Edit' },
    ], {
      source: 'claude-cli',
      seq: '9001',
      now: new Date(2026, 3, 8, 18, 0, 0).getTime(),
    })

    expect(useOfficeStore.getState().dailyDoneLedger).toMatchObject({
      dayKey: '2026-04-08',
      counts: { dev: 1 },
    })

    useOfficeStore.getState().applyExternalStatus([
      { agentId: 'dev', status: 'done', label: 'Still done', task: 'Edit' },
    ], {
      source: 'claude-cli',
      seq: '9002',
      now: new Date(2026, 3, 8, 18, 5, 0).getTime(),
    })

    expect(useOfficeStore.getState().dailyDoneLedger).toMatchObject({
      dayKey: '2026-04-08',
      counts: { dev: 1 },
    })

    useOfficeStore.setState({
      externalStatus: {
        dev: { status: 'working', task: 'Edit', label: 'Back to work', expiresAt: Date.now() + 10_000 },
      },
    })

    useOfficeStore.getState().applyExternalStatus([
      { agentId: 'dev', status: 'done', label: 'Merged fix', task: 'Edit' },
    ], {
      source: 'claude-cli',
      seq: '9002',
      now: new Date(2026, 3, 8, 18, 10, 0).getTime(),
    })

    expect(useOfficeStore.getState().dailyDoneLedger).toMatchObject({
      dayKey: '2026-04-08',
      counts: { dev: 2 },
    })
  })

  it('grows deskItemCount on a fresh done event, keyed to the base role item', () => {
    // Growth system: a deduplicated fresh done event accumulates one desk item.
    // dev → 'coffee'. Reset the agent to a clean baseline first.
    const base = useOfficeStore.getState().agents
    useOfficeStore.setState({
      agents: {
        ...base,
        dev: { ...base.dev, status: 'idle', inGroupEvent: false, deskItemCount: { coffee: 0, sticky: 0, books: 0 } },
        arch: { ...base.arch, status: 'idle', inGroupEvent: false, deskItemCount: { coffee: 0, sticky: 0, books: 0 } },
      },
      externalStatus: {},
      dailyDoneLedger: { dayKey: '2026-04-08', counts: {}, seenEventKeys: [] },
    })
    const now = new Date(2026, 3, 8, 12, 0, 0).getTime()

    useOfficeStore.getState().applyExternalStatus(
      [{ agentId: 'dev', status: 'done', task: 'Edit', label: 'fix' }],
      { source: 'claude-cli', seq: 'g1', now },
    )
    expect(useOfficeStore.getState().agents.dev.deskItemCount.coffee).toBe(1)

    // arch → 'books'. A done for arch grows books, not coffee.
    useOfficeStore.getState().applyExternalStatus(
      [{ agentId: 'arch', status: 'done', task: 'Edit', label: 'design' }],
      { source: 'claude-cli', seq: 'g2', now },
    )
    expect(useOfficeStore.getState().agents.arch.deskItemCount.books).toBe(1)
    expect(useOfficeStore.getState().agents.arch.deskItemCount.coffee).toBe(0)
  })

  it('does NOT grow deskItemCount on a replayed (already-seen) done event', () => {
    const base = useOfficeStore.getState().agents
    useOfficeStore.setState({
      agents: {
        ...base,
        dev: { ...base.dev, status: 'done', inGroupEvent: false, deskItemCount: { coffee: 5, sticky: 0, books: 0 } },
      },
      externalStatus: {
        dev: { status: 'done', task: 'Edit', label: 'fix', expiresAt: Date.now() + 10_000 },
      },
      dailyDoneLedger: { dayKey: '2026-04-08', counts: { dev: 5 }, seenEventKeys: ['claude-cli:seen:dev'] },
    })
    const now = new Date(2026, 3, 8, 12, 0, 0).getTime()

    // Same eventKey as already-seen → shouldCount is false → no growth.
    useOfficeStore.getState().applyExternalStatus(
      [{ agentId: 'dev', status: 'done', task: 'Edit', label: 'fix' }],
      { source: 'claude-cli', seq: 'seen', now },
    )
    expect(useOfficeStore.getState().agents.dev.deskItemCount.coffee).toBe(5)
  })

  it('grows deskItemCount for a dynamic worktree (composite) agent under its base role item', () => {
    useOfficeStore.setState({
      externalStatus: {},
      dailyDoneLedger: { dayKey: '2026-04-08', counts: {}, seenEventKeys: [] },
    })
    const now = new Date(2026, 3, 8, 12, 0, 0).getTime()

    useOfficeStore.getState().applyExternalStatus(
      [{ agentId: 'feat-x~dev', status: 'done', task: 'Edit', label: 'fix', session: 'feat-x' }],
      { source: 'multi-session', seq: 'c1', now },
    )
    const dyn = useOfficeStore.getState().agents['feat-x~dev']
    expect(dyn).toBeTruthy()
    // baseRole 'dev' → 'coffee'.
    expect(dyn.deskItemCount.coffee).toBe(1)
    // Ledger counts are keyed by the FULL composite id (each worktree agent is distinct).
    expect(useOfficeStore.getState().dailyDoneLedger.counts['feat-x~dev']).toBe(1)
  })

  it('clears integration source metadata when the last external agent is removed', () => {
    useOfficeStore.setState({
      externalStatus: {
        dev: { status: 'working', task: 'Edit', label: 'Back to work', expiresAt: Date.now() + 10_000 },
      },
      statusSource: 'external',
      integrationSource: 'codex-app',
      activeWorkflow: 'Codex App Bridge',
    })

    useOfficeStore.getState().clearExternalStatus('dev')

    expect(useOfficeStore.getState()).toMatchObject({
      externalStatus: {},
      statusSource: 'organic',
      integrationSource: null,
      activeWorkflow: null,
    })
  })

  it('renders today-done, mood, and active workflow details when present', async () => {
    const today = new Date()
    const dayKey = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, '0'),
      String(today.getDate()).padStart(2, '0'),
    ].join('-')
    const markup = await renderInspectorWithMocks({
      activityLog: [],
      dailyDoneLedger: {
        dayKey,
        counts: { dev: 2 },
        seenEventKeys: ['claude-cli:1:dev', 'claude-cli:2:dev'],
      },
    })

    expect(markup).toContain('Done today')
    expect(markup).toContain('>2</text>')
    expect(markup).toContain('Mood')
    expect(markup).toContain('Smooth')
    expect(markup).toContain('Workflow')
    expect(markup).toContain('Review')
  })

  it('keeps confirmed history visible after ambient activity while retaining current behavior', async () => {
    const ambient = Array.from({ length: 50 }, (_, i) => ({
      id: `ambient-${i}`,
      agentId: 'dev',
      type: 'behavior',
      message: `Ambient update ${i}`,
      timestamp: Date.now() - i,
      origin: 'organic',
    }))
    const confirmed = {
      id: 'confirmed-dev',
      agentId: 'dev',
      type: 'status',
      status: 'done',
      message: 'Confirmed done',
      timestamp: Date.now() - 1000,
      origin: 'hook',
    }
    const markup = await renderInspectorWithMocks({
      activityLog: ambient,
      eventFeed: [confirmed],
    })

    expect(markup).toContain('Confirmed done')
    expect(markup).toContain('Typing')
    expect(markup).not.toContain('Ambient update')
  })

  it('hides the workflow row when no active workflow is set', async () => {
    const markup = await renderInspectorWithMocks({ activeWorkflow: null })

    expect(markup).not.toContain('Workflow')
  })
})

// ─── countAgentDoneToday — edge cases ────────────────────────────────
describe('countAgentDoneToday — edge cases', () => {
  // Use the local-time constructor (y, m, d, h, m, s) so NOW and TODAY_START
  // are computed in the SAME timezone as the function under test. The previous
  // ISO string with explicit `+08:00` offset only matched the function's
  // local-computed startOfDay on machines whose local TZ was UTC+8 — CI runs
  // in UTC and tripped the boundary test. Local-time constructor is
  // timezone-agnostic by construction.
  const NOW = new Date(2026, 3, 8, 18, 0, 0).getTime()         // local 2026-04-08 18:00
  const TODAY_START = new Date(2026, 3, 8, 0, 0, 0).getTime()  // local 2026-04-08 00:00

  it('ledger with wrong dayKey → returns 0 (stale ledger from yesterday)', () => {
    expect(countAgentDoneToday({
      dayKey: '2026-04-07',
      counts: { dev: 5 },
      seenEventKeys: [],
    }, 'dev', NOW)).toBe(0)
  })

  it('ledger with correct dayKey but agentId not in counts → returns 0', () => {
    expect(countAgentDoneToday({
      dayKey: '2026-04-08',
      counts: { qa: 2 },
      seenEventKeys: [],
    }, 'dev', NOW)).toBe(0)
  })

  it('ledger with null counts → returns 0', () => {
    expect(countAgentDoneToday({
      dayKey: '2026-04-08',
      counts: null,
      seenEventKeys: [],
    }, 'dev', NOW)).toBe(0)
  })

  it('null activityLog → returns 0', () => {
    expect(countAgentDoneToday(null, 'dev', NOW)).toBe(0)
  })

  it('undefined activityLog → returns 0', () => {
    expect(countAgentDoneToday(undefined, 'dev', NOW)).toBe(0)
  })

  it('empty array → returns 0', () => {
    expect(countAgentDoneToday([], 'dev', NOW)).toBe(0)
  })

  it('timestamp exactly at startOfDay boundary is counted (inclusive)', () => {
    expect(countAgentDoneToday([
      { agentId: 'dev', type: 'status', status: 'done', timestamp: TODAY_START },
    ], 'dev', NOW)).toBe(1)
  })

  it('timestamp 1ms before startOfDay is NOT counted', () => {
    expect(countAgentDoneToday([
      { agentId: 'dev', type: 'status', status: 'done', timestamp: TODAY_START - 1 },
    ], 'dev', NOW)).toBe(0)
  })

  it('mixed valid/invalid entries: only correct agentId + type + status + today counted', () => {
    expect(countAgentDoneToday([
      { agentId: 'dev', type: 'status', status: 'done',    timestamp: NOW - 1000 },  // ✓
      { agentId: 'qa',  type: 'status', status: 'done',    timestamp: NOW - 1000 },  // wrong agent
      { agentId: 'dev', type: 'event',  status: 'done',    timestamp: NOW - 1000 },  // wrong type
      { agentId: 'dev', type: 'status', status: 'working', timestamp: NOW - 1000 },  // wrong status
      { agentId: 'dev', type: 'status', status: 'done',    timestamp: NOW - 90000000 }, // yesterday
      null,                                                                             // null entry
      { agentId: 'dev', type: 'status', status: 'done',    timestamp: 'bad' },        // bad timestamp
    ], 'dev', NOW)).toBe(1)
  })
})

// ─── applyExternalStatus — day rollover ──────────────────────────────
describe('store — dailyDoneLedger day rollover via applyExternalStatus', () => {
  it('crossing midnight resets ledger dayKey, counts, and all deskItemCounts', () => {
    const base = useOfficeStore.getState().agents
    useOfficeStore.setState({
      agents: {
        ...base,
        dev: { ...base.dev, status: 'idle', inGroupEvent: false, deskItemCount: { coffee: 4, sticky: 1, books: 0 } },
      },
      externalStatus: {},
      dailyDoneLedger: { dayKey: '2026-04-08', counts: { dev: 4 }, seenEventKeys: ['claude-cli:x:dev'] },
    })

    const nextDayNow = new Date(2026, 3, 9, 9, 0, 0).getTime()
    useOfficeStore.getState().applyExternalStatus(
      [{ agentId: 'dev', status: 'done', task: 'Edit', label: 'New day work' }],
      { source: 'claude-cli', seq: 'nd1', now: nextDayNow },
    )

    const state = useOfficeStore.getState()
    // Ledger rolled to the new day.
    expect(state.dailyDoneLedger.dayKey).toBe('2026-04-09')
    // Fresh done on the new day is counted as 1 (reset from 4, then +1 for this event).
    expect(state.dailyDoneLedger.counts.dev).toBe(1)
    // deskItemCount resets to 0 at midnight, then this fresh 'done' increments dev's
    // coffee by 1 — so coffee ends at 1 (not 4) and sticky ends at 0 (was 1, reset).
    expect(state.agents.dev.deskItemCount.coffee).toBe(1)  // reset to 0, then +1 for fresh done
    expect(state.agents.dev.deskItemCount.sticky).toBe(0)  // was 1, reset to 0, not incremented
  })
})

// ─── STATUS_COLORS planning entry (AVO-132) ──────────────────────────
describe('STATUS_COLORS — planning entry (AVO-132)', () => {
  it('has a planning entry in STATUS_COLORS', async () => {
    const { STATUS_COLORS } = await import('../src/systems/constants.js')
    expect(STATUS_COLORS.planning).toBeDefined()
    expect(STATUS_COLORS.planning).toMatch(/^#/)
  })

  it('planning color is distinct from working, blocked, done, and idle', async () => {
    const { STATUS_COLORS } = await import('../src/systems/constants.js')
    const { planning, working, blocked, done, idle } = STATUS_COLORS
    expect(planning).not.toBe(working)
    expect(planning).not.toBe(blocked)
    expect(planning).not.toBe(done)
    expect(planning).not.toBe(idle)
  })
})

describe('STATUS_COLORS — awaiting-approval entry (AVO-167)', () => {
  it('has an awaiting-approval entry distinct from every other status colour', async () => {
    const { STATUS_COLORS } = await import('../src/systems/constants.js')
    const c = STATUS_COLORS['awaiting-approval']
    expect(c).toBeDefined()
    expect(c).toMatch(/^#/)
    for (const other of ['working', 'blocked', 'done', 'idle', 'planning']) {
      expect(c).not.toBe(STATUS_COLORS[other])
    }
  })
})

describe('stateDurationLabel — inline waiting-state duration (AVO-169)', () => {
  it('returns a compact duration for blocked/awaiting-approval once past 30s', () => {
    const now = Date.now()
    expect(stateDurationLabel('blocked', now - 120_000, now)).toBe('2m')
    expect(stateDurationLabel('awaiting-approval', now - 45_000, now)).toBe('45s')
  })
  it('returns null below the 30s floor (no noise)', () => {
    const now = Date.now()
    expect(stateDurationLabel('blocked', now - 10_000, now)).toBeNull()
    expect(stateDurationLabel('awaiting-approval', now - 29_000, now)).toBeNull()
  })
  it('returns null for non-waiting statuses', () => {
    const now = Date.now()
    expect(stateDurationLabel('working', now - 120_000, now)).toBeNull()
    expect(stateDurationLabel('idle', now - 120_000, now)).toBeNull()
    expect(stateDurationLabel('done', now - 120_000, now)).toBeNull()
  })
  it('never fabricates a duration when changedAt is missing/invalid', () => {
    const now = Date.now()
    expect(stateDurationLabel('blocked', null, now)).toBeNull()
    expect(stateDurationLabel('blocked', undefined, now)).toBeNull()
    expect(stateDurationLabel('blocked', NaN, now)).toBeNull()
  })
})

// ─── AgentInspector — planning status render (AVO-132) ───────────────
describe('AgentInspector — planning status', () => {
  it('renders the planning emoji and violet color when status is planning', async () => {
    const markup = await renderInspectorWithMocks({
      agents: {
        dev: {
          id: 'dev',
          color: '#ff66aa',
          status: 'planning',
          behavior: 'thinking',
          isMoving: false,
          position: { x: 120, y: 180 },
          targetPosition: { x: 120, y: 180 },
        },
      },
    })

    // Brain emoji for planning
    expect(markup).toContain('🧠')
    // Planning color is used (from mocked STATUS_COLORS)
    expect(markup).toContain('#8B7FD6')
  })

  it('falls back to agent color when STATUS_COLORS has no entry for status', async () => {
    vi.resetModules()
    vi.doMock('../src/utils/formatTime', () => ({ formatTimeAgo: () => '1m' }))

    vi.doMock('../src/systems/store.js', () => {
      const mockState = {
        selectedAgent: 'dev',
        agents: {
          dev: {
            id: 'dev',
            color: '#AABBCC',
            status: 'unknown_future_status',
            behavior: 'idle',
            isMoving: false,
            position: { x: 0, y: 0 },
            targetPosition: { x: 0, y: 0 },
          },
        },
        externalStatus: {},
        activityLog: [],
        eventFeed: [],
        dailyDoneLedger: { dayKey: '2026-04-08', counts: {}, seenEventKeys: [] },
        mood: 'normal',
        activeWorkflow: null,
        clearSelectedAgent: () => {},
        sceneBounds: { minX: 0, minY: 0, w: 800, h: 560 },
      }
      return {
        // Intentionally omit 'unknown_future_status' from STATUS_COLORS to test fallback
        STATUS_COLORS: { idle: '#999', working: '#00f', done: '#0a0', blocked: '#f00', planning: '#8B7FD6' },
        useOfficeStore: (selector) => selector(mockState),
      }
    })

    vi.doMock('../src/i18n.js', () => ({
      charName: () => 'Developer',
      agentDisplayName: () => 'Developer',
      behaviorLabel: () => 'Idle',
      useLocale: () => 'en',
      t: (path, fallback) => fallback ?? path,
    }))

    const { renderToStaticMarkup } = await import('react-dom/server')
    const { default: AgentInspector } = await import('../src/components/AgentInspector.jsx')

    const markup = renderToStaticMarkup(
      React.createElement('svg', null, React.createElement(AgentInspector)),
    )

    // Fallback to agent color (#AABBCC) when status has no STATUS_COLORS entry
    expect(markup).toContain('#AABBCC')
  })
})

// AVO-213 — predictable keyboard focus path. The effects need a real DOM (verified live in a
// browser); here the markup contract and the focus helpers are pinned with a tiny fake document.
describe('AgentInspector focus path (AVO-213)', () => {
  it('renders as a named dialog that can take programmatic focus, plus a close button', async () => {
    const markup = await renderInspectorWithMocks()
    expect(markup).toMatch(/role="dialog"[^>]*aria-label="Developer"/)
    expect(markup).toMatch(/role="dialog"[^>]*tabindex="-1"/i)
    expect(markup).toContain('aria-label="Close inspector"')
  })

  function makeDom() {
    const body = { name: 'body' }
    const agent = { name: 'agent', attrs: { 'data-agent-id': 'dev' }, getAttribute(k) { return this.attrs[k] ?? null }, focus() { doc.activeElement = this } }
    const closeBtn = { name: 'close', focus() { doc.activeElement = this } }
    const dialog = { name: 'dialog', contains(el) { return el === this || el === closeBtn }, focus() { doc.activeElement = this } }
    const nodes = [body, agent]
    const doc = {
      body, documentElement: { name: 'html' }, activeElement: agent,
      contains: (el) => nodes.includes(el),
      querySelector: (sel) => (sel === '[data-agent-id="dev"]' ? agent : null),
    }
    return { doc, agent, dialog, closeBtn, nodes }
  }

  it('Enter on an agent: opener is the focused agent and focus moves into the dialog', async () => {
    const { findInspectorOpener, focusElement } = await import('../src/components/inspectorFocus.js')
    const { doc, agent, dialog } = makeDom()
    expect(findInspectorOpener(doc, 'dev')).toBe(agent)
    focusElement(dialog)
    expect(dialog.contains(doc.activeElement)).toBe(true)
  })

  it('Escape / close button: focus returns to the originating agent', async () => {
    const { findInspectorOpener, focusElement, restoreInspectorFocus } = await import('../src/components/inspectorFocus.js')
    for (const via of ['dialog', 'closeBtn']) {
      const { doc, agent, dialog, closeBtn } = makeDom()
      const opener = findInspectorOpener(doc, 'dev')
      focusElement(dialog)
      if (via === 'closeBtn') closeBtn.focus()
      expect(restoreInspectorFocus(doc, opener, dialog)).toBe(true)
      expect(doc.activeElement).toBe(agent)
    }
  })

  it('does not restore when the opener left the DOM or focus moved elsewhere on purpose', async () => {
    const { restoreInspectorFocus } = await import('../src/components/inspectorFocus.js')
    const gone = makeDom()
    gone.doc.activeElement = gone.doc.body
    gone.nodes.splice(gone.nodes.indexOf(gone.agent), 1)
    expect(restoreInspectorFocus(gone.doc, gone.agent, gone.dialog)).toBe(false)

    const moved = makeDom()
    moved.doc.activeElement = { name: 'other-input' }
    expect(restoreInspectorFocus(moved.doc, moved.agent, moved.dialog)).toBe(false)
    expect(moved.doc.activeElement.name).toBe('other-input')
  })

  it('finds the opener by data-agent-id when the agent is not the active element (mouse open)', async () => {
    const { findInspectorOpener } = await import('../src/components/inspectorFocus.js')
    const { doc, agent } = makeDom()
    doc.activeElement = doc.body
    expect(findInspectorOpener(doc, 'dev')).toBe(agent)
  })
})

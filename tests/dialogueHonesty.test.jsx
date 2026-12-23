// Dialogue and signal honesty (BUG-3, HON-1, HON-2). spec_ref: dialogue-interaction-layer AC-S1b/S1c/R1a
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import en from '../src/locales/en.json'
import { makeMulberry32, __setRng, resetRng } from '../src/systems/rng.js'

// A minimal hook runner: enough to run OfficePet's effects without a DOM.
const hooks = { cells: [], i: 0, effects: [] }
vi.mock('react', async (importOriginal) => {
  const real = await importOriginal()
  const cell = (make) => { const i = hooks.i++; return hooks.cells[i] ?? (hooks.cells[i] = make()) }
  return {
    ...real,
    useRef: (v) => cell(() => ({ current: v })),
    useState: (v) => { const c = cell(() => ({ v })); return [c.v, (n) => { c.v = typeof n === 'function' ? n(c.v) : n }] },
    useEffect: (fn, deps) => {
      const c = cell(() => ({ deps: null }))
      if (!c.deps || !deps || deps.some((d, k) => !Object.is(d, c.deps[k]))) { c.deps = deps; hooks.effects.push(fn) }
    },
  }
})
const fired = { celebrate: 0 }
let flagCalls = 0
vi.mock('../src/components/useTransientFlag.js', () => {
  const celebrate = () => { fired.celebrate++ }
  const other = () => {}
  // OfficePet declares: celebrate, alert, petted — in that order.
  return { useTransientFlag: () => [false, flagCalls++ % 3 === 0 ? celebrate : other] }
})
vi.mock('../src/components/useCozyInteractions.js', () => ({ useCozyInteractions: () => false }))
vi.mock('../src/i18n.js', async (importOriginal) => ({ ...(await importOriginal()), useLocale: () => 'en' }))
vi.mock('../src/systems/store.js', async (importOriginal) => {
  const real = await importOriginal()
  const useOfficeStore = (selector) => selector(real.useOfficeStore.getState())
  Object.assign(useOfficeStore, real.useOfficeStore)
  return { ...real, useOfficeStore }
})

const { useOfficeStore, __clearStoreFallbackPicks } = await import('../src/systems/store.js')
const { generateContextBubble } = await import('../src/systems/contextBubble.js')
const { getNextBehavior, __clearRecentPicks } = await import('../src/systems/behaviorEngine.js')
const { default: OfficePet } = await import('../src/components/OfficePet.jsx')

const ROLES = ['pm', 'arch', 'dev', 'qa', 'ops', 'res', 'gate', 'designer', 'worker', 'planner', 'checker']
const notWork = /^(gossip|react-colleague-)/
// Every context line that speaks about the agent's own work.
const OWN_WORK = new Set(Object.entries(en.contextBubbles).filter(([k]) => !notWork.test(k)).flatMap(([, v]) => v)
  .concat(en.bubbles['working-status']).map((s) => s.replace(/\s*\{ctx\}\s*/g, '')))
const WORK_CLAIMS = new Set(['working-status', 'typing', 'done', 'gate-verify'].flatMap((k) => en.bubbles[k]).filter((s) => !en.bubbles.thinking.includes(s)))

const store = () => useOfficeStore.getState()
const apply = (updates, meta) => store().applyExternalStatus(updates, meta)
const dev = () => store().agents.dev

beforeEach(() => {
  store().clearExternalStatus()
  useOfficeStore.setState((s) => ({
    agents: Object.fromEntries(Object.entries(s.agents).map(([id, a]) => [id, { ...a, status: 'idle', bubble: null, inGroupEvent: false }])),
  }))
  __setRng(makeMulberry32(0x289))
  __clearStoreFallbackPicks()
  __clearRecentPicks()
})
afterEach(() => resetRng())

describe('BUG-3: idle agents never say they are working', () => {
  it('a context bubble for an idle update holds no own-work line', () => {
    for (const role of ROLES) for (let i = 0; i < 200; i++) {
      const line = generateContextBubble(role, { status: 'idle' }, {})
      expect(OWN_WORK.has(line), `${role}: ${line}`).toBe(false)
    }
  })

  it('an idle status update holds no own-work line in the store', () => {
    for (let i = 0; i < 300; i++) {
      apply([{ agentId: 'dev', status: 'idle', task: `t${i}` }])
      expect(OWN_WORK.has(dev().bubble), String(dev().bubble)).toBe(false)
    }
  })

  it('the ambient scheduler gives an idle agent no work claim, and speaks as often as before', () => {
    let spoken = 0
    for (const role of ROLES) for (let i = 0; i < 500; i++) {
      const line = getNextBehavior(role, 'idle', 10, 'normal').bubble
      if (line) spoken++
      expect(WORK_CLAIMS.has(line), `${role}: ${line}`).toBe(false)
    }
    expect(spoken).toBeGreaterThan(0)
  })
})

describe('BUG-3: the 20% working gate and anti-repeat hold for status updates', () => {
  const run = (n) => {
    const lines = []
    for (let i = 0; i < n; i++) {
      apply([{ agentId: 'dev', status: 'working', task: i % 2 ? 'Edit' : 'Bash', label: 'a.js' }])
      lines.push(dev().bubble)
    }
    return lines
  }

  it('shows a working line on about 20% of real changes', () => {
    const rate = run(4000).filter(Boolean).length / 4000
    expect(rate, `rate=${rate}`).toBeGreaterThan(0.17)
    expect(rate, `rate=${rate}`).toBeLessThan(0.23)
  })

  it('does not repeat either of the previous two working lines', () => {
    const shown = []
    for (let i = 0; i < 3000; i++) {
      apply([{ agentId: 'dev', status: 'working', task: 'Edit', label: `f.js` }])
      if (dev().bubble) shown.push(dev().bubble)
      apply([{ agentId: 'dev', status: 'working', task: 'Edit2' }])
      if (dev().bubble) shown.push(dev().bubble)
    }
    expect(shown.length).toBeGreaterThan(100)
    for (let i = 2; i < shown.length; i++) {
      expect([shown[i - 1], shown[i - 2]], `at ${i}`).not.toContain(shown[i])
    }
  })

  it('always shows blocked, approval, done, error and skill lines', () => {
    const cases = [{ status: 'blocked' }, { status: 'awaiting-approval' }, { status: 'done' },
      { status: 'working', hint: 'error' }, { status: 'working', skill: 'review' }]
    for (let i = 0; i < 100; i++) for (const c of cases) {
      apply([{ agentId: 'dev', task: `t${i}-${c.status}`, ...c }])
      expect(dev().bubble, JSON.stringify(c)).toBeTruthy()
    }
  })

  it('a change that shows no new line removes the old one', () => {
    apply([{ agentId: 'dev', status: 'blocked', task: 'Bash' }])
    expect(dev().bubble).toBeTruthy()
    __setRng(() => 0.99)
    apply([{ agentId: 'dev', status: 'working', task: 'Bash' }])
    expect(dev().bubble).toBeNull()
  })
})

describe('HON-1: real status owns pose and bubble', () => {
  it('the scheduler keeps a planning agent on its planning pose', () => {
    for (const role of ['pm', 'arch', 'dev']) for (let i = 0; i < 300; i++) {
      const next = getNextBehavior(role, 'planning', 12, 'normal')
      expect(next.behaviorId).toBe('gantt-chart')
      expect(next.bubble).toBeNull()
    }
  })

  it('a queued ambient write is refused once the real status changed', async () => {
    const { realStatusStamp, isUntrackedIdle } = await import('../src/systems/constants.js')
    for (const status of ['working', 'planning', 'thinking', 'blocked', 'awaiting-approval', 'done']) {
      store().clearExternalStatus()
      const before = realStatusStamp(store(), 'qa')
      apply([{ agentId: 'qa', status }])
      expect(realStatusStamp(store(), 'qa'), status).not.toBe(before)
      expect(isUntrackedIdle(store(), 'qa'), status).toBe(false)
    }
    store().clearExternalStatus()
    expect(isUntrackedIdle(store(), 'qa')).toBe(true)
    expect(isUntrackedIdle(store(), 'nobody')).toBe(false)
    apply([{ agentId: 'qa', status: 'working', task: 'a' }], { now: 1000 })
    const before = realStatusStamp(store(), 'qa')
    apply([{ agentId: 'qa', status: 'working', task: 'a' }], { now: 2000 })
    expect(realStatusStamp(store(), 'qa')).toBe(before)
    apply([{ agentId: 'qa', status: 'working', task: 'b' }], { now: 3000 })
    expect(realStatusStamp(store(), 'qa')).not.toBe(before)
  })

  // AgentCharacter cannot be mounted here, so its call sites are checked in the source.
  it('every delayed write of the scheduler is guarded', () => {
    const src = fs.readFileSync(path.resolve('src/components/AgentCharacter.jsx'), 'utf8')
    expect(src).toContain('realStatusStamp(store, id) === pending.stamp')
    expect(src).toContain('isUntrackedIdle(s, targetId) && realStatusStamp(s, targetId) === targetStamp')
    expect(src).toContain('const targetId = socialPick?.targetId')
    expect(src).not.toMatch(/scheduleDeferred\(\(\) => [^\n]*clearBubble\(/)
  })

  it('a delayed bubble clear leaves a newer bubble alone', async () => {
    const { clearBubbleIfStill } = await import('../src/components/AgentCharacter.jsx')
    apply([{ agentId: 'dev', status: 'blocked', task: 'Bash' }])
    const real = dev().bubble
    clearBubbleIfStill('dev', 'an older ambient line')
    expect(dev().bubble).toBe(real)
    clearBubbleIfStill('dev', real)
    expect(dev().bubble).toBeNull()
  })
})

describe('HON-2: the pet celebrates only a confirmed resolution', () => {
  beforeEach(() => {
    hooks.cells = []
    useOfficeStore.setState({ officePet: true })
    fired.celebrate = 0
  })
  const render = () => {
    hooks.i = 0; hooks.effects = []; flagCalls = 0
    OfficePet()
    for (const effect of hooks.effects) effect()
  }
  const block = (...ids) => { apply(ids.map((agentId) => ({ agentId, status: 'blocked' }))); render() }

  it('celebrates when the blocked agent reports working or done', () => {
    for (const status of ['working', 'done', 'planning']) {
      hooks.cells = []; fired.celebrate = 0
      block('dev')
      apply([{ agentId: 'dev', status }]); render()
      expect(fired.celebrate, status).toBe(1)
    }
  })

  it('does not celebrate an expired or cleared blocker', () => {
    block('dev')
    store().clearExternalStatus('dev'); render()
    expect(fired.celebrate).toBe(0)
  })

  it('does not celebrate an evicted session', () => {
    apply([{ agentId: 'wt~dev', status: 'blocked', session: 'wt' }], { source: 'multi-session' }); render()
    apply([{ agentId: 'qa', status: 'working' }], { source: 'multi-session' }); render()
    expect(fired.celebrate).toBe(0)
  })

  it('does not celebrate going offline, or an idle report', () => {
    block('dev')
    store().clearExternalStatus(); render()
    expect(fired.celebrate).toBe(0)
    block('dev')
    apply([{ agentId: 'dev', status: 'idle' }]); render()
    expect(fired.celebrate).toBe(0)
  })

  it('does not celebrate after a reload', () => {
    render()
    apply([{ agentId: 'dev', status: 'working' }]); render()
    expect(fired.celebrate).toBe(0)
  })

  it('needs every blocker of the episode resolved', () => {
    block('dev', 'qa')
    store().clearExternalStatus('dev'); render()
    apply([{ agentId: 'qa', status: 'working' }]); render()
    expect(fired.celebrate).toBe(0)

    block('dev', 'qa')
    apply([{ agentId: 'dev', status: 'done' }]); render()
    store().clearExternalStatus('dev'); render() // its done badge expiring is not a failure
    apply([{ agentId: 'qa', status: 'working' }]); render()
    expect(fired.celebrate).toBe(1)
  })
})

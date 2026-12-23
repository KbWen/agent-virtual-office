// BUG-21: AgentCharacter's claim release and bubble timers, run for real. There is no DOM test
// stack here, so a small hook runtime stands in for React.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const rt = vi.hoisted(() => ({ slots: [], i: 0, dirty: false, effects: [] }))
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal()
  const slot = (init) => {
    const i = rt.i++
    if (!(i in rt.slots)) rt.slots[i] = init()
    return rt.slots[i]
  }
  const same = (a, b) => a && b && a.length === b.length && a.every((v, k) => Object.is(v, b[k]))
  const useState = (init) => {
    const s = slot(() => ({ value: typeof init === 'function' ? init() : init }))
    s.set ||= (next) => {
      const value = typeof next === 'function' ? next(s.value) : next
      if (!Object.is(value, s.value)) { s.value = value; rt.dirty = true }
    }
    return [s.value, s.set]
  }
  const useRef = (init) => slot(() => ({ current: init }))
  const useMemo = (fn, deps) => {
    const s = slot(() => ({}))
    if (!same(s.deps, deps)) { s.value = fn(); s.deps = deps }
    return s.value
  }
  const useCallback = (fn, deps) => useMemo(() => fn, deps)
  const useEffect = (fn, deps) => {
    const s = slot(() => ({}))
    if (!same(s.deps, deps)) { s.deps = deps; rt.effects.push({ s, fn }) }
  }
  const hooks = {
    useState, useRef, useMemo, useCallback, useEffect, useLayoutEffect: useEffect,
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useDebugValue: () => {},
  }
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } }
})
vi.mock('zustand', async () => {
  const { createStore } = await import('zustand/vanilla')
  return {
    create: (init) => {
      const store = createStore(init)
      return Object.assign((selector = (s) => s) => selector(store.getState()), store)
    },
  }
})
const engine = vi.hoisted(() => ({ next: null }))
vi.mock('../src/systems/behaviorEngine', () => ({ getNextBehavior: () => engine.next }))

const { useOfficeStore } = await import('../src/systems/store.js')
const { createDoorClaimState } = await import('../src/systems/doorClaims.js')
const { HOME_POSITIONS, DOOR_SIDES } = await import('../src/systems/movementSystem.js')
const { default: Memo } = await import('../src/components/AgentCharacter.jsx')

const state = () => useOfficeStore.getState()
const initial = state()
let frames = []
let unsubscribe

function render(id) {
  do {
    rt.dirty = false
    rt.i = 0
    rt.effects = []
    Memo.type({ agent: state().agents[id] })
    for (const { s, fn } of rt.effects) {
      s.cleanup?.()
      const cleanup = fn()
      s.cleanup = typeof cleanup === 'function' ? cleanup : null
    }
  } while (rt.dirty)
}
function mount(id) {
  render(id)
  unsubscribe = useOfficeStore.subscribe(() => { rt.dirty = true })
}
function run(id, ms) {
  for (let t = 0; t < ms; t += 50) {
    vi.advanceTimersByTime(50)
    const due = frames
    frames = []
    for (const frame of due) frame(Date.now())
    if (rt.dirty || due.length) render(id)
  }
}
const walk = (behaviorId) => ({ behaviorId, expression: 'normal', bubble: null, duration: 60_000 })
const queued = () => Object.values(state().doorTraffic.requests).filter((r) => r.state === 'queued')

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  rt.slots = []
  frames = []
  vi.stubGlobal('requestAnimationFrame', (fn) => frames.push(fn))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('document', {
    visibilityState: 'visible', hasFocus: () => true, createElement: () => ({ getContext: () => null }),
  })
  useOfficeStore.setState({
    agents: structuredClone(initial.agents), externalStatus: {},
    doorTraffic: createDoorClaimState(),
  })
  useOfficeStore.setState((s) => ({
    agents: { ...s.agents, dev: { ...s.agents.dev, position: { ...HOME_POSITIONS.dev }, targetPosition: { ...HOME_POSITIONS.dev } } },
  }))
})
afterEach(() => {
  unsubscribe?.()
  for (const s of rt.slots) s?.cleanup?.()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// Another agent holds every door, so dev's cross-zone coffee walk has to queue.
function queueCoffeeWalk() {
  state().requestAgentDoorClaims('pm', 'hold-all', Object.keys(DOOR_SIDES))
  engine.next = walk('goto-coffee-machine')
  mount('dev')
  run('dev', 4000)
  expect(queued()).toHaveLength(1)
}
const openDoors = () => state().releaseAgentDoorClaims('pm')

describe('a queued walk', () => {
  it('publishes its destination as a claim', () => {
    queueCoffeeWalk()
    expect(queued()[0].destination).toEqual(expect.objectContaining({ x: expect.any(Number) }))
  })

  it('(e) is dropped when a group event keeps the agent where it stands', () => {
    queueCoffeeWalk()
    state().setAgentGroupEvent('dev', { behavior: 'chat', expression: 'normal', groupTarget: { ...HOME_POSITIONS.dev } })
    run('dev', 100)
    openDoors()
    run('dev', 3000)
    expect(queued()).toHaveLength(0)
    expect(state().agents.dev.position).toEqual(HOME_POSITIONS.dev)
    expect(state().agents.dev.isMoving).toBeFalsy()
  })

  it('(e) takes its deferred behaviour with it when cancelled', () => {
    queueCoffeeWalk()
    engine.next = walk('typing')
    state().clearExternalStatus('dev')
    run('dev', 100)
    openDoors()
    state().setAgentGroupEvent('dev', { behavior: 'chat', expression: 'normal', groupTarget: { x: 400, y: 364 } })
    run('dev', 100)
    state().clearAgentGroupEvent('dev')
    run('dev', 8000)
    expect(state().agents.dev.behavior).not.toBe('goto-coffee-machine')
  })
})

describe('a walk in flight', () => {
  it('(e) stops when a group event keeps the agent at the spot it is passing', () => {
    engine.next = walk('goto-coffee-machine')
    mount('dev')
    run('dev', 3800)
    expect(state().agents.dev.journeyTarget).toBeTruthy()
    const passing = rt.slots.find((s) => s?.current && s.current.x !== undefined && s.current.y !== undefined).current
    expect(passing).not.toEqual(HOME_POSITIONS.dev)
    state().setAgentGroupEvent('dev', { behavior: 'chat', expression: 'normal', groupTarget: { ...passing } })
    run('dev', 100)
    expect(state().agents.dev.journeyTarget).toBeNull()
    expect(state().doorTraffic.requests).toEqual({})
  })
})

describe('(f) behaviour bubble timers', () => {
  it('do not remove a newer bubble', () => {
    engine.next = { behaviorId: 'typing', expression: 'focused', bubble: 'old line', duration: 8000 }
    mount('dev')
    run('dev', 3600)
    expect(state().agents.dev.bubble).toBe('old line')
    state().setAgentBehavior('dev', 'typing', 'focused', 'newer line')
    run('dev', 4500)
    expect(state().agents.dev.bubble).toBe('newer line')
  })
})

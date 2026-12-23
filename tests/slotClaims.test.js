// BUG-21: who holds a standing spot, and when it is let go.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useOfficeStore } from '../src/systems/store.js'
import { createDoorClaimState } from '../src/systems/doorClaims.js'
import {
  HOME_POSITIONS, OVERFLOW_POSITIONS, visuallyOverlapping, getTargetForBehavior,
  resolveClaimAwareHomePosition,
} from '../src/systems/movementSystem.js'
import { collectArrivalNudgeClaims } from '../src/components/AgentCharacter.jsx'
import { triggerInteractiveEvent } from '../src/systems/officeLife.js'

const initial = useOfficeStore.getState()
const state = () => useOfficeStore.getState()
const patch = (id, fields) => useOfficeStore.setState((s) => ({
  agents: { ...s.agents, [id]: { ...s.agents[id], ...fields } },
}))
const spawn = (id) => {
  state().applyExternalStatus([{ agentId: id, status: 'working', session: 'wt' }], { source: 'webhook' })
  return state().agents[id].position
}
const SPOT = { x: 320, y: 300 }

beforeEach(() => {
  useOfficeStore.setState({
    agents: structuredClone(initial.agents), externalStatus: {},
    doorTraffic: createDoorClaimState(), activeEvent: null,
  })
})
afterEach(() => vi.useRealTimers())

describe('overflow slot claims', () => {
  it('(a) keeps a slot during the first leg and frees it after the first waypoint', () => {
    spawn('wt~dev')
    patch('wt~dev', { journeyTarget: { x: 300, y: 250 }, targetPosition: { x: 250, y: 90 }, isMoving: true })
    expect(spawn('b~dev')).not.toEqual(OVERFLOW_POSITIONS[0])
    patch('wt~dev', { position: { x: 250, y: 90 } })
    expect(spawn('c~dev')).toEqual(OVERFLOW_POSITIONS[0])
  })

  it('does not spawn on an agent side-stepped a few px off its slot', () => {
    const first = spawn('wt~dev')
    patch('wt~dev', { position: { x: first.x + 6, y: first.y }, targetPosition: { x: first.x + 6, y: first.y } })
    expect(visuallyOverlapping(spawn('b~dev'), state().agents['wt~dev'].position)).toBe(false)
  })

  it('(b) does not spawn on the slot another agent is walking to', () => {
    patch('pm', { journeyTarget: { ...OVERFLOW_POSITIONS[0] }, isMoving: true })
    expect(spawn('wt~dev')).not.toEqual(OVERFLOW_POSITIONS[0])
  })
})

describe('a queued door journey holds its destination', () => {
  const queue = () => {
    expect(state().requestAgentDoorClaims('pm', 'j-pm', ['door-x'])).toBe('granted')
    expect(state().requestAgentDoorClaims('dev', 'j-dev', ['door-x'], Date.now(), SPOT)).toBe('queued')
  }
  const gather = () => {
    state().setAgentGroupEvent('qa', { behavior: 'chat', expression: 'normal', groupTarget: { ...SPOT } })
    return state().agents.qa.groupTarget
  }

  it('(d) a second arrival is sent elsewhere', () => {
    queue()
    expect(visuallyOverlapping(gather(), SPOT)).toBe(false)
  })

  it('(d) batch gathers, behaviour walks, home returns and arrival nudges avoid it too', () => {
    queue()
    state().setMultipleAgentGroupEvents([{ id: 'qa', behavior: 'chat', expression: 'normal', groupTarget: { ...SPOT } }])
    expect(visuallyOverlapping(state().agents.qa.groupTarget, SPOT)).toBe(false)

    useOfficeStore.setState({ doorTraffic: createDoorClaimState() })
    state().requestAgentDoorClaims('pm', 'j-pm', ['door-x'])
    state().requestAgentDoorClaims('dev', 'j-dev', ['door-x'], Date.now(), HOME_POSITIONS.qa)
    const { agents, doorTraffic } = state()
    expect(visuallyOverlapping(resolveClaimAwareHomePosition('qa', agents, doorTraffic), HOME_POSITIONS.qa)).toBe(false)
    expect(visuallyOverlapping(getTargetForBehavior('qa', 'typing', agents, null, doorTraffic), HOME_POSITIONS.qa)).toBe(false)
    expect(collectArrivalNudgeClaims(agents, 'qa', doorTraffic).claims).toContainEqual(HOME_POSITIONS.qa)
  })

  it('(c) the holder is not blocked by its own claim', () => {
    state().requestAgentDoorClaims('pm', 'j-pm', ['door-x'])
    state().requestAgentDoorClaims('dev', 'j-dev', ['door-x'], Date.now(), HOME_POSITIONS.dev)
    expect(resolveClaimAwareHomePosition('dev', state().agents, state().doorTraffic)).toEqual(HOME_POSITIONS.dev)
  })

  it('(e) cancelling the queued journey frees the spot', () => {
    queue()
    state().releaseAgentDoorClaims('dev', 'j-dev')
    expect(gather()).toEqual(SPOT)
  })

  it('(e) a status clear frees the spot', () => {
    queue()
    state().clearExternalStatus('dev')
    expect(gather()).toEqual(SPOT)
  })

  it('(e) a mid-walk abort claims where the agent stopped, not where it was going', () => {
    state().requestAgentDoorClaims('dev', 'j-dev', ['door-x'])
    state().setAgentJourney('dev', SPOT)
    state().abortAgentMovement('dev', { x: 200, y: 300 }, null)   // unfenced: ADR-010 refuses it
    expect(state().agents.dev.journeyTarget).toEqual(SPOT)
    state().abortAgentMovement('dev', { x: 200, y: 300 }, 'j-dev')
    expect(state().agents.dev.journeyTarget).toBeNull()
    expect(gather()).toEqual(SPOT)
  })
})

describe('(f) a delayed bubble cleanup', () => {
  it('does not remove a newer bubble', () => {
    vi.useFakeTimers()
    expect(triggerInteractiveEvent(useOfficeStore, 'deploy-success')).toBe(false)
    const reaction = state().agents.ops.bubble
    expect(reaction).toBeTruthy()
    vi.advanceTimersByTime(1000)
    state().setAgentBehavior('ops', 'typing', 'focused', 'newer line')
    vi.advanceTimersByTime(2000)
    expect(state().agents.ops.bubble).toBe('newer line')
  })

  it('does not cut short the same line painted again', () => {
    vi.useFakeTimers()
    state().setAgentBehavior('ops', 'typing', 'focused', 'same')
    const first = state().agents.ops.bubbleId
    state().setAgentBehavior('ops', 'typing', 'focused', 'same')
    state().clearBubble('ops', first)
    expect(state().agents.ops.bubble).toBe('same')
    state().clearBubble('ops', state().agents.ops.bubbleId)
    expect(state().agents.ops.bubble).toBeNull()
  })
})

describe('(f) the 14:00 drowsiness release', () => {
  it('leaves a bubble that appeared in the meantime', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 23, 14, 0, 0))
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const { startOfficeLife } = await import('../src/systems/officeLife.js')
    const stop = startOfficeLife(useOfficeStore)
    vi.advanceTimersByTime(60_000)
    expect(state().agents.dev.expression).toBe('tired')
    state().setAgentBehavior('dev', 'typing', 'tired', 'newer line')
    vi.advanceTimersByTime(30_000)
    stop?.()
    expect(state().agents.dev.expression).toBe('normal')
    expect(state().agents.dev.bubble).toBe('newer line')
    vi.restoreAllMocks()
  })
})

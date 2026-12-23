/**
 * PERF-1 — writes that change nothing on screen must not re-render the bottom bar or wake the store.
 */
import { describe, it, expect } from 'vitest'
import { makeBarAgentsSelector } from '../src/components/controlPanelLabels.js'
import { useOfficeStore } from '../src/systems/store.js'

const state = (patch = {}) => ({
  agents: {
    dev: { id: 'dev', status: 'working', behavior: 'typing', color: '#111', position: { x: 1, y: 1 }, ...patch },
    qa: { id: 'qa', status: 'idle', behavior: 'idle', color: '#222', position: { x: 2, y: 2 } },
  },
})

describe('makeBarAgentsSelector', () => {
  it('keeps the same list while an agent only moves or talks', () => {
    const select = makeBarAgentsSelector()
    const first = select(state())
    expect(select(state({ position: { x: 9, y: 9 }, isMoving: true, bubble: 'hi' }))).toBe(first)
  })

  it.each([['status', 'blocked'], ['behavior', 'meeting'], ['color', '#333'], ['id', 'x~dev']])(
    'returns a new list when %s changes', (field, value) => {
      const select = makeBarAgentsSelector()
      const first = select(state())
      const next = select(state({ [field]: value }))
      expect(next).not.toBe(first)
      expect(next[0][field]).toBe(value)
    })

  it('returns a new list when an agent joins, leaves or is swapped at the same count', () => {
    const select = makeBarAgentsSelector()
    const first = select(state())
    const { dev } = state().agents
    expect(select({ agents: { dev } })).toHaveLength(1)
    const swapped = select({ agents: { dev, 'wt~qa': { id: 'wt~qa', status: 'idle', behavior: 'idle', color: '#222' } } })
    expect(swapped.map((a) => a.id)).toEqual(['dev', 'wt~qa'])
    expect(swapped).not.toBe(first)
  })
})

describe('setHelpers with nothing to do', () => {
  it('does not notify subscribers when there were no helpers and none arrive', () => {
    useOfficeStore.setState({ helpers: [] })
    let calls = 0
    const off = useOfficeStore.subscribe(() => { calls++ })
    useOfficeStore.getState().setHelpers([])
    useOfficeStore.getState().setHelpers([{ id: 'x', parentRole: 'nobody' }])
    expect(calls).toBe(0)
    useOfficeStore.getState().setHelpers([{ id: 'x', parentRole: 'dev' }])
    useOfficeStore.getState().setHelpers([])
    expect(calls).toBe(2)
    expect(useOfficeStore.getState().helpers).toEqual([])
    off()
  })
})

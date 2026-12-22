import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useOfficeStore } from '../src/systems/store.js'
import NarrowRoster from '../src/components/NarrowRoster.jsx'
import { gateTrayLine, GATE_LINE_WIDTH } from '../src/components/PixelOffice.jsx'

// AC-4 follow-ups: the list view's team strip and the gate tray use the shared agent name.
describe('list view team strip', () => {
  it('cuts a long branch with an ellipsis, like every other site', () => {
    const id = 'feat-a-very-long-branch-name~dev'
    useOfficeStore.setState((s) => ({
      rosterMode: true,
      agents: { ...s.agents, [id]: { ...s.agents.dev, id, session: 'feat-a-very-long-branch-name', status: 'blocked' } },
      externalStatus: { [id]: { status: 'blocked' } },
    }))
    const html = renderToStaticMarkup(<NarrowRoster />)
    expect(html).toContain('(feat-a-very-lon…)')
  })
})

describe('gate tray line', () => {
  const measure = (s) => [...s].length * 2
  it('keeps a short line as it is', () => {
    expect(gateTrayLine('Developer', 'inferred', measure)).toBe('Developer · inferred')
  })
  it('cuts the name, never the "inferred" marker, to fit the box', () => {
    const line = gateTrayLine('Developer (abcdefghijklmno…)', 'inferred', measure)
    expect(line).toMatch(/^Developer.*… · inferred$/)
    expect(measure(line)).toBeLessThanOrEqual(GATE_LINE_WIDTH)
  })
})

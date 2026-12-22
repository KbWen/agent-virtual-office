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
    expect(html).toContain('(feat-a-ve…h-name)')
  })

  it('names blocked agents before agents waiting for approval, like the strip', () => {
    const a = 'feat-login~dev', b = 'fix-cart~dev'
    useOfficeStore.setState((s) => ({
      rosterMode: true,
      agents: {
        ...s.agents,
        [a]: { ...s.agents.dev, id: a, session: 'feat-login', status: 'awaiting-approval' },
        [b]: { ...s.agents.dev, id: b, session: 'fix-cart', status: 'blocked' },
      },
      externalStatus: { [a]: { status: 'awaiting-approval' }, [b]: { status: 'blocked' } },
    }))
    const html = renderToStaticMarkup(<NarrowRoster />)
    const team = html.slice(html.indexOf('(fix-cart), '))
    expect(html).toContain('(fix-cart), ')
    expect(team).toContain('(feat-login)')
  })
})

describe('gate tray line', () => {
  const measure = (s) => [...s].length * 2
  it('keeps a short line as it is', () => {
    expect(gateTrayLine('Developer', 'inferred', measure)).toBe('Developer · inferred')
  })
  it('cuts the name, never the "inferred" marker, to fit the box', () => {
    const line = gateTrayLine('Developer (abcdefgh…ijklmno)', 'inferred', measure)
    expect(line).toMatch(/^Developer.*…jklmno\) · inferred$/)
    expect(measure(line)).toBeLessThanOrEqual(GATE_LINE_WIDTH)
  })
  // The cut is in the middle: the branch's tail is what tells two worktrees apart.
  it('keeps the tail of the name, so branches that differ at the end stay different', () => {
    const v2 = gateTrayLine('Developer (feature/c…ign-v2)', 'inferred', measure)
    const v3 = gateTrayLine('Developer (feature/c…ign-v3)', 'inferred', measure)
    expect(v2).not.toBe(v3)
    expect(v2).toMatch(/^Developer.*…ign-v2\) · inferred$/)
    expect(v2.match(/…/g)).toHaveLength(1)
    expect(measure(v2)).toBeLessThanOrEqual(GATE_LINE_WIDTH)
  })
  it('falls back to an end cut when even the tail does not fit', () => {
    const line = gateTrayLine('Developer (feature/c…ign-v2)', 'inferred', (s) => [...s].length * 6)
    expect(line.endsWith(' · inferred')).toBe(true)
  })
})

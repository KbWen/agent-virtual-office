import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// AVO-239 (who-is-waiting wave, AC-6): each name in the "Waiting on you" strip opens that agent.
let fakeState = null
vi.mock('../src/systems/store', async (importOriginal) => {
  const real = await importOriginal()
  const useOfficeStore = (selector) => selector(fakeState)
  useOfficeStore.getState = () => real.useOfficeStore.getState()
  return { ...real, useOfficeStore, __realStore: real.useOfficeStore }
})
const { __realStore: store } = await import('../src/systems/store')
const { default: ControlPanel, AttentionNames } = await import('../src/components/ControlPanel.jsx')

const items = [{ id: 'dev', name: 'Developer' }, { id: 'arch', name: 'Architect' }]
const buttons = () => [AttentionNames({ items })].flat(Infinity)
  .flatMap((el) => React.Children.toArray(el.props.children))
  .filter((child) => child?.type === 'button')

beforeEach(() => {
  store.setState({ selectedAgent: null })
  fakeState = {
    agents: { dev: { id: 'dev', status: 'blocked' }, arch: { id: 'arch', status: 'awaiting-approval' } },
    externalStatus: {}, officeCalm: {}, experienceFlags: {}, integrationHealth: {},
    dailyDoneLedger: { counts: {} }, dailyBlockedLedger: { counts: {} },
    statusSource: 'external', hour: 9, minute: 5, reducedMotion: true,
  }
})

describe('"Waiting on you" names are buttons', () => {
  for (const mode of ['full', 'panel']) {
    it(`${mode} strip: one real button per name, strip attributes kept`, () => {
      const html = renderToStaticMarkup(<ControlPanel mode={mode} />)
      const strip = html.slice(html.indexOf('aria-live="polite"'))
      const names = [...strip.matchAll(/<button type="button"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])
      expect(names.slice(0, 2)).toEqual(['Developer', 'Architect'])
      if (mode === 'full') expect(html).toContain('data-attention-strip="1"')
    })
  }

  it('selects the agent, and a second activation keeps it selected', () => {
    const [dev, arch] = buttons()
    dev.props.onClick()
    expect(store.getState().selectedAgent).toBe('dev')
    dev.props.onClick()
    expect(store.getState().selectedAgent).toBe('dev')
    arch.props.onClick()
    expect(store.getState().selectedAgent).toBe('arch')
  })
})

// AC-6 follow-up: names past the edge of a narrow window stay reachable.
describe('"Waiting on you" strip scrolls on one line', () => {
  for (const mode of ['full', 'panel']) {
    it(`${mode} strip: no truncation, horizontal scroll, no scrollbar`, () => {
      const html = renderToStaticMarkup(<ControlPanel mode={mode} />)
      const scroller = [...html.matchAll(/<(?:div|span) class="([^"]*overflow-x-auto[^"]*whitespace-nowrap[^"]*)"[^>]*>(?:⚠ (?:<!-- -->)?)?Needs your attention/g)]
      expect(scroller).toHaveLength(1)
      expect(scroller[0][1]).toContain('[scrollbar-width:none]')
      expect(scroller[0][1]).not.toContain('truncate')
    })
  }
})

// Chromium leaves a partly visible button where it is on focus, so the strip scrolls it in itself.
describe('keyboard focus scrolls a name into view', () => {
  const focus = (keyboard) => {
    const scrollIntoView = vi.fn()
    buttons()[0].props.onFocus({ currentTarget: { matches: () => keyboard, scrollIntoView } })
    return scrollIntoView
  }
  it('scrolls on keyboard focus', () => {
    expect(focus(true)).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' })
  })
  it('does not move the strip under a pointer click', () => {
    expect(focus(false)).not.toHaveBeenCalled()
  })
})

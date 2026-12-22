import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// List view's activity feed: a filter left on a departed agent (AVO-224) and the layout contract
// that keeps the feed visible (AVO-240). The layout itself is verified in a real browser; jsdom-free
// SSR can only pin the classes it depends on.

// SSR cannot click a row, so the test presets which row is expanded (the only useState(null)).
let expandedInitial = null
const setExpandedSpy = vi.fn()
vi.mock('react', async (importOriginal) => {
  const real = await importOriginal()
  const useState = (init) => (init === null ? [expandedInitial, setExpandedSpy] : real.useState(init))
  return { ...real, useState, default: { ...real.default, useState } }
})

// Selectors and getState() both read `fakeState` (SSR would otherwise see the initial snapshot).
let fakeState = null
vi.mock('../src/systems/store', async (importOriginal) => {
  const real = await importOriginal()
  const useOfficeStore = (selector) => selector(fakeState)
  useOfficeStore.getState = () => fakeState
  return { ...real, useOfficeStore, __realStore: real.useOfficeStore }
})

const storeModule = await import('../src/systems/store')
const { charName, setLocale } = await import('../src/i18n.js')
const { default: NarrowRoster } = await import('../src/components/NarrowRoster.jsx')

const entry = (id, agentId, text) => ({ id, agentId, type: 'status', origin: 'hook', status: 'working', text, label: text, timestamp: Date.now() })

function render() {
  return renderToStaticMarkup(React.createElement(NarrowRoster))
}
const feedOf = (html) => html.slice(html.indexOf('data-roster-feed='))
const feedRowCount = (html) => (feedOf(html).match(/border-l-2/g) || []).length

beforeEach(() => {
  expandedInitial = null
  setExpandedSpy.mockClear()
  const real = storeModule.__realStore.getState()
  fakeState = {
    ...real,
    externalStatus: {},
    eventFeed: [entry('e1', 'dev', 'edit one'), entry('e2', 'qa', 'run two')],
  }
})

describe('list view feed filter (AVO-224)', () => {
  it('filters the feed to the expanded agent while it is in the roster', () => {
    expandedInitial = 'dev'
    const html = render()
    expect(feedRowCount(html)).toBe(1)
    expect(feedOf(html)).toContain(`· ${charName('dev')}`)
    expect(setExpandedSpy).not.toHaveBeenCalled()
  })

  it('drops the filter when the expanded agent has left the roster', () => {
    expandedInitial = 'gone-branch~dev'
    const html = render()
    expect(feedRowCount(html)).toBe(2)
    expect(feedOf(html)).not.toContain('·')
    expect(setExpandedSpy).toHaveBeenCalledWith(null)
  })
})

describe('list view layout contract (AVO-240)', () => {
  it('scrolls the roster in its own box, above the bottom bar', () => {
    const html = render()
    expect(html).toMatch(/class="[^"]*\bpb-11\b[^"]*"[^>]*data-narrow-roster/)
    expect(html).toMatch(/class="[^"]*\bmin-h-\[5rem\][^"]*\boverflow-y-auto\b[^"]*"[^>]*data-roster-scroll/)
  })

  it('reserves at least 96px for the feed list', () => {
    const html = render()
    expect(html).toMatch(/class="[^"]*\bmin-h-\[96px\][^"]*"[^>]*data-roster-feed-list/)
    // min-h-0 on the feed block is what let it collapse to nothing
    expect(html).not.toMatch(/class="[^"]*\bmin-h-0\b[^"]*"[^>]*data-roster-feed="1"/)
  })
})

// At short heights the waiting cards get their room first and the feed takes what is left.
describe('list view at short window heights', () => {
  const short = '[@media(max-height:480px)]:'
  const classesOf = (html, attr) => html.match(new RegExp(`class="([^"]*)"[^>]*${attr}`))[1].split(' ')

  it('lowers the feed list minimum to one row and tightens the gaps around it', () => {
    const html = render()
    expect(classesOf(html, 'data-roster-feed-list')).toContain(`${short}min-h-[2rem]`)
    expect(classesOf(html, 'data-roster-feed="1"')).toEqual(expect.arrayContaining([`${short}mt-0`, `${short}pt-1`]))
    expect(classesOf(html, 'data-roster-column')).toContain(`${short}gap-1`)
  })
})

describe('list view feed rows', () => {
  // Two worktree sessions of one role must not read as the same name (AVO-223).
  it('names the branch of a worktree agent in status and handoff rows', () => {
    fakeState.eventFeed = [
      entry('e1', 'feat-login~dev', 'edit one'),
      entry('e2', 'fix-cart~dev', 'run two'),
      { id: 'e3', type: 'handoff', from: 'feat-login~dev', to: 'fix-cart~dev', timestamp: Date.now() },
    ]
    const feed = feedOf(render())
    expect(feed).toContain('>Developer (feat-login)</span>')
    expect(feed).toContain('>Developer (fix-cart)</span>')
    expect(feed).toMatch(/Developer \(feat-login\)(<!-- -->)? <span[^>]*>→<\/span> (<!-- -->)?Developer \(fix-cart\)/)
  })

  it('lets a long agent name truncate so the time stays in the row', () => {
    const html = render()
    expect(feedOf(html)).toMatch(new RegExp(`class="[^"]*\\bmin-w-0\\b[^"]*\\btruncate\\b[^"]*"[^>]*>${charName('dev')}<`))
  })
})

describe('list view team strip', () => {
  it('uses a full-width colon in zh-TW', () => {
    fakeState.externalStatus = { dev: { status: 'blocked' } }
    setLocale('zh-TW')
    const html = render()
    setLocale('en')
    expect(html).toContain('⚠ 需要你看一眼：開發者')
  })
})

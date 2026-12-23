import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

let brokenT = false
vi.mock('../src/i18n', async (orig) => {
  const actual = await orig()
  return { ...actual, t: (...args) => { if (brokenT) throw new Error('no locale'); return actual.t(...args) } }
})

const { default: ControlPanel } = await import('../src/components/ControlPanel.jsx')
const { default: ActivityFeed } = await import('../src/components/ActivityFeed.jsx')
const { default: NarrowRoster } = await import('../src/components/NarrowRoster.jsx')
const { default: ErrorBoundary } = await import('../src/components/ErrorBoundary.jsx')
const { default: PixelOffice } = await import('../src/components/PixelOffice.jsx')
const { cozyButtonClass } = await import('../src/components/useCozyPopover.js')

const panel = () => renderToStaticMarkup(<ControlPanel mode="panel" />)
const healthButton = (html) => html.match(/<button[^>]*aria-label="Connection status[^>]*>/)[0]
const errorScreen = () => {
  const boundary = new ErrorBoundary({})
  boundary.state = { hasError: true, error: new Error('boom') }
  return renderToStaticMarkup(boundary.render())
}

describe('panel accessibility', () => {
  it('panel-mode agent dots have a text alternative', () => {
    expect(panel()).toMatch(/role="img" aria-label="Developer: Idle[^"]*"/)
  })

  it('the health dot has a 24px hit area', () => {
    expect(healthButton(panel())).toContain('after:min-h-6 after:min-w-6')
  })

  it('focus stays visible in forced colors (no outline:none with a shadow-only ring)', () => {
    const card = renderToStaticMarkup(<NarrowRoster />).match(/<button[^>]*aria-expanded="false"[^>]*>/)[0]
    for (const cls of [healthButton(panel()), card, cozyButtonClass]) {
      expect(cls).toContain('focus-visible:outline-hidden')
      expect(cls).not.toContain('outline-none')
    }
  })

  it('the feed button says whether the feed is open', () => {
    expect(renderToStaticMarkup(<ActivityFeed />)).toContain('aria-expanded="false"')
  })

  it('the list health dot speaks words, not the state enum', () => {
    const html = renderToStaticMarkup(<NarrowRoster />)
    const health = html.match(/<span[^>]*data-roster-health="[^"]*"[^>]*>/)[0]
    expect(health).toContain('title="Connection status: Local"')
    expect(health).toContain('role="img" aria-label="Connection status: Local"')
  })

  it('the office drawing is a labelled region', () => {
    expect(renderToStaticMarkup(<PixelOffice />)).toMatch(/<svg[^>]*role="region" aria-label="Virtual office"/)
  })

  it('the error screen is an alert with a reload button', () => {
    const html = errorScreen()
    expect(html).toContain('role="alert"')
    expect(html).toContain('>Reload page</button>')
  })

  it('the error screen still renders when the translation lookup throws', () => {
    brokenT = true
    try {
      const html = errorScreen()
      expect(html).toContain('Something went wrong')
      expect(html).toContain('>Reload page</button>')
    } finally { brokenT = false }
  })
})

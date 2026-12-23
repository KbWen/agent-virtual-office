// ARCH-2b: an optional overlay that throws must not take the office down. There is no DOM library,
// and server rendering ignores error boundaries, so the boundary is driven directly and the wiring
// is read from source. The real behaviour was checked in Chromium with a forced throw.
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import ErrorBoundary from '../src/components/ErrorBoundary.jsx'
import { OverlayNotice } from '../src/components/OverlayNotice.jsx'
import en from '../src/locales/en.json'
import zh from '../src/locales/zh-TW.json'

function failed(props) {
  const boundary = new ErrorBoundary({ children: null, ...props })
  boundary.state = ErrorBoundary.getDerivedStateFromError(new Error('boom'))
  boundary.setState = vi.fn((next) => { boundary.state = { ...boundary.state, ...next } })
  return boundary
}

describe('ErrorBoundary overlay options', () => {
  it('renders nothing for fallback={null}', () => {
    expect(failed({ fallback: null }).render()).toBeNull()
  })

  it('hands a fallback function a retry that clears the error', () => {
    let retry
    const boundary = failed({ fallback: (api) => { retry = api.retry; return 'notice' } })
    expect(boundary.render()).toBe('notice')
    retry()
    expect(boundary.state.hasError).toBe(false)
  })

  it('tries again only when resetKey changes', () => {
    const boundary = failed({ resetKey: 'dev' })
    boundary.componentDidUpdate({ resetKey: 'dev' })
    expect(boundary.state.hasError).toBe(true)
    boundary.componentDidUpdate({ resetKey: 'qa' })
    expect(boundary.state.hasError).toBe(false)
  })

  it('keeps the full-screen fallback when no option is given', () => {
    expect(renderToStaticMarkup(failed({}).render())).toContain('Something went wrong')
  })
})

describe('OverlayNotice', () => {
  it('says what failed and offers Retry and Close', () => {
    const html = renderToStaticMarkup(<OverlayNotice titleKey="errors.inspectorFailed" />)
    expect(html).toContain('role="alert"')
    expect(html).toContain(en.errors.inspectorFailed)
    expect(html).toContain('>Retry<')
    expect(html).toContain('>Close<')
  })

  it('has both texts in both locales', () => {
    for (const locale of [en, zh]) {
      expect(locale.errors.inspectorFailed).toBeTruthy()
      expect(locale.errors.feedFailed).toBeTruthy()
    }
  })
})

describe('optional overlays are each contained', () => {
  const office = readFileSync('src/components/PixelOffice.jsx', 'utf8')
  const app = readFileSync('src/App.jsx', 'utf8')

  it.each(['OfficePet', 'AgentInspector', 'CozyCardPreview', 'HelperHuddles', 'PairLinkOverlay',
    'FlyingDocuments', 'WhiteboardAnimation', 'EventJuice', 'ActivityFeed'])('%s', (name) => {
    const source = name === 'ActivityFeed' ? app : office
    const uses = source.match(new RegExp(`<${name}\\b`, 'g'))
    const contained = source.match(new RegExp(`<ErrorBoundary\\b[^]{0,400}?>\\s*<${name}\\b`, 'g'))
    expect(uses).toHaveLength(1)
    expect(contained).toHaveLength(1)
  })
})

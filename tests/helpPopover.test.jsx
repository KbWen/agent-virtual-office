import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// AVO-226 (who-is-waiting wave, AC-8): the Help / first-run popover follows the Settings popover's
// rules. SSR runs no effects and attaches no refs, so effects are collected and refs pre-filled.
const effects = []
const node = { focus: vi.fn(), contains: () => false, querySelector: () => null }
vi.mock('react', async (orig) => {
  const actual = await orig()
  const useEffect = (fn) => { effects.push(fn) }
  const useRef = (init) => actual.useRef(init === null ? node : init)
  const patched = { ...actual, useEffect, useRef }
  return { ...patched, default: patched }
})

const { default: ControlPanel } = await import('../src/components/ControlPanel.jsx')
const { SETTINGS_POPOVER_STYLE } = await import('../src/components/settingsPopover.js')

const storage = new Map()
const listeners = {}
beforeEach(() => {
  effects.length = 0
  storage.clear()
  node.focus.mockClear()
  for (const k of Object.keys(listeners)) delete listeners[k]
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) }
  vi.stubGlobal('localStorage', localStorage)
  vi.stubGlobal('window', { localStorage, location: { search: '' }, addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('document', {
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn) },
    removeEventListener() {},
  })
})

describe('Help popover', () => {
  it('is a labelled dialog bounded like the Settings popover', () => {
    const html = renderToStaticMarkup(<ControlPanel />)
    const dialog = html.match(/<div[^>]*role="dialog"[^>]*>/)?.[0]
    expect(dialog).toBeTruthy()
    expect(dialog).toContain('aria-label="Help &amp; shortcuts"')
    expect(dialog).toContain(`max-height:${SETTINGS_POPOVER_STYLE.maxHeight}`)
    expect(dialog).toContain('overflow-y:auto')
    expect(dialog).toContain('tabindex="-1"')
  })

  it('Escape dismisses it and returns focus to the button', () => {
    renderToStaticMarkup(<ControlPanel />)
    effects.forEach((fn) => { try { fn() } catch { /* unrelated effects need a real DOM */ } })
    const escape = { key: 'Escape', stopPropagation: vi.fn() }
    ;(listeners.keydown || []).forEach((fn) => fn(escape))
    expect(storage.get('office-onboarded')).toBe('1')
    expect(node.focus).toHaveBeenCalledOnce()
    expect(escape.stopPropagation).toHaveBeenCalled()
  })
})

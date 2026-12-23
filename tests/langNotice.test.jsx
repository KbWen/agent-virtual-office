import { describe, it, expect, vi, afterEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import en from '../src/locales/en.json'
import zhTW from '../src/locales/zh-TW.json'

// R6: the notice sits on the control bar (full and panel mode), in both languages.
async function load(status) {
  const localStorage = { getItem: () => null, setItem: () => {} }
  vi.stubGlobal('localStorage', localStorage)
  vi.stubGlobal('window', { localStorage, location: { search: '', protocol: 'http:' }, addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('document', { documentElement: {}, getElementById: () => null, addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: status === 200, status })))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.resetModules()
  const i18n = await import('../src/i18n.js')
  const { default: ControlPanel } = await import('../src/components/ControlPanel.jsx')
  return { i18n, render: (mode) => renderToStaticMarkup(<ControlPanel platform="browser" mode={mode} />) }
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('language save notice (R6)', () => {
  it.each([['en', en], ['zh-TW', zhTW]])('shows the %s text after a failed save', async (lang, strings) => {
    const { i18n, render } = await load(401)
    i18n.setLocale(lang)
    await new Promise((r) => setTimeout(r, 0))
    expect(strings.settings.langNotSaved).toBeTruthy()
    for (const mode of [undefined, 'panel']) {
      const html = render(mode)
      expect(html).toContain('data-lang-notice="1"')
      expect(html).toContain(strings.settings.langNotSaved)
    }
  })

  it('shows nothing after a successful save', async () => {
    const { i18n, render } = await load(200)
    i18n.setLocale('zh-TW')
    await new Promise((r) => setTimeout(r, 0))
    for (const mode of [undefined, 'panel']) expect(render(mode)).not.toContain(zhTW.settings.langNotSaved)
  })
})

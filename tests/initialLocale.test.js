import { expect, it, vi } from 'vitest'

// A11Y-3 (no fix needed): the entry point sets <html lang> from the detected locale before first render.
vi.mock('react-dom/client', () => ({ default: { createRoot: () => ({ render: () => {} }) } }))
vi.mock('../src/App', () => ({ default: () => null }))
vi.mock('../src/systems/characterAppearance', () => ({ initAppearance: () => {} }))
vi.mock('../src/i18n', () => ({ locale: () => 'zh-TW' }))

it('sets document.documentElement.lang on startup', async () => {
  const html = { lang: 'en' }
  vi.stubGlobal('window', { addEventListener: () => {} })
  vi.stubGlobal('document', { documentElement: html, getElementById: () => ({}) })
  await import('../src/main.jsx')
  expect(html.lang).toBe('zh-TW')
  vi.unstubAllGlobals()
})

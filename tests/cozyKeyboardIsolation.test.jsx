import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ effects: [], pause: vi.fn(), setLocale: vi.fn(), listeners: {} }))
vi.mock('react', async original => ({ ...await original(), useEffect: fn => env.effects.push(fn) }))
vi.mock('../src/components/PixelOffice', () => ({ default: () => null }))
vi.mock('../src/components/ControlPanel', () => ({ default: () => null }))
vi.mock('../src/components/ActivityFeed', () => ({ default: () => null }))
vi.mock('../src/systems/platformDetect', () => ({ detectPlatform: () => 'browser', getPlatformConfig: () => ({}) }))
vi.mock('../src/systems/store', () => ({ useOfficeStore: { getState: () => ({ togglePause: env.pause }) } }))
vi.mock('../src/i18n', () => ({
  setLocale: env.setLocale,
  locale: () => 'en',
  availableLocales: () => ['en', 'zh-TW'],
}))
import App from '../src/App.jsx'

afterEach(() => vi.unstubAllGlobals())
it('global pause ignores consumed and native interactive keys but retains background Space', () => {
  vi.stubGlobal('window', {
    location: { search: '' },
    addEventListener: (name, handler) => { env.listeners[name] = handler },
    removeEventListener: vi.fn(),
  })
  renderToStaticMarkup(<App />)
  const cleanups = env.effects.map(fn => fn())
  const event = { key: ' ', target: { tagName: 'BUTTON' }, preventDefault: vi.fn() }
  env.listeners.keydown({ ...event, defaultPrevented: true })
  expect(env.pause).not.toHaveBeenCalled()
  env.listeners.keydown({ ...event, defaultPrevented: false })
  expect(env.pause).not.toHaveBeenCalled()
  expect(event.preventDefault).not.toHaveBeenCalled()
  env.listeners.keydown({ ...event, target: { tagName: 'BODY' }, defaultPrevented: false })
  expect(env.pause).toHaveBeenCalledOnce()

  const repeatSpace = {
    key: ' ', repeat: true, defaultPrevented: false,
    target: { tagName: 'BODY' }, preventDefault: vi.fn(),
  }
  env.listeners.keydown(repeatSpace)
  expect(repeatSpace.preventDefault).toHaveBeenCalledOnce()
  expect(env.pause).toHaveBeenCalledOnce()

  env.listeners.keydown({ key: 'L', repeat: false, defaultPrevented: false, target: { tagName: 'BODY' } })
  env.listeners.keydown({ key: 'L', repeat: true, defaultPrevented: false, target: { tagName: 'BODY' } })
  expect(env.setLocale).toHaveBeenCalledOnce()

  // Browser/shell chords (Ctrl+L = address bar, Cmd+L, Alt+L, Ctrl+Space) are not office shortcuts.
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    const chordSpace = { key: ' ', [modifier]: true, defaultPrevented: false, target: { tagName: 'BODY' }, preventDefault: vi.fn() }
    env.listeners.keydown({ key: 'l', [modifier]: true, defaultPrevented: false, target: { tagName: 'BODY' } })
    env.listeners.keydown(chordSpace)
    expect(chordSpace.preventDefault).not.toHaveBeenCalled()
  }
  expect(env.setLocale).toHaveBeenCalledOnce()
  expect(env.pause).toHaveBeenCalledOnce()

  const repeatedButtonSpace = {
    key: ' ', repeat: true, defaultPrevented: false,
    target: { tagName: 'BUTTON' }, preventDefault: vi.fn(),
  }
  env.listeners.keydown(repeatedButtonSpace)
  expect(repeatedButtonSpace.preventDefault).not.toHaveBeenCalled()
  expect(env.pause).toHaveBeenCalledOnce()
  cleanups.forEach(fn => fn?.())
})

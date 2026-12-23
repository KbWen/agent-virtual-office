import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A11Y-2: Space / L must stay quiet while an overlay owns focus. Driven through App's real handler.
const env = vi.hoisted(() => ({ effects: [], pause: vi.fn(), setLocale: vi.fn(), listeners: {} }))
vi.mock('react', async original => ({ ...await original(), useEffect: fn => env.effects.push(fn) }))
vi.mock('../src/components/PixelOffice', () => ({ default: () => null }))
vi.mock('../src/components/ControlPanel', () => ({ default: () => null }))
vi.mock('../src/components/ActivityFeed', () => ({ default: () => null }))
vi.mock('../src/systems/platformDetect', () => ({ detectPlatform: () => 'browser', getPlatformConfig: () => ({}) }))
vi.mock('../src/systems/store', () => ({ useOfficeStore: { getState: () => ({ togglePause: env.pause }) } }))
vi.mock('../src/i18n', () => ({ setLocale: env.setLocale, locale: () => 'en', availableLocales: () => ['en', 'zh-TW'] }))
vi.mock('../src/systems/tabTitle', () => ({ startTabTitle: () => () => {} }))
import App from '../src/App.jsx'

// No DOM library in this repo: a tiny element whose closest()/querySelector() understand the
// selector forms used here (tag, [a="v"], [a]:not([a="v"])). The browser check covers real DOM.
function matches(el, selectorList) {
  return selectorList.split(',').some((raw) => {
    const [, tag, attr, value, notValue] = raw.trim().match(/^([a-z]*)(?:\[([\w-]+)(?:="([^"]*)")?\])?(?::not\(\[[\w-]+="([^"]*)"\]\))?$/)
    if (tag && el.tagName.toLowerCase() !== tag) return false
    if (attr && !(attr in el.attrs)) return false
    if (value !== undefined && el.attrs[attr] !== value) return false
    return notValue === undefined || el.attrs[attr] !== notValue
  })
}
function el(tagName, attrs = {}, parent = null) {
  return {
    tagName, attrs, parent,
    closest(selector) {
      for (let node = this; node; node = node.parent) if (matches(node, selector)) return node
      return null
    },
  }
}

const body = el('BODY')
let openOverlays = []
let cleanups = []
beforeAll(() => {
  vi.stubGlobal('window', {
    location: { search: '' },
    addEventListener: (name, handler) => { env.listeners[name] = handler },
    removeEventListener: vi.fn(),
  })
  vi.stubGlobal('document', {
    body,
    documentElement: el('HTML'),
    querySelector: (selector) => openOverlays.find(node => matches(node, selector)) || null,
  })
  renderToStaticMarkup(<App />)
  cleanups = env.effects.map(fn => fn())
})
afterAll(() => { cleanups.forEach(fn => fn?.()); vi.unstubAllGlobals() })
beforeEach(() => { env.pause.mockClear(); env.setLocale.mockClear(); openOverlays = [] })

function press(key, target, extra = {}) {
  const event = { key, target, defaultPrevented: false, preventDefault: vi.fn(), ...extra }
  env.listeners.keydown(event)
  return event
}
function expectQuiet(target, extra) {
  const space = press(' ', target, extra)
  press('l', target, extra)
  press('L', target, extra)
  expect({ pause: env.pause.mock.calls.length, language: env.setLocale.mock.calls.length }).toEqual({ pause: 0, language: 0 })
  expect(space.preventDefault).not.toHaveBeenCalled()
}
function expectBoth(target) {
  press(' ', target)
  press('l', target)
  expect({ pause: env.pause.mock.calls.length, language: env.setLocale.mock.calls.length }).toEqual({ pause: 1, language: 1 })
}

describe('overlay focus owns Space and L', () => {
  it.each(['dialog', 'alertdialog', 'menu'])('on a role=%s container itself', (role) => {
    expectQuiet(el('g', { role }, body))
  })
  it.each(['dialog', 'menu'])('on anything inside a role=%s', (role) => {
    const box = el('DIV', { role }, body)
    expectQuiet(el('DIV', {}, el('DIV', {}, box)))
    expectQuiet(el('BUTTON', {}, box))
    expectQuiet(el('g', { role: 'button' }, box))
  })
  it.each(['radio', 'radiogroup', 'switch', 'slider'])('on a role=%s control', (role) => {
    expectQuiet(el('BUTTON', { role }, body))
  })
  it.each(['INPUT', 'TEXTAREA', 'SELECT'])('on a native %s', (tag) => {
    expectQuiet(el(tag, {}, body))
  })
  it('on contenteditable content, at any depth and in any spelling', () => {
    for (const value of ['', 'true', 'plaintext-only']) {
      expectQuiet(el('SPAN', {}, el('DIV', { contenteditable: value }, body)))
    }
  })
})

describe('focus on body', () => {
  it('belongs to an open menu or modal dialog', () => {
    for (const overlay of [el('DIV', { role: 'menu' }, body), el('DIV', { role: 'dialog', 'aria-modal': 'true' }, body)]) {
      openOverlays = [overlay]
      expectQuiet(body)
    }
  })
  it('stays with the office while only a non-modal dialog (Help hint, postcard, inspector) is open', () => {
    openOverlays = [el('DIV', { role: 'dialog' }, body), el('SECTION', { role: 'dialog', 'aria-modal': 'false' }, body)]
    expectBoth(body)
  })
})

describe('the office keeps its shortcuts', () => {
  it('on body and on the scene', () => {
    expectBoth(body)
    env.pause.mockClear(); env.setLocale.mockClear()
    expectBoth(el('svg', {}, el('DIV', {}, body)))
  })
  it('keeps L, but leaves Space to native activation, on a button, link or agent', () => {
    for (const target of [el('BUTTON', {}, body), el('A', { href: '#' }, body), el('g', { role: 'button' }, body)]) {
      env.pause.mockClear(); env.setLocale.mockClear()
      press(' ', target); press('l', target)
      expect(env.pause).not.toHaveBeenCalled()
      expect(env.setLocale).toHaveBeenCalledOnce()
    }
  })
})

describe('keys that are not a shortcut', () => {
  it.each([
    ['IME composition', { isComposing: true }],
    ['IME keyCode 229', { keyCode: 229 }],
    ['Ctrl chord', { ctrlKey: true }],
    ['Meta chord', { metaKey: true }],
    ['Alt chord', { altKey: true }],
  ])('%s', (_name, extra) => expectQuiet(body, extra))
  it('key repeat does not toggle again', () => {
    press(' ', body, { repeat: true }); press('l', body, { repeat: true })
    expect(env.pause).not.toHaveBeenCalled()
    expect(env.setLocale).not.toHaveBeenCalled()
  })
})

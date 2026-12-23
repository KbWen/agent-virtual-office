// spec_ref: docs/specs/clickable-office-objects.md "Keyboard access".
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import en from '../src/locales/en.json'
import zh from '../src/locales/zh-TW.json'
import PixelOffice from '../src/components/PixelOffice.jsx'

const KEYS = { coffee: 'coffeeAria', whiteboard: 'whiteboardAria', deploy: 'deployAria' }

describe('mouse objects are buttons (A11Y-1)', () => {
  const html = renderToStaticMarkup(<PixelOffice mode="full" />)

  it.each(Object.entries(KEYS))('%s has role, tab stop, name and hidden art', (name, key) => {
    const tag = html.match(new RegExp(`<g [^>]*data-scene-action="${name}"[^>]*>`))?.[0]
    expect(tag, name).toBeTruthy()
    expect(tag).toContain('role="button"')
    expect(tag).toContain('tabindex="0"')
    expect(tag).toContain(`aria-label="${en.aria[key]}"`)
    expect(html.slice(html.indexOf(tag) + tag.length)).toMatch(/^<g aria-hidden="true">/)
  })

  it('tab order follows the scene and both locales name the objects', () => {
    const order = [...html.matchAll(/data-scene-(?:action|cozy)="(\w+)"/g)].map((m) => m[1])
    expect(order).toEqual(['postcard', 'deploy', 'whiteboard', 'star', 'coffee'])
    for (const key of Object.values(KEYS)) expect(zh.aria[key]).toMatch(/[一-鿿]/)
  })

  it('keyboard focus is outlined, also in forced colors', () => {
    const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8')
    expect(css).toMatch(/\[data-scene-action\]:focus-visible\s*{[^}]*outline: 2px solid/)
    expect(css).toMatch(/forced-colors: active\)\s*{\s*\[data-scene-action\]:focus-visible\s*{[^}]*Highlight/)
  })
})

describe('SceneAction input rules', () => {
  const setup = async () => {
    vi.resetModules()
    vi.doMock('../src/i18n', () => ({ useLocale: () => {}, t: (_k, f) => f }))
    const { default: SceneAction } = await import('../src/components/SceneAction.jsx')
    const onActivate = vi.fn()
    const root = SceneAction({ name: 'x', labelKey: 'aria.x', fallback: 'x', onActivate, children: null })
    const event = (extra) => ({ preventDefault: vi.fn(), stopPropagation: vi.fn(), ...extra })
    return { root, onActivate, event }
  }

  it('Enter and Space act once, are consumed, and never repeat', async () => {
    const { root, onActivate, event } = await setup()
    for (const key of ['Enter', ' ']) {
      const e = event({ key, repeat: false })
      root.props.onKeyDown(e)
      expect(e.preventDefault).toHaveBeenCalledOnce()
      expect(e.stopPropagation).toHaveBeenCalledOnce()
      const held = event({ key, repeat: true })
      root.props.onKeyDown(held)
      expect(held.preventDefault).toHaveBeenCalledOnce()
    }
    expect(onActivate).toHaveBeenCalledTimes(2)
  })

  it('leaves other keys and shortcut chords alone; a mouse press takes no focus', async () => {
    const { root, onActivate, event } = await setup()
    for (const extra of [{ key: 'l' }, { key: 'Tab' }, { key: ' ', ctrlKey: true }, { key: 'Enter', metaKey: true }]) {
      const e = event(extra)
      root.props.onKeyDown(e)
      expect(e.preventDefault).not.toHaveBeenCalled()
    }
    expect(onActivate).not.toHaveBeenCalled()
    const down = event({})
    root.props.onMouseDown(down)
    expect(down.preventDefault).toHaveBeenCalledOnce()
    root.props.onClick(event({}))
    expect(onActivate).toHaveBeenCalledOnce()
  })
})

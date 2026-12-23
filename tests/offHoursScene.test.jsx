// spec_ref: docs/specs/avo-201-real-clock-off-hours.md AC-2,3,4,5,6,9
// Renders the real full scene with react-dom/server. Under SSR a real zustand selector returns
// the INITIAL snapshot, so (as in panelOverlayBounds.test.jsx) a fake store applies each selector
// to a controllable state object.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

let fakeState = null
vi.mock('../src/systems/store', async (importOriginal) => {
  const real = await importOriginal()
  const useOfficeStore = (selector) => selector(fakeState)
  useOfficeStore.getState = () => fakeState
  useOfficeStore.setState = () => {}
  useOfficeStore.subscribe = () => () => {}
  return { ...real, useOfficeStore, __realStore: real.useOfficeStore }
})
const storeModule = await import('../src/systems/store')
const { default: PixelOffice } = await import('../src/components/PixelOffice.jsx')

const FLAGS_ON = { calmEnabled: true, offHoursEnabled: true, planningPodEnabled: false }
const FLAGS_OFF = { calmEnabled: true, offHoursEnabled: false, planningPodEnabled: false }
const BLIND = /data-off-hours-blind=/g
const count = (html, re) => (html.match(re) || []).length
const FRESH = () => ({ dev: { status: 'working', expiresAt: Date.now() + 60_000 } })

function setup(over = {}) {
  const base = storeModule.__realStore.getInitialState()
  fakeState = {
    ...base, hour: 23, weekday: 3, lightingEnabled: true, reducedMotion: false,
    officeCalm: { mode: 'quiet', eligibleSince: 0 }, experienceFlags: FLAGS_ON,
    externalStatus: {}, ...over,
  }
}
const render = (over) => { setup(over); return renderToStaticMarkup(<PixelOffice />) }
const hasOvertime = (html) => html.includes('OVERTIME')
// The glow wrapper is the only <g opacity="0.7|0.85" pointer-events> the feature can add.
const glowWrap = (html, v) => html.includes(`<g opacity="${v}" data-off-hours-glow="${v}">`)

beforeEach(() => { fakeState = null })

describe('flag off equals baseline (hard constraint)', () => {
  it('is independent of weekday and calm mode — for night, weekend and day', () => {
    for (const hour of [3, 12, 23]) { // night, clear day, late night
      let ref
      for (const externalStatus of [FRESH(), {}]) { // work evidence moves only the OVERTIME chip
        ref = render({ hour, experienceFlags: FLAGS_OFF, weekday: 3, officeCalm: { mode: 'unknown', eligibleSince: null }, externalStatus })
        for (const weekday of [0, 6]) {
          for (const mode of ['quiet', 'active']) {
            expect(render({ hour, experienceFlags: FLAGS_OFF, weekday, officeCalm: { mode, eligibleSince: 0 }, externalStatus }))
              .toBe(ref)
          }
        }
      }
      expect(count(ref, BLIND)).toBe(0)
      expect(glowWrap(ref, '0.7')).toBe(false)
      expect(glowWrap(ref, '0.85')).toBe(false)
      // No trace of the feature at all: no glow wrapper at any scale, no clip definition.
      expect(ref).not.toContain('data-off-hours-glow')
      expect(ref).not.toContain('blind-clip-')
    }
  }, 120_000)
  it('flag off: the OVERTIME chip needs hour >= 22 AND fresh work too (avo-201 amendment)', () => {
    const off = (over) => hasOvertime(render({ hour: 23, experienceFlags: FLAGS_OFF, ...over }))
    expect(off({ externalStatus: {} })).toBe(false)
    expect(off({ externalStatus: { a: { status: 'blocked', expiresAt: Date.now() + 60_000 } } })).toBe(false)
    expect(off({ externalStatus: FRESH() })).toBe(true)
    expect(off({ hour: 21, externalStatus: FRESH() })).toBe(false)
  })
  it('a missing flag object behaves as off', () => {
    expect(count(render({ experienceFlags: undefined }), BLIND)).toBe(0)
  })
})

describe('quiet gating (AC-2, AC-9: removing it must fail a test)', () => {
  it('quiet deep night: exactly one clipped blind per window (10) and halo/glow scaled 0.7', () => {
    const html = render({ hour: 23, weekday: 3 })
    expect(count(html, BLIND)).toBe(10)
    expect(glowWrap(html, '0.7')).toBe(true)
  })
  it.each(['active', 'settling', 'unknown'])('calm mode %s restores baseline immediately', (mode) => {
    const html = render({ hour: 23, officeCalm: { mode, eligibleSince: 0 } })
    expect(count(html, BLIND)).toBe(0)
    expect(glowWrap(html, '0.7')).toBe(false)
  })
  it('lighting off, reduced motion each remove the added treatment', () => {
    expect(count(render({ hour: 23, lightingEnabled: false }), BLIND)).toBe(0)
    expect(count(render({ hour: 23, reducedMotion: true }), BLIND)).toBe(0)
  })
  it('high-contrast preference suppresses it', () => {
    const prev = globalThis.window
    globalThis.window = { matchMedia: (q) => ({ matches: q.includes('prefers-contrast') }) }
    try { expect(count(render({ hour: 23 }), BLIND)).toBe(0) } finally {
      if (prev === undefined) delete globalThis.window; else globalThis.window = prev
    }
  })
})

describe('weekend / night precedence and geometry (AC-3, AC-5)', () => {
  it('weekday daytime adds nothing; weekend daytime adds only the 10% blind and 0.85 scaling', () => {
    expect(count(render({ hour: 12, weekday: 3 }), BLIND)).toBe(0)
    const wk = render({ hour: 18, weekday: 6 })
    expect(count(wk, BLIND)).toBe(10)
    expect(wk).toContain('data-off-hours-blind="0.1"')
    expect(wk).not.toContain('data-off-hours-blind="0.22"')
    expect(glowWrap(wk, '0.85')).toBe(true)
  })
  it('weekend night: night wins, never two blind groups per window', () => {
    const html = render({ hour: 23, weekday: 0 })
    expect(count(html, BLIND)).toBe(10)
    expect(html).toContain('data-off-hours-blind="0.22"')
    expect(html).not.toContain('data-off-hours-blind="0.1"')
  })
  it('blind is static, putty-coloured, <=0.15 opacity, clipped inside its window, no animation', () => {
    const html = render({ hour: 23 })
    const groups = html.match(/<g data-off-hours-blind="[^"]*"[^>]*>.*?<\/g>/g) || []
    expect(groups).toHaveLength(10)
    for (const g of groups) {
      expect(g).toContain('opacity="0.15"')
      expect(g).toContain('clip-path="url(#blind-clip-')
      expect(g).toContain('fill="#D8CDBE"')
      expect(g).not.toMatch(/<animate|animation/)
    }
    const clips = [...html.matchAll(/<clipPath id="blind-clip-[^"]*"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
    expect(clips).toHaveLength(10)
    for (const [, , , w, h] of clips) {
      expect(Number(h)).toBeLessThanOrEqual(0.22 * 28) // tallest window is 28
      expect(Number(w)).toBeLessThanOrEqual(44)
    }
  })
  it('adds no new full-scene rect and leaves the global tint untouched', () => {
    const on = render({ hour: 23 })
    const off = render({ hour: 23, experienceFlags: FLAGS_OFF })
    const full = (h) => count(h, /<rect x="0" y="0" width="800" height="560"/g)
    expect(full(on)).toBe(full(off))
  })
  it('zero stays zero: no halo scaling wrapper at clear midday even on a quiet weekend', () => {
    // hour 12 has lightOverlay.opacity 0 -> no halos/glows are rendered, so nothing to scale.
    const html = render({ hour: 12, weekday: 6 })
    expect(glowWrap(html, '0.85')).toBe(false)
    expect(html).not.toContain('lamp-halo-')
  })
})

describe('OVERTIME chip (AC-6)', () => {
  it('with the flag on needs hour >= 22 AND fresh explicit working/planning', () => {
    expect(hasOvertime(render({ hour: 23, externalStatus: FRESH() }))).toBe(true)
    expect(hasOvertime(render({ hour: 22, externalStatus: { a: { status: 'planning', expiresAt: Date.now() + 60_000 } } }))).toBe(true)
    expect(hasOvertime(render({ hour: 21, externalStatus: FRESH() }))).toBe(false)
  })
  it('quiet / empty / blocker-only / expired / thinking never claim overtime', () => {
    const soon = Date.now() + 60_000
    expect(hasOvertime(render({ hour: 23, externalStatus: {} }))).toBe(false)
    expect(hasOvertime(render({ hour: 23, externalStatus: { a: { status: 'blocked', expiresAt: soon } } }))).toBe(false)
    expect(hasOvertime(render({ hour: 23, externalStatus: { a: { status: 'awaiting-approval', expiresAt: soon } } }))).toBe(false)
    expect(hasOvertime(render({ hour: 23, externalStatus: { a: { status: 'thinking', expiresAt: soon } } }))).toBe(false)
    expect(hasOvertime(render({ hour: 23, externalStatus: { a: { status: 'working', expiresAt: Date.now() - 1 } } }))).toBe(false)
  })
  it('lighting off still hides the chip (it lives in the lighting group, unchanged)', () => {
    expect(hasOvertime(render({ hour: 23, lightingEnabled: false, externalStatus: FRESH() }))).toBe(false)
  })
})

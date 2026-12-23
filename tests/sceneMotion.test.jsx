import { describe, it, expect, vi, beforeAll } from 'vitest'
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'

// VIS-1/2/8. SSR reads zustand's initial snapshot, so the hook is mocked to read live state.
vi.mock('../src/systems/store', async (orig) => {
  const actual = await orig()
  const real = actual.useOfficeStore
  const hook = Object.assign((sel) => (sel ? sel(real.getState()) : real.getState()), real)
  return { ...actual, useOfficeStore: hook }
})

const { useOfficeStore } = await import('../src/systems/store')
const office = await import('../src/components/PixelOffice.jsx')
const PixelOffice = office.default
const PetSprite = (await import('../src/components/petSprites.jsx')).default
const { PET_MODES } = await import('../src/systems/petState.js')

const loops = (html) => (html.match(/<animate(Transform|Motion)?\b[^>]*>/g) || [])
function scene(reducedMotion, activeEvent) {
  const agents = { ...useOfficeStore.getState().agents }
  const statuses = ['working', 'blocked', 'awaiting-approval', 'planning', 'done']
  Object.keys(agents).slice(0, 5).forEach((id, i) => { agents[id] = { ...agents[id], status: statuses[i] } })
  useOfficeStore.setState({ agents, reducedMotion, activeEvent, activeWorkflow: '/implement', hour: 22, mood: 'stressed' })
  return renderToStaticMarkup(<PixelOffice mode="full" />)
}

describe('reduced motion (VIS-2)', () => {
  beforeAll(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

  it.each(['dog-visit', 'boss-visit', 'deploy-success'])('%s at night with a workflow has no SMIL', (id) => {
    expect(loops(scene(true, { id }))).toEqual([])
  })

  it('normal motion still animates, and reduced motion keeps every status ring colour', () => {
    const moving = scene(false, { id: 'dog-visit' })
    expect(loops(moving).length).toBeGreaterThan(20)
    const still = scene(true, { id: 'dog-visit' })
    const rings = (h) => (h.match(/<circle cx="0" cy="-18" r="22" fill="none" stroke="[^"]+"/g) || []).sort()
    expect(rings(still).length).toBeGreaterThan(0)
    expect(rings(still)).toEqual(rings(moving))
  })

  it('a visitor stands at a representative stop instead of at the door', () => {
    const at = (h, v) => h.match(new RegExp(`<g transform="translate\\(([\\d.]+), ([\\d.]+)\\)[^"]*" data-visitor="${v}"`)).slice(1).map(Number)
    expect(at(scene(true, { id: 'boss-visit' }), 'boss')[0]).toBe(300)
    expect(at(scene(true, { id: 'dog-visit' }), 'dog')[0]).toBe(228)
  })

  it('bubbles do not slide or fade under reduced motion', () => {
    const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8')
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*{\s*\.speech-bubble\s*{[^}]*transition: none !important/)
  })
})

describe('eureka drawing stays on the board (VIS-1)', () => {
  const inside = (x, y) => {
    const b = office.WHITEBOARD
    expect(x).toBeGreaterThanOrEqual(b.x); expect(x).toBeLessThanOrEqual(b.x + b.w)
    expect(y).toBeGreaterThanOrEqual(b.y); expect(y).toBeLessThanOrEqual(b.y + b.h)
  }

  it('strokes, circle and "!" are inside the board bounds', () => {
    const html = renderToStaticMarkup(<svg><office.EurekaStrokes progress={1} /></svg>)
    for (const m of html.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)) {
      inside(+m[1], +m[2]); inside(+m[3], +m[4])
    }
    const [, cx, cy, r] = html.match(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/).map(Number)
    inside(cx - r, cy - r); inside(cx + r, cy + r)
    const [, tx, ty] = html.match(/<text x="([\d.]+)" y="([\d.]+)"/).map(Number)
    inside(tx, ty - 8)
  })

  it('the sparkle ring is inside the board and scales around itself', () => {
    useOfficeStore.setState({ reducedMotion: false, activeEvent: { id: 'eureka' } })
    const html = renderToStaticMarkup(<svg><office.EventJuice /></svg>)
    const marks = [...html.matchAll(/<text x="([\d.]+)" y="([\d.]+)"/g)]
    expect(marks.length).toBeGreaterThan(0)
    for (const m of marks) { inside(+m[1], +m[2] - 6); inside(+m[1], +m[2]) }
    expect(html).toContain('transform-box:fill-box')
  })

  it('reduced motion draws neither', () => {
    useOfficeStore.setState({ reducedMotion: true, activeEvent: { id: 'eureka' } })
    expect(renderToStaticMarkup(<svg><office.EventJuice /><office.WhiteboardAnimation /></svg>)).toBe('<svg></svg>')
  })
})

describe('pet poses (VIS-8)', () => {
  const pose = (type, mode, reducedMotion = false) =>
    renderToStaticMarkup(<svg><PetSprite type={type} mode={mode} reducedMotion={reducedMotion} /></svg>)

  it.each(['rabbit', 'bird', 'hamster'])('%s has its own alert and celebrate silhouettes', (type) => {
    const poses = [PET_MODES.WANDER, PET_MODES.ALERT, PET_MODES.CELEBRATE].map((m) => pose(type, m))
    expect(new Set(poses).size).toBe(3)
  })

  it('the vacuum alert light blinks in place and is steady under reduced motion', () => {
    expect(pose('vacuum', PET_MODES.ALERT)).toContain('pet-led-blink')
    expect(pose('vacuum', PET_MODES.ALERT)).not.toContain('pet-snooze')
    expect(pose('vacuum', PET_MODES.ALERT, true)).not.toContain('animation')
    const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8')
    const frames = css.match(/@keyframes pet-led-blink\s*{([^]*?)\n}/)[1]
    expect(frames).not.toContain('transform')
  })
})

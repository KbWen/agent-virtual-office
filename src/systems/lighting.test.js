import { describe, it, expect } from 'vitest'
import {
  getLightingOverlay, MAX_OPACITY, getOffHoursScene, hasFreshExplicitWork, OFF_HOURS_NEUTRAL,
} from './lighting'

const RGB = /^rgb\((\d{1,3}), (\d{1,3}), (\d{1,3})\)$/

function parseRgb(fill) {
  const m = fill.match(RGB)
  expect(m, `fill should be rgb(): ${fill}`).toBeTruthy()
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

describe('getLightingOverlay — time-of-day color grade', () => {
  it('returns an SVG-ready rgb() fill and a 0..1 opacity for every hour', () => {
    for (let h = 0; h < 24; h++) {
      const { fill, opacity } = getLightingOverlay(h)
      const [r, g, b] = parseRgb(fill)
      for (const c of [r, g, b]) expect(c).toBeGreaterThanOrEqual(0), expect(c).toBeLessThanOrEqual(255)
      expect(opacity).toBeGreaterThanOrEqual(0)
      expect(opacity).toBeLessThanOrEqual(1)
    }
  })

  it('is fully clear (no tint) through the working midday 9–16', () => {
    for (let h = 9; h <= 16; h++) {
      expect(getLightingOverlay(h).opacity).toBe(0)
    }
  })

  it('is deep night at the day boundaries (0, 23) — capped, desaturated indigo (not near-black)', () => {
    expect(getLightingOverlay(0).opacity).toBeCloseTo(MAX_OPACITY, 3)
    expect(getLightingOverlay(23).opacity).toBeCloseTo(MAX_OPACITY, 3)
    // Blue-dominant indigo, lifted off near-black so sprites/labels keep luminance.
    const [r, g, b] = parseRgb(getLightingOverlay(0).fill)
    expect(b).toBeGreaterThan(r)
    expect(b).toBeGreaterThan(g)
    expect(r + g + b).toBeGreaterThan(30) // not crushed to black
    expect(r + g + b).toBeLessThan(110)   // still clearly night
  })

  it('never exceeds the status-legibility opacity ceiling (0.38) at any hour', () => {
    for (let h = 0; h < 24; h++) {
      expect(getLightingOverlay(h).opacity).toBeLessThanOrEqual(MAX_OPACITY + 1e-9)
    }
  })

  it('transitions smoothly — no adjacent-hour opacity jump exceeds 0.16', () => {
    let prev = getLightingOverlay(0).opacity
    let maxJump = 0
    for (let h = 1; h <= 23; h++) {
      const op = getLightingOverlay(h).opacity
      maxJump = Math.max(maxJump, Math.abs(op - prev))
      prev = op
    }
    // wrap 23 -> 0 too
    maxJump = Math.max(maxJump, Math.abs(getLightingOverlay(0).opacity - prev))
    expect(maxJump).toBeLessThanOrEqual(0.16)
  })

  it('evening dusk is dimmer than midday and dawn is warm (red >= blue at hour 7)', () => {
    expect(getLightingOverlay(20).opacity).toBeGreaterThan(getLightingOverlay(13).opacity)
    const [r, , b] = parseRgb(getLightingOverlay(7).fill)
    expect(r).toBeGreaterThanOrEqual(b) // dawn tint skews warm
  })

  it('falls back to deep night for non-finite input and wraps out-of-range hours', () => {
    expect(getLightingOverlay(undefined).opacity).toBeCloseTo(MAX_OPACITY, 3)
    expect(getLightingOverlay(NaN).opacity).toBeCloseTo(MAX_OPACITY, 3)
    // 24 wraps to 0
    expect(getLightingOverlay(24)).toEqual(getLightingOverlay(0))
  })
})

// ── AVO-201: getOffHoursScene ────────────────────────────────────────────────
const ON = { hour: 12, weekday: 3, calmMode: 'quiet', lightingEnabled: true,
  reducedMotion: false, contrastMore: false, offHoursEnabled: true }
const scene = (over = {}) => getOffHoursScene({ ...ON, ...over })
const NEUTRAL = { active: false, blindFraction: 0, glowScale: 1 }

describe('getOffHoursScene — hour/day matrix (AC-1)', () => {
  it('weekday daytime is neutral for every hour 6..21 Mon–Fri', () => {
    for (const weekday of [1, 2, 3, 4, 5]) {
      for (let hour = 6; hour <= 21; hour++) expect(scene({ hour, weekday })).toEqual(NEUTRAL)
    }
  })
  it('deep night boundaries 21→22, 23→0, 5→6 on a weekday', () => {
    expect(scene({ hour: 21 })).toEqual(NEUTRAL)
    for (const hour of [22, 23, 0, 5]) {
      expect(scene({ hour })).toEqual({ active: true, blindFraction: 0.22, glowScale: 0.70 })
    }
    expect(scene({ hour: 6 })).toEqual(NEUTRAL)
  })
  it('weekend boundary: Sat/Sun daytime is the light 10% treatment, Fri/Mon daytime is not', () => {
    expect(scene({ hour: 12, weekday: 6 })).toEqual({ active: true, blindFraction: 0.10, glowScale: 0.85 })
    expect(scene({ hour: 12, weekday: 0 })).toEqual({ active: true, blindFraction: 0.10, glowScale: 0.85 })
    expect(scene({ hour: 12, weekday: 5 })).toEqual(NEUTRAL) // Friday
    expect(scene({ hour: 12, weekday: 1 })).toEqual(NEUTRAL) // Monday
    // Friday 21:00 stays neutral; Saturday 06:00 is already weekend daytime.
    expect(scene({ hour: 21, weekday: 5 })).toEqual(NEUTRAL)
    expect(scene({ hour: 6, weekday: 6 })).toEqual({ active: true, blindFraction: 0.10, glowScale: 0.85 })
    // Sunday 21:00 weekend, Sunday 22:00 deep night wins.
    expect(scene({ hour: 21, weekday: 0 }).blindFraction).toBe(0.10)
    expect(scene({ hour: 22, weekday: 0 }).blindFraction).toBe(0.22)
  })
  it('night wins over weekend: never stacks, always a single blind fraction', () => {
    for (const weekday of [0, 6]) {
      for (const hour of [22, 23, 0, 3, 5]) {
        expect(scene({ hour, weekday })).toEqual({ active: true, blindFraction: 0.22, glowScale: 0.70 })
      }
    }
  })
  it('every active result stays within the spec budget (blind <= 22%, glow scale in (0,1))', () => {
    for (let weekday = 0; weekday < 7; weekday++) for (let hour = 0; hour < 24; hour++) {
      const r = scene({ hour, weekday })
      expect(r.blindFraction).toBeLessThanOrEqual(0.22)
      expect(r.glowScale).toBeLessThanOrEqual(1)
      expect(r.glowScale).toBeGreaterThan(0)
    }
  })
  it('invalid hour / weekday / input are neutral', () => {
    for (const hour of [-1, 24, 12.5, NaN, undefined, null, '22', Infinity]) {
      expect(scene({ hour, weekday: 6 })).toEqual(NEUTRAL)
    }
    for (const weekday of [-1, 7, 2.5, NaN, undefined, null, '6']) {
      expect(scene({ hour: 23, weekday })).toEqual(NEUTRAL)
    }
    expect(getOffHoursScene()).toEqual(NEUTRAL)
    expect(getOffHoursScene(null)).toEqual(NEUTRAL)
  })
})

describe('getOffHoursScene — gating (AC-2, AC-4)', () => {
  const night = { hour: 23, weekday: 3 }
  it('requires offHoursEnabled, lightingEnabled and calmMode=quiet', () => {
    expect(scene(night).active).toBe(true)
    expect(scene({ ...night, offHoursEnabled: false })).toEqual(NEUTRAL)
    expect(scene({ ...night, offHoursEnabled: undefined })).toEqual(NEUTRAL)
    expect(scene({ ...night, lightingEnabled: false })).toEqual(NEUTRAL)
    expect(scene({ ...night, lightingEnabled: undefined })).toEqual(NEUTRAL)
  })
  it('any non-quiet calm mode removes the treatment immediately', () => {
    for (const calmMode of ['active', 'settling', 'unknown', undefined, null, '', 'Quiet']) {
      expect(scene({ ...night, calmMode })).toEqual(NEUTRAL)
      expect(scene({ hour: 12, weekday: 6, calmMode })).toEqual(NEUTRAL)
    }
  })
  it('reduced-motion and high-contrast suppress it', () => {
    expect(scene({ ...night, reducedMotion: true })).toEqual(NEUTRAL)
    expect(scene({ ...night, contrastMore: true })).toEqual(NEUTRAL)
  })
  it('neutral result is the frozen shared constant and the baseline curve is untouched', () => {
    expect(scene({ ...night, offHoursEnabled: false })).toBe(OFF_HOURS_NEUTRAL)
    expect(Object.isFrozen(OFF_HOURS_NEUTRAL)).toBe(true)
    expect(MAX_OPACITY).toBe(0.38)
    expect(getLightingOverlay(23).opacity).toBe(0.38)
  })
})

describe('hasFreshExplicitWork (AC-6)', () => {
  const now = 1_000_000
  it('counts only unexpired working/planning entries', () => {
    expect(hasFreshExplicitWork({ a: { status: 'working', expiresAt: now + 1 } }, now)).toBe(true)
    expect(hasFreshExplicitWork({ a: { status: 'planning', expiresAt: now + 1 } }, now)).toBe(true)
  })
  it('rejects expired, idle, blocker-only, thinking, done and malformed entries', () => {
    for (const status of ['idle', 'blocked', 'awaiting-approval', 'thinking', 'done', 'offline']) {
      expect(hasFreshExplicitWork({ a: { status, expiresAt: now + 1 } }, now)).toBe(false)
    }
    expect(hasFreshExplicitWork({ a: { status: 'working', expiresAt: now } }, now)).toBe(false)
    expect(hasFreshExplicitWork({ a: { status: 'working' } }, now)).toBe(false)
    expect(hasFreshExplicitWork({ a: null }, now)).toBe(false)
    expect(hasFreshExplicitWork({}, now)).toBe(false)
    expect(hasFreshExplicitWork(undefined, now)).toBe(false)
  })
})

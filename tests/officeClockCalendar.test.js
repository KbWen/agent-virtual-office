// spec_ref: docs/specs/avo-201-real-clock-off-hours.md AC-1, AC-7
// Real Date fixtures (fake system time at LOCAL wall-clock instants) drive the store's real
// updateTime transaction; nothing here renames a timezone while leaving the process clock alone.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { useOfficeStore } from '../src/systems/store.js'
import { getOffHoursScene } from '../src/systems/lighting.js'

afterEach(() => { vi.useRealTimers() })

function tick(y, mo, d, h, mi) {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(y, mo, d, h, mi, 0))
  useOfficeStore.getState().updateTime()
  const s = useOfficeStore.getState()
  return { hour: s.hour, minute: s.minute, weekday: s.weekday }
}
const sceneFor = ({ hour, weekday }) => getOffHoursScene({
  hour, weekday, calmMode: 'quiet', lightingEnabled: true, reducedMotion: false,
  contrastMore: false, offHoursEnabled: true,
})

describe('updateTime carries the local weekday from the same Date', () => {
  it('initial state exposes a valid weekday', () => {
    const w = useOfficeStore.getInitialState().weekday
    expect(Number.isInteger(w) && w >= 0 && w <= 6).toBe(true)
  })
  it('Friday 23:59 -> Saturday 00:00 rolls weekday and hour together', () => {
    // 2026-12-25 is a Friday.
    expect(tick(2026, 11, 25, 23, 59)).toEqual({ hour: 23, minute: 59, weekday: 5 })
    expect(tick(2026, 11, 26, 0, 0)).toEqual({ hour: 0, minute: 0, weekday: 6 })
  })
  it('Sunday 23:59 -> Monday 00:00', () => {
    expect(tick(2026, 11, 27, 23, 59).weekday).toBe(0)
    expect(tick(2026, 11, 28, 0, 0)).toEqual({ hour: 0, minute: 0, weekday: 1 })
  })
  it('a resume after a long pause lands on the correct day, not a stale one', () => {
    tick(2026, 11, 25, 23, 0) // Friday night
    expect(tick(2026, 11, 27, 10, 15)).toEqual({ hour: 10, minute: 15, weekday: 0 }) // Sunday morning
  })
})

describe('scene follows the real clock boundaries (AC-1, AC-7)', () => {
  it('Friday 21:59 neutral -> 22:00 deep night -> Saturday 06:00 weekend daytime -> Monday daytime neutral', () => {
    expect(sceneFor(tick(2026, 11, 25, 21, 59)).active).toBe(false)
    expect(sceneFor(tick(2026, 11, 25, 22, 0)).blindFraction).toBe(0.22)
    expect(sceneFor(tick(2026, 11, 26, 5, 59)).blindFraction).toBe(0.22)
    expect(sceneFor(tick(2026, 11, 26, 6, 0)).blindFraction).toBe(0.10)
    expect(sceneFor(tick(2026, 11, 28, 6, 0)).active).toBe(false) // Monday
  })
  it('the weekday is not re-read per call: it only changes through updateTime', () => {
    tick(2026, 11, 26, 12, 0)
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0)) // clock moves, no updateTime
    expect(useOfficeStore.getState().weekday).toBe(6)
  })
})

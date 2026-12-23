// BUG-25: two tabs of one office share one daily tally. Each "tab" is its own store module
// over the same fake localStorage.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const KEY = 'office-state'
let disk
let full

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 23, 12, 0, 0))
  disk = new Map()
  full = false
  vi.stubGlobal('localStorage', {
    getItem: (k) => disk.get(k) ?? null,
    setItem: (k, v) => {
      if (full) throw new Error('QuotaExceededError')
      disk.set(k, String(v))
    },
    removeItem: (k) => disk.delete(k),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function openTab() {
  const listeners = []
  const hide = []
  vi.stubGlobal('window', {
    location: { search: '', hash: '' },
    matchMedia: () => ({ matches: false }),
    addEventListener: (type, fn) => {
      if (type === 'storage') listeners.push(fn)
      if (type === 'pagehide') hide.push(fn)
    },
    removeEventListener: () => {},
  })
  vi.stubGlobal('document', { documentElement: {}, addEventListener: () => {}, removeEventListener: () => {}, getElementById: () => null, title: '' })
  vi.resetModules()
  const { useOfficeStore } = await import('../src/systems/store.js')
  let seq = 0
  return {
    state: () => useOfficeStore.getState(),
    see: (agentId, status, at = `${Date.now()}${seq++}`) =>
      useOfficeStore.getState().applyExternalStatus([{ agentId, status }], { source: 'claude-cli', seq: at }),
    hearOthers: () => listeners.forEach((fn) => fn({ key: KEY, newValue: disk.get(KEY) ?? null })),
    updateTime: () => useOfficeStore.getState().updateTime(),
    // Reload or close: the page is told, then never runs again.
    leave: () => {
      hide.forEach((fn) => fn())
      const now = Date.now()
      vi.clearAllTimers() // also rewinds the fake clock
      vi.setSystemTime(now)
    },
  }
}
const save = () => vi.advanceTimersByTime(2000)
const saved = () => JSON.parse(disk.get(KEY))
const done = () => saved().dailyDoneLedger.counts
const blocked = () => saved().dailyBlockedLedger.counts

describe('two tabs, one tally', () => {
  it('counts an event both tabs saw once', async () => {
    const [a, b] = [await openTab(), await openTab()]
    for (const tab of [a, b]) tab.see('dev', 'done', '100')
    for (const tab of [a, b]) tab.see('qa', 'blocked', '101')
    save()
    expect(done()).toEqual({ dev: 1 })
    expect(blocked()).toEqual({ qa: 1 })
  })

  it('counts it once when the tabs got it under different sequence numbers', async () => {
    const [a, b] = [await openTab(), await openTab()]
    a.see('dev', 'done', '100')
    a.see('qa', 'blocked', '100')
    save()
    b.see('dev', 'done', '1100')
    b.see('qa', 'blocked', '1100')
    save()
    expect(done()).toEqual({ dev: 1 })
    expect(blocked()).toEqual({ qa: 1 })
    expect(b.state().dailyDoneLedger.counts).toEqual({ dev: 1 })
  })

  it('loses none of the events only one tab saw', async () => {
    const [a, b] = [await openTab(), await openTab()]
    a.see('dev', 'done')
    a.see('dev', 'blocked')
    b.see('qa', 'done')
    b.see('qa', 'blocked')
    save()
    expect(done()).toEqual({ dev: 1, qa: 1 })
    expect(blocked()).toEqual({ dev: 1, qa: 1 })
  })

  it('counts two finishes of one agent even when another tab saw only one', async () => {
    const [a, b] = [await openTab(), await openTab()]
    a.see('dev', 'done', '100')
    save()
    b.see('dev', 'done', '100')
    b.see('dev', 'working')
    b.see('dev', 'done')
    save()
    expect(done()).toEqual({ dev: 2 })
    a.hearOthers()
    expect(a.state().dailyDoneLedger.counts).toEqual({ dev: 2 })
  })

  it('counts a later finish by the same agent', async () => {
    const [a, b] = [await openTab(), await openTab()]
    a.see('dev', 'done')
    save()
    vi.advanceTimersByTime(10 * 60_000)
    b.see('dev', 'done')
    save()
    expect(done()).toEqual({ dev: 2 })
  })

  it('does not count again in a tab opened while the status still shows', async () => {
    const a = await openTab()
    a.see('dev', 'blocked', '100')
    a.see('qa', 'done', '100')
    save()
    vi.advanceTimersByTime(30_000)
    const b = await openTab()
    b.see('dev', 'blocked', '30100')
    b.see('qa', 'done', '30100')
    save()
    expect(blocked()).toEqual({ dev: 1 })
    expect(done()).toEqual({ qa: 1 })
  })

  it('puts back a count that a simultaneous write dropped', async () => {
    const [a, b] = [await openTab(), await openTab()]
    b.see('qa', 'done')
    save()
    const withoutA = disk.get(KEY)
    a.see('dev', 'done')
    save()
    disk.set(KEY, withoutA)
    a.hearOthers()
    expect(done()).toEqual({ qa: 1, dev: 1 })
  })

  it('settles: hearing each other does not keep writing', async () => {
    const [a, b] = [await openTab(), await openTab()]
    a.see('dev', 'done')
    b.see('qa', 'done')
    save()
    a.hearOthers()
    b.hearOthers()
    save()
    const settled = disk.get(KEY)
    a.hearOthers()
    b.hearOthers()
    expect(disk.get(KEY)).toBe(settled)
    expect(a.state().dailyDoneLedger.counts).toEqual(b.state().dailyDoneLedger.counts)
  })

  it('a tab still on yesterday does not overwrite today', async () => {
    vi.setSystemTime(new Date(2026, 11, 23, 23, 59, 0))
    const [a, b] = [await openTab(), await openTab()]
    b.see('qa', 'done')
    save()
    vi.setSystemTime(new Date(2026, 11, 24, 0, 1, 0))
    a.updateTime()
    a.see('dev', 'done')
    save()
    b.see('qa', 'working')
    b.hearOthers()
    save()
    expect(saved().dailyDoneLedger.dayKey).toBe('2026-12-24')
    expect(done()).toEqual({ dev: 1 })
    b.updateTime()
    b.hearOthers()
    expect(b.state().dailyDoneLedger.counts).toEqual({ dev: 1 })
  })

  it('replaces a corrupt file with what it knows', async () => {
    const a = await openTab()
    a.see('dev', 'done')
    save()
    disk.set(KEY, '{not json')
    a.hearOthers()
    a.see('qa', 'done')
    save()
    expect(done()).toEqual({ dev: 1, qa: 1 })
  })

  it('keeps counting while storage is full and merges once it can write', async () => {
    const [a, b] = [await openTab(), await openTab()]
    full = true
    a.see('dev', 'done')
    expect(() => { save(); a.hearOthers() }).not.toThrow()
    expect(a.state().dailyDoneLedger.counts).toEqual({ dev: 1 })
    full = false
    b.see('qa', 'done')
    save()
    a.see('dev', 'working')
    save()
    expect(done()).toEqual({ dev: 1, qa: 1 })
  })

  it('loads and merges a file written before this change', async () => {
    disk.set(KEY, JSON.stringify({
      _savedAt: Date.now(), agents: {},
      dailyDoneLedger: { dayKey: '2026-12-23', counts: { dev: 4 }, seenEventKeys: [] },
      dailyBlockedLedger: { dayKey: '2026-12-23', counts: { qa: 2 } },
    }))
    const a = await openTab()
    a.see('dev', 'done')
    a.see('qa', 'blocked')
    save()
    expect(done()).toEqual({ dev: 5 })
    expect(blocked()).toEqual({ qa: 3 })
  })

  for (const how of ['reloaded', 'closed and reopened']) {
    it(`counts a new finish and a new block after the tab is ${how}`, async () => {
      const a = await openTab()
      a.see('dev', 'done', '100')
      a.see('qa', 'blocked', '101')
      a.see('qa', 'working', '102')
      save()
      a.leave()
      vi.advanceTimersByTime(120_000)
      const b = await openTab()
      b.see('dev', 'done', '200')
      b.see('qa', 'blocked', '201')
      save()
      expect(done()).toEqual({ dev: 2 })
      expect(blocked()).toEqual({ qa: 2 })
    })
  }

  it('saves a count at once when the page goes away', async () => {
    const a = await openTab()
    a.see('dev', 'done', '100')
    a.leave()
    expect(done()).toEqual({ dev: 1 })
  })

  it('does not count again after a reload, also when the status was written again', async () => {
    const a = await openTab()
    a.see('dev', 'done', '100')
    a.see('qa', 'blocked', '100')
    save()
    a.see('dev', 'done', '150')
    a.see('qa', 'blocked', '150')
    save()
    a.leave()
    vi.advanceTimersByTime(60_000)
    const b = await openTab()
    b.see('dev', 'done', '150')
    b.see('qa', 'blocked', '150')
    save()
    expect(done()).toEqual({ dev: 1 })
    expect(blocked()).toEqual({ qa: 1 })
    expect(b.state().dailyDoneLedger.counts).toEqual({ dev: 1 })
  })

  it('a duplicated tab does not count what the original already counted', async () => {
    const a = await openTab()
    a.see('dev', 'done', '100')
    save()
    const copy = await openTab()
    copy.see('dev', 'done', '1100')
    save()
    expect(done()).toEqual({ dev: 1 })
  })

  it('a reloaded tab next to an open one: a new finish both see counts once more', async () => {
    const [a, b] = [await openTab(), await openTab()]
    a.see('dev', 'done', '100')
    b.see('dev', 'done', '100')
    save()
    a.see('dev', 'working', '101')
    save() // leave() drops every pending timer, the other tab's too
    b.leave()
    vi.advanceTimersByTime(60_000)
    const again = await openTab()
    again.see('dev', 'done', '200')
    a.see('dev', 'done', '200')
    save()
    save()
    expect(done()).toEqual({ dev: 2 })
  })

  it('counts both finishes when the tab that missed the first saves the second first', async () => {
    const [a, b] = [await openTab(), await openTab()]
    a.see('dev', 'done', '100')
    save()
    a.see('dev', 'working', '101')
    vi.advanceTimersByTime(20_000)
    b.see('dev', 'done', '300')
    a.see('dev', 'done', '300')
    save()
    save()
    expect(done()).toEqual({ dev: 2 })
    a.hearOthers()
    b.hearOthers()
    expect(done()).toEqual({ dev: 2 })
  })
})

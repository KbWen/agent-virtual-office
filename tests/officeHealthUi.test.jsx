/**
 * AC-15 (who-is-waiting wave): the client reads /api/health, the first-run hint says why the
 * office is empty, and an outdated hook is named in the health dot's detail.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { startStatusIntegration, sanitizeOfficeHealth } from '../src/inference/inferStatus.js'
import { useOfficeStore } from '../src/systems/store.js'
import { ConnectionHint } from '../src/components/PixelOffice.jsx'
import { HealthDotView, HealthNoticeView } from '../src/components/ControlPanel.jsx'
import { healthDotState, healthDotDetail } from '../src/components/controlPanelLabels.js'
import { setLocale } from '../src/i18n'
import en from '../src/locales/en.json'
import zhTW from '../src/locales/zh-TW.json'

const health = (over = {}) => ({
  watching: 'my-project',
  hook: { packaged: '1.2.0', seen: null, outdated: false },
  skipped: { otherProject: 0, futureClock: 0 },
  ...over,
})
// Monospace stand-in: every code point is 4.8 units wide (8px monospace).
const measure = (s) => Array.from(s).length * 4.8
const lines = (props) => {
  const html = renderToStaticMarkup(<svg><ConnectionHint measure={measure} {...props} /></svg>)
  return [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1].replace(/&#x27;/g, "'"))
}
const DEFAULT = ['No agent signal yet', 'Run: npx github:KbWen/agent-virtual-office setup']

beforeEach(() => setLocale('en'))

describe('first-run hint', () => {
  it('keeps the setup lines when health is unknown or explains nothing', () => {
    expect(lines({ health: null })).toEqual(DEFAULT)
    expect(lines({ health: health() })).toEqual(DEFAULT)
  })

  it('names the watched folder when agents are active elsewhere', () => {
    expect(lines({ health: health({ skipped: { otherProject: 2, futureClock: 0 } }) }))
      .toEqual(['Agent signals are coming from another folder', 'This office watches: my-project'])
  })

  it('still explains another folder when the server does not name the watched one', () => {
    expect(lines({ health: health({ watching: null, skipped: { otherProject: 1, futureClock: 0 } }) }))
      .toEqual(['Agent signals are coming from another folder', 'This office watches a different folder'])
  })

  it('accepts a health answer whose watched folder is not named', () => {
    const raw = { watching: null, hook: { packaged: '1.2.0', seen: '1.1.0', outdated: true }, skipped: { otherProject: 0, futureClock: 1 } }
    expect(sanitizeOfficeHealth(raw)).toMatchObject({ watching: null, hook: { outdated: true }, skipped: { futureClock: 1 } })
    expect(sanitizeOfficeHealth({ ...raw, watching: 7 })).toBeNull()
  })

  it('says a session clock is ahead', () => {
    expect(lines({ health: health({ skipped: { otherProject: 0, futureClock: 1 } }) }))
      .toEqual(["A session's clock is ahead of this computer", 'Its status is hidden until the clocks agree'])
  })

  it('puts another folder before a clock problem', () => {
    expect(lines({ health: health({ skipped: { otherProject: 1, futureClock: 1 } }) })[0])
      .toBe('Agent signals are coming from another folder')
  })

  it('claims nothing while the status api is offline', () => {
    expect(lines({ health: health({ skipped: { otherProject: 1, futureClock: 1 } }), offline: true })).toEqual(DEFAULT)
  })

  it('cuts a long folder name to the box with an ellipsis', () => {
    const watching = 'a'.repeat(60)
    const second = lines({ health: health({ watching, skipped: { otherProject: 1, futureClock: 0 } }) })[1]
    expect(second.startsWith('This office watches: aaaa')).toBe(true)
    expect(second.endsWith('…')).toBe(true)
    expect(measure(second)).toBeLessThanOrEqual(304)
  })

  it('has zh-TW strings in key parity', () => {
    expect(Object.keys(zhTW.hint)).toEqual(Object.keys(en.hint))
    setLocale('zh-TW')
    expect(lines({ health: health({ skipped: { otherProject: 1, futureClock: 0 } }) })[1]).toContain('my-project')
    expect(zhTW.status.hookOutdated).toBeTruthy()
  })
})

describe('outdated hook in the health dot', () => {
  const translate = (key, fb) => ({ 'ui.live': 'Live', 'status.local': 'Local', 'status.apiOffline': 'status api offline', 'status.hookOutdated': 'Hook outdated: run setup again' })[key] ?? fb
  const live = healthDotState({ statusSource: 'external', integrationHealth: { state: 'online' } })
  const outdated = health({ hook: { packaged: '1.2.0', seen: 'unversioned', outdated: true } })
  const view = (dot, h) => renderToStaticMarkup(<HealthDotView dot={dot} reducedMotion calm={{}} health={h} />)

  it('appends to the detail', () => {
    expect(healthDotDetail(live, translate, {}, outdated)).toBe('Live · Hook outdated: run setup again')
    expect(healthDotDetail(live, translate, { enabled: true, mode: 'quiet' }, outdated))
      .toBe('Live · Observed sessions idle · Hook outdated: run setup again')
  })

  it('leaves the detail alone when current, unknown or offline', () => {
    expect(healthDotDetail(live, translate, {}, health())).toBe('Live')
    expect(healthDotDetail(live, translate, {}, null)).toBe('Live')
    const off = healthDotState({ integrationHealth: { state: 'offline' } })
    expect(healthDotDetail(off, translate, {}, outdated)).toBe('status api offline')
  })

  it('shows the detail without hover and keeps the dot colour', () => {
    const html = view(live, outdated)
    expect(html).toContain('bg-emerald-500')
    expect(html).toMatch(/<span class="text-\[10px\][^"]*">Live · Hook outdated: run setup again<\/span>/)
    expect(html).not.toContain('role="tooltip"')
  })

  // A narrow bar has no room for the long text beside the agent rows: it gets its own line there.
  it('takes the text out of the row in a narrow bar', () => {
    const html = view(live, outdated)
    expect(html).toMatch(/<span class="[^"]*\bmax-sm:hidden\b[^"]*">Live · Hook outdated: run setup again<\/span>/)
    expect(html).toMatch(/<div class="relative group shrink-0 sm:shrink sm:min-w-0">/)
  })

  it('draws that line only below sm, and only when outdated', () => {
    const notice = (dot, h) => renderToStaticMarkup(<HealthNoticeView dot={dot} calm={{}} health={h} />)
    expect(notice(live, outdated)).toMatch(/<div class="[^"]*\bsm:hidden\b[^"]*" data-health-notice="1" aria-hidden="true">Live · Hook outdated: run setup again<\/div>/)
    expect(notice(live, health())).toBe('')
    expect(notice(live, null)).toBe('')
  })

  it('renders exactly as before when not outdated', () => {
    expect(view(live, health())).toBe(view(live, null))
    expect(view(live, null)).toContain('role="tooltip"')
  })
})

describe('client health read', () => {
  let calls, respond, stop, proto
  const boot = () => { stop = startStatusIntegration(useOfficeStore) }
  const healthCalls = () => calls.filter((u) => u === '/api/health').length

  beforeEach(() => {
    vi.useFakeTimers()
    calls = []
    proto = 'http:'
    respond = () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '9', ...health() }) })
    useOfficeStore.setState({ officeHealth: null })
    vi.stubGlobal('EventSource', undefined)
    vi.stubGlobal('BroadcastChannel', undefined)
    vi.stubGlobal('window', { location: { get protocol() { return proto }, hash: '', search: '' }, addEventListener() {}, removeEventListener() {}, parent: null })
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      calls.push(url)
      if (url === '/api/health') return respond()
      return { ok: true, status: 304, headers: { get: () => null }, text: async () => '' }
    }))
  })
  afterEach(() => { stop?.(); vi.useRealTimers(); vi.unstubAllGlobals() })

  it('reads shortly after start, then about once a minute, and stops on teardown', async () => {
    boot()
    await vi.advanceTimersByTimeAsync(3000)
    expect(healthCalls()).toBe(1)
    expect(useOfficeStore.getState().officeHealth).toEqual(health())
    await vi.advanceTimersByTimeAsync(60_000)
    expect(healthCalls()).toBe(2)
    stop()
    await vi.advanceTimersByTimeAsync(180_000)
    expect(healthCalls()).toBe(2)
  })

  it('keeps the last known value through failures', async () => {
    boot()
    await vi.advanceTimersByTimeAsync(3000)
    respond = () => { throw new Error('down') }
    await vi.advanceTimersByTimeAsync(60_000)
    respond = () => ({ ok: false, status: 404, json: async () => ({}) })
    await vi.advanceTimersByTimeAsync(60_000)
    respond = () => ({ ok: true, status: 200, json: async () => { throw new Error('html') } })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(healthCalls()).toBe(4)
    expect(useOfficeStore.getState().officeHealth).toEqual(health())
  })

  it('never asks when there is no server', async () => {
    proto = 'file:'
    boot()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(calls).toEqual([])
  })

  it('is not persisted', async () => {
    const { createPersistedState } = await import('../src/systems/store.js')
    const state = useOfficeStore.getState()
    expect(JSON.stringify(createPersistedState({ ...state, officeHealth: health() }))).not.toContain('my-project')
  })
})

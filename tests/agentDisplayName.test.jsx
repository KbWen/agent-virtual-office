import { describe, it, expect, vi, afterEach } from 'vitest'
import React from 'react'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'

// AVO-223 (who-is-waiting wave, AC-4): two worktree sessions of one role must not read as the same
// name anywhere they are listed. Under react-dom/server a zustand selector returns the initial
// snapshot, so the components read a controllable fake state instead.
let fakeState = null
vi.mock('../src/systems/store', async (importOriginal) => {
  const real = await importOriginal()
  const useOfficeStore = (selector) => selector(fakeState)
  useOfficeStore.getState = () => fakeState
  useOfficeStore.setState = () => {}
  useOfficeStore.subscribe = () => () => {}
  return { ...real, useOfficeStore }
})

// ActivityFeed starts collapsed; open it so its rows reach the static markup.
let openFeed = false
vi.mock('react', async (importOriginal) => {
  const real = await importOriginal()
  const useState = (init) => real.useState(openFeed && init === true ? false : init)
  return { ...real, default: { ...(real.default || real), useState }, useState }
})

const i18n = await import('../src/i18n.js')
const { default: ControlPanel } = await import('../src/components/ControlPanel.jsx')
const { default: ActivityFeed } = await import('../src/components/ActivityFeed.jsx')
const { default: AgentInspector } = await import('../src/components/AgentInspector.jsx')
const { default: AgentCharacter } = await import('../src/components/AgentCharacter.jsx')
const { default: PairLinkOverlay } = await import('../src/components/PairLink.jsx')
const { startDesktopNotifier, _resetDesktopNotifierState } = await import('../src/inference/desktopNotifier.js')

const A = 'feat-login~dev'
const B = 'fix-cart~dev'
const NAME_A = 'Developer (feat-login)'
const NAME_B = 'Developer (fix-cart)'

const agent = (id, status) => ({ id, status, behavior: 'typing', color: '#1D9E75', session: id.split('~')[0], position: { x: 200, y: 300 } })
const officeState = (over = {}) => ({
  agents: { [A]: agent(A, 'blocked'), [B]: agent(B, 'blocked') },
  externalStatus: { [A]: { status: 'blocked' }, [B]: { status: 'blocked' } },
  officeCalm: {}, experienceFlags: {}, integrationHealth: {}, helpers: [], eventFeed: [],
  activityLog: [], dailyDoneLedger: { counts: {} }, dailyBlockedLedger: { counts: {} },
  selectedAgent: null, sceneScale: 1, sceneBounds: { minX: 0, minY: 0, w: 800, h: 560 },
  statusSource: 'external', hour: 9, minute: 5, reducedMotion: true, rosterMode: false,
  clearSelectedAgent: () => {}, setSelectedAgent: () => {},
  ...over,
})
const text = (html) => html.replace(/<[^>]+>/g, '')

afterEach(() => {
  openFeed = false
  i18n.setNameResolver(null)
})

describe('agentDisplayName', () => {
  it('adds the branch for a worktree agent and leaves a roster agent alone', () => {
    expect(i18n.agentDisplayName('dev')).toBe('Developer')
    expect(i18n.agentDisplayName(A)).toBe(NAME_A)
    expect(i18n.agentDisplayName('a~b~dev')).toBe('Developer (a~b)')
  })

  it('keeps a 16-character branch and cuts a longer one in the middle to 15 plus an ellipsis', () => {
    expect(i18n.agentDisplayName('abcdefghijklmnop~dev')).toBe('Developer (abcdefghijklmnop)')
    expect(i18n.agentDisplayName('abcdefghijklmnopq~dev')).toBe('Developer (abcdefghi…lmnopq)')
  })

  it('keeps the tail that tells two long branches apart', () => {
    expect(i18n.agentDisplayName('feature/checkout-redesign-v2~dev')).toBe('Developer (feature/c…ign-v2)')
    expect(i18n.agentDisplayName('feature/checkout-redesign-v3~dev')).toBe('Developer (feature/c…ign-v3)')
  })

  it('counts code points, never splitting a surrogate pair', () => {
    expect(i18n.agentDisplayName('功能結帳頁面重新設計第二版本測試分支甲~dev')).toBe('Developer (功能結帳頁面重新設…本測試分支甲)')
    expect(i18n.agentDisplayName('𠮷'.repeat(16) + '~dev')).toBe(`Developer (${'𠮷'.repeat(16)})`)
    expect(i18n.agentDisplayName('𠮷'.repeat(17) + '~dev')).toBe(`Developer (${'𠮷'.repeat(9)}…${'𠮷'.repeat(6)})`)
  })

  it('lets a custom name win, with no suffix', () => {
    i18n.setNameResolver((id) => (id === A ? 'Ada' : null))
    expect(i18n.agentDisplayName(A)).toBe('Ada')
    expect(i18n.agentDisplayName(B)).toBe(NAME_B)
  })

  it('does not throw on a missing id', () => {
    expect(i18n.agentDisplayName(null)).toBe('?')
    expect(i18n.agentDisplayName(undefined)).toBe('?')
  })
})

describe('worktree agents are told apart where they are listed', () => {
  it('"Waiting on you" strip and bar rows', () => {
    fakeState = officeState()
    const full = renderToStaticMarkup(<ControlPanel />)
    expect(text(full)).toContain(`${i18n.t('chat.teamBlocked')} (2): ${NAME_A}, ${NAME_B}`)
    expect(full).toContain(`>${NAME_A}</span>`)
    expect(full).toContain(`title="${NAME_B}: `)
    const panel = renderToStaticMarkup(<ControlPanel mode="panel" />)
    expect(text(panel)).toContain(`${i18n.t('chat.teamBlocked')} (2): ${NAME_A}, ${NAME_B}`)
    expect(panel).toContain(`title="${NAME_A}: `)
  })

  it('Activity Feed rows', () => {
    openFeed = true
    fakeState = officeState({ eventFeed: [{ id: 'e1', timestamp: Date.now(), type: 'status', agentId: A, status: 'blocked', message: 'Bash', origin: 'hook' }] })
    expect(renderToStaticMarkup(<ActivityFeed />)).toContain(`>${NAME_A}</span>`)
  })

  it('inspector dialog label and tooltip, but not the visible header text', () => {
    fakeState = officeState({ selectedAgent: A })
    const html = renderToStaticMarkup(<svg><AgentInspector /></svg>)
    expect(html).toContain(`aria-label="${NAME_A}"`)
    expect(html).toContain(`<title>${NAME_A}</title>Developer</text>`)
  })

  it('character aria-label (the in-scene name pill keeps the plain name)', () => {
    fakeState = officeState()
    const html = renderToStaticMarkup(<svg><AgentCharacter agent={fakeState.agents[A]} /></svg>)
    expect(html).toContain(`aria-label="${NAME_A} — `)
    expect(html).toContain('>Developer</text>')
    expect(html).not.toContain(`>${NAME_A}</text>`)
  })

  it('pair-link label', () => {
    fakeState = officeState({ pairLink: { a: A, b: B, file: 'cart.js' } })
    expect(renderToStaticMarkup(<svg><PairLinkOverlay /></svg>)).toContain(`aria-label="${NAME_A} &amp; ${NAME_B} — `)
  })

  it('desktop notification text', () => {
    vi.useFakeTimers()
    const fired = []
    vi.stubGlobal('Notification', class { static permission = 'granted'; constructor(_t, o) { fired.push(o.body) } })
    vi.stubGlobal('window', {})
    vi.stubGlobal('document', { hidden: true })
    _resetDesktopNotifierState()
    const stop = startDesktopNotifier({ getState: () => ({ agents: { [A]: { status: 'blocked' } } }) }, { intervalMs: 1000 })
    vi.advanceTimersByTime(31000)
    stop()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    expect(fired).toHaveLength(1)
    expect(fired[0]).toContain(NAME_A)
  })

  // The tray is private to PixelOffice and only opens on click, so its one text line is pinned at source.
  it('gate tray line', () => {
    const src = readFileSync(new URL('../src/components/PixelOffice.jsx', import.meta.url), 'utf8')
    expect(src).toMatch(/gateTrayLine\(agentDisplayName\(id\), t\('ui\.gateInferred'/)
  })
})

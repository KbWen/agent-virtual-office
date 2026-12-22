import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { TAB_BASE_TITLE, tabTitleFor, startTabTitle } from '../src/systems/tabTitle.js'

// AVO-246 (who-is-waiting wave, AC-7): the tab title says how many agents are waiting on the user.

function fakeStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getState: () => state,
    setState: (patch) => { state = { ...state, ...patch }; listeners.forEach((f) => f(state)) },
    subscribe: (f) => { listeners.add(f); return () => listeners.delete(f) },
    listeners,
  }
}
const idle = () => ({
  agents: { dev: { id: 'dev', status: 'idle' }, arch: { id: 'arch', status: 'idle' } },
  externalStatus: {}, integrationHealth: { state: 'online' },
})

describe('tab title', () => {
  it('base title equals the <title> text in index.html', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8')
    expect(html.match(/<title>([^<]*)<\/title>/)[1]).toBe(TAB_BASE_TITLE)
  })

  it('prefixes the count only when someone is waiting', () => {
    expect(tabTitleFor(0, 'Base')).toBe('Base')
    expect(tabTitleFor(1, 'Base')).toBe('⚠ 1 · Base')
    expect(tabTitleFor(2, 'Base')).toBe('⚠ 2 · Base')
  })

  it('follows the strip list, falls back to the base when clear or offline, restores on stop', () => {
    const store = fakeStore(idle())
    const doc = { title: 'x' }
    const stop = startTabTitle(store, doc)
    expect(doc.title).toBe(TAB_BASE_TITLE)

    store.setState({ externalStatus: { dev: { status: 'blocked' } } })
    expect(doc.title).toBe(`⚠ 1 · ${TAB_BASE_TITLE}`)
    store.setState({ externalStatus: { dev: { status: 'blocked' }, arch: { status: 'awaiting-approval' } } })
    expect(doc.title).toBe(`⚠ 2 · ${TAB_BASE_TITLE}`)
    store.setState({ integrationHealth: { state: 'offline' } })
    expect(doc.title).toBe(TAB_BASE_TITLE)
    store.setState({ integrationHealth: { state: 'online' } })
    expect(doc.title).toBe(`⚠ 2 · ${TAB_BASE_TITLE}`)
    store.setState({ externalStatus: {} })
    expect(doc.title).toBe(TAB_BASE_TITLE)

    store.setState({ externalStatus: { dev: { status: 'blocked' } } })
    stop()
    expect(doc.title).toBe(TAB_BASE_TITLE)
    expect(store.listeners.size).toBe(0)
  })

  it('App starts it', () => {
    const app = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'App.jsx'), 'utf8')
    expect(app).toMatch(/useEffect\(\(\) => startTabTitle\(useOfficeStore\), \[\]\)/)
  })
})

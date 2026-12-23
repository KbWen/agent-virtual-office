/**
 * A browser channel (postMessage, BroadcastChannel, window global, URL hash, URL params)
 * cannot prove it is a local producer, so it must not keep a producer's source name: a
 * claimed hook source with a future _seq would get real hook updates dropped as stale.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startStatusIntegration } from '../src/inference/inferStatus.js'
import { useOfficeStore } from '../src/systems/store.js'

const PRODUCERS = ['claude-cli', 'codex-cli', 'gemini-cli', 'antigravity', 'multi-session', 'file-watcher']

let eventSource
let channel
let stop

class FakeEventSource {
  constructor() { this.listeners = {}; eventSource = this }
  addEventListener(type, cb) { (this.listeners[type] ||= []).push(cb) }
  close() {}
}
class FakeBroadcastChannel {
  constructor() { channel = this }
  close() {}
}

function emit(type, event) {
  for (const cb of window.listeners[type] || []) cb(event)
}
const payload = (source, status, seq) => ({
  type: 'office-status', source, _seq: String(seq), agents: [{ role: 'dev', status }],
})
const viaHook = async (msg) => {
  for (const cb of eventSource.listeners.status) cb({ data: JSON.stringify(msg) })
  await vi.advanceTimersByTimeAsync(151)
}

function start({ search = '', hash = '' } = {}) {
  globalThis.window = {
    location: { origin: 'http://localhost:5174', protocol: 'http:', hostname: 'localhost', search, hash },
    parent: {},
    listeners: {},
    addEventListener(type, cb) { (this.listeners[type] ||= []).push(cb) },
    removeEventListener() {},
  }
  stop = startStatusIntegration(useOfficeStore)
}

const channels = {
  postMessage: (msg) => emit('message', { origin: 'http://evil.test', source: window.parent, data: msg }),
  BroadcastChannel: (msg) => channel.onmessage({ data: msg }),
  'window global': (msg) => { window.__office_status__ = msg },
  'URL hash': (msg) => {
    window.location.hash = `#dev=${msg.agents[0].status}&source=${msg.source}`
    emit('hashchange', {})
  },
}

beforeEach(() => {
  vi.useFakeTimers()
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  globalThis.EventSource = FakeEventSource
  globalThis.BroadcastChannel = FakeBroadcastChannel
  globalThis.fetch = vi.fn(async () => ({ status: 304, ok: true, headers: { get: () => null } }))
  useOfficeStore.setState({ externalStatus: {}, statusSource: 'organic', integrationSource: null, activeWorkflow: null })
})

afterEach(() => {
  stop?.()
  vi.useRealTimers()
  delete globalThis.window
  delete globalThis.EventSource
  delete globalThis.BroadcastChannel
})

describe.each(Object.keys(channels))('%s', (name) => {
  const deliver = async (msg) => {
    channels[name](msg)
    await vi.advanceTimersByTimeAsync(2500) // covers the 2s global poll and the debounce
  }

  it.each(PRODUCERS)('does not keep the producer name %s', async (source) => {
    start()
    await deliver(payload(source, 'blocked', Date.now()))
    expect(useOfficeStore.getState().externalStatus.dev.status).toBe('blocked')
    expect(useOfficeStore.getState().integrationSource).not.toBe(source)
  })

  it('cannot get a later real hook update dropped', async () => {
    start()
    await deliver(payload('claude-cli', 'blocked', Date.now() + 4 * 60_000))
    await viaHook(payload('claude-cli', 'working', Date.now()))
    expect(useOfficeStore.getState().externalStatus.dev.status).toBe('working')
  })

  it('leaves an ordinary source name alone', async () => {
    start()
    await deliver(payload('codex-app', 'working', Date.now()))
    expect(useOfficeStore.getState().integrationSource).toBe('codex-app')
  })
})

describe('URL params on the office page', () => {
  it('does not keep a producer name, so it cannot outrank an earlier hook update', async () => {
    const earlier = Date.now() - 1000
    start({ search: '?active=dev&phase=blocked&source=claude-cli' })
    expect(useOfficeStore.getState().integrationSource).not.toBe('claude-cli')
    await viaHook(payload('claude-cli', 'working', earlier))
    expect(useOfficeStore.getState().externalStatus.dev.status).toBe('working')
  })
})

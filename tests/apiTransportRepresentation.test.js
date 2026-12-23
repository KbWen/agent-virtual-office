import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeStatusMessage, startStatusIntegration } from '../src/inference/inferStatus.js'
import { useOfficeStore } from '../src/systems/store.js'
import { attentionStripState, controlPanelPresenceRows } from '../src/components/controlPanelLabels.js'
import { startTabTitle, tabTitleFor, TAB_BASE_TITLE } from '../src/systems/tabTitle.js'
import { startDesktopNotifier, _resetDesktopNotifierState } from '../src/inference/desktopNotifier.js'

class FakeEventSource {
  static instances = []
  constructor() { this.listeners = {}; FakeEventSource.instances.push(this) }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback) }
  close() {}
  emitStatus(payload) {
    for (const callback of this.listeners.status || []) callback({ data: JSON.stringify(payload) })
  }
}

function apiPayload(source, agents, seq, extra = {}) {
  return { type: 'office-status', source, agents, activeCount: agents.filter(agent => agent.status !== 'idle').length, _seq: String(seq), ...extra }
}

const agent = (role, status, extra = {}) => ({ role, status, ...extra })

function waitingIds() {
  const { agents, externalStatus } = useOfficeStore.getState()
  return attentionStripState({ agents, externalStatus }).items.map(item => item.id).sort()
}

function listedIds() {
  const { agents, externalStatus } = useOfficeStore.getState()
  return controlPanelPresenceRows({ agents, externalStatus }).rows.map(row => row.agent.id).sort()
}

async function postMessage(data) {
  const event = { origin: 'https://office.test', source: globalThis.window.parent, data }
  for (const callback of globalThis.window.listeners.message || []) callback(event)
  await vi.advanceTimersByTimeAsync(151)
}

async function deliver(eventSource, payload) {
  eventSource.emitStatus(payload)
  await vi.advanceTimersByTimeAsync(151)
}

describe('API transport representation changes', () => {
  let stop
  let seq

  beforeEach(() => {
    vi.useFakeTimers()
    FakeEventSource.instances = []
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
    globalThis.EventSource = FakeEventSource
    globalThis.BroadcastChannel = undefined
    globalThis.window = {
      location: { protocol: 'http:', hostname: 'localhost', hash: '', search: '' },
      parent: {},
      listeners: {},
      addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback) },
      removeEventListener() {},
    }
    globalThis.fetch = vi.fn(async () => ({ status: 304, ok: true, headers: { get: () => null } }))
    useOfficeStore.setState({ externalStatus: {}, statusSource: 'organic', integrationSource: null, activeWorkflow: null })
    seq = Date.now()
    stop = startStatusIntegration(useOfficeStore)
  })

  afterEach(() => {
    stop?.()
    useOfficeStore.getState().clearExternalStatus()
    useOfficeStore.setState({ eventFeed: [], selectedAgent: null, approvalRequests: {} })
    useOfficeStore.setState({ externalStatus: {}, statusSource: 'organic', integrationSource: null, activeWorkflow: null })
    vi.useRealTimers()
    delete globalThis.window
    delete globalThis.EventSource
    delete globalThis.BroadcastChannel
  })

  it('retires API-owned roles across single, multi-session, single, and empty snapshots', async () => {
    const es = FakeEventSource.instances[0]
    await deliver(es, apiPayload('codex-cli', [{ role: 'dev', status: 'working' }], ++seq))
    expect(useOfficeStore.getState().externalStatus.dev.status).toBe('working')

    await deliver(es, apiPayload('multi-session', [
      { role: 'codex-hook-a~dev', session: 'codex-hook-a', status: 'working' },
      { role: 'claude-main~ops', session: 'claude-main', status: 'working' },
    ], ++seq, { sessionCount: 2, workflow: 'Cross-source run', helpers: [{ id: 'claude-helper', parentRole: 'ops', label: 'Claude helper' }] }))
    let state = useOfficeStore.getState()
    expect(state.externalStatus.dev).toBeUndefined()
    expect(state.agents.dev.status).toBe('idle')
    expect(state.externalStatus['codex-hook-a~dev'].status).toBe('working')
    expect(state.externalStatus['claude-main~ops'].status).toBe('working')
    expect(state.activeWorkflow).toBe('Cross-source run')
    expect(state.helpers.map(helper => helper.id)).toContain('claude-helper')

    await deliver(es, apiPayload('claude-cli', [{ role: 'ops', status: 'working' }], ++seq, {
      workflow: 'Cross-source run', helpers: [{ id: 'claude-helper', parentRole: 'ops', label: 'Claude helper' }],
    }))
    state = useOfficeStore.getState()
    expect(state.externalStatus['codex-hook-a~dev']).toBeUndefined()
    expect(state.externalStatus['claude-main~ops']).toBeUndefined()
    expect(state.agents['codex-hook-a~dev']).toBeUndefined()
    expect(state.agents['claude-main~ops']).toBeUndefined()
    expect(state.externalStatus.ops.status).toBe('working')
    expect(state.activeWorkflow).toBe('Cross-source run')
    expect(state.helpers.map(helper => helper.id)).toContain('claude-helper')

    await deliver(es, apiPayload('multi-session', [], ++seq, { sessionCount: 2 }))
    state = useOfficeStore.getState()
    expect(state.externalStatus.ops).toBeUndefined()
    expect(state.agents.ops.status).toBe('idle')
    expect(Object.values(state.agents).some(agent => agent.session)).toBe(false)
  })

  it('does not clear an agent subsequently owned by an independent manual channel', async () => {
    const es = FakeEventSource.instances[0]
    await deliver(es, apiPayload('codex-cli', [{ role: 'dev', status: 'working' }], ++seq))

    const manual = {
      origin: 'https://office.test', source: globalThis.window.parent,
      data: { type: 'office-status', source: 'manual', agents: [{ role: 'dev', status: 'working', label: 'manual status' }] },
    }
    for (const callback of globalThis.window.listeners.message || []) callback(manual)
    await vi.advanceTimersByTimeAsync(151)
    expect(useOfficeStore.getState().externalStatus.dev.label).toBe('manual status')

    await deliver(es, apiPayload('multi-session', [
      { role: 'codex-hook-a~dev', session: 'codex-hook-a', status: 'working' },
      { role: 'claude-main~ops', session: 'claude-main', status: 'working' },
    ], ++seq, { sessionCount: 2 }))

    expect(useOfficeStore.getState().externalStatus.dev.label).toBe('manual status')
  })

  it('keeps incremental API roles when a later payload names another role', async () => {
    const es = FakeEventSource.instances[0]
    await deliver(es, apiPayload('api', [{ role: 'dev', status: 'working' }], ++seq))
    await deliver(es, apiPayload('api', [{ role: 'ops', status: 'working' }], ++seq))

    expect(useOfficeStore.getState().externalStatus.dev.status).toBe('working')
    expect(useOfficeStore.getState().externalStatus.ops.status).toBe('working')
  })

  // Single-file producers that emit exactly one current representative (office-status-gemini.js,
  // antigravityWatcher.mjs): each delivery replaces what they owned before.
  it('counts only the current representative through a Gemini session and a second session', async () => {
    const es = FakeEventSource.instances[0]
    const doc = { title: '' }
    const stopTitle = startTabTitle(useOfficeStore, doc)
    const expectWaiting = (ids) => {
      expect(waitingIds()).toEqual([...ids].sort())
      expect(doc.title).toBe(tabTitleFor(ids.length, TAB_BASE_TITLE))
    }
    const gemini = (current) => apiPayload('gemini-cli', [current], ++seq, { workflow: null, sessionSlug: 'gemini-a1' })
    const feedBefore = useOfficeStore.getState().eventFeed.length

    await deliver(es, gemini(agent('dev', 'awaiting-approval', { label: 'Permission required' })))
    expectWaiting(['dev'])
    useOfficeStore.getState().setSelectedAgent('dev')

    await deliver(es, gemini(agent('res', 'working', { task: 'Read', label: 'Read files' })))
    expectWaiting([])
    expect(listedIds()).toEqual(['res'])
    expect(useOfficeStore.getState().externalStatus.dev).toBeUndefined()

    await deliver(es, gemini(agent('res', 'idle')))
    expectWaiting([])

    await deliver(es, gemini(agent('res', 'awaiting-approval', { label: 'Permission required' })))
    expectWaiting(['res'])

    await deliver(es, apiPayload('multi-session', [
      { role: 'beta~qa', session: 'beta', status: 'awaiting-approval' },
      { role: 'gemini-a1~res', session: 'gemini-a1', status: 'awaiting-approval' },
    ], ++seq, { sessionCount: 2 }))
    expectWaiting(['beta~qa', 'gemini-a1~res'])
    expect(listedIds()).toEqual(['beta~qa', 'gemini-a1~res'])
    // One labelled 'working' row and one per approval request (dev, res, beta~qa). The same request
    // re-read under its session name (res → gemini-a1~res) adds none, and retiring a role adds none.
    const feedRows = () => useOfficeStore.getState().eventFeed.length - feedBefore
    expect(feedRows()).toBe(4)

    // Reverse: the second session is gone, the inspector was on a session agent.
    useOfficeStore.getState().setSelectedAgent('gemini-a1~res')
    await deliver(es, gemini(agent('res', 'awaiting-approval')))
    expectWaiting(['res'])
    expect(listedIds()).toEqual(['res'])
    expect(feedRows()).toBe(4)
    expect(useOfficeStore.getState().selectedAgent).toBeNull()
    expect(Object.values(useOfficeStore.getState().agents).some(a => a.session)).toBe(false)

    // The old role comes back with a new request: the role change had ended its first one.
    await deliver(es, gemini(agent('dev', 'awaiting-approval')))
    expect(feedRows()).toBe(5)
    stopTitle()
  })

  // Names as the server's scan sends them; the second session may sort before or after the first.
  it.each(['aaa', 'zzz'])('lists one request per waiting session (second: %s)', async (other) => {
    const es = FakeEventSource.instances[0]
    const listed = () => useOfficeStore.getState().eventFeed
      .filter(e => e.status === 'awaiting-approval').map(e => e.agentId).sort()
    const both = (status) => apiPayload('multi-session', ['main', other].sort().map(slug => (
      { role: `${slug}~dev`, session: slug, status: slug === 'main' ? 'awaiting-approval' : status, task: 'Bash' }
    )), ++seq, { sessionCount: 2 })
    const main = () => apiPayload('claude-cli', [agent('dev', 'awaiting-approval', { task: 'Bash' })], ++seq, { sessionSlug: 'main' })

    await deliver(es, main())
    await deliver(es, both('working'))
    expect(listed()).toEqual(['dev'])
    await deliver(es, both('awaiting-approval'))
    await deliver(es, both('awaiting-approval'))
    await deliver(es, main())
    expect(listed()).toEqual(['dev', `${other}~dev`].sort())
  })

  it('takes the session name of a payload from the server only', () => {
    const raw = { type: 'office-status', source: 'claude-cli', sessionSlug: 'main', agents: [agent('dev', 'awaiting-approval')] }
    expect(normalizeStatusMessage(raw)).not.toHaveProperty('sessionSlug')
  })

  it.each(['gemini-cli', 'antigravity'])('%s replaces its role, and a retired blocked role never notifies', async (source) => {
    const es = FakeEventSource.instances[0]
    const Notification = vi.fn(function () { this.close = () => {} })
    Notification.permission = 'granted'
    globalThis.Notification = Notification
    globalThis.document = { hidden: true }
    _resetDesktopNotifierState()
    const stopNotifier = startDesktopNotifier(useOfficeStore)
    try {
      await deliver(es, apiPayload(source, [agent('dev', 'blocked')], ++seq))
      await vi.advanceTimersByTimeAsync(10_000)
      await deliver(es, apiPayload(source, [agent('res', 'working')], ++seq))
      await vi.advanceTimersByTimeAsync(40_000)
      expect(Object.keys(useOfficeStore.getState().externalStatus)).toEqual(['res'])
      expect(Notification).not.toHaveBeenCalled()
    } finally {
      stopNotifier()
      delete globalThis.Notification
      delete globalThis.document
    }
  })

  it('keeps every role of a multi-role Claude snapshot', async () => {
    const es = FakeEventSource.instances[0]
    await deliver(es, apiPayload('claude-cli', [agent('dev', 'awaiting-approval'), agent('qa', 'blocked')], ++seq))
    await deliver(es, apiPayload('claude-cli', [agent('ops', 'working')], ++seq))
    expect(waitingIds()).toEqual(['dev', 'qa'])
    expect(useOfficeStore.getState().externalStatus.ops.status).toBe('working')
  })

  it('keeps a role a manual update took over across later Gemini transitions', async () => {
    const es = FakeEventSource.instances[0]
    await deliver(es, apiPayload('gemini-cli', [agent('dev', 'working')], ++seq))
    await postMessage({ type: 'office-status', source: 'manual', agents: [agent('dev', 'blocked', { label: 'manual' })] })

    await deliver(es, apiPayload('gemini-cli', [agent('res', 'working')], ++seq))
    await deliver(es, apiPayload('gemini-cli', [agent('qa', 'working')], ++seq))

    const { externalStatus } = useOfficeStore.getState()
    expect(externalStatus.dev.label).toBe('manual')
    expect(externalStatus.res).toBeUndefined()
    expect(externalStatus.qa.status).toBe('working')
  })

  it('still retires the old role when a browser message lands inside the debounce window', async () => {
    const es = FakeEventSource.instances[0]
    await deliver(es, apiPayload('gemini-cli', [agent('dev', 'awaiting-approval')], ++seq))
    es.emitStatus(apiPayload('gemini-cli', [agent('res', 'working')], ++seq))
    await postMessage({ type: 'office-status', source: 'manual', agents: [agent('ops', 'working')] })
    expect(waitingIds()).toEqual([])
    expect(useOfficeStore.getState().externalStatus.res.status).toBe('working')
  })

  it('drops an older Gemini delivery that arrives after a newer one', async () => {
    const es = FakeEventSource.instances[0]
    const older = ++seq
    await deliver(es, apiPayload('gemini-cli', [agent('res', 'working')], ++seq))
    await deliver(es, apiPayload('gemini-cli', [agent('dev', 'awaiting-approval')], older))
    expect(Object.keys(useOfficeStore.getState().externalStatus)).toEqual(['res'])
  })

  it.each(['gemini-cli', 'antigravity'])('gives a browser message claiming %s no clock or ownership', async (source) => {
    const es = FakeEventSource.instances[0]
    await deliver(es, apiPayload(source, [agent('dev', 'working')], ++seq))
    await postMessage({ type: 'office-status', source, _seq: String(seq + 240_000), agents: [agent('ops', 'working')] })
    // The forged message replaced nothing and did not raise the stale-drop mark.
    expect(useOfficeStore.getState().externalStatus.dev.status).toBe('working')
    await deliver(es, apiPayload(source, [agent('res', 'working')], ++seq))
    expect(Object.keys(useOfficeStore.getState().externalStatus).sort()).toEqual(['ops', 'res'])
  })
})

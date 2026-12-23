import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// R6: the hooks read the language from the server, so a save that did not happen must be told apart.
let calls, warn, winListeners

function stubPage(protocol = 'http:') {
  const storage = new Map()
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) }
  vi.stubGlobal('localStorage', localStorage)
  vi.stubGlobal('window', { localStorage, location: { search: '', protocol }, addEventListener: (type, fn) => { winListeners[type] = fn } })
  vi.stubGlobal('document', { documentElement: { lang: 'en' } })
  return storage
}

// Each POST waits until the test answers it, like a slow server.
function stubFetch() {
  calls = []
  vi.stubGlobal('fetch', vi.fn((url, init) => new Promise((resolve, reject) => {
    const call = { url, init, body: init.body }
    call.answer = (status) => resolve({ ok: status >= 200 && status < 300, status })
    call.reject = (err = new TypeError('Failed to fetch')) => reject(err)
    init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
    calls.push(call)
  })))
}

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }
async function load(protocol) {
  const storage = stubPage(protocol)
  stubFetch()
  vi.resetModules()
  return { i18n: await import('../src/i18n.js'), storage }
}

beforeEach(() => { winListeners = {}; warn = vi.spyOn(console, 'warn').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

describe('language save (R6)', () => {
  it('a saved choice raises no notice and carries no write credential', async () => {
    const { i18n } = await load()
    i18n.setLocale('zh-TW')
    calls[0].answer(200)
    await flush()
    expect(calls.map((c) => [c.url, c.body])).toEqual([['/api/lang', 'zh-TW']])
    expect(Object.keys(calls[0].init.headers)).toEqual(['Content-Type'])
    expect(i18n.langSaveFailed()).toBe(false)
  })

  it.each([401, 403, 429, 500])('HTTP %i keeps the browser choice and raises the notice', async (status) => {
    const { i18n, storage } = await load()
    const seen = []
    i18n.onLangSaveChange((v) => seen.push(v))
    i18n.setLocale('zh-TW')
    calls[0].answer(status)
    await flush()
    expect(i18n.langSaveFailed()).toBe(true)
    expect(seen).toEqual([true])
    expect(i18n.locale()).toBe('zh-TW')
    expect(storage.get('office-lang')).toBe('zh-TW')
    expect(warn).toHaveBeenCalled()
  })

  it('a rejected request raises the notice, and the next successful save clears it', async () => {
    const { i18n } = await load()
    i18n.setLocale('zh-TW')
    calls[0].reject()
    await flush()
    expect(i18n.langSaveFailed()).toBe(true)
    i18n.setLocale('en')
    expect(i18n.langSaveFailed()).toBe(true)
    calls[1].answer(200)
    await flush()
    expect(i18n.langSaveFailed()).toBe(false)
  })

  it('a request that never answers gives up, so later choices are still sent', async () => {
    vi.useFakeTimers()
    const { i18n } = await load()
    i18n.setLocale('zh-TW')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(i18n.langSaveFailed()).toBe(true)
    i18n.setLocale('en')
    expect(calls.map((c) => c.body)).toEqual(['zh-TW', 'en'])
  })

  it('rapid switches send one request at a time and end on the last choice', async () => {
    const { i18n } = await load()
    i18n.setLocale('zh-TW')
    i18n.setLocale('en')
    i18n.setLocale('zh-TW')
    i18n.setLocale('en')
    expect(calls.map((c) => c.body)).toEqual(['zh-TW'])
    calls[0].answer(200)
    await flush()
    expect(calls.map((c) => c.body)).toEqual(['zh-TW', 'en'])
    calls[1].answer(200)
    await flush()
    expect(calls).toHaveLength(2)
  })

  it('an old answer neither raises nor clears the notice of the newer choice', async () => {
    const { i18n } = await load()
    const seen = []
    i18n.onLangSaveChange((v) => seen.push(v))
    i18n.setLocale('zh-TW')
    i18n.setLocale('en')
    calls[0].answer(500) // old: must not raise
    await flush()
    expect(seen).toEqual([])
    calls[1].answer(401)
    await flush()
    expect(seen).toEqual([true])
    i18n.setLocale('zh-TW')
    i18n.setLocale('en')
    calls[2].answer(200) // old: must not clear
    await flush()
    expect(seen).toEqual([true])
    calls[3].answer(401)
    await flush()
    expect(i18n.langSaveFailed()).toBe(true)
  })

  it.each([404, 405, 501])('HTTP %i means no language API (static host): no notice', async (status) => {
    const { i18n } = await load()
    i18n.setLocale('zh-TW')
    calls[0].answer(status)
    await flush()
    expect(i18n.langSaveFailed()).toBe(false)
    expect(warn).not.toHaveBeenCalled()
  })

  it('file:// sends nothing and raises no notice', async () => {
    const { i18n } = await load('file:')
    i18n.setLocale('zh-TW')
    await flush()
    expect(calls).toHaveLength(0)
    expect(i18n.langSaveFailed()).toBe(false)
  })

  it('a page closed with a choice still queued sends it on the way out', async () => {
    const { i18n } = await load()
    i18n.setLocale('zh-TW')
    i18n.setLocale('en')
    winListeners.pagehide()
    expect(calls.map((c) => [c.body, c.init.keepalive])).toEqual([['zh-TW', true], ['en', true]])
  })
})

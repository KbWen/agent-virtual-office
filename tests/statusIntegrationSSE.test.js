/**
 * startStatusIntegration — SSE retry (R2) + fast-poll continuity during retry (R1) +
 * staleness-refresh wiring (AC1 / R3).
 *
 * Adapted from a fresh-reviewer feasibility harness (2026-09-26 review of
 * fix/client-runtime-hygiene) that proved `startStatusIntegration` CAN be driven directly with
 * a fake `EventSource` + stubbed `fetch`/`window`/`localStorage` + `vi.useFakeTimers()` in this
 * repo's default (node) test environment — no jsdom needed. The static import below is hoisted
 * above any global stubbing in this file (ES module semantics), so `inferStatus.js` (and its
 * transitive `moodEngine.js` → `store.js` import) evaluates with `window` still undefined,
 * exactly like every other test file in this suite.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { startStatusIntegration } from '../src/inference/inferStatus.js'
import { useOfficeStore } from '../src/systems/store.js'
import { startTabTitle } from '../src/systems/tabTitle.js'

globalThis.localStorage = {
  _m: {},
  getItem(k) { return this._m[k] ?? null },
  setItem(k, v) { this._m[k] = String(v) },
  removeItem(k) { delete this._m[k] },
}

// Fake EventSource: addEventListener-based for 'open'/'status' (matches real usage), plain
// `.onerror` property assignment for errors (matches startSSEListening's own `es.onerror = ...`).
class FakeES {
  static all = []
  constructor(url) { this.url = url; this.listeners = {}; this.closed = false; FakeES.all.push(this) }
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn) }
  close() { this.closed = true }
  fail() { this.onerror && this.onerror() }
  open() { (this.listeners.open || []).forEach(f => f()) }
}

function mkStore() {
  const calls = { clearExternalStatus: 0 }
  const probes = []
  const st = {
    statusSource: 'organic',
    activeWorkflow: null,
    externalStatus: {},
    agents: {},
    markIntegrationProbe: (p) => probes.push(Boolean(p.ok)),
    clearExternalStatus: () => {
      calls.clearExternalStatus++
      st.statusSource = 'organic'
      st.externalStatus = {}
    },
    pruneHelpers: () => {},
    setActiveWorkflow: () => {},
    // Mirrors just enough of the real store.js applyExternalStatus for applyMessage's routing
    // to have an observable effect: arms statusSource so stalenessSweepAction sees non-organic.
    applyExternalStatus: (updates) => {
      if (updates.length > 0) {
        st.statusSource = 'external'
        st.externalStatus = Object.fromEntries(
          updates.map((u) => [u.agentId, { status: u.status, expiresAt: Date.now() + 300000 }]),
        )
      }
    },
  }
  return { store: { getState: () => st }, st, probes, calls }
}

let fetchState
beforeEach(() => {
  vi.useFakeTimers()
  FakeES.all = []
  globalThis.EventSource = FakeES
  globalThis.window = {
    location: { protocol: 'http:', hostname: 'localhost', hash: '', search: '' },
    addEventListener() {}, removeEventListener() {}, parent: null,
  }
  globalThis.BroadcastChannel = undefined
  // Call 1 returns a real 200 body (delivers one agent update — arms the staleness timer via
  // applyMessage's own resetStalenessTimer() call, a code path unaffected by the R1/AC1 fix
  // under test). Every call after that returns 304 until fetchState.status is changed.
  fetchState = { calls: 0, status: 304, firstBody: JSON.stringify({ type: 'office-status', agents: [{ role: 'dev', status: 'working', task: null, label: null }] }) }
  globalThis.fetch = vi.fn(async (url) => {
    // The office-health read is a separate endpoint; only status polls are counted here.
    if (url === '/api/health') return { status: 404, ok: false }
    fetchState.calls++
    if (fetchState.calls === 1) {
      return { status: 200, ok: true, headers: { get: () => '"etag-1"' }, text: async () => fetchState.firstBody }
    }
    return { status: fetchState.status, ok: fetchState.status < 400, headers: { get: () => null }, text: async () => 'null' }
  })
})

afterEach(() => {
  vi.useRealTimers()
  delete globalThis.window
  delete globalThis.EventSource
  delete globalThis.BroadcastChannel
})

// Fails the current (last-created) EventSource 5 times with the real 2s/4s/8s/16s backoff
// between each, matching startSSEListening's MAX_CONSECUTIVE_ERRORS=5 give-up sequence.
async function burnGiveUp() {
  const backoffs = [2000, 4000, 8000, 16000]
  for (let i = 0; i < 5; i++) {
    const cur = FakeES.all[FakeES.all.length - 1]
    cur.fail()
    if (i < backoffs.length) await vi.advanceTimersByTimeAsync(backoffs[i] + 1)
  }
}

describe('SSE retry (R2) — reconnects after giving up, no reconnect storm', () => {
  it('retries ~60s after giving up, keeps exactly one live connection, cleanup cancels a pending retry', async () => {
    const { store } = mkStore()
    const stop = startStatusIntegration(store)
    expect(FakeES.all.length).toBe(1)

    await burnGiveUp()
    const afterGiveUp = FakeES.all.length

    // No retry before 60s.
    await vi.advanceTimersByTimeAsync(59_000)
    expect(FakeES.all.length).toBe(afterGiveUp)

    // Retry fires at ~60s — exactly one new connection, and it's the only OPEN one.
    await vi.advanceTimersByTimeAsync(1_500)
    expect(FakeES.all.length).toBe(afterGiveUp + 1)
    expect(FakeES.all.filter((e) => !e.closed).length).toBe(1)

    // Cleanup (unmount) while a NEXT retry is pending must cancel it — no leaked timer.
    await burnGiveUp()
    const nBeforeCleanup = FakeES.all.length
    stop()
    await vi.advanceTimersByTimeAsync(200_000)
    expect(FakeES.all.length).toBe(nBeforeCleanup)
  })

  it('StrictMode double-mount: an early teardown (before give-up) leaves no dangling retry', async () => {
    const { store } = mkStore()
    const stop1 = startStatusIntegration(store)
    stop1()   // torn before any error — the first instance's onGiveUp must never fire a retry
    const stop2 = startStatusIntegration(store)
    await burnGiveUp()
    const afterGiveUp = FakeES.all.length
    await vi.advanceTimersByTimeAsync(61_000)
    // Exactly one retry connection from the SECOND (live) instance — the first instance's
    // teardown must not have left a timer that also fires.
    expect(FakeES.all.length).toBe(afterGiveUp + 1)
    stop2()
  })
})

describe('integrationHealth does not flap offline during a retry while polling is healthy (R2-1 fix)', () => {
  it("suppresses SSE-sourced failure probes while the poller's last result was ok:true", async () => {
    const { store, probes } = mkStore()
    const stop = startStatusIntegration(store)

    await burnGiveUp()                          // first give-up → fast poller running
    await vi.advanceTimersByTimeAsync(60_500)    // retry fires (a second ES now exists)
    expect(FakeES.all.length).toBeGreaterThanOrEqual(2)

    // Confirm the poller itself has reported at least one success by now (every fetch response
    // in this file is a 304 by default -- i.e. ok:true -- once the initial call#1 delivery is
    // past).
    expect(probes.includes(true)).toBe(true)

    const probesBefore = probes.length
    // Fire 3 rapid SSE failures on the retry's connection -- small gaps (well under any poll
    // interval, real or backed-off) so no new poll tick can land in between and "coincidentally"
    // explain a passing result. This is the reviewer's exact repro shape: by retry time the fast
    // poller can have backed off to its 8s cap, so a burst of SSE errors used to land with no
    // compensating poll success in between, flapping integrationHealth to 'degraded'/'offline'
    // even though GET polling was healthy throughout.
    const retryES = FakeES.all[FakeES.all.length - 1]
    retryES.fail()
    await vi.advanceTimersByTimeAsync(100)
    FakeES.all[FakeES.all.length - 1].fail()
    await vi.advanceTimersByTimeAsync(100)
    FakeES.all[FakeES.all.length - 1].fail()

    const newProbes = probes.slice(probesBefore)
    // Before the fix: each SSE onerror unconditionally called markIntegrationProbe({ok:false}),
    // producing 3 `false` entries here regardless of the healthy poller underneath. After the
    // fix: an SSE-sourced failure while the poller's last known result was true must be
    // suppressed entirely (not merely downgraded) -- polling is authoritative in that moment.
    expect(newProbes).toEqual([])

    stop()
  })
})

describe('fast-poll continuity during a retry (R1 fix)', () => {
  it('does not reset to a fresh 10s heartbeat poller at retry-START — only a confirmed SSE open does that', async () => {
    const { store } = mkStore()
    const stop = startStatusIntegration(store)
    // First connection opens and stabilizes — this DOES legitimately switch to heartbeat mode.
    FakeES.all[0].open()
    await vi.advanceTimersByTimeAsync(10_000)   // MIN_STABLE_MS

    // Now the connection dies and gives up — back to fast polling, then a retry is scheduled.
    await burnGiveUp()

    // From here on, keep every poll response "delivered" (unique body each time) so the fast
    // poller's own adaptive backoff stays pinned at its base interval. This isolates the
    // question under test — does retry-START itself reset/replace the poller? — from the
    // unrelated adaptive-backoff behavior, which would otherwise make a fixed-size timing
    // window flaky (a plain 304 stream ramps the fast poller's interval up to 8s over time).
    let bodyCounter = 0
    globalThis.fetch = vi.fn(async () => {
      fetchState.calls++
      bodyCounter++
      return {
        status: 200, ok: true, headers: { get: () => `"etag-${bodyCounter}"` },
        text: async () => JSON.stringify({
          type: 'office-status', agents: [{ role: 'dev', status: 'working', task: `t${bodyCounter}`, label: null }],
        }),
      }
    })

    await vi.advanceTimersByTimeAsync(59_000)   // just before the 60s retry

    // Fire the retry.
    await vi.advanceTimersByTimeAsync(1_500)
    expect(FakeES.all.length).toBeGreaterThanOrEqual(2)
    const callsAtRetryStart = fetchState.calls

    // Measure the gap to the NEXT fetch call after the retry's ES was created, in small steps.
    // Before the fix: `connectSSE` called `startHeartbeatPolling()` the instant it got a cleanup
    // function back from `startSSEListening` — i.e. at retry-ATTEMPT-start, not at connection
    // success — tearing down the fast poller (whatever its live phase) and replacing it with a
    // BRAND NEW 10s-interval poller whose first tick is always exactly +10000ms from its own
    // start, regardless of what the fast poller was doing a moment earlier. The fix keeps the
    // SAME fast poller (pinned near its ~1s base interval here) running straight through.
    let elapsed = 0
    while (fetchState.calls === callsAtRetryStart && elapsed < 9000) {
      await vi.advanceTimersByTimeAsync(250)
      elapsed += 250
    }
    expect(elapsed).toBeLessThan(2000)

    stop()
  })
})

describe('staleness-refresh wiring (AC1 / R3) — continuous 304 keeps external status alive', () => {
  it('does not clear external status over 200s of confirmed-unchanged (304) polls after one real delivery (past 120s, still under the 300s expiresAt backstop)', async () => {
    const { store, st, calls } = mkStore()
    // No EventSource stubbed removal here — SSE is available, but what matters is the file
    // polling channel's 304 stream refreshing the staleness timer that the initial delivery
    // (below) arms. Let the initial connection open so we're in heartbeat (10s) mode too —
    // the fix must hold in BOTH polling cadences.
    const stop = startStatusIntegration(store)
    FakeES.all[0].open()
    await vi.advanceTimersByTimeAsync(10_000)

    // The very first fetch (call #1, wired in beforeEach) delivers a real agent update via the
    // heartbeat poller — this arms resetStalenessTimer() via applyMessage (inferStatus.js line
    // ~803), a call site NOT touched by the R1/AC1 fix, so the timer is genuinely armed here
    // regardless of whether the fix is present. It also stamps this mock's `expiresAt` at
    // delivery-time + 300000 (mirrors store.js buildExtEntry) — that field is a SEPARATE,
    // independently-correct 300s backstop (R5) that this test must stay well under, or it would
    // conflate two different mechanisms.
    await vi.advanceTimersByTimeAsync(10_000)   // first heartbeat tick delivers the update
    expect(st.statusSource).toBe('external')

    // From here on every poll is a 304. 200s comfortably clears the 120s STALENESS_TIMEOUT
    // (proving the sweep armed above does NOT fire early) while staying well under the 300s
    // expiresAt backstop (proving this test isn't just waiting for THAT mechanism instead).
    await vi.advanceTimersByTimeAsync(200_000)

    // Before the R1 fix (or under a mutation removing both resetStalenessTimer() calls from
    // handleProbe/heartbeatProbe), the sweep armed above would fire at ~120s and clear this.
    expect(calls.clearExternalStatus).toBe(0)
    expect(st.statusSource).toBe('external')

    stop()
  })

  it('still clears within ~300–305s when the hook goes fully silent (the expiresAt backstop, R5 — independent of the 120s sweep)', async () => {
    const { store, st, calls } = mkStore()
    const stop = startStatusIntegration(store)
    FakeES.all[0].open()
    await vi.advanceTimersByTimeAsync(10_000)
    await vi.advanceTimersByTimeAsync(10_000)   // delivers the one real update, arms expiresAt
    expect(st.statusSource).toBe('external')

    // Run past the 300s expiresAt backstop (delivery landed ~t=10.15s, so 300s later is ~310s;
    // give a little slack for the 5s expiryInterval granularity).
    await vi.advanceTimersByTimeAsync(310_000)

    expect(calls.clearExternalStatus).toBeGreaterThanOrEqual(1)
    expect(st.statusSource).toBe('organic')

    stop()
  })
})

// ─── Response ordering across SSE and GET (real store) ──────────────────

const pristine = useOfficeStore.getState()
const DEV = 'codex-a~dev'
const QA = 'claude-b~qa'

let seqBase = Date.now()
function snapshot(devStatus, { seq, workflow, helpers = [], tokens, mood, observed, qa = true, agents } = {}) {
  return JSON.stringify({
    type: 'office-status', source: 'multi-session', sessionCount: 2, _seq: String(seq ?? ++seqBase),
    agents: agents ?? [
      { role: DEV, session: 'codex-a', status: devStatus },
      ...(qa ? [{ role: QA, session: 'claude-b', status: 'working' }] : []),
    ],
    workflow, helpers, tokens, mood, observedActivity: observed,
  })
}

function response(body, etag = null) {
  return { status: 200, ok: true, headers: { get: () => etag }, text: async () => body }
}

const notModified = { status: 304, ok: true, headers: { get: () => null } }

function sse(body) {
  const es = FakeES.all[FakeES.all.length - 1]
  es.listeners.status.forEach((fn) => fn({ data: body }))
}

// Every status poll is answered by `next`; `calls` records the request headers.
function scriptFetch() {
  const calls = []
  const queue = []
  globalThis.fetch = vi.fn((url, opts) => {
    if (url === '/api/health') return Promise.resolve({ status: 404, ok: false })
    calls.push(opts?.headers || {})
    const next = queue.shift() ?? notModified
    return Promise.resolve(typeof next === 'function' ? next() : next)
  })
  return { calls, queue }
}

function held() {
  let release
  const promise = new Promise((resolve) => { release = resolve })
  return { next: () => promise, release }
}

describe('response ordering (real store)', () => {
  let stop
  let stopTitle
  let titles
  const state = () => useOfficeStore.getState()
  const waiting = () => Number(/⚠ (\d+)/.exec(titles.at(-1))?.[1] ?? 0)

  beforeEach(() => {
    useOfficeStore.setState(pristine, true)
    titles = []
    const doc = { set title(v) { titles.push(v) } }
    stopTitle = startTabTitle(useOfficeStore, doc)
  })

  afterEach(() => {
    stop?.()
    stopTitle()
    useOfficeStore.setState(pristine, true)
  })

  const oldExtras = { workflow: 'Old run', helpers: [{ id: 'h-old', parentRole: 'dev', label: 'old' }], tokens: { ctx: 10, out: 1 }, mood: 'intense' }
  const newExtras = { workflow: 'New run', helpers: [], tokens: { ctx: 20, out: 2 } }

  function view() {
    const s = state()
    return {
      dev: s.externalStatus[DEV]?.status,
      qa: s.externalStatus[QA]?.status,
      workflow: s.activeWorkflow,
      helpers: s.helpers,
      tokens: s.tokens,
      mood: s.mood,
      done: s.dailyDoneLedger.counts,
      blocked: s.dailyBlockedLedger.count ?? s.dailyBlockedLedger.counts,
    }
  }

  for (const [when, gap] of [['before the debounce fires', 50], ['after the debounce fired', 400]]) {
    it(`a held GET released ${when} never brings the alert back`, async () => {
      const { queue, calls } = scriptFetch()
      const poll = held()
      queue.push(poll.next)
      stop = startStatusIntegration(useOfficeStore)

      const oldSeq = ++seqBase
      sse(snapshot('blocked', { seq: oldSeq, ...oldExtras }))
      await vi.advanceTimersByTimeAsync(1000) // applied, and the GET is now in flight
      expect(waiting()).toBe(1)

      sse(snapshot('working', newExtras))
      await vi.advanceTimersByTimeAsync(gap)
      const before = view()
      poll.release(response(snapshot('blocked', { seq: oldSeq, ...oldExtras }), '"old"'))
      await vi.advanceTimersByTimeAsync(400)

      // Every title change: none, one alert, cleared, and never back.
      expect(titles.map((t) => Number(/⚠ (\d+)/.exec(t)?.[1] ?? 0))).toEqual([0, 1, 0])
      if (gap > 150) expect(view()).toEqual(before)
      expect(view()).toMatchObject({ dev: 'working', qa: 'working', workflow: 'New run', helpers: [] })
      expect(state().tokens.ctx).toBe(20)
      // The rejected body is not cached as delivered: no conditional request for it.
      await vi.advanceTimersByTimeAsync(1000)
      expect(calls.at(-1)['If-None-Match']).toBeUndefined()
    })
  }

  it('a rejected body is delivered again by the next poll, even when byte-identical', async () => {
    const { queue } = scriptFetch()
    const poll = held()
    queue.push(poll.next)
    stop = startStatusIntegration(useOfficeStore)
    await vi.advanceTimersByTimeAsync(1000)
    const later = snapshot('blocked', { seq: seqBase + 50 })
    sse(snapshot('working'))
    poll.release(response(later))
    await vi.advanceTimersByTimeAsync(10)
    queue.push(response(later))
    await vi.advanceTimersByTimeAsync(1200)
    expect(view().dev).toBe('blocked')
  })

  it('a departing session with a lower merged _seq still applies', async () => {
    const { queue } = scriptFetch()
    queue.push(response(snapshot('blocked', { seq: 900 }), '"two"'))
    stop = startStatusIntegration(useOfficeStore)
    await vi.advanceTimersByTimeAsync(1200)
    queue.push(response(snapshot('blocked', { seq: 800, agents: [{ role: QA, session: 'claude-b', status: 'working' }] }), '"one"'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(view()).toMatchObject({ dev: undefined, qa: 'working' })
    expect(waiting()).toBe(0)
  })

  it('a failed probe neither rejects a slower body nor erases healthy state', async () => {
    const { queue } = scriptFetch()
    const poll = held()
    queue.push(poll.next)
    stop = startStatusIntegration(useOfficeStore)
    await vi.advanceTimersByTimeAsync(1000)
    FakeES.all[0].fail() // newer than the GET in flight, but carries no data
    poll.release(response(snapshot('blocked')))
    await vi.advanceTimersByTimeAsync(200)
    expect(view()).toMatchObject({ dev: 'blocked', qa: 'working' })
    queue.push({ status: 500, ok: false, headers: { get: () => null } })
    await vi.advanceTimersByTimeAsync(2000)
    expect(view()).toMatchObject({ dev: 'blocked', qa: 'working' })
  })

  for (const status of ['done', 'blocked']) {
    it(`a ${status} transition overwritten inside the debounce still reaches the ledger`, async () => {
      scriptFetch()
      stop = startStatusIntegration(useOfficeStore)
      sse(snapshot('working'))
      await vi.advanceTimersByTimeAsync(200)
      const before = JSON.stringify(view()[status])
      sse(snapshot(status))
      await vi.advanceTimersByTimeAsync(50)
      sse(snapshot('working'))
      await vi.advanceTimersByTimeAsync(200)
      expect(view().dev).toBe('working')
      expect(JSON.stringify(view()[status])).not.toBe(before)
      expect(state().activityLog.some((a) => a.agentId === DEV && a.status === status)).toBe(true)
    })
  }

  const proof = () => ({ state: 'all-idle', expiresAt: Date.now() + 80_000 })

  it('keeps observed activity when SSE fails while polling is healthy', async () => {
    scriptFetch()
    stop = startStatusIntegration(useOfficeStore)
    const observed = proof()
    sse(snapshot('working', { observed }))
    await vi.advanceTimersByTimeAsync(2500) // applied; a 304 poll has confirmed health
    FakeES.all.at(-1).fail()
    expect(state().observedActivity).toEqual(observed)
  })

  it('clears observed activity when SSE fails and polling is failing too', async () => {
    const { queue } = scriptFetch()
    stop = startStatusIntegration(useOfficeStore)
    sse(snapshot('working', { observed: proof() }))
    await vi.advanceTimersByTimeAsync(200)
    queue.push({ status: 500, ok: false, headers: { get: () => null } })
    await vi.advanceTimersByTimeAsync(1000)
    FakeES.all.at(-1).fail()
    expect(state().observedActivity).toBeNull()
  })

  it('keeps observed activity when a GET fails while SSE is live, and clears it on a confirmed empty scan', async () => {
    const { queue } = scriptFetch()
    stop = startStatusIntegration(useOfficeStore)
    FakeES.all[0].open()
    const observed = proof()
    sse(snapshot('working', { observed }))
    queue.push({ status: 500, ok: false, headers: { get: () => null } })
    await vi.advanceTimersByTimeAsync(10_100)
    expect(state().observedActivity).toEqual(observed)
    queue.push(response('null'))
    await vi.advanceTimersByTimeAsync(10_100)
    expect(state().observedActivity).toBeNull()
  })
})

import { describe, it, expect, vi, afterEach } from 'vitest'
import { rainTargetGain, meanIntervalForPulse, initSoundscapeEnabled, MASTER_CAP, startAmbientSound } from './ambientSound'

// vitest has no AudioContext, so these cover the PURE gate/honesty logic only.
// The audio lifecycle (silence@0, clatter-rises, suspend-on-off, no-autoplay-warning)
// is verified separately via headless Playwright per docs/specs/ambient-soundscape.md.

describe('rainTargetGain — honesty double-gate', () => {
  it('is silent unless weatherEffects is ON', () => {
    expect(rainTargetGain('frustrated', false, false)).toBe(0)
    expect(rainTargetGain('stuck', false, false)).toBe(0)
  })

  it('is silent under prefers-reduced-motion even when it would rain', () => {
    expect(rainTargetGain('frustrated', true, true)).toBe(0)
    expect(rainTargetGain('stuck', true, true)).toBe(0)
  })

  it('plays for frustrated (rain) and louder for stuck (storm) when both gates are open', () => {
    const rain = rainTargetGain('frustrated', true, false)
    const storm = rainTargetGain('stuck', true, false)
    expect(rain).toBeGreaterThan(0)
    expect(storm).toBeGreaterThan(rain)
    expect(storm).toBeLessThanOrEqual(MASTER_CAP) // never exceeds the master ceiling
  })

  it('is silent for every non-rainy mood even with gates open', () => {
    for (const m of ['normal', 'smooth', 'intense', 'idle', 'rushing']) {
      expect(rainTargetGain(m, true, false)).toBe(0)
    }
  })
})

describe('meanIntervalForPulse — keyboard bed (honest silence at zero)', () => {
  it('returns Infinity at/below zero pulse (no taps scheduled — true silence)', () => {
    expect(meanIntervalForPulse(0)).toBe(Infinity)
    expect(meanIntervalForPulse(-0.5)).toBe(Infinity)
    expect(meanIntervalForPulse(undefined)).toBe(Infinity)
  })

  it('gets faster (shorter interval) as the real pulse rises', () => {
    expect(meanIntervalForPulse(1)).toBeLessThan(meanIntervalForPulse(0.5))
    expect(meanIntervalForPulse(0.5)).toBeLessThan(meanIntervalForPulse(0.1))
  })

  it('clamps pulse > 1 to the fastest finite interval (no machine-gun overshoot)', () => {
    expect(meanIntervalForPulse(5)).toBe(meanIntervalForPulse(1))
    expect(Number.isFinite(meanIntervalForPulse(1))).toBe(true)
  })
})

describe('initSoundscapeEnabled — default OFF, reduced-motion force-off', () => {
  const mkWin = (stored, reduced = false) => ({
    localStorage: { getItem: () => stored },
    matchMedia: (q) => ({ matches: reduced && q.includes('reduced-motion') }),
  })

  it('defaults OFF when there is no stored preference', () => {
    expect(initSoundscapeEnabled(mkWin(null))).toBe(false)
  })

  it('reads a stored on/off preference', () => {
    expect(initSoundscapeEnabled(mkWin('on'))).toBe(true)
    expect(initSoundscapeEnabled(mkWin('off'))).toBe(false)
  })

  it('forces OFF under prefers-reduced-motion even if stored ON', () => {
    expect(initSoundscapeEnabled(mkWin('on', true))).toBe(false)
  })

  it('is OFF when there is no window (SSR-safe)', () => {
    expect(initSoundscapeEnabled(undefined)).toBe(false)
  })
})

function fakeParam(value = 0) {
  return {
    value,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(function (next) { this.value = next }),
    linearRampToValueAtTime: vi.fn(function (next) { this.value = next }),
    exponentialRampToValueAtTime: vi.fn(function (next) { this.value = next }),
  }
}

function fakeNode() {
  return {
    gain: fakeParam(), frequency: fakeParam(), threshold: fakeParam(), ratio: fakeParam(), knee: fakeParam(), Q: fakeParam(),
    connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(),
  }
}

function makeAudioHarness(resumeImpl) {
  const contexts = []
  class FakeAudioContext {
    constructor() {
      this.sampleRate = 1000
      this.currentTime = 0
      this.destination = {}
      this.state = 'suspended'
      this.gainNodes = []
      this.bufferSourceCount = 0
      this.suspend = vi.fn(() => { this.state = 'suspended'; return Promise.resolve() })
      this.close = vi.fn(() => { this.state = 'closed'; return Promise.resolve() })
      this.resume = vi.fn(() => resumeImpl ? resumeImpl(this) : (this.state = 'running', Promise.resolve()))
      contexts.push(this)
    }
    createGain() { const node = fakeNode(); this.gainNodes.push(node); return node }
    createDynamicsCompressor() { return fakeNode() }
    createOscillator() { return fakeNode() }
    createBuffer() { return { getChannelData: () => new Float32Array(2000) } }
    createBufferSource() { this.bufferSourceCount++; return fakeNode() }
    createBiquadFilter() { return fakeNode() }
  }
  const listeners = new Map()
  const win = {
    AudioContext: FakeAudioContext,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name) => listeners.delete(name),
  }
  const docListeners = new Map()
  const doc = {
    hidden: false,
    addEventListener: (name, fn) => docListeners.set(name, fn),
    removeEventListener: (name) => docListeners.delete(name),
    dispatch: (name) => docListeners.get(name)?.(),
  }
  return { contexts, win, doc }
}

function makeStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getState: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
    set: (patch) => { state = { ...state, ...patch }; for (const listener of [...listeners]) listener(state) },
  }
}

const activeAudioState = {
  soundscapeEnabled: false,
  reducedMotion: false,
  weatherEffects: false,
  mood: 'normal',
  teamPulse: 0,
  experienceFlags: { calmEnabled: true },
  officeCalm: { mode: 'active', eligibleSince: null },
}

describe('startAmbientSound — subscribed quiet lifecycle', () => {
  let stop
  afterEach(() => {
    stop?.()
    stop = null
    vi.restoreAllMocks()
    vi.useRealTimers()
    delete window.AudioContext
    delete window.webkitAudioContext
    delete globalThis.document
  })

  it('fades and truly suspends at 1.2s + 80ms, while active reversal cancels stale suspension', async () => {
    vi.useFakeTimers()
    const h = makeAudioHarness()
    globalThis.window = h.win
    globalThis.document = h.doc
    const store = makeStore({ ...activeAudioState, teamPulse: 0.5 }) // a scheduler exists only with a pulse
    stop = startAmbientSound(store)
    store.set({ soundscapeEnabled: true }) // real subscribed toggle edge
    await Promise.resolve()
    const ctx = h.contexts[0]
    expect(ctx).toBeTruthy()

    store.set({ officeCalm: { mode: 'quiet', eligibleSince: 0 } })
    expect(ctx.suspend).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1279)
    expect(ctx.suspend).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(ctx.suspend).toHaveBeenCalledTimes(1)

    // A fresh active edge resumes the existing blessed graph. Reversing before
    // the second grace expires prevents its old callback from suspending it.
    store.set({ officeCalm: { mode: 'active', eligibleSince: null } })
    await Promise.resolve()
    store.set({ officeCalm: { mode: 'quiet', eligibleSince: 0 } })
    await vi.advanceTimersByTimeAsync(1000)
    store.set({ officeCalm: { mode: 'active', eligibleSince: null } })
    await vi.advanceTimersByTimeAsync(500)
    expect(ctx.suspend).toHaveBeenCalledTimes(1)
    expect(ctx.gainNodes[0].gain.linearRampToValueAtTime.mock.calls.at(-1)[0]).toBe(0.05)
    expect(vi.getTimerCount()).toBe(1) // the clatter scheduler was restarted on quiet exit
  })

  it('does not create or resume audio on quiet entry, and stale resume completion cannot wake quiet audio', async () => {
    const resumeResolvers = []
    vi.useFakeTimers()
    const h = makeAudioHarness(() => new Promise((resolve) => { resumeResolvers.push(resolve) }))
    globalThis.window = h.win
    globalThis.document = h.doc
    const store = makeStore({ ...activeAudioState, soundscapeEnabled: true })
    stop = startAmbientSound(store) // persisted ON remains dormant until a gesture
    store.set({ officeCalm: { mode: 'quiet', eligibleSince: 0 } })
    expect(h.contexts).toHaveLength(0)

    store.set({ officeCalm: { mode: 'active', eligibleSince: null } })
    store.set({ soundscapeEnabled: false })
    store.set({ soundscapeEnabled: true }) // user gesture edge creates/resumes graph
    store.set({ soundscapeEnabled: false })
    store.set({ soundscapeEnabled: true }) // a newer toggle can overtake the pending resume
    const ctx = h.contexts[0]
    expect(ctx.resume).toHaveBeenCalledTimes(2)
    resumeResolvers[0]() // old resume completion must not suspend the newer active state
    await Promise.resolve()
    expect(ctx.suspend).not.toHaveBeenCalled()
    store.set({ officeCalm: { mode: 'quiet', eligibleSince: 0 } })
    resumeResolvers[1]()
    await Promise.resolve()
    expect(ctx.suspend).toHaveBeenCalled()
  })

  it('visibility and teardown invalidate quiet suspension timers and never wake while hidden', async () => {
    vi.useFakeTimers()
    const h = makeAudioHarness()
    globalThis.window = h.win
    globalThis.document = h.doc
    const store = makeStore(activeAudioState)
    stop = startAmbientSound(store)
    store.set({ soundscapeEnabled: true })
    await Promise.resolve()
    const ctx = h.contexts[0]
    store.set({ officeCalm: { mode: 'quiet', eligibleSince: 0 } })
    h.doc.hidden = true
    h.doc.dispatch('visibilitychange')
    expect(ctx.suspend).toHaveBeenCalledTimes(1)
    const resumeCountWhileHidden = ctx.resume.mock.calls.length
    store.set({ officeCalm: { mode: 'active', eligibleSince: null } })
    expect(ctx.resume).toHaveBeenCalledTimes(resumeCountWhileHidden)
    h.doc.hidden = false
    h.doc.dispatch('visibilitychange')
    expect(ctx.resume).toHaveBeenCalledTimes(resumeCountWhileHidden + 1)
    store.set({ officeCalm: { mode: 'active', eligibleSince: null } })
    store.set({ officeCalm: { mode: 'quiet', eligibleSince: 0 } })
    stop()
    stop = null
    const suspendsAtTeardown = ctx.suspend.mock.calls.length
    await vi.advanceTimersByTimeAsync(2000)
    expect(ctx.suspend).toHaveBeenCalledTimes(suspendsAtTeardown)
    expect(ctx.close).toHaveBeenCalledTimes(1)
  })

  it('reports rejected resume with a fixed redacted warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const h = makeAudioHarness(() => Promise.reject(new Error('private device or source details')))
    globalThis.window = h.win
    globalThis.document = h.doc
    const store = makeStore(activeAudioState)
    stop = startAmbientSound(store)
    store.set({ soundscapeEnabled: true })
    await Promise.resolve()
    await Promise.resolve()
    expect(warn).toHaveBeenCalledWith('[Office] Audio operation failed', {
      operation: 'resume',
      code: 'AUDIO_RESUME_FAILED',
    })
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private device or source details')
  })

  it('reports synchronous resume throws with the same fixed redacted warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const h = makeAudioHarness(() => { throw new Error('private synchronous details') })
    globalThis.window = h.win
    globalThis.document = h.doc
    const store = makeStore(activeAudioState)
    stop = startAmbientSound(store)
    store.set({ soundscapeEnabled: true })
    expect(warn).toHaveBeenCalledWith('[Office] Audio operation failed', {
      operation: 'resume',
      code: 'AUDIO_RESUME_FAILED',
    })
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private synchronous details')
  })
})

describe('startAmbientSound — failure, gesture, re-init and idle (BUG-24)', () => {
  let stops = []
  afterEach(() => {
    for (const s of stops) s()
    stops = []
    vi.restoreAllMocks()
    vi.useRealTimers()
    delete window.AudioContext
    delete window.webkitAudioContext
    delete globalThis.document
  })

  // Listener bookkeeping that, unlike a Map by name, sees duplicates.
  function setup(initial, resumeImpl) {
    vi.useFakeTimers()
    const h = makeAudioHarness(resumeImpl)
    const sets = { win: new Map(), doc: new Map() }
    const wire = (target, bag) => {
      target.addEventListener = (name, fn) => { if (!bag.has(name)) bag.set(name, new Set()); bag.get(name).add(fn) }
      target.removeEventListener = (name, fn) => bag.get(name)?.delete(fn)
    }
    wire(h.win, sets.win)
    wire(h.doc, sets.doc)
    globalThis.window = h.win
    globalThis.document = h.doc
    const fire = (name, bag = sets.win) => { for (const fn of [...(bag.get(name) || [])]) fn() }
    const count = () => [...sets.win.values(), ...sets.doc.values()].reduce((n, x) => n + x.size, 0)
    const store = makeStore(initial)
    const start = () => { const s = startAmbientSound(store); stops.push(s); return s }
    return { h, store, start, fire, count }
  }
  const on = { ...activeAudioState, soundscapeEnabled: true, teamPulse: 0.5 }

  it('survives a throwing AudioContext constructor and retries on a later gesture', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const t = setup({ ...on, soundscapeEnabled: false })
    const Good = t.h.win.AudioContext
    t.h.win.AudioContext = class { constructor() { throw new Error('private device details') } }
    t.start()
    expect(() => t.store.set({ soundscapeEnabled: true })).not.toThrow()
    expect(() => t.fire('pointerdown')).not.toThrow()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private device details')
    t.h.win.AudioContext = Good
    t.fire('pointerdown')
    expect(t.h.contexts).toHaveLength(1)
  })

  it('discards a context whose graph cannot be built', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const t = setup(on)
    const proto = t.h.win.AudioContext.prototype
    const createOscillator = proto.createOscillator
    proto.createOscillator = () => { throw new Error('unsupported') }
    t.start()
    expect(() => t.fire('pointerdown')).not.toThrow()
    expect(t.h.contexts[0].close).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    proto.createOscillator = createOscillator
    t.fire('pointerdown')
    expect(t.h.contexts).toHaveLength(2)
    expect(vi.getTimerCount()).toBe(1)
  })

  it('does nothing, without throwing, when Web Audio is missing', () => {
    const t = setup(on)
    delete t.h.win.AudioContext
    expect(() => { t.start()(); t.fire('pointerdown') }).not.toThrow()
    expect(t.count()).toBe(0)
  })

  it('keeps the gesture chance when the first gesture lands while quiet', () => {
    const t = setup(on)
    t.start()
    t.store.set({ officeCalm: { mode: 'quiet' } })
    t.fire('pointerdown')
    t.store.set({ officeCalm: { mode: 'active' } })
    t.fire('pointerdown')
    expect(t.h.contexts).toHaveLength(1)
  })

  it('keeps the gesture chance when the first gesture lands while hidden', () => {
    const t = setup(on)
    t.start()
    t.h.doc.hidden = true
    t.fire('keydown')
    t.h.doc.hidden = false
    t.fire('keydown')
    expect(t.h.contexts).toHaveLength(1)
  })

  it('starts on a gesture when it was loaded persisted-ON during quiet', () => {
    const t = setup({ ...on, officeCalm: { mode: 'quiet' } })
    t.start()
    t.store.set({ officeCalm: { mode: 'active' } })
    t.fire('pointerdown')
    expect(t.h.contexts).toHaveLength(1)
  })

  it('retries resume on the next gesture after a rejected resume', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let attempts = 0
    const t = setup(on, (ctx) => (++attempts === 1
      ? Promise.reject(new Error('not allowed'))
      : (ctx.state = 'running', Promise.resolve())))
    t.start()
    t.fire('keydown')
    await vi.advanceTimersByTimeAsync(0)
    t.fire('pointerdown')
    expect(t.h.contexts).toHaveLength(1)
    expect(t.h.contexts[0].state).toBe('running')
    t.fire('pointerdown') // running: nothing left to do
    expect(t.h.contexts[0].resume).toHaveBeenCalledTimes(2)
  })

  it('does not double listeners, nodes or timers when started twice, and a stale stop is inert', () => {
    const t = setup(on)
    const first = t.start()
    const listeners = t.count()
    t.fire('pointerdown')
    t.start()
    expect(t.count()).toBe(listeners)
    expect(t.h.contexts[0].close).toHaveBeenCalledTimes(1)
    t.fire('pointerdown')
    expect(t.h.contexts).toHaveLength(2)
    expect(vi.getTimerCount()).toBe(1)
    first()
    expect(t.h.contexts[1].close).not.toHaveBeenCalled()
    expect(t.count()).toBe(listeners)
  })

  it('dispose removes every listener, timer, subscription and the context', () => {
    const t = setup(on)
    const stop = t.start()
    t.fire('pointerdown')
    stop()
    expect(t.count()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(t.h.contexts[0].close).toHaveBeenCalled()
    t.store.set({ soundscapeEnabled: false })
    t.store.set({ soundscapeEnabled: true })
    expect(t.h.contexts).toHaveLength(1)
  })

  it('holds no timer at zero pulse and taps again when the pulse returns', async () => {
    const t = setup({ ...on, teamPulse: 0 })
    t.start()
    t.fire('pointerdown')
    const ctx = t.h.contexts[0]
    expect(vi.getTimerCount()).toBe(0)
    const idle = ctx.bufferSourceCount // the rain loop
    t.store.set({ teamPulse: 0.8 })
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(20000)
    expect(ctx.bufferSourceCount).toBeGreaterThan(idle)
    t.store.set({ teamPulse: 0 })
    expect(vi.getTimerCount()).toBe(0)
    const stopped = ctx.bufferSourceCount
    await vi.advanceTimersByTimeAsync(60000)
    expect(ctx.bufferSourceCount).toBe(stopped)
    t.store.set({ teamPulse: 0.8 })
    await vi.advanceTimersByTimeAsync(20000)
    expect(ctx.bufferSourceCount).toBeGreaterThan(stopped)
  })

  it('a pulse change does not restart the rain ramp or wake quiet audio', () => {
    const t = setup({ ...on, teamPulse: 0 })
    t.start()
    t.fire('pointerdown')
    t.store.set({}) // the engine's first notification always retargets
    const rain = t.h.contexts[0].gainNodes.at(-2).gain.linearRampToValueAtTime
    const before = rain.mock.calls.length
    t.store.set({ teamPulse: 0.5 })
    expect(rain.mock.calls.length).toBe(before)
    t.store.set({ officeCalm: { mode: 'quiet' } })
    t.store.set({ teamPulse: 0 })
    t.store.set({ teamPulse: 0.5 })
    expect(vi.getTimerCount()).toBe(1) // only the pending suspend
  })
})

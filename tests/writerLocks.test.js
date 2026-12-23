/** Writer locks of both Google adapters: orphan recovery, live holders, lost terminal events. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRequire } from 'node:module'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { sweepStatusDir, startStatusSweep, SWEEP_INTERVAL_MS } from '../src/server/sweepStatusDir.mjs'
import { startAntigravityWatcher } from '../src/server/antigravityWatcher.mjs'
import * as server from '../src/server/writerLock.mjs'

const require = createRequire(import.meta.url)
const SCRIPT = path.resolve('public/hooks/office-status-gemini.js')
const hook = require(SCRIPT)
vi.setConfig({ testTimeout: 30_000 })

let root, statusDir, now
const children = []
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'avo-locks-')))
  statusDir = path.join(root, 'status')
  fs.mkdirSync(statusDir)
  now = Date.now()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const child of children.splice(0)) child.kill('SIGKILL')
  fs.rmSync(root, { recursive: true, force: true })
})

const event = (name, offset = 0, extra = {}) => ({
  session_id: 'lock-session', cwd: root, hook_event_name: name, timestamp: new Date(now + offset).toISOString(), ...extra,
})
const env = () => ({ OFFICE_STATUS_DIR: statusDir, OFFICE_PROJECT_ROOT: root })
const options = (extra = {}) => ({ cwd: root, env: env(), now: now + 10_000, ...extra })
const statusPath = () => path.join(statusDir, `office-status-gemini-${hook.digestSession('gemini-cli', hook.canonicalRoot(root), 'lock-session')}.json`)
const lockPath = () => `${statusPath()}.lock`
const status = () => JSON.parse(fs.readFileSync(statusPath(), 'utf8')).agents[0].status
const age = (file, ms) => { const t = new Date(Date.now() - ms); fs.utimesSync(file, t, t) }
const MINUTE = 60_000

// A real hook process that stops inside the write, holding the lock.
const holder = (onRename) => `
  const fs = require('node:fs'), hook = require(${JSON.stringify(SCRIPT)})
  const io = Object.create(fs)
  io.renameSync = (from, to) => { ${onRename} }
  hook.runHook(${JSON.stringify(event('BeforeAgent', -100))}, { cwd: ${JSON.stringify(root)}, env: ${JSON.stringify(env())}, io })
`
function killedHolder() {
  const result = spawnSync(process.execPath, ['-e', holder("process.kill(process.pid, 'SIGKILL')")])
  expect(result.status).not.toBe(0)
  expect(fs.existsSync(lockPath())).toBe(true)
}
async function liveHolder() {
  const flag = path.join(root, 'holding')
  const child = spawn(process.execPath, ['-e', holder(`fs.writeFileSync(${JSON.stringify(flag)}, ''); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20000)`)], { stdio: 'ignore' })
  children.push(child)
  await vi.waitFor(() => expect(fs.existsSync(flag)).toBe(true), { timeout: 10_000 })
  return child
}

describe('Gemini writer lock', () => {
  it('publishes again after a writer was killed while holding the lock', async () => {
    killedHolder()
    expect(await hook.runHook(event('BeforeAgent'), options())).toBe(true)
    expect(status()).toBe('working')
    expect(fs.existsSync(lockPath())).toBe(false)
    expect(fs.readdirSync(statusDir).filter((name) => name.includes('.reclaim-'))).toEqual([])
  })

  it('never takes the lock of a live holder, however old the lock is', async () => {
    await liveHolder()
    age(lockPath(), 24 * 60 * MINUTE)
    vi.spyOn(os, 'uptime').mockReturnValue(30 * 24 * 3600) // a day-old live holder means no reboot since
    const before = fs.readFileSync(lockPath(), 'utf8')
    let code = null
    expect(await hook.runHook(event('AfterAgent'), options({ onDiagnostic: (value) => { code = value } }))).toBe(false)
    expect(code).toMatch(/lock_busy|deadline/)
    sweepStatusDir(statusDir)
    expect(fs.readFileSync(lockPath(), 'utf8')).toBe(before)
  })

  const UNCHECKABLE = [
    ['an empty lock', ''], ['a token-only lock of the previous version', JSON.stringify({ token: 'old-version' })],
    ['a lock from another host', JSON.stringify({ token: 't', owner: { pid: process.pid, host: 'elsewhere', platform: process.platform } })],
  ]

  it.each(UNCHECKABLE)('leaves %s alone at any age', async (_name, content) => {
    fs.writeFileSync(lockPath(), content)
    age(lockPath(), 30 * 24 * 60 * MINUTE)
    expect(await hook.runHook(event('AfterAgent'), options())).toBe(false)
    expect(fs.readFileSync(lockPath(), 'utf8')).toBe(content)
  })

  it.runIf(process.platform === 'linux')('sees through a reused process id', async () => {
    killedHolder()
    const record = JSON.parse(fs.readFileSync(lockPath(), 'utf8'))
    record.owner.pid = process.pid // alive, but started at another time
    fs.writeFileSync(lockPath(), JSON.stringify(record))
    expect(await hook.runHook(event('BeforeAgent'), options())).toBe(true)
  })

  // Without /proc there are no start times: only a reboot proves a process id was reused.
  it('recovers a pre-reboot lock on a platform without start times, and not a newer one', () => {
    const platform = process.platform
    Object.defineProperty(process, 'platform', { value: 'darwin' })
    const uptime = vi.spyOn(os, 'uptime').mockReturnValue(3600)
    try {
      fs.writeFileSync(lockPath(), JSON.stringify({ token: 't', owner: hook.lockOwner() }))
      age(lockPath(), 30 * MINUTE)
      expect(hook.recoverOrphanLock(lockPath())).toBe(false)
      age(lockPath(), 90 * MINUTE)
      expect(hook.recoverOrphanLock(lockPath())).toBe(true)
    } finally {
      uptime.mockRestore()
      Object.defineProperty(process, 'platform', { value: platform })
    }
  })

  it('backs off while another live process is recovering the same orphan', async () => {
    killedHolder()
    const io = Object.create(fs)
    let claim = null
    io.writeFileSync = (file, data, opts) => {
      if (typeof file === 'string' && file.includes('.reclaim-')) {
        claim = file
        fs.writeFileSync(file, data, opts) // the other recoverer got there first
      }
      return fs.writeFileSync(file, data, opts)
    }
    const before = fs.readFileSync(lockPath(), 'utf8')
    expect(await hook.runHook(event('BeforeAgent'), options({ io }))).toBe(false)
    expect(claim).not.toBeNull()
    expect(fs.readFileSync(lockPath(), 'utf8')).toBe(before)
    expect(fs.existsSync(claim)).toBe(true)
  })

  it('does not delete a lock that replaced the orphan during recovery', async () => {
    killedHolder()
    const replacement = JSON.stringify({ token: 'new-holder' })
    const io = Object.create(fs)
    io.writeFileSync = (file, data, opts) => {
      const result = fs.writeFileSync(file, data, opts)
      if (typeof file === 'string' && file.includes('.reclaim-')) {
        fs.rmSync(lockPath())
        fs.writeFileSync(lockPath(), replacement)
      }
      return result
    }
    expect(await hook.runHook(event('BeforeAgent'), options({ io }))).toBe(false)
    expect(fs.readFileSync(lockPath(), 'utf8')).toBe(replacement)
  })

  it('leaves a claim whose owner cannot be checked, however old', async () => {
    killedHolder()
    const io = Object.create(fs)
    io.writeFileSync = (file, data, opts) => {
      if (typeof file === 'string' && file.includes('.reclaim-') && file.endsWith('-0')) {
        fs.writeFileSync(file, '', { flag: 'wx' })
        age(file, 60 * MINUTE)
      }
      return fs.writeFileSync(file, data, opts)
    }
    const before = fs.readFileSync(lockPath(), 'utf8')
    expect(await hook.runHook(event('BeforeAgent'), options({ io }))).toBe(false)
    expect(fs.readFileSync(lockPath(), 'utf8')).toBe(before)
  })

  it('takes over from a recoverer that was itself killed', async () => {
    killedHolder()
    const dead = fs.readFileSync(lockPath(), 'utf8')
    const io = Object.create(fs)
    io.writeFileSync = (file, data, opts) => {
      if (typeof file === 'string' && file.includes('.reclaim-') && file.endsWith('-0')) fs.writeFileSync(file, dead, { flag: 'wx' })
      return fs.writeFileSync(file, data, opts)
    }
    expect(await hook.runHook(event('BeforeAgent'), options({ io }))).toBe(true)
    expect(fs.readdirSync(statusDir).filter((name) => name.includes('.reclaim-'))).toEqual([])
  })

  it('keeps one valid result when several writers recover one orphan at once', async () => {
    killedHolder()
    const runs = Array.from({ length: 6 }, () => new Promise((resolve) => {
      const child = spawn(process.execPath, [SCRIPT], { cwd: root, env: { ...process.env, ...env() }, stdio: ['pipe', 'ignore', 'ignore'] })
      children.push(child)
      child.on('exit', resolve)
      child.stdin.end(JSON.stringify(event('AfterAgent', 500)))
    }))
    await Promise.all(runs)
    expect(status()).toBe('idle')
    expect(fs.readdirSync(statusDir).filter((name) => /\.lock|\.reclaim-/.test(name))).toEqual([])
  })

  it.each(['AfterAgent', 'SessionEnd'])('lets %s wait out a holder that is slower than the ordinary lock wait', async (name) => {
    expect(await hook.runHook(event('BeforeAgent'), options())).toBe(true)
    const releaseAt = Date.now() + 400
    const io = Object.create(fs)
    io.openSync = (file, ...rest) => {
      if (file === lockPath() && Date.now() < releaseAt) throw Object.assign(new Error('held'), { code: 'EEXIST' })
      return fs.openSync(file, ...rest)
    }
    expect(await hook.runHook(event(name, 1), options({ io }))).toBe(true)
    expect(status()).toBe('idle')
  })

  it('retries when Windows reports a lock that is being deleted as EPERM', async () => {
    const io = Object.create(fs)
    let failures = 2
    io.openSync = (file, ...rest) => {
      if (file === lockPath() && failures-- > 0) throw Object.assign(new Error('delete pending'), { code: 'EPERM' })
      return fs.openSync(file, ...rest)
    }
    expect(await hook.runHook(event('AfterAgent'), options({ io }))).toBe(true)
  })

  it('clears a same-millisecond permission wait with either tool event and keeps terminal precedence', async () => {
    for (const [offset, name] of [[1, 'BeforeTool'], [2, 'AfterTool']]) {
      await hook.runHook(event('Notification', offset, { notification_type: 'ToolPermission' }), options())
      expect(status()).toBe('awaiting-approval')
      expect(await hook.runHook(event(name, offset, { tool_name: 'read_file' }), options())).toBe(true)
      expect(status()).toBe('working')
    }
    expect(await hook.runHook(event('AfterAgent', 2), options())).toBe(true)
    expect(await hook.runHook(event('AfterTool', 2, { tool_name: 'read_file' }), options())).toBe(false)
    expect(status()).toBe('idle')
  })
})

describe('shared sweep and Antigravity writer', () => {
  const HEX = 'b'.repeat(24)
  const put = (name, ms, body = '') => { const file = path.join(statusDir, name); fs.writeFileSync(file, body); age(file, ms); return file }

  const gemini = `office-status-gemini-${HEX}.json`
  const anti = `office-status-antigravity-${HEX}.json`
  const deadOwner = () => JSON.stringify({ token: 't', owner: { ...hook.lockOwner(), pid: spawnSync(process.execPath, ['-e', '']).pid } })
  // Wall clock and the monotonic clock are faked separately, so either can jump alone.
  const fakeClocks = () => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'] })
  const present = (files) => files.filter((file) => fs.existsSync(file))

  it('removes dead owners\' locks, leftover temp files and claims of vanished locks at once', () => {
    const old = [
      put(`${gemini}.lock`, 0, deadOwner()), put(`${anti}.antigravity-lock`, 0, deadOwner()),
      put(`${gemini}.123.${'c'.repeat(16)}.tmp`, 11 * MINUTE),
      put(`${anti}.tmp-0f8fad5b-d9cb-469f-a165-70867728950e`, 11 * MINUTE),
    ]
    old.push(put(`office-status-gemini-${'e'.repeat(24)}.json.lock.reclaim-${'d'.repeat(16)}-0`, 0))
    sweepStatusDir(statusDir)
    expect(present(old)).toEqual([])
    const young = [put(`${gemini}.123.${'c'.repeat(16)}.tmp`, 9 * MINUTE), put(`${anti}.tmp-0f8fad5b-d9cb-469f-a165-70867728950e`, 9 * MINUTE)]
    expect(sweepStatusDir(statusDir)).toBe(0)
    expect(present(young)).toEqual(young)
  })

  it('heals locks of unknown owners only after a running server watched them for ten minutes', () => {
    fakeClocks()
    const locks = [put(`${gemini}.lock`, 0, JSON.stringify({ token: 'old-version' })), put(`${anti}.antigravity-lock`, 0, 'old-uuid')]
    for (const file of locks) age(file, 24 * 60 * MINUTE)
    const stop = startStatusSweep(statusDir)
    try {
      expect(present(locks)).toEqual(locks) // a server that stops now never touches them
      vi.advanceTimersByTime(SWEEP_INTERVAL_MS)
      expect(present(locks)).toEqual([])
    } finally { stop() }
  })

  it('starts over when the lock it watched was replaced', () => {
    fakeClocks()
    const lock = put(`${gemini}.lock`, 0, 'first')
    sweepStatusDir(statusDir)
    vi.advanceTimersByTime(9 * MINUTE)
    fs.writeFileSync(lock, 'second')
    sweepStatusDir(statusDir)
    vi.advanceTimersByTime(9 * MINUTE)
    sweepStatusDir(statusDir)
    expect(fs.existsSync(lock)).toBe(true)
  })

  it('does not count a wall clock jump as waiting', () => {
    fakeClocks()
    const lock = put(`${gemini}.lock`, 0, 'unknown')
    sweepStatusDir(statusDir)
    vi.setSystemTime(Date.now() + 24 * 60 * MINUTE)
    sweepStatusDir(statusDir)
    expect(fs.existsSync(lock)).toBe(true)
  })

  it('does not count a suspension as waiting, and the writer that wakes up still releases its lock', () => {
    fakeClocks()
    const lock = put(`${gemini}.lock`, 0, JSON.stringify({ token: 'suspended-writer' }))
    sweepStatusDir(statusDir)
    // A monotonic clock that includes sleep shows the suspension as one long gap.
    const real = performance.now.bind(performance)
    const asleep = vi.spyOn(performance, 'now').mockImplementation(() => real() + 3 * 60 * MINUTE)
    vi.setSystemTime(Date.now() + 3 * 60 * MINUTE)
    sweepStatusDir(statusDir)
    expect(JSON.parse(fs.readFileSync(lock, 'utf8')).token).toBe('suspended-writer')
    asleep.mockRestore()
  })

  it('removes a claim of an unknown owner only after watching it too', () => {
    fakeClocks()
    const lock = put(`${gemini}.lock`, 0, deadOwner())
    const claim = `${lock}.reclaim-${server.inspectLock(lock).generation}-0`
    fs.writeFileSync(claim, '')
    age(claim, 60 * MINUTE)
    sweepStatusDir(statusDir)
    expect(present([lock, claim])).toEqual([lock, claim])
    vi.advanceTimersByTime(SWEEP_INTERVAL_MS)
    sweepStatusDir(statusDir)
    expect(present([lock, claim])).toEqual([])
  })

  it('judges every owner record the same way in the hook and the server', () => {
    const me = hook.lockOwner()
    expect(server.lockOwner()).toEqual(me)
    const dead = spawnSync(process.execPath, ['-e', '']).pid
    const table = [
      ['this process', me], ['a dead process', { ...me, pid: dead }],
      ['another start time', { ...me, start: '1' }], ['no start time', { ...me, start: null }],
      ['another host', { ...me, host: 'elsewhere' }], ['another platform', { ...me, platform: 'other' }],
      ['another boot', { ...me, boot: 'other' }], ['another pid namespace', { ...me, ns: 'pid:[1]' }],
      ['pid zero', { ...me, pid: 0 }], ['negative pid', { ...me, pid: -1 }], ['text pid', { ...me, pid: '1' }],
      ['no owner', undefined],
    ].map(([name, owner]) => [name, { token: 't', owner }]).concat([['no record', null]])
    const verdicts = (judge) => table.map(([name, record]) => [name, judge(record, Date.now() - 60 * MINUTE)])
    expect(verdicts(server.ownerVerdict)).toEqual(verdicts(hook.ownerVerdict))
    expect(Object.fromEntries(verdicts(hook.ownerVerdict))).toMatchObject({
      'this process': false, 'a dead process': true, 'another host': null, 'no record': null,
    })
  })

  async function watch(dependencies = {}) {
    const data = path.join(root, 'data')
    const transcript = path.join(data, 'brain', 'session-a', '.system_generated', 'logs', 'transcript.jsonl')
    fs.mkdirSync(path.dirname(transcript), { recursive: true })
    fs.writeFileSync(transcript, '')
    const watcher = startAntigravityWatcher({ projectRoot: root, statusDir, dataRoot: data, mode: 'auto',
      setTimeout: (callback, ms) => setTimeout(callback, ms < 1000 ? ms : 20), ...dependencies })
    await new Promise((resolve) => setTimeout(resolve, 150))
    const work = (step) => fs.appendFileSync(transcript, JSON.stringify({ created_at: new Date().toISOString(), step_index: step, status: 'RUNNING', type: 'GENERIC', source: 'MODEL', tool_calls: [{ name: 'run_command', args: { Cwd: root } }] }) + '\n')
    return { watcher, work }
  }
  const outputs = () => fs.readdirSync(statusDir).filter((name) => /^office-status-antigravity-[0-9a-f]{24}\.json$/.test(name))

  it('recovers its own lock after a release that failed, without waiting for a restart', async () => {
    let failRelease = true
    const io = { ...fs.promises, unlink: async (file) => {
      if (file.endsWith('.antigravity-lock') && failRelease) { failRelease = false; throw Object.assign(new Error('busy'), { code: 'EBUSY' }) }
      return fs.promises.unlink(file)
    } }
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { watcher, work } = await watch({ fs: io })
    try {
      const published = () => outputs().length && JSON.parse(fs.readFileSync(path.join(statusDir, outputs()[0]), 'utf8'))._sourceTimestamp
      work(1)
      await vi.waitFor(() => expect(published()).toBeTruthy(), { timeout: 5000 })
      const first = published()
      await new Promise((resolve) => setTimeout(resolve, 1100)) // one publication per second
      work(2)
      await vi.waitFor(() => expect(published()).toBeGreaterThan(first), { timeout: 5000 })
      expect(failRelease).toBe(false)
    } finally { watcher.stop(); complaints.mockRestore() }
  })

  it('publishes a conversation whose previous writer died holding the lock', async () => {
    // The key the watcher derives for this conversation, taken from a first publication.
    const first = await watch()
    first.work(1)
    await vi.waitFor(() => expect(outputs()).toHaveLength(1), { timeout: 5000 })
    first.watcher.stop()
    const file = path.join(statusDir, outputs()[0])
    fs.rmSync(file)
    killedHolder()
    fs.renameSync(lockPath(), `${file}.antigravity-lock`)
    const second = await watch()
    try {
      second.work(2)
      await vi.waitFor(() => expect(outputs()).toHaveLength(1), { timeout: 5000 })
    } finally { second.watcher.stop() }
  })
})

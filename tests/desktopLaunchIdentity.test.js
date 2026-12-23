/**
 * Desktop worktree launch identity (spec: docs/specs/desktop-worktree-launch-identity.md).
 *
 * The Claude desktop app runs global hooks with process.cwd() = the MAIN checkout while the
 * session works in a linked worktree (payload `cwd`). These tests spawn the real hook exactly
 * that way — child cwd = main checkout of a real git repository with real `git worktree`s,
 * HOME redirected to a temp dir — and assert which status file each session writes.
 */
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const HOOK = path.resolve(__dirname, '../public/hooks/office-status-hook.js')
const hook = require(HOOK)
const { resolveLaunchDir, sessionLaunchDir, createLaunchRecord, readLaunchRecord, pruneLaunchRecords, LAUNCH_RECORD_MAX_AGE_MS } = hook

// Each case spawns several real hook processes; under a loaded full-suite run that exceeds 5 s.
vi.setConfig({ testTimeout: 60_000 })

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex')
const md5_4 = (s) => crypto.createHash('md5').update(s).digest('hex').slice(0, 4)
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' })

let root, main, wt1, wt2, sub, outside, other
beforeAll(() => {
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'avo-launch-')))
  main = path.join(root, 'repo')
  wt1 = path.join(root, 'wt-one')
  wt2 = path.join(root, 'wt-two')
  outside = path.join(root, 'outside')
  other = path.join(root, 'other-repo')
  fs.mkdirSync(main)
  fs.mkdirSync(outside)
  fs.mkdirSync(other)
  git(main, 'init', '-q', '-b', 'main')
  git(main, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init')
  git(main, 'worktree', 'add', '-q', '-b', 'feat/one', wt1)
  git(main, 'worktree', 'add', '-q', '-b', 'feat/two', wt2)
  git(other, 'init', '-q', '-b', 'side')
  sub = path.join(wt1, 'src', 'deep')
  fs.mkdirSync(sub, { recursive: true })
}, 30_000)
afterAll(() => { try { fs.rmSync(root, { recursive: true, force: true }) } catch {} })

let home
beforeEach(() => { home = fs.mkdtempSync(path.join(root, 'home-')) })
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }) })

const childEnv = () => {
  const env = { ...process.env, HOME: home, USERPROFILE: home }
  delete env.OFFICE_STATUS_FILE
  delete env.OFFICE_HOOK_LANG
  return env
}
const claudeDir = () => path.join(home, '.claude')
const fileFor = (branchSlug, dir) => path.join(claudeDir(), `office-status-${branchSlug}-${md5_4(dir)}.json`)
const mainFile = () => fileFor('main', main)
const wt1File = () => fileFor('feat-one', wt1)
const wt2File = () => fileFor('feat-two', wt2)
const recordFile = (sid) => path.join(claudeDir(), 'office-session-launch', `${sha256(sid)}.json`)
const statusFiles = () => (fs.existsSync(claudeDir()) ? fs.readdirSync(claudeDir()) : [])
  .filter(f => /^office-status-.*\.json$/.test(f)).sort()
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))

function prompt(sid, cwd, extra = {}) {
  return { hook_event_name: 'UserPromptSubmit', session_id: sid, cwd, prompt_id: crypto.randomUUID(), prompt: 'x', ...extra }
}
function tool(sid, cwd, extra = {}) {
  return { hook_event_name: 'PreToolUse', session_id: sid, cwd, tool_name: 'Read', tool_input: { file_path: path.join(cwd || main, 'a.js') }, ...extra }
}

// Run the hook like the desktop app does: process cwd = `procCwd` (default: the main checkout).
function run(event, procCwd = main) {
  const r = spawnSync(process.execPath, [HOOK], { cwd: procCwd, env: childEnv(), input: JSON.stringify(event), encoding: 'utf8', timeout: 15_000 })
  expect(r.status).toBe(0)
}
function runAsync(event, procCwd = main) {
  return new Promise((resolve, reject) => {
    const c = spawn(process.execPath, [HOOK], { cwd: procCwd, env: childEnv(), stdio: ['pipe', 'ignore', 'ignore'] })
    c.on('error', reject)
    c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))))
    c.stdin.end(JSON.stringify(event))
  })
}

describe('AC-1: two desktop worktree sessions write two files', () => {
  it('each session gets its own file with its own _cwd; the main file is never written', () => {
    run(prompt('sess-A', wt1))
    run(prompt('sess-B', wt2))
    run(tool('sess-A', wt1))
    run(tool('sess-B', wt2))
    expect(statusFiles()).toEqual([path.basename(wt1File()), path.basename(wt2File())].sort())
    expect(readJson(wt1File())._cwd).toBe(wt1)
    expect(readJson(wt2File())._cwd).toBe(wt2)
    expect(readJson(wt1File())._sessionOwnerHash).toBe(sha256('sess-A'))
    expect(readJson(wt2File())._sessionOwnerHash).toBe(sha256('sess-B'))
    expect(fs.existsSync(mainFile())).toBe(false)
    expect(readJson(recordFile('sess-A'))).toEqual({ v: 1, dir: wt1 })
    expect(readJson(recordFile('sess-B'))).toEqual({ v: 1, dir: wt2 })
  })
})

describe('AC-2: a mid-session cd never moves, deletes or takes over another file', () => {
  it('session A (wt1) cds into main, wt2, a subdir and an unrelated dir: only wt1 is written', () => {
    run(prompt('sess-A', wt1))
    run(prompt('sess-B', wt2))
    const bBefore = fs.readFileSync(wt2File(), 'utf8')
    for (const cwd of [main, wt2, sub, outside, other]) {
      run(tool('sess-A', cwd))
      run(prompt('sess-A', cwd))  // a prompt is the event that may take a file over: still wt1
      run({ hook_event_name: 'Stop', session_id: 'sess-A', cwd })
      run({ hook_event_name: 'PostToolUse', session_id: 'sess-A', cwd, tool_name: 'Read', tool_input: {} })
    }
    expect(fs.readFileSync(wt2File(), 'utf8')).toBe(bBefore)   // B's file untouched
    expect(statusFiles()).toEqual([path.basename(wt1File()), path.basename(wt2File())].sort())
    expect(readJson(wt1File())._cwd).toBe(wt1)
    expect(readJson(wt1File())._sessionOwnerHash).toBe(sha256('sess-A'))
    expect(readJson(recordFile('sess-A'))).toEqual({ v: 1, dir: wt1 })
  })

  it('a session launched in main that enters a worktree stays on the main file (other direction)', () => {
    run(prompt('sess-B', wt1))
    const bBefore = fs.readFileSync(wt1File(), 'utf8')
    run(prompt('sess-M', main))
    run(prompt('sess-M', wt1))   // EnterWorktree into B's checkout
    run(tool('sess-M', wt1))
    run({ hook_event_name: 'SessionEnd', session_id: 'sess-M', cwd: wt1 })
    expect(fs.readFileSync(wt1File(), 'utf8')).toBe(bBefore)
    expect(readJson(mainFile())._sessionOwnerHash).toBe(sha256('sess-M'))
    expect(readJson(mainFile())._cwd).toBe(main)
  })

  it('the branch-hop sweep of a moved session never reaches the checkout it moved into', () => {
    run(prompt('sess-B', wt2))
    run(prompt('sess-A', wt1))
    git(wt2, 'checkout', '-q', '-b', 'feat/two-renamed')   // wt2 file is now an alias of B only
    try {
      run(tool('sess-A', wt2))   // A sits in wt2 but must not sweep wt2's aliases
      expect(fs.existsSync(wt2File())).toBe(true)
    } finally {
      git(wt2, 'checkout', '-q', 'feat/two')
    }
  })
})

describe('a pinned desktop worktree session keeps the branch-hop sweep and stamps of its checkout', () => {
  it('a branch switch in its worktree removes only its own old alias; Stop/SessionEnd stamp its checkout', () => {
    run(prompt('sess-A', wt1))
    run(prompt('sess-B', wt2))
    const bBefore = fs.readFileSync(wt2File(), 'utf8')
    git(wt1, 'checkout', '-q', '-b', 'feat/one-next')
    try {
      run(tool('sess-A', wt1))
      const next = fileFor('feat-one-next', wt1)
      expect(fs.existsSync(wt1File())).toBe(false)      // A's own pre-switch alias is swept
      expect(fs.existsSync(next)).toBe(true)
      expect(fs.readFileSync(wt2File(), 'utf8')).toBe(bBefore)
      run({ hook_event_name: 'Stop', session_id: 'sess-A', cwd: main })
      expect(readJson(next)).toMatchObject({ _cwd: wt1, _stopped: true })
      run({ hook_event_name: 'StopFailure', session_id: 'sess-A', cwd: main, error: 'rate_limit' })
      expect(readJson(next)._cwd).toBe(wt1)
      run({ hook_event_name: 'SessionEnd', session_id: 'sess-A', cwd: main })
      expect(readJson(next)).toMatchObject({ _cwd: wt1, _stopped: true })
      expect(statusFiles()).toEqual([path.basename(next), path.basename(wt2File())].sort())
    } finally {
      git(wt1, 'checkout', '-q', 'feat/one')
    }
  })
})

describe('AC-3: fork and resume', () => {
  it('a fork (new session id) records its own checkout, whatever its transcript says', () => {
    run(prompt('parent', wt1))
    // The forked transcript starts with the parent's history (cwd = wt1) and a >64 KB head.
    const transcript = path.join(home, 'fork.jsonl')
    fs.writeFileSync(transcript, [
      JSON.stringify({ type: 'user', cwd: wt1, sessionId: 'parent', message: { content: 'y'.repeat(70_000) } }),
      JSON.stringify({ type: 'user', cwd: wt2, sessionId: 'fork' }), ''].join('\n'))
    run(prompt('fork', wt2, { transcript_path: transcript }))
    run(tool('fork', wt1, { transcript_path: transcript }))
    expect(readJson(recordFile('fork'))).toEqual({ v: 1, dir: wt2 })
    expect(readJson(wt2File())._sessionOwnerHash).toBe(sha256('fork'))
    expect(readJson(wt1File())._sessionOwnerHash).toBe(sha256('parent'))
  })

  it('a resume (same session id) keeps its recorded checkout even after SessionEnd', () => {
    run(prompt('sess-R', wt1))
    run({ hook_event_name: 'SessionEnd', session_id: 'sess-R', cwd: wt1 })
    run(prompt('sess-R', wt2))   // resumed later from another directory
    expect(readJson(recordFile('sess-R'))).toEqual({ v: 1, dir: wt1 })
    expect(fs.existsSync(wt2File())).toBe(false)
    expect(readJson(wt1File())._stopped).not.toBe(true)   // the resumed prompt re-opened wt1's file
  })
})

describe('AC-4: the first event arrives in a non-main cwd', () => {
  it('a subdirectory of a worktree pins the worktree root; later events stay there', () => {
    run(tool('sess-S', sub))
    run(prompt('sess-S', main))
    expect(readJson(recordFile('sess-S'))).toEqual({ v: 1, dir: wt1 })
    expect(statusFiles()).toEqual([path.basename(wt1File())])
  })

  it('a directory outside the repository (or another repository) pins process.cwd()', () => {
    run(prompt('sess-O', outside))
    run(prompt('sess-P', other))
    run(tool('sess-O', wt1))
    run(tool('sess-P', wt2))
    expect(readJson(recordFile('sess-O'))).toEqual({ v: 1, dir: main })
    expect(readJson(recordFile('sess-P'))).toEqual({ v: 1, dir: main })
    expect(statusFiles()).toEqual([path.basename(mainFile())])
  })
})

describe('AC-5: fallbacks keep the pre-change identity', () => {
  it('no session id, or a missing or relative cwd: process.cwd() and no record', () => {
    run({ hook_event_name: 'UserPromptSubmit', cwd: wt1, prompt: 'x' })
    run(prompt('sess-N', undefined))
    run(prompt('sess-Q', 'relative/dir'))
    expect(statusFiles()).toEqual([path.basename(mainFile())])
    expect(fs.existsSync(recordFile('sess-N'))).toBe(false)
    expect(fs.existsSync(recordFile('sess-Q'))).toBe(false)
    run(prompt('sess-N', wt1))   // a later event with a usable cwd may still record
    expect(readJson(recordFile('sess-N'))).toEqual({ v: 1, dir: wt1 })
  })

  it('a just-written unusable record is left as it is and the event writes nothing (never the main file)', () => {
    const bads = ['', '{not json', JSON.stringify({ v: 1, dir: 'relative' }), JSON.stringify({ v: 2, dir: wt1 }),
      JSON.stringify({ v: 1, dir: '\\\\server\\share\\repo' }), JSON.stringify({ v: 1, dir: '//server/share/repo' })]
    for (const bad of bads) {
      fs.mkdirSync(path.dirname(recordFile('sess-I')), { recursive: true })
      fs.writeFileSync(recordFile('sess-I'), bad)
      run(prompt('sess-I', wt1))
      run(tool('sess-I', main))
      expect(fs.readFileSync(recordFile('sess-I'), 'utf8')).toBe(bad)
    }
    expect(statusFiles()).toEqual([])
  })

  it('an unwritable record dir: a worktree session writes nothing, a main session keeps main', () => {
    fs.mkdirSync(claudeDir(), { recursive: true })
    fs.writeFileSync(path.join(claudeDir(), 'office-session-launch'), 'not a directory')
    run(prompt('sess-W', wt1))
    expect(statusFiles()).toEqual([])
    run(prompt('sess-M', main))
    expect(statusFiles()).toEqual([path.basename(mainFile())])
    expect(readJson(mainFile())._sessionOwnerHash).toBe(sha256('sess-M'))
  })

  it('a CLI session whose hook process cwd later moves stays on its launch file', () => {
    run(prompt('sess-L', wt1), wt1)
    run(tool('sess-L', wt2), wt2)     // EnterWorktree: the CLI now runs hooks from wt2
    run(prompt('sess-L', main), main)
    expect(statusFiles()).toEqual([path.basename(wt1File())])
    expect(readJson(wt1File())._cwd).toBe(wt1)
  })

  it('a CLI session (process.cwd() = its worktree) keeps its pre-change file name', () => {
    run(prompt('sess-C', wt1), wt1)
    run(tool('sess-C', sub), wt1)
    expect(statusFiles()).toEqual([path.basename(wt1File())])
    expect(readJson(wt1File())._cwd).toBe(wt1)
  })
})

describe('AC-6: create-once and pruning', () => {
  it('two first events of one session racing from different cwds create exactly one record', async () => {
    for (let i = 0; i < 4; i++) {
      const sid = `race-${i}`
      await Promise.all([runAsync(prompt(sid, wt1)), runAsync(prompt(sid, wt2))])
      const rec = readJson(recordFile(sid))
      expect([wt1, wt2]).toContain(rec.dir)
      const owned = statusFiles().filter(f => readJson(path.join(claudeDir(), f))._sessionOwnerHash === sha256(sid))
      expect(owned).toEqual([path.basename(rec.dir === wt1 ? wt1File() : wt2File())])
      for (const f of statusFiles()) fs.rmSync(path.join(claudeDir(), f))
    }
    const leftovers = fs.readdirSync(path.join(claudeDir(), 'office-session-launch')).filter(f => f.endsWith('.tmp'))
    expect(leftovers).toEqual([])
  }, 60_000)

  it('createLaunchRecord: the second call loses and the first record stands', () => {
    const f = path.join(home, 'rec', `${sha256('x')}.json`)
    expect(createLaunchRecord(f, wt1)).toBe(true)
    expect(createLaunchRecord(f, wt2)).toBe(false)
    expect(readLaunchRecord(f)).toMatchObject({ state: 'ok', dir: wt1 })
  })

  it('pruning removes only hook-named records and temp files untouched for 30 days', () => {
    const dir = path.join(home, 'prune')
    fs.mkdirSync(dir)
    const now = Date.now()
    const old = new Date(now - LAUNCH_RECORD_MAX_AGE_MS - 60_000)
    const make = (name, aged) => {
      const p = path.join(dir, name)
      fs.writeFileSync(p, '{}')
      if (aged) fs.utimesSync(p, old, old)
      return p
    }
    const oldRec = make(`${sha256('a')}.json`, true)
    const oldTmp = make(`${sha256('b')}.json.123.abcd1234.tmp`, true)
    const fresh = make(`${sha256('c')}.json`, false)
    const foreign = make('notes.json', true)
    const upper = make(`${sha256('d').toUpperCase()}.json`, true)
    pruneLaunchRecords(dir, now)
    expect(fs.existsSync(oldRec)).toBe(false)
    expect(fs.existsSync(oldTmp)).toBe(false)
    expect(fs.existsSync(fresh)).toBe(true)
    expect(fs.existsSync(foreign)).toBe(true)
    expect(fs.existsSync(upper)).toBe(true)
  })
})

describe('sessionLaunchDir: a present record that cannot be read never falls back', () => {
  let prior
  beforeEach(() => { prior = process.env.OFFICE_STATUS_FILE; process.env.OFFICE_STATUS_FILE = path.join(home, 'status.json') })
  afterEach(() => { if (prior === undefined) delete process.env.OFFICE_STATUS_FILE; else process.env.OFFICE_STATUS_FILE = prior })

  function withBusyReads(failures, fn) {
    const orig = fs.readFileSync
    let left = failures
    fs.readFileSync = (p, ...rest) => {
      if (String(p).includes('office-session-launch') && left > 0) {
        left--
        throw Object.assign(new Error('busy'), { code: 'EBUSY' })
      }
      return orig(p, ...rest)
    }
    try { return fn() } finally { fs.readFileSync = orig }
  }

  it('retries a transient sharing violation and keeps the recorded checkout', () => {
    const owner = sha256('busy-session')
    expect(createLaunchRecord(path.join(home, 'office-session-launch', `${owner}.json`), wt1)).toBe(true)
    expect(sessionLaunchDir(owner, main)).toEqual({ dir: wt1 })
    expect(withBusyReads(2, () => sessionLaunchDir(owner, main))).toEqual({ dir: wt1 })
  })

  it('skips the event when the record stays unreadable', () => {
    const owner = sha256('stuck-session')
    expect(createLaunchRecord(path.join(home, 'office-session-launch', `${owner}.json`), wt1)).toBe(true)
    expect(withBusyReads(Infinity, () => sessionLaunchDir(owner, main))).toEqual({ skip: true })
  })

  it('records nothing and uses process.cwd() when there is no session id or no usable cwd', () => {
    expect(sessionLaunchDir(null, wt1)).toEqual({ dir: null })
    expect(sessionLaunchDir(sha256('no-cwd'), undefined)).toEqual({ dir: null })
    expect(fs.existsSync(path.join(home, 'office-session-launch', `${sha256('no-cwd')}.json`))).toBe(false)
  })
})

describe('resolveLaunchDir (unit)', () => {
  it('returns the worktree root only for a linked worktree of the same repository', () => {
    expect(resolveLaunchDir(wt1, main)).toBe(wt1)
    expect(resolveLaunchDir(sub, main)).toBe(wt1)
    expect(resolveLaunchDir(main, main)).toBe(main)
    expect(resolveLaunchDir(other, main)).toBe(main)
    expect(resolveLaunchDir(outside, main)).toBe(main)
    expect(resolveLaunchDir(wt1, path.join(main, 'nested'))).toBe(path.join(main, 'nested'))  // subdir launch
    expect(resolveLaunchDir(undefined, main)).toBeNull()
    expect(resolveLaunchDir('rel/x', main)).toBeNull()
    expect(resolveLaunchDir(`${wt1}\0x`, main)).toBeNull()
  })

  it('never probes a UNC or device path', () => {
    const spy = []
    const orig = fs.existsSync
    fs.existsSync = (p) => { spy.push(String(p)); return orig(p) }
    try {
      // POSIX: a backslash path is not absolute, so it is rejected (null) before any probe.
      expect(resolveLaunchDir('\\\\server\\share\\repo', main)).toBe(process.platform === 'win32' ? main : null)
      expect(resolveLaunchDir('//server/share/repo', main)).toBe(main)
    } finally { fs.existsSync = orig }
    expect(spy.filter(p => /^[\\/]{2}/.test(p))).toEqual([])
  })
})

describe('a record directory another user owns (mode 0700)', () => {
  // Root bypasses file modes, so the denial is injected: nothing under the directory can be
  // reached, and the directory itself cannot be entered.
  const denied = () => {
    const preload = path.join(home, 'denied.cjs')
    fs.writeFileSync(preload, `
      const fs = require('fs')
      const dir = ${JSON.stringify(path.dirname(recordFile('x')))}
      for (const name of ['statSync', 'readFileSync', 'writeFileSync', 'openSync', 'accessSync', 'chmodSync']) {
        const real = fs[name]
        fs[name] = (p, ...rest) => {
          const inside = String(p).startsWith(dir + require('path').sep)
          if (inside || (name === 'accessSync' && p === dir)) throw Object.assign(new Error('denied'), { code: 'EACCES' })
          return real(p, ...rest)
        }
      }
    `)
    return preload
  }

  it.each([['the main checkout', () => main], ['a worktree', () => wt1]])(
    'still publishes, under process.cwd(), for a session in %s', (_name, cwd) => {
      fs.mkdirSync(path.dirname(recordFile('x')), { recursive: true })
      const r = spawnSync(process.execPath, ['--require', denied(), HOOK],
        { cwd: main, env: childEnv(), input: JSON.stringify(prompt('sess-D', cwd())), encoding: 'utf8', timeout: 15_000 })
      expect(r.status).toBe(0)
      expect(statusFiles()).toEqual([path.basename(mainFile())])
    })
})

describe('AVO-221: a broken or outdated record does not hide the session', () => {
  const aged = () => new Date(Date.now() - 60_000)
  const put = (sid, content, old = true) => {
    fs.mkdirSync(path.dirname(recordFile(sid)), { recursive: true })
    fs.writeFileSync(recordFile(sid), content)
    if (old) fs.utimesSync(recordFile(sid), aged(), aged())
  }
  // A filesystem without hard links.
  const noLinks = (code) => {
    const preload = path.join(home, `no-links-${code}.cjs`)
    fs.writeFileSync(preload, `require('fs').linkSync = () => { throw Object.assign(new Error('no links'), { code: '${code}' }) }\n`)
    return preload
  }
  const runWith = (preload, event) => {
    const r = spawnSync(process.execPath, ['--require', preload, HOOK], { cwd: main, env: childEnv(), input: JSON.stringify(event), encoding: 'utf8', timeout: 15_000 })
    expect(r.status).toBe(0)
  }

  it.each(['EPERM', 'ENOTSUP'])('replaces a truncated record left without hard links (%s)', (code) => {
    put('sess-T', '{"v":1,"dir":"')
    runWith(noLinks(code), prompt('sess-T', wt1))
    expect(readJson(recordFile('sess-T'))).toEqual({ v: 1, dir: wt1 })
    expect(statusFiles()).toEqual([path.basename(wt1File())])
    expect(fs.readdirSync(path.dirname(recordFile('sess-T')))).toEqual([`${sha256('sess-T')}.json`])
  })

  it('leaves a just-created empty record alone: its writer may not have finished', () => {
    put('sess-E', '', false)
    run(prompt('sess-E', wt1))
    expect(fs.readFileSync(recordFile('sess-E'), 'utf8')).toBe('')
    expect(statusFiles()).toEqual([])
  })

  it('two events repairing one broken record agree on one checkout', async () => {
    for (let i = 0; i < 6; i++) {
      const sid = `repair-${i}`
      put(sid, '')
      await Promise.all([runAsync(prompt(sid, wt1)), runAsync(prompt(sid, wt2))])
      const rec = readJson(recordFile(sid))
      const owned = statusFiles().filter(f => readJson(path.join(claudeDir(), f))._sessionOwnerHash === sha256(sid))
      expect(owned).toEqual([path.basename(rec.dir === wt1 ? wt1File() : wt2File())])
      for (const f of statusFiles()) fs.rmSync(path.join(claudeDir(), f))
    }
  }, 60_000)

  it('a repair claim left by a crash is cleared, and the next event repairs', () => {
    put('sess-C2', '')
    const claim = `${recordFile('sess-C2')}.0.0.tmp`
    fs.writeFileSync(claim, '')
    fs.utimesSync(claim, aged(), aged())
    run(prompt('sess-C2', wt1))
    expect(fs.existsSync(claim)).toBe(false)
    run(prompt('sess-C2', wt1))
    expect(readJson(recordFile('sess-C2'))).toEqual({ v: 1, dir: wt1 })
  })

  it('a session whose recorded worktree was deleted pins its current checkout and shows again', () => {
    const gone = path.join(root, `wt-gone-${path.basename(home)}`)
    git(main, 'worktree', 'add', '-q', '-b', `tmp/${path.basename(home)}`, gone)
    run(prompt('sess-D', gone))
    expect(readJson(recordFile('sess-D'))).toEqual({ v: 1, dir: gone })
    git(main, 'worktree', 'remove', '--force', gone)
    run(prompt('sess-D', main))
    expect(readJson(recordFile('sess-D'))).toEqual({ v: 1, dir: main })
    expect(readJson(mainFile())._cwd).toBe(main)
    expect(readJson(mainFile())._sessionOwnerHash).toBe(sha256('sess-D'))
  })
})

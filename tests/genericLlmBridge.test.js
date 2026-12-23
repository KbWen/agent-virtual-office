/**
 * genericLlmBridge.test.js — 2026-09-26 audit finding 5.
 *
 * `public/hooks/generic-llm-bridge.js` is a CJS CLI script that used to call `main()`
 * unconditionally at module load — requiring it for testing would start a real fs.watch()
 * and register process signal handlers. It now guards `main()` behind
 * `require.main === module`, so this test can `require()` it (real CLI invocation via
 * `node generic-llm-bridge.js` is unaffected — require.main === module holds true there).
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const bridgePath = path.resolve('public/hooks/generic-llm-bridge.js')
const { parseArgs, fileToRole, shouldIgnorePath } = require(bridgePath)

describe('parseArgs — supports both "--flag value" and "--flag=value" (finding 5)', () => {
  it('parses the two-token form (pre-existing behavior)', () => {
    const args = parseArgs(['node', 'bridge.js', '--port', '5175', '--source', 'copilot'])
    expect(args.port).toBe(5175)
    expect(args.source).toBe('copilot')
  })

  it('parses the "=" form documented in docs/INTEGRATIONS.md lines 201/215', () => {
    const args = parseArgs(['node', 'bridge.js', '--port=5175'])
    expect(args.port).toBe(5175)
  })

  it('parses "--watch=" and "--source=" in the "=" form too', () => {
    const args = parseArgs(['node', 'bridge.js', '--watch=.', '--source=cursor'])
    expect(args.source).toBe('cursor')
    expect(path.isAbsolute(args.watch)).toBe(true)
  })

  it('rejects a non-numeric --port=abc the same way as the two-token form', () => {
    const orig = process.exit
    let exitCode = null
    process.exit = (code) => { exitCode = code; throw new Error('exit') }
    try {
      expect(() => parseArgs(['node', 'bridge.js', '--port=abc'])).toThrow()
      expect(exitCode).toBe(1)
    } finally {
      process.exit = orig
    }
  })

  it('defaults to port 5174 when no --port flag is given at all', () => {
    const args = parseArgs(['node', 'bridge.js'])
    expect(args.port).toBe(5174)
  })
})

describe('shouldIgnorePath — anchored directory match, not substring (finding 5)', () => {
  it('ignores node_modules, .git, dist, .next, .nuxt, .turbo as whole path segments', () => {
    expect(shouldIgnorePath('/repo/node_modules/pkg/index.js')).toBe(true)
    expect(shouldIgnorePath('/repo/.git/HEAD')).toBe(true)
    expect(shouldIgnorePath('/repo/dist/index.js')).toBe(true)
    expect(shouldIgnorePath('/repo/.next/cache/x')).toBe(true)
    expect(shouldIgnorePath('/repo/.nuxt/build/x')).toBe(true)
    expect(shouldIgnorePath('/repo/.turbo/cache/x')).toBe(true)
  })

  it('does NOT ignore .github/ (regression: unanchored \\.git used to eat .github too)', () => {
    expect(shouldIgnorePath('/repo/.github/workflows/ci.yml')).toBe(false)
  })

  it('does NOT ignore a filename that merely contains "dist" as a substring', () => {
    expect(shouldIgnorePath('/repo/src/distance.js')).toBe(false)
    expect(shouldIgnorePath('/repo/src/distributor.ts')).toBe(false)
  })

  it('still ignores files named after office-status (basename substring, by design)', () => {
    expect(shouldIgnorePath('/repo/public/hooks/office-status-hook.js')).toBe(true)
    expect(shouldIgnorePath('/home/user/.claude/office-status.json')).toBe(true)
  })

  it('works with Windows-style backslash paths', () => {
    expect(shouldIgnorePath('C:\\repo\\node_modules\\pkg\\index.js')).toBe(true)
    expect(shouldIgnorePath('C:\\repo\\.github\\workflows\\ci.yml')).toBe(false)
  })
})

describe('fileToRole — .github routing is reachable again once the ignore regex stopped eating it', () => {
  it('routes .github/ paths to ops', () => {
    expect(fileToRole('/repo/.github/workflows/ci.yml')).toBe('ops')
  })
})

// 2026-09-26 review finding LOW #6: shouldIgnorePath used to test the ABSOLUTE path, so a
// --watch dir living under an ancestor directory named node_modules/.git/dist/etc. (e.g. a
// project checked out at /builds/dist/my-project) ignored every single event under it.
describe('shouldIgnorePath(path, watchDir) — tests the path RELATIVE to the watched project', () => {
  it('does not ignore project files when an ANCESTOR of watchDir is named "dist"', () => {
    const watchDir = '/builds/dist/my-project'
    expect(shouldIgnorePath('/builds/dist/my-project/src/index.js', watchDir)).toBe(false)
    expect(shouldIgnorePath('/builds/dist/my-project/README.md', watchDir)).toBe(false)
  })

  it('does not ignore project files when an ANCESTOR of watchDir is named ".git" or "node_modules"', () => {
    expect(shouldIgnorePath('/x/.git/checkout/my-project/src/a.js', '/x/.git/checkout/my-project')).toBe(false)
    expect(shouldIgnorePath('/x/node_modules/my-project/src/a.js', '/x/node_modules/my-project')).toBe(false)
  })

  it('still ignores a real dist/ or .git/ segment INSIDE the watched project', () => {
    const watchDir = '/builds/dist/my-project'
    expect(shouldIgnorePath('/builds/dist/my-project/dist/bundle.js', watchDir)).toBe(true)
    expect(shouldIgnorePath('/builds/dist/my-project/.git/HEAD', watchDir)).toBe(true)
    expect(shouldIgnorePath('/builds/dist/my-project/node_modules/pkg/x.js', watchDir)).toBe(true)
  })

  it('still catches office-status basename matches relative to watchDir', () => {
    expect(shouldIgnorePath('/builds/dist/my-project/public/hooks/office-status-hook.js', '/builds/dist/my-project')).toBe(true)
  })

  it('handles the fallback-watcher shape (full path built from a src/ subdir, watchDir is the project root)', () => {
    const watchDir = '/builds/dist/my-project'
    const target = path.join(watchDir, 'src')
    expect(shouldIgnorePath(path.join(target, 'App.jsx'), watchDir)).toBe(false)
  })
})

describe('bridge posting, suppression and timers', () => {
  const http = require('node:http')
  let base, saved, bridge, sent

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-bridge-'))
    saved = {}
    for (const key of ['HOME', 'USERPROFILE', 'OFFICE_API_TOKEN', 'OFFICE_STATUS_DIR']) saved[key] = process.env[key]
    process.env.HOME = base
    process.env.USERPROFILE = base
    delete process.env.OFFICE_API_TOKEN
    delete process.env.OFFICE_STATUS_DIR
    delete require.cache[bridgePath]
    bridge = require(bridgePath)
    sent = []
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value
    }
    fs.rmSync(base, { recursive: true, force: true })
  })

  function capture() {
    vi.spyOn(http, 'request').mockImplementation(options => {
      const request = { options, body: '' }
      sent.push(request)
      return { on() {}, setTimeout() {}, destroy() {}, write(chunk) { request.body += chunk }, end() {} }
    })
  }
  const agentsOf = request => JSON.parse(request.body).agents.map(a => `${a.role}:${a.status}`)

  it('sends OFFICE_API_TOKEN as X-Office-Token, and no header without it', () => {
    capture()
    bridge.postStatus(5174, [], 'generic')
    process.env.OFFICE_API_TOKEN = ' secret-token \n'
    bridge.postStatus(5174, [], 'generic')
    expect(sent[0].options.headers['X-Office-Token']).toBeUndefined()
    expect(sent[1].options.headers['X-Office-Token']).toBe('secret-token')
    expect(sent[1].options.hostname).toBe('localhost')
  })

  it('does not crash or print the token when it cannot be an HTTP header', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env.OFFICE_API_TOKEN = 'bad\ntoken-value'
    expect(() => bridge.postStatus(1, [], 'generic')).not.toThrow()
    expect(warn.mock.calls.flat().join(' ')).not.toContain('token-value')
    expect(warn).toHaveBeenCalled()
  })

  it('is suppressed only by a recent Claude write for the same project', () => {
    const watched = path.join(base, 'watched')
    const other = path.join(base, 'other')
    fs.mkdirSync(path.join(watched, 'sub'), { recursive: true })
    fs.mkdirSync(other)
    fs.mkdirSync(path.join(base, '.claude'))
    const write = cwd => fs.writeFileSync(path.join(base, '.claude', 'office-status-x.json'),
      JSON.stringify({ source: 'claude-cli', _seq: String(Date.now()), ...(cwd ? { _cwd: cwd } : {}) }))
    write(other)
    expect(bridge.claudeWroteRecently(watched)).toBe(false)
    for (const cwd of [watched, path.join(watched, 'sub'), base, undefined]) {
      write(cwd)
      expect(bridge.claudeWroteRecently(watched), String(cwd)).toBe(true)
    }
  })

  it('a folder above the watched project does not decide the character', () => {
    vi.useFakeTimers()
    capture()
    const project = path.join(base, 'docs', 'app')
    bridge.onFileChange(path.join(project, 'theme.css'), 5174, 'generic', project)
    bridge.onFileChange(path.join(project, 'tests', 'helpers.js'), 5174, 'generic', project)
    vi.advanceTimersByTime(2000)
    expect(agentsOf(sent.at(-1))).toEqual(['designer:working', 'qa:working'])
    expect(JSON.parse(sent.at(-1).body).agents.map(a => a.label)).toEqual(['✏️ theme.css', '🧪 helpers.js'])
  })

  it('does not let a stale delayed "done" wipe a newer edit', () => {
    vi.useFakeTimers()
    capture()
    const src = path.join(base, 'a.js')
    bridge.onFileChange(src, 5174, 'generic', base)
    vi.advanceTimersByTime(2000)
    bridge.flushIdleThenDone(5174, 'generic', base)
    vi.advanceTimersByTime(500)
    bridge.onFileChange(path.join(base, 'README.md'), 5174, 'generic', base)
    vi.advanceTimersByTime(2500)
    expect(sent.flatMap(agentsOf).filter(a => a.endsWith(':done'))).toEqual([])
    expect(agentsOf(sent.at(-1))).toEqual(['res:working'])
  })

  it('does not report uncommitted history as new activity', () => {
    const repo = path.join(base, 'repo')
    fs.mkdirSync(repo)
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, stdio: 'ignore' })
    git('init')
    fs.writeFileSync(path.join(repo, 'old.test.js'), '1')
    git('add', '.')
    git('commit', '-m', 'init')
    fs.writeFileSync(path.join(repo, 'old.test.js'), '2')
    vi.useFakeTimers()
    capture()
    bridge.onFileChange(path.join(repo, 'new.js'), 5174, 'generic', repo)
    vi.advanceTimersByTime(2000)
    expect(agentsOf(sent[0])).toEqual(['dev:working'])
  })
})

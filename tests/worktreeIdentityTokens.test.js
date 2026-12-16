/**
 * Worktree session identity + token-meter continuity (spec:
 * docs/specs/worktree-identity-and-token-continuity.md, ADR-002 amendment 2026-12-16).
 *
 * Repositories are built as plain directory/file layouts (no git binary needed):
 *   main/.git/               main checkout (common dir)
 *   main/.git/worktrees/wt/  linked worktree admin dir (HEAD, commondir = ../..)
 *   main/.claude/worktrees/wt/.git  file: "gitdir: <main>/.git/worktrees/wt"
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const hook = require('../public/hooks/office-status-hook.js')
const {
  resolveSessionDir, findGitRoot, gitCommonDir, getSessionSlug, statusFileFor,
  removeOwnProcessCwdAlias, readLatestTokenUsage, carriedTokens, sameSessionOwner,
  processEvent, _setSessionDirForTest,
} = hook

let tmp
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')

function mkRepo(root, branch = 'main') {
  fs.mkdirSync(path.join(root, '.git'), { recursive: true })
  fs.writeFileSync(path.join(root, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`)
  return root
}
function mkWorktree(main, wtPath, name, branch) {
  const admin = path.join(main, '.git', 'worktrees', name)
  fs.mkdirSync(admin, { recursive: true })
  fs.writeFileSync(path.join(admin, 'HEAD'), `ref: refs/heads/${branch}\n`)
  fs.writeFileSync(path.join(admin, 'commondir'), '../..\n')
  fs.mkdirSync(wtPath, { recursive: true })
  fs.writeFileSync(path.join(wtPath, '.git'), `gitdir: ${admin}\n`)
  return wtPath
}

beforeEach(() => { tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'avo-wt-identity-'))) })
afterEach(() => {
  _setSessionDirForTest(null)
  fs.rmSync(tmp, { recursive: true, force: true })
})

describe('resolveSessionDir — AC-1', () => {
  it('uses the linked worktree when the payload cwd is inside it and process.cwd() is the main checkout', () => {
    const main = mkRepo(path.join(tmp, 'main'))
    const wt = mkWorktree(main, path.join(main, '.claude', 'worktrees', 'wt'), 'wt', 'feat/x')
    expect(resolveSessionDir(wt, main)).toBe(wt)
    fs.mkdirSync(path.join(wt, 'src', 'deep'), { recursive: true })
    expect(resolveSessionDir(path.join(wt, 'src', 'deep'), main)).toBe(wt)
  })

  it('also maps a sibling worktree when process.cwd() is itself a worktree of the same repo', () => {
    const main = mkRepo(path.join(tmp, 'main'))
    const a = mkWorktree(main, path.join(tmp, 'wa'), 'wa', 'a')
    const b = mkWorktree(main, path.join(tmp, 'wb'), 'wb', 'b')
    expect(resolveSessionDir(b, a)).toBe(b)
    expect(resolveSessionDir(main, a)).toBe(main)
  })

  it('keeps process.cwd() when the payload cwd is the same checkout', () => {
    const main = mkRepo(path.join(tmp, 'main'))
    expect(resolveSessionDir(main, main)).toBe(main)
    fs.mkdirSync(path.join(main, 'sub'))
    expect(resolveSessionDir(path.join(main, 'sub'), main)).toBe(main)
  })

  it('keeps process.cwd() for a submodule (different common dir)', () => {
    const main = mkRepo(path.join(tmp, 'main'))
    const modDir = path.join(main, '.git', 'modules', 'lib')
    fs.mkdirSync(modDir, { recursive: true })
    fs.writeFileSync(path.join(modDir, 'HEAD'), 'ref: refs/heads/main\n')
    const sub = path.join(main, 'lib')
    fs.mkdirSync(sub)
    fs.writeFileSync(path.join(sub, '.git'), `gitdir: ${modDir}\n`)
    expect(resolveSessionDir(sub, main)).toBe(main)
  })

  it('keeps process.cwd() for an unrelated repository', () => {
    const main = mkRepo(path.join(tmp, 'main'))
    const other = mkRepo(path.join(tmp, 'other'))
    expect(resolveSessionDir(other, main)).toBe(main)
  })

  it('keeps process.cwd() inside a git-tracked home folder that is not a checkout root', () => {
    const home = mkRepo(path.join(tmp, 'home'))
    const proj = path.join(home, 'Desktop', 'proj')
    fs.mkdirSync(proj, { recursive: true })
    expect(findGitRoot(proj)).toBe(home)
    expect(resolveSessionDir(proj, proj)).toBe(proj)
  })

  it('keeps process.cwd() when process.cwd() is a subdirectory, and for missing/relative/odd cwd values', () => {
    const main = mkRepo(path.join(tmp, 'main'))
    const wt = mkWorktree(main, path.join(tmp, 'wt'), 'wt', 'x')
    const sub = path.join(main, 'sub')
    fs.mkdirSync(sub)
    expect(resolveSessionDir(wt, sub)).toBe(sub)
    for (const bad of [undefined, null, '', 42, 'relative/path', `${wt}\0x`, path.join(tmp, 'nope')]) {
      expect(resolveSessionDir(bad, main)).toBe(main)
    }
  })

  it('gitCommonDir resolves the main .git for both checkouts and null for a non-repo', () => {
    const main = mkRepo(path.join(tmp, 'main'))
    const wt = mkWorktree(main, path.join(tmp, 'wt'), 'wt', 'x')
    expect(gitCommonDir(wt)).toBe(gitCommonDir(main))
    expect(gitCommonDir(main)).toBe(path.join(main, '.git'))
    expect(gitCommonDir(tmp)).toBeNull()
  })
})

describe('session slug and status file follow the session checkout', () => {
  it('names the file after the worktree branch and its own path hash', () => {
    const main = mkRepo(path.join(tmp, 'main'))
    const wt = mkWorktree(main, path.join(tmp, 'wt'), 'wt', 'claude/strange-x')
    const hash = crypto.createHash('md5').update(wt).digest('hex').slice(0, 4)
    expect(getSessionSlug(wt)).toBe(`claude-strange-x-${hash}`)
    expect(getSessionSlug(main)).toMatch(/^main-[0-9a-f]{4}$/)
    expect(statusFileFor(wt)).not.toBe(statusFileFor(main))
  })
})

describe('removeOwnProcessCwdAlias — AC-2', () => {
  let priorHome, priorProfile, priorStatus
  beforeEach(() => {
    priorHome = process.env.HOME; priorProfile = process.env.USERPROFILE; priorStatus = process.env.OFFICE_STATUS_FILE
    process.env.HOME = tmp; process.env.USERPROFILE = tmp
    delete process.env.OFFICE_STATUS_FILE
    fs.mkdirSync(path.join(tmp, '.claude'), { recursive: true })
  })
  afterEach(() => {
    for (const [k, v] of [['HOME', priorHome], ['USERPROFILE', priorProfile], ['OFFICE_STATUS_FILE', priorStatus]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v
    }
  })

  const aliasFile = () => statusFileFor(process.cwd())
  const write = (data) => fs.writeFileSync(aliasFile(), JSON.stringify(data))

  it('removes the process.cwd() file only when this session wrote it', () => {
    _setSessionDirForTest(path.join(tmp, 'elsewhere'))
    write({ source: 'claude-cli', _sessionOwnerHash: sha('me') })
    removeOwnProcessCwdAlias(sha('me'))
    expect(fs.existsSync(aliasFile())).toBe(false)
  })

  it('keeps another session’s file, a foreign producer’s file, and its own file when identity did not switch', () => {
    _setSessionDirForTest(path.join(tmp, 'elsewhere'))
    write({ source: 'claude-cli', _sessionOwnerHash: sha('other') })
    removeOwnProcessCwdAlias(sha('me'))
    expect(fs.existsSync(aliasFile())).toBe(true)
    write({ source: 'codex-cli', _sessionOwnerHash: sha('me') })
    removeOwnProcessCwdAlias(sha('me'))
    expect(fs.existsSync(aliasFile())).toBe(true)
    write({ source: 'claude-cli', _sessionOwnerHash: sha('me') })
    removeOwnProcessCwdAlias(null)
    expect(fs.existsSync(aliasFile())).toBe(true)
    _setSessionDirForTest(null)
    removeOwnProcessCwdAlias(sha('me'))
    expect(fs.existsSync(aliasFile())).toBe(true)
  })
})

describe('readLatestTokenUsage — AC-4 progressive tail', () => {
  const assistant = (ctx, out) => JSON.stringify({
    type: 'assistant', message: { model: 'claude-opus-5-5', usage: { input_tokens: ctx, output_tokens: out } },
  })
  const bigTool = (bytes) => JSON.stringify({ type: 'user', message: { content: 'x'.repeat(bytes) } })

  it('finds usage hidden behind a tool result larger than 64 KB', () => {
    const p = path.join(tmp, 't.jsonl')
    fs.writeFileSync(p, [assistant(1000, 10), assistant(2000, 20), bigTool(150_000), ''].join('\n'))
    expect(readLatestTokenUsage(p, 65536)).toBeNull()
    expect(readLatestTokenUsage(p)).toEqual({ ctx: 2000, out: 20, model: 'claude-opus-5-5' })
  })

  it('stops at 1 MB and still returns null past it; small files read once', () => {
    const p = path.join(tmp, 'huge.jsonl')
    fs.writeFileSync(p, [assistant(5, 1), bigTool(1_200_000), ''].join('\n'))
    expect(readLatestTokenUsage(p)).toBeNull()
    const q = path.join(tmp, 'small.jsonl')
    fs.writeFileSync(q, [assistant(7, 3), ''].join('\n'))
    expect(readLatestTokenUsage(q)).toEqual({ ctx: 7, out: 3, model: 'claude-opus-5-5' })
  })
})

describe('token/effort carry-forward — AC-5', () => {
  let statusFile, transcript, priorStatus
  const usageLine = (ctx) => JSON.stringify({ type: 'assistant', message: { model: 'm', usage: { input_tokens: ctx, output_tokens: 9 } } })
  const ev = (name, sessionId, extra = {}) => ({
    hook_event_name: name, session_id: sessionId, tool_name: 'Bash', tool_input: { command: 'ls' }, ...extra,
  })
  const read = () => JSON.parse(fs.readFileSync(statusFile, 'utf8'))

  beforeEach(() => {
    priorStatus = process.env.OFFICE_STATUS_FILE
    statusFile = path.join(tmp, 'office-status-carry-ab12.json')
    process.env.OFFICE_STATUS_FILE = statusFile
    transcript = path.join(tmp, 'session.jsonl')
    fs.writeFileSync(transcript, usageLine(4242) + '\n')
  })
  afterEach(() => {
    if (priorStatus === undefined) delete process.env.OFFICE_STATUS_FILE
    else process.env.OFFICE_STATUS_FILE = priorStatus
  })

  it('keeps this session’s tokens and effort on events that carry none, and on Stop', () => {
    processEvent(ev('UserPromptSubmit', 'S1', { tool_name: undefined, tool_input: undefined, prompt: 'go' }))
    processEvent(ev('PreToolUse', 'S1', { transcript_path: transcript, effort: { level: 'high' } }))
    expect(read().tokens).toEqual({ ctx: 4242, out: 9, model: 'm' })
    expect(read().effort).toBe('high')
    processEvent(ev('PostToolUse', 'S1', { tool_response: { stdout: 'ok' } }))
    expect(read().tokens).toEqual({ ctx: 4242, out: 9, model: 'm' })
    expect(read().effort).toBe('high')
    fs.appendFileSync(transcript, usageLine(5000) + '\n')
    processEvent(ev('Stop', 'S1', { tool_name: undefined, tool_input: undefined, transcript_path: transcript }))
    expect(read().tokens).toEqual({ ctx: 5000, out: 9, model: 'm' })
    expect(read().effort).toBe('high')
    processEvent(ev('UserPromptSubmit', 'S1', { tool_name: undefined, tool_input: undefined, prompt: 'again' }))
    expect(read().tokens).toEqual({ ctx: 5000, out: 9, model: 'm' })
  })

  it('never hands one session’s meter to a new session', () => {
    processEvent(ev('UserPromptSubmit', 'S1', { tool_name: undefined, tool_input: undefined, prompt: 'go' }))
    processEvent(ev('PreToolUse', 'S1', { transcript_path: transcript, effort: { level: 'max' } }))
    expect(read().tokens.ctx).toBe(4242)
    processEvent(ev('UserPromptSubmit', 'S2', { tool_name: undefined, tool_input: undefined, prompt: 'new' }))
    expect(read().tokens).toBeUndefined()
    expect(read().effort).toBeUndefined()
  })

  it('validates carried values and requires a real owner match', () => {
    expect(carriedTokens({ ctx: 1, out: 2, model: 'x' })).toEqual({ ctx: 1, out: 2, model: 'x' })
    for (const bad of [null, [], { ctx: -1, out: 0 }, { ctx: 1.5, out: 0 }, { ctx: '1', out: 0 }, { ctx: 1 }]) {
      expect(carriedTokens(bad)).toBeNull()
    }
    expect(sameSessionOwner(sha('a'), sha('a'))).toBe(true)
    expect(sameSessionOwner(null, null)).toBe(false)
    expect(sameSessionOwner(sha('a'), null)).toBe(false)
    expect(sameSessionOwner(sha('a'), sha('b'))).toBe(false)
  })
})

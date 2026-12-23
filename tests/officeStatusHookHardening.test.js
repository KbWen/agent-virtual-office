/**
 * Claude hook boundaries: the live-status count, bubble privacy, bounded stdin, private file
 * modes and transcript path checks. Most cases drive the real hook process.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { spawnSync, execFileSync } from 'node:child_process'
import { normalizePost } from '../src/utils/statusContract.mjs'

const HOOK = path.resolve('public/hooks/office-status-hook.js')
const { extractContext, deriveBlockedReason } = createRequire(import.meta.url)(HOOK)
const posix = process.platform !== 'win32'

let box, claude, statusFile

beforeEach(() => {
  box = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'avo-hook-hard-')))
  claude = path.join(box, '.claude')
  fs.mkdirSync(claude)
  statusFile = path.join(claude, 'office-status.json')
})

afterEach(() => fs.rmSync(box, { recursive: true, force: true }))

function runRaw(input, timeout = 30_000) {
  const result = spawnSync(process.execPath, [HOOK], {
    cwd: box,
    env: { ...process.env, HOME: box, USERPROFILE: box, OFFICE_STATUS_FILE: statusFile },
    input,
    encoding: 'utf8',
    timeout,
  })
  expect(result.status, result.stderr).toBe(0)
  return result
}
const run = (hook_event_name, extra) =>
  runRaw(JSON.stringify({ hook_event_name, session_id: 'session-a', cwd: box, ...extra }))
const read = () => JSON.parse(fs.readFileSync(statusFile, 'utf8'))
const roles = () => Object.fromEntries(read().agents.map(a => [a.role, a.status]))
const bash = { tool_name: 'Bash', tool_input: { command: 'npm test' } }
const ageStop = () => {
  const data = read()
  data._stoppedAt = Date.now() - 40_000
  fs.writeFileSync(statusFile, JSON.stringify(data))
}

describe('activeCount matches the shared live statuses', () => {
  const sharedCount = () => normalizePost({ type: 'office-status', agents: read().agents }).activeCount

  it('counts planning and awaiting-approval like the client does', () => {
    run('UserPromptSubmit')
    run('PreToolUse', bash)
    run('PermissionRequest', bash)
    run('PreToolUse', { tool_name: 'Read', tool_input: { file_path: '/a/b.js' }, permission_mode: 'plan' })
    expect(roles()).toEqual({ pm: 'working', ops: 'awaiting-approval', res: 'planning' })
    expect(sharedCount()).toBe(3)
    expect(read().activeCount).toBe(3)
  })

  it('counts an approval wait that survives StopFailure', () => {
    run('UserPromptSubmit')
    run('PreToolUse', bash)
    run('PermissionRequest', bash)
    run('StopFailure', { error: 'rate_limit' })
    expect(roles()).toEqual({ pm: 'blocked', ops: 'awaiting-approval' })
    expect(read().activeCount).toBe(2)
  })

  it('keeps a subagent start that follows a plan-mode tool when the new prompt was lost', () => {
    run('UserPromptSubmit')
    run('Stop')
    ageStop()
    run('PreToolUse', { tool_name: 'Agent', tool_input: { description: 'x' }, permission_mode: 'plan' })
    run('SubagentStart', { agent_type: 'review', agent_id: 'a1' })
    expect(read().workflow).toBe('review')
    expect(roles().qa).toBe('working')
  })
})

describe('bubble text carries no raw free text or paths', () => {
  it('WebFetch shows only the host name', () => {
    expect(extractContext('WebFetch', { url: 'https://user:pw@example.com/a?t=1', query: 'secret plan' })).toBe('example.com')
    expect(extractContext('WebFetch', { url: 'example.com/private/path' })).toBe('example.com')
    expect(extractContext('WebFetch', { query: 'secret plan' })).toBeNull()
    expect(extractContext('WebFetch', { url: 'not a url at all' })).toBeNull()
  })

  it('Grep and AskUserQuestion publish no excerpt', () => {
    expect(extractContext('Grep', { pattern: 'customer@acme.example' })).toBeNull()
    expect(extractContext('AskUserQuestion', { questions: [{ question: 'Refund order #4471?' }] })).toBeNull()
  })

  it('Agent descriptions never carry Windows, UNC or POSIX paths', () => {
    const cases = [
      'C:\\Users\\wen\\proj: review auth', 'C:\\Users\\Wen Chen\\proj: review auth',
      '\\\\server\\share\\wen: review auth', '/home/Wen Chen/proj: review auth', '~/wen/proj: review auth',
      'review C:\\Users\\wen\\auth.js', 'review /home/wen/auth.js', 'review C:/Users/wen/auth.js',
      'C:\\Users\\Wen Chen\\proj review auth', '/home/Wen Chen/proj review auth',
    ]
    for (const description of cases) {
      expect(extractContext('Agent', { description }) ?? '', description).not.toMatch(/wen|chen|server|share/i)
    }
    expect(extractContext('Agent', { description: 'C:\\Users\\wen\\proj: review auth' })).toBe('review auth')
    expect(extractContext('Agent', { description: 'fix tests/auth.test.js' })).toBe('fix tests/auth.test.js')
  })

  it('Agent descriptions drop a spaced path whole, not only its first word', () => {
    const cases = [
      '/Users/John Smith Jr/proj', '/home/bob/Secret Client Name/x review', 'C:\\Users\\Mary Ann Lee\\app fix',
      '/Users/John Smith', '/home/bob/Secret Client', '~/Secret Client', 'C:\\Users\\Mary Ann', '/review the src/x',
    ]
    for (const description of cases) {
      expect(extractContext('Agent', { description }), description).toBeNull()
    }
    expect(extractContext('Agent', { description: '/review the auth' })).toBe('the auth')
    for (const description of ['Fix src/app.js and tests', 'review the and/or logic']) {
      expect(extractContext('Agent', { description })).toBe(description.slice(0, 30))
    }
  })
})

describe('stdin is bounded', () => {
  const big = 12 * 1024 * 1024
  const post = (extra) => JSON.stringify({
    hook_event_name: 'PostToolUse', session_id: 'session-a', cwd: box, tool_name: 'Read',
    tool_input: { file_path: '/p/a.js' }, ...extra,
  })

  it('still updates the office from an oversized event and keeps the capture line small', () => {
    fs.writeFileSync(path.join(claude, 'office-hook-capture'), '')
    // Large value first, so the header fields arrive after it.
    runRaw(JSON.stringify({ tool_response: { stdout: 'a\\"é\u0001'.repeat(big / 8) } }).slice(0, -1) + ',' + post({}).slice(1))
    expect(roles().res).toBe('done')
    const captured = fs.statSync(path.join(claude, 'office-hook-capture.jsonl')).size
    expect(captured).toBeLessThan(1024 * 1024)
  })

  it('keeps the first line of an oversized failing result', () => {
    runRaw(post({ tool_response: { stderr: `Error: boom\n${'x'.repeat(big)}` } }))
    expect(roles().res).toBe('blocked')
  })

  it('recognises a clipped command that holds escapes', () => {
    runRaw(post({
      tool_name: 'Bash', is_error: true, tool_response: { stdout: 'x'.repeat(big) },
      tool_input: { command: `npm test ${'"'.repeat(80 * 1024)} && npm run build` },
    }))
    expect(read().agents.find(a => a.role === 'ops').reasonCode).toBe('blocked-unknown')
  })

  it('publishes nothing, and exits 0, when clipping strings cannot bound the event', () => {
    const result = runRaw(post({ tool_response: { rows: new Array(3 * 1024 * 1024).fill(1234) } }))
    expect(fs.existsSync(statusFile)).toBe(false)
    expect(result.stderr).toContain('too large')
    expect(result.stderr).not.toContain('1234')
  })

  it('gives no specific reason for a clipped command', () => {
    const command = `npm test ${'x'.repeat(64 * 1024)}`.slice(0, 64 * 1024)
    expect(deriveBlockedReason({ isErrorExplicit: true, command, toolResultFirstLine: '' })).toBe('blocked-unknown')
  })
})

describe.skipIf(!posix)('private hook files are owner-only', () => {
  const mode = (p) => fs.statSync(p).mode & 0o777

  it('creates the capture log, launch record and skill context without group or other access', () => {
    fs.writeFileSync(path.join(claude, 'office-hook-capture'), '')
    run('SubagentStart', { agent_type: 'review', agent_id: 'agent-1' })
    expect(mode(path.join(claude, 'office-hook-capture.jsonl'))).toBe(0o600)
    expect(mode(path.join(claude, 'office-skill-agent-1.json'))).toBe(0o600)
    const launch = path.join(claude, 'office-session-launch')
    expect(mode(launch)).toBe(0o700)
    expect(mode(path.join(launch, fs.readdirSync(launch)[0]))).toBe(0o600)
  })

  it('tightens a capture log and launch directory left open by an earlier version', () => {
    const log = path.join(claude, 'office-hook-capture.jsonl')
    fs.writeFileSync(path.join(claude, 'office-hook-capture'), '')
    fs.writeFileSync(log, '{}\n')
    fs.chmodSync(log, 0o644)
    fs.mkdirSync(path.join(claude, 'office-session-launch'))
    fs.chmodSync(path.join(claude, 'office-session-launch'), 0o755)
    run('UserPromptSubmit')
    expect(mode(log)).toBe(0o600)
    expect(mode(path.join(claude, 'office-session-launch'))).toBe(0o700)
  })

  it('leaves the status file readable for other readers of the mount', () => {
    const before = process.umask(0o022)
    try { run('UserPromptSubmit') } finally { process.umask(before) }
    expect(mode(statusFile)).toBe(0o644)
  })
})

describe('transcript_path is read only from a local regular file', () => {
  const line = JSON.stringify({ message: { usage: { input_tokens: 7, output_tokens: 3 } } })
  const tokensFor = (transcript_path) => {
    fs.rmSync(statusFile, { force: true })
    run('UserPromptSubmit', { transcript_path })
    return read().tokens ?? null
  }

  it('reads an absolute file and ignores a relative path', () => {
    fs.writeFileSync(path.join(box, 't.jsonl'), line)
    expect(tokensFor(path.join(box, 't.jsonl'))).toMatchObject({ ctx: 7 })
    expect(tokensFor('t.jsonl')).toBeNull()
  })

  it.skipIf(!posix)('ignores a // path, which Windows treats as a network share', () => {
    fs.writeFileSync(path.join(box, 't.jsonl'), line)
    expect(tokensFor(`/${path.join(box, 't.jsonl')}`)).toBeNull()
  })

  it.skipIf(!posix)('does not hang on a FIFO', () => {
    const fifo = path.join(box, 'fifo')
    execFileSync('mkfifo', [fifo])
    const result = runRaw(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's', cwd: box, transcript_path: fifo }), 5_000)
    expect(result.signal).toBeNull()
    expect(read().tokens).toBeUndefined()
  })
})

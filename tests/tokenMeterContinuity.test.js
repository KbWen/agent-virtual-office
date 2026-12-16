/**
 * Token-meter continuity (spec: docs/specs/worktree-identity-and-token-continuity.md, AC-4/AC-5).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const hook = require('../public/hooks/office-status-hook.js')
const { readLatestTokenUsage, carriedTokens, sameSessionOwner, processEvent } = hook

let tmp
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')

beforeEach(() => { tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'avo-token-meter-'))) })
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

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

  it('StopFailure drops a meter inherited from a file it cannot prove is this session’s', () => {
    fs.writeFileSync(statusFile, JSON.stringify({
      source: 'claude-cli', _sessionOwnerHash: null, _seq: '1', tokens: { ctx: 999, out: 1, model: 'x' }, effort: 'max',
      agents: [{ role: 'ops', status: 'working', task: 'Bash' }],
    }))
    processEvent({ hook_event_name: 'StopFailure', session_id: 'W', error: 'rate_limit' })
    expect(read().agents.find(a => a.role === 'ops').status).toBe('blocked')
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

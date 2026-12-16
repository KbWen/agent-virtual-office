/**
 * Codex token meter: the native Codex hook reads the rollout transcript tail and writes
 * `tokens {ctx,out,model}` in the shape the server already merges for Claude Code.
 *
 * Fixtures copy the record SHAPES of real Codex CLI 0.172 rollouts
 * (~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl); ids, text, and numbers are anonymized.
 * Facts measured on 1,347 real `token_count` records before writing these tests:
 *   - cached_input_tokens <= input_tokens in every record (cached is a SUBSET of input);
 *   - total_tokens === input_tokens + output_tokens in 1,339 records;
 *   - the other 8 follow a `compacted` record and carry ONLY total_tokens (input = output = 0).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { scanAndMerge } from '../src/server/scanSessions.mjs'
import { normalizeStatusMessage } from '../src/inference/inferStatus.js'

const require = createRequire(import.meta.url)
const codexHook = require('../public/hooks/office-status-codex-hook.js')
const claudeHook = require('../public/hooks/office-status-hook.js')
const HOOK = path.resolve('public/hooks/office-status-codex-hook.js')

let tmp
beforeEach(() => { tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'avo-codex-tokens-'))) })
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

// ── Real record shapes (anonymized) ──────────────────────────────────────────
const TS = '2026-01-01T00:00:00.000Z'
let ordinal = 0
const rec = (type, payload) => JSON.stringify({ timestamp: TS, ordinal: ordinal++, type, payload })
const usage = (input, cached, output, reasoning = 0, total = input + output) => ({
  input_tokens: input, cached_input_tokens: cached, cache_write_input_tokens: 0,
  output_tokens: output, reasoning_output_tokens: reasoning, total_tokens: total,
})
const sessionMeta = () => rec('session_meta', { id: 'session-anon', cwd: '/anon/project', model_provider: 'openai' })
const turnContext = (model) => rec('turn_context', { turn_id: 'turn-anon', cwd: '/anon/project', model, effort: 'medium' })
const message = (text) => rec('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] })
const toolOutput = (bytes) => rec('response_item', { type: 'function_call_output', call_id: 'call-anon', output: 'x'.repeat(bytes) })
const tokenCount = (last, total = last, info = true) => rec('event_msg', {
  type: 'token_count',
  info: info ? { total_token_usage: total, last_token_usage: last, last_usage_includes_reasoning: true, model_context_window: 258400 } : null,
  rate_limits: { limit_id: 'anon', primary: { used_percent: 1 }, secondary: null, plan_type: 'anon' },
})
const usageRecord = (u, model) => rec('token_usage_record', {
  thread_id: 'thread-anon', turn_id: 'turn-anon', session_id: 'session-anon', response_id: 'resp-anon',
  model, usage: u, turn_token_usage: u, thread_token_usage: u,
})
const compacted = () => rec('compacted', { message: 'summary-anon' })

function rollout(lines) {
  const p = path.join(tmp, 'rollout-anon.jsonl')
  fs.writeFileSync(p, [...lines, ''].join('\n'))
  return p
}

describe('readLatestCodexTokenUsage: ctx definition', () => {
  it('ctx is last_token_usage.input_tokens: cached input is already inside it and is never added again', () => {
    const p = rollout([
      sessionMeta(), turnContext('gpt-anon-1'),
      message('a'), tokenCount(usage(20_000, 10_000, 100, 10), usage(20_000, 10_000, 100, 10)),
      message('b'), tokenCount(usage(31_000, 29_000, 56), usage(51_000, 39_000, 156, 10)),
    ])
    // Not 31000 + 29000 (double-counted cache), not the thread total 51000.
    expect(codexHook.readLatestCodexTokenUsage(p)).toEqual({ ctx: 31_000, out: 56, model: 'gpt-anon-1' })
  })

  it('a post-compaction record (only total_tokens set) moves ctx down to the compacted size', () => {
    const p = rollout([
      turnContext('gpt-anon-1'),
      tokenCount(usage(240_000, 230_000, 500)),
      compacted(), turnContext('gpt-anon-1'),
      tokenCount({ ...usage(0, 0, 0), total_tokens: 37_000 }),
    ])
    expect(codexHook.readLatestCodexTokenUsage(p)).toEqual({ ctx: 37_000, out: 0, model: 'gpt-anon-1' })
  })

  it('skips token_count records with no info (rate-limit-only updates) and all-zero records', () => {
    const p = rollout([
      turnContext('gpt-anon-1'),
      tokenCount(usage(12_000, 4_000, 30)),
      tokenCount(null, null, false),
      tokenCount(usage(0, 0, 0)),
    ])
    expect(codexHook.readLatestCodexTokenUsage(p)).toEqual({ ctx: 12_000, out: 30, model: 'gpt-anon-1' })
  })

  it('ignores token_usage_record and other record types; only event_msg token_count is read', () => {
    const p = rollout([
      turnContext('gpt-anon-1'),
      tokenCount(usage(9_000, 1_000, 20)),
      usageRecord(usage(99_000, 1_000, 20), 'gpt-anon-1'),
      rec('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: '"token_count" "last_token_usage"' }] }),
    ])
    expect(codexHook.readLatestCodexTokenUsage(p)).toEqual({ ctx: 9_000, out: 20, model: 'gpt-anon-1' })
  })

  it('model: the hook payload model wins; else the nearest earlier turn_context; else null', () => {
    const p = rollout([turnContext('gpt-old'), turnContext('gpt-anon-2'), tokenCount(usage(5_000, 0, 7))])
    expect(codexHook.readLatestCodexTokenUsage(p, 'gpt-from-payload').model).toBe('gpt-from-payload')
    expect(codexHook.readLatestCodexTokenUsage(p).model).toBe('gpt-anon-2')
    const q = path.join(tmp, 'no-model.jsonl')
    fs.writeFileSync(q, [tokenCount(usage(5_000, 0, 7)), ''].join('\n'))
    expect(codexHook.readLatestCodexTokenUsage(q)).toEqual({ ctx: 5_000, out: 7, model: null })
  })

  it('rejects non-integer or negative counts instead of writing them', () => {
    const p = rollout([tokenCount({ input_tokens: -5, output_tokens: 'many', total_tokens: 1.5 })])
    expect(codexHook.readLatestCodexTokenUsage(p)).toBeNull()
  })

  it('returns null, never throws, for a missing, empty, or non-string path', () => {
    expect(codexHook.readLatestCodexTokenUsage(path.join(tmp, 'absent.jsonl'))).toBeNull()
    expect(codexHook.readLatestCodexTokenUsage(undefined)).toBeNull()
    expect(codexHook.readLatestCodexTokenUsage({})).toBeNull()
    const e = path.join(tmp, 'empty.jsonl'); fs.writeFileSync(e, '')
    expect(codexHook.readLatestCodexTokenUsage(e)).toBeNull()
  })
})

describe('readLatestCodexTokenUsage: progressive tail read', () => {
  it('uses the same 64 KB → 256 KB → 1 MB windows as the Claude hook', () => {
    expect(codexHook.TOKEN_TAIL_WINDOWS).toEqual(claudeHook.TOKEN_TAIL_WINDOWS)
  })

  it('finds usage hidden behind a tool output larger than 64 KB', () => {
    const p = rollout([turnContext('gpt-anon-1'), tokenCount(usage(8_000, 2_000, 40)), toolOutput(150_000)])
    expect(codexHook.readLatestCodexTokenUsage(p, null, 65536)).toBeNull()
    expect(codexHook.readLatestCodexTokenUsage(p)).toEqual({ ctx: 8_000, out: 40, model: 'gpt-anon-1' })
  })

  it('keeps widening for the model when the payload has none and turn_context is beyond 64 KB', () => {
    // Shape seen in a real rollout: the turn_context sat >64 KB above the latest token_count.
    const p = rollout([turnContext('gpt-anon-3'), toolOutput(100_000), tokenCount(usage(8_000, 2_000, 40))])
    expect(codexHook.readLatestCodexTokenUsage(p, null, 65536)).toEqual({ ctx: 8_000, out: 40, model: null })
    expect(codexHook.readLatestCodexTokenUsage(p)).toEqual({ ctx: 8_000, out: 40, model: 'gpt-anon-3' })
  })

  it('stops at 1 MB and returns null past it', () => {
    const p = rollout([tokenCount(usage(8_000, 2_000, 40)), toolOutput(1_200_000)])
    expect(codexHook.readLatestCodexTokenUsage(p)).toBeNull()
  })
})

// ── Hook end to end: status file → scanner → client sanitizer ───────────────
function box() {
  const cwd = path.join(tmp, 'project')
  const home = path.join(tmp, 'home')
  const statusDir = path.join(home, '.claude')
  fs.mkdirSync(cwd, { recursive: true })
  fs.mkdirSync(statusDir, { recursive: true })
  return { cwd, home, statusDir }
}
function invoke(b, event) {
  const r = spawnSync(process.execPath, [HOOK], {
    cwd: b.cwd, encoding: 'utf8', timeout: 4000, windowsHide: true,
    input: JSON.stringify({ session_id: 'root-1', cwd: b.cwd, turn_id: 'turn-1', ...event }),
    env: { ...process.env, HOME: b.home, USERPROFILE: b.home, OFFICE_STATUS_DIR: b.statusDir },
  })
  expect(r.status).toBe(0)
}
const statusFiles = (b) => fs.readdirSync(b.statusDir).filter(n => n.endsWith('.json')).sort()
const readStatus = (b, name) => JSON.parse(fs.readFileSync(path.join(b.statusDir, name), 'utf8'))

describe('native Codex hook writes the token meter', () => {
  it('writes tokens {ctx,out,model} that survive the scanner and the client sanitizer', () => {
    const b = box()
    const transcript = rollout([sessionMeta(), turnContext('gpt-anon-1'), tokenCount(usage(31_000, 29_000, 56))])
    invoke(b, { hook_event_name: 'UserPromptSubmit', transcript_path: transcript, model: 'gpt-anon-1' })
    const [name] = statusFiles(b)
    expect(readStatus(b, name).tokens).toEqual({ ctx: 31_000, out: 56, model: 'gpt-anon-1' })
    const msg = normalizeStatusMessage(scanAndMerge(b.statusDir, b.cwd))
    expect(msg.tokens).toEqual({ ctx: 31_000, out: 56, model: 'gpt-anon-1' })
  })

  it('carries the same session\'s meter on an event whose transcript read finds nothing', () => {
    const b = box()
    const transcript = rollout([tokenCount(usage(12_000, 6_000, 33))])
    invoke(b, { hook_event_name: 'UserPromptSubmit', transcript_path: transcript, model: 'gpt-anon-1' })
    invoke(b, { hook_event_name: 'PreToolUse', tool_name: 'Bash', model: 'gpt-anon-1' })
    const [name] = statusFiles(b)
    expect(readStatus(b, name).tokens).toEqual({ ctx: 12_000, out: 33, model: 'gpt-anon-1' })
    // A fresh read replaces the carried value.
    fs.appendFileSync(transcript, tokenCount(usage(14_000, 12_000, 70)) + '\n')
    invoke(b, { hook_event_name: 'PostToolUse', tool_name: 'Bash', transcript_path: transcript, model: 'gpt-anon-1' })
    expect(readStatus(b, name).tokens).toEqual({ ctx: 14_000, out: 70, model: 'gpt-anon-1' })
  })

  it('a new session in the same project never inherits another session\'s meter', () => {
    const b = box()
    const transcript = rollout([tokenCount(usage(12_000, 6_000, 33))])
    invoke(b, { hook_event_name: 'UserPromptSubmit', transcript_path: transcript })
    invoke(b, { hook_event_name: 'UserPromptSubmit', session_id: 'root-2' })
    const names = statusFiles(b)
    expect(names).toHaveLength(2)
    const withTokens = names.map(n => readStatus(b, n)).filter(s => s.tokens)
    expect(withTokens).toHaveLength(1)
  })

  it('drops a malformed carried meter instead of re-writing it', () => {
    const b = box()
    invoke(b, { hook_event_name: 'UserPromptSubmit' })
    const [name] = statusFiles(b)
    const file = path.join(b.statusDir, name)
    fs.writeFileSync(file, JSON.stringify({ ...readStatus(b, name), tokens: { ctx: -1, out: 'x', model: 5 } }))
    invoke(b, { hook_event_name: 'PreToolUse', tool_name: 'Bash' })
    expect(readStatus(b, name).tokens).toBeUndefined()
  })
})

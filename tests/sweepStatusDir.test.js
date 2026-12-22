/**
 * AVO-234 / AC-16: the one sweep both servers run over the status dir.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { sweepStatusDir, startStatusSweep, SWEEP_INTERVAL_MS } from '../src/server/sweepStatusDir.mjs'

const HEX = 'a'.repeat(24)
let dir

function put(name, ageMs, body = '{}') {
  const full = path.join(dir, name)
  fs.writeFileSync(full, body)
  const t = new Date(Date.now() - ageMs)
  fs.utimesSync(full, t, t)
  return full
}
const HOUR = 3_600_000

beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-sweep-')) })
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('sweepStatusDir', () => {
  // A turn can wait on an approval, or run one tool, for hours; without its state file the
  // Codex hook treats the turn as closed and drops every later event, approval requests too.
  it('keeps the Codex state and lock of a turn that has been quiet for hours or days', () => {
    const kept = [
      put(`.office-status-codex-hook-${HEX}.state`, 2 * HOUR),
      put(`.office-status-codex-hook-${HEX}.lock`, 6 * 24 * HOUR),
    ]
    expect(sweepStatusDir(dir)).toBe(0)
    for (const f of kept) expect(fs.existsSync(f), f).toBe(true)
  })

  it('removes old slugged status files and week-old orphan Codex state and lock files', () => {
    const old = [
      put('office-status-main-1a2b.json', 2 * HOUR),
      put(`office-status-codex-hook-${HEX}.json`, 2 * HOUR),
      put(`.office-status-codex-hook-${HEX}.state`, 8 * 24 * HOUR),
      put(`.office-status-codex-hook-${HEX}.lock`, 8 * 24 * HOUR),
      put('office-skill-abc.json', 2 * HOUR),
      put('office-status-x.json.tmp.12.abc123', 700_000),
    ]
    expect(sweepStatusDir(dir)).toBe(old.length)
    for (const f of old) expect(fs.existsSync(f), f).toBe(false)
  })

  it('never removes office-status.json, young files or unrelated files', () => {
    const kept = [
      put('office-status.json', 48 * HOUR),
      put('office-status-young.json', HOUR - 60_000, '{"_seq":"1"}'),
      put(`.office-status-codex-hook-${HEX}.state`, 60_000),
      put('settings.json', 48 * HOUR),
      put('office-lang', 48 * HOUR),
      put('office-status-a.b.json', 48 * HOUR),
      put('.office-status-codex-hook-short.lock', 48 * HOUR),
    ]
    expect(sweepStatusDir(dir)).toBe(0)
    for (const f of kept) expect(fs.existsSync(f), f).toBe(true)
  })

  it('does not recurse and does not follow or remove symlinks', () => {
    fs.mkdirSync(path.join(dir, 'sub'))
    const nested = put(path.join('sub', 'office-status-nested.json'), 2 * HOUR)
    const target = put('unrelated-target', 2 * HOUR)
    const link = path.join(dir, 'office-status-link.json')
    fs.symlinkSync(target, link)
    sweepStatusDir(dir)
    expect(fs.existsSync(nested)).toBe(true)
    expect(fs.existsSync(target)).toBe(true)
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true)
  })

  it('skips a file whose age cannot be read, logs it once and carries on', () => {
    const bad = put('office-status-bad.json', 2 * HOUR)
    const bad2 = put('office-status-bad2.json', 2 * HOUR)
    const good = put('office-status-good.json', 2 * HOUR)
    const real = fs.lstatSync
    vi.spyOn(fs, 'lstatSync').mockImplementation((p, ...rest) => {
      if (String(p).includes('bad')) throw Object.assign(new Error('denied'), { code: 'EACCES' })
      return real(p, ...rest)
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => sweepStatusDir(dir)).not.toThrow()
    expect(warn).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
    expect(fs.existsSync(bad)).toBe(true)
    expect(fs.existsSync(bad2)).toBe(true)
    expect(fs.existsSync(good)).toBe(false)
  })

  it('returns quietly for a missing dir', () => {
    expect(sweepStatusDir(path.join(dir, 'absent'))).toBe(0)
  })

  it('startStatusSweep runs at once and every ten minutes until stopped', () => {
    vi.useFakeTimers()
    const first = put('office-status-first.json', 2 * HOUR)
    const stop = startStatusSweep(dir)
    expect(fs.existsSync(first)).toBe(false)
    const second = put('office-status-second.json', 2 * HOUR)
    vi.advanceTimersByTime(SWEEP_INTERVAL_MS)
    expect(fs.existsSync(second)).toBe(false)
    stop()
    const third = put('office-status-third.json', 2 * HOUR)
    vi.advanceTimersByTime(SWEEP_INTERVAL_MS)
    expect(fs.existsSync(third)).toBe(true)
    expect(SWEEP_INTERVAL_MS).toBe(600_000)
  })
})

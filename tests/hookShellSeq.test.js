/**
 * hookShellSeq.test.js
 *
 * `public/hooks/office-status-hook.sh` (the legacy shell hook, still shipped and still
 * hand-wirable) stamped `_seq` with `date +%s%N`, which was wrong on BOTH platforms:
 *
 *   - GNU date returns NANOseconds — 1,000,000x the millisecond epoch every consumer assumes.
 *     scanSessions dedups a bare status file against a slugged one only when their seqs are
 *     within 2s, and expires a `done` against `Date.now()`; neither works on a nanosecond value.
 *   - BSD/macOS date has no `%N` and echoes the format character back ("1757318400N"), which
 *     the client's numeric-seq guard rejects outright, so the write was simply ignored.
 *
 * Runs the script's own `seq_ms` helper under both, using a stub `date` on PATH to emulate BSD.
 * Skipped where no POSIX shell is available (the shell hook cannot run there either).
 */
import { describe, it, expect, beforeAll, vi, afterEach, beforeEach } from 'vitest'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Spawns a real shell per case; under a loaded full-suite run on Windows that exceeds vitest's
// 5 s default (seen 2026-12-22). The ceiling changes no assertion.
vi.setConfig({ testTimeout: 60_000 })

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HOOK = path.join(repoRoot, 'public/hooks/office-status-hook.sh')

const hasBash = spawnSync('bash', ['-c', 'exit 0'], { stdio: 'ignore' }).status === 0

/** Extract just the seq_ms function so sourcing the file doesn't run the whole hook. */
function seqMsSource() {
  const src = fs.readFileSync(HOOK, 'utf-8')
  const m = src.match(/^seq_ms\(\)\s*\{[\s\S]*?^\}/m)
  expect(m, 'office-status-hook.sh must define a seq_ms() helper').not.toBeNull()
  return m[0]
}

// The stub goes on PATH inside the shell: Git Bash on Windows puts /usr/bin in front of the PATH it
// is started with, and needs the folder in its own /c/... form.
const USE_STUB = 'if [ -n "$AVO_STUB_DIR" ]; then PATH="$(cygpath -u "$AVO_STUB_DIR" 2>/dev/null || printf %s "$AVO_STUB_DIR"):$PATH"; fi'

function runBash(script, stubDir) {
  return execFileSync('bash', ['-c', `${USE_STUB}\n${script}`], {
    encoding: 'utf-8', env: { ...process.env, AVO_STUB_DIR: stubDir || '' },
  }).trim()
}

const runSeqMs = (stubDir) => runBash(`${seqMsSource()}\nseq_ms\n`, stubDir)

describe.skipIf(!hasBash)('shell hook _seq is a millisecond epoch on every platform', () => {
  let bsdStubDir

  beforeAll(() => {
    // A `date` that behaves like BSD: no %N support, so the format char comes back literally.
    const realDate = execFileSync('bash', ['-c', 'command -v date'], { encoding: 'utf-8' }).trim()
    bsdStubDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-bsd-date-'))
    const stub = path.join(bsdStubDir, 'date')
    fs.writeFileSync(
      stub,
      `#!/bin/bash\nif [ "$1" = "+%s%N" ]; then echo "$(${realDate} +%s)N"; else ${realDate} "$@"; fi\n`,
    )
    fs.chmodSync(stub, 0o755)
  })

  it('the raw `date +%s%N` this replaced is NOT a valid seq (guards against a vacuous test)', () => {
    // Proves the stub really emulates BSD and that the old expression was broken.
    const bsdRaw = runBash('date +%s%N', bsdStubDir)
    expect(bsdRaw).toMatch(/N$/)
    expect(/^\d+$/.test(bsdRaw)).toBe(false)
  })

  it.each([['GNU date (nanoseconds available)', false], ['BSD date (no %N)', true]])(
    'emits a plain-integer millisecond seq under %s',
    (_label, useBsdStub) => {
      const seq = runSeqMs(useBsdStub ? bsdStubDir : null)
      expect(seq, `seq "${seq}" must satisfy the client's /^\d+$/ guard`).toMatch(/^\d+$/)
      // Milliseconds, not nanoseconds: within a minute of this process's own clock.
      const drift = Math.abs(Number(seq) - Date.now())
      expect(drift, `seq ${seq} is ${drift}ms from Date.now() — wrong unit?`).toBeLessThan(60_000)
    },
  )
})

const hasJq = spawnSync('jq', ['--version'], { stdio: 'ignore' }).status === 0

describe.skipIf(!hasBash || !hasJq || process.platform === 'win32')('shell hook status file publication', () => {
  let home
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-sh-'))
    fs.mkdirSync(path.join(home, '.claude'))
  })
  afterEach(() => fs.rmSync(home, { recursive: true, force: true }))

  const file = () => path.join(home, '.claude', 'office-status.json')
  const run = (tool, bin) => new Promise(resolve => {
    const env = { ...process.env, HOME: home, ...(bin ? { PATH: `${bin}${path.delimiter}${process.env.PATH}` } : {}) }
    const child = spawn('bash', [HOOK], { env, stdio: ['pipe', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', chunk => { stderr += chunk })
    child.on('close', code => resolve({ code, stderr }))
    child.stdin.end(JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool }))
  })

  it('never publishes a partial file or fails under concurrent runs', async () => {
    const tools = ['Edit', 'Bash', 'Read', 'Agent']
    for (let round = 0; round < 8; round++) {
      const results = await Promise.all([...tools, ...tools, ...tools].map(run))
      expect(results.filter(r => r.code !== 0)).toEqual([])
      expect(() => JSON.parse(fs.readFileSync(file(), 'utf8'))).not.toThrow()
    }
    expect(fs.readdirSync(path.join(home, '.claude'))).toEqual(['office-status.json'])
  })

  it.each([['two concatenated documents', '{"agents":[]}{"agents":[]}'], ['an empty file', '']])(
    'recovers from %s',
    async (_label, contents) => {
      fs.writeFileSync(file(), contents)
      expect((await run('Edit')).code).toBe(0)
      expect(JSON.parse(fs.readFileSync(file(), 'utf8')).agents).toHaveLength(1)
    },
  )

  it('keeps the status file readable as the umask allows and leaves no temp file on failure', async () => {
    await run('Edit')
    expect(fs.statSync(file()).mode & 0o777).toBe(0o666 & ~process.umask())
    const bin = fs.mkdtempSync(path.join(home, 'bin-'))
    fs.writeFileSync(path.join(bin, 'mv'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    expect((await run('Edit', bin)).code).not.toBe(0)
    expect(fs.readdirSync(path.join(home, '.claude'))).toEqual(['office-status.json'])
  })
})

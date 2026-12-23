/**
 * 2026-09-26 dev-server parity wave — behavioral tests.
 *
 * Boots the REAL `vite.config.mjs` middleware via Vite's programmatic `createServer()` with:
 *   - an isolated TEMP project root per server (never the real repo checkout — a running dev
 *     server elsewhere, e.g. against the main checkout, could otherwise see our scratch edits;
 *     caught in review as R-4). `optimizeDeps: { noDiscovery: true, include: [] }` skips
 *     react/tailwind dependency prebundling, which the temp root has no node_modules for and
 *     doesn't need (no page is ever rendered by these tests).
 *   - an isolated `OFFICE_STATUS_DIR` per server — never the developer's real ~/.claude.
 * Prefers real HTTP/SSE behavior over source-regex assertions (existing
 * `viteEventMiddlewareParity.test.js` stays as-is; this file covers the NEW findings).
 *
 * Findings covered (see docs/specs/engineering-audit-remediation.md 2026-09-26 wave):
 *   F-1  file-watcher fallback must not react to files under OFFICE_STATUS_DIR
 *   F-2  fallback must not overwrite a non-file-watcher status younger than the stale window
 *   F-3  officeStatusPlugin's SSE watcher must react to add/unlink, not just change
 *   F-4  Vite's own permissive CORS middleware must not shadow the plugin's CORS/token logic
 *   F-5  scanAndMerge call sites that were unguarded must not crash the dev server
 *   R-1  (review regression) the hook-file guard must stay short (10s) and per-instance-only —
 *        a long window with no _cwd filter let ANY other project's hook file silence this
 *        project's fallback almost permanently
 *   R-3  (review) OFFICE_STATUS_DIR nested INSIDE the project root must still be excluded
 *   R2-1 (review round 2 regression) the ignored-path-segment check must match path SEGMENTS
 *        relative to the project root, not a substring test against the absolute path — the
 *        absolute-path version silenced the fallback for every project rooted under a
 *        `.claude` segment (every `.claude/worktrees/**` agent worktree, including this repo)
 */

import { describe, it, expect, afterEach } from 'vitest'
import { createServer, loadConfigFromFile, resolveConfig } from 'vite'
import { mkdtempSync, writeFileSync, appendFileSync, mkdirSync, unlinkSync, rmSync, readFileSync, existsSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { createServer as createNetServer, connect } from 'node:net'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const servers = []
const scratchFiles = []
// Every temp dir any test creates (project roots + status dirs), removed in afterEach —
// review R2-2: these previously leaked into the OS temp dir on every run.
const tempDirs = []

function mkdtempTracked(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

async function bootDevServer(env = {}, folder = '') {
  const tempRoot = join(mkdtempTracked('avo-dev-parity-root-'), folder)
  mkdirSync(tempRoot, { recursive: true })
  writeFileSync(join(tempRoot, 'index.html'), '<!doctype html><html><body></body></html>')
  const tempStatus = mkdtempTracked('avo-dev-parity-status-')
  const savedEnv = {}
  const keys = ['OFFICE_PROJECT_ROOT', 'OFFICE_STATUS_DIR', 'OFFICE_DISABLE_FILE_WATCHER', 'OFFICE_API_ALLOWED_ORIGINS', 'OFFICE_API_TOKEN']
  for (const k of keys) savedEnv[k] = process.env[k]

  process.env.OFFICE_STATUS_DIR = tempStatus
  delete process.env.OFFICE_PROJECT_ROOT
  delete process.env.OFFICE_DISABLE_FILE_WATCHER
  delete process.env.OFFICE_API_ALLOWED_ORIGINS
  delete process.env.OFFICE_API_TOKEN
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }

  const server = await createServer({
    configFile: 'vite.config.mjs',
    root: tempRoot,
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { port: 0, strictPort: false, host: '127.0.0.1' },
  })
  await server.listen()

  // Restore ambient env immediately — the config already captured what it needed at
  // creation time (module-level consts + per-call getOfficeApiConfig() inside the plugin
  // factory), so later servers/tests are not affected by this one's env.
  for (const k of keys) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }

  const addr = server.httpServer.address()
  const base = `http://127.0.0.1:${addr.port}`
  servers.push(server)
  return { server, base, tempStatus, tempRoot }
}

afterEach(async () => {
  while (servers.length) {
    const s = servers.pop()
    try { await s.close() } catch {}
  }
  while (scratchFiles.length) {
    const f = scratchFiles.pop()
    try { unlinkSync(f) } catch {}
  }
  while (tempDirs.length) {
    const d = tempDirs.pop()
    try { rmSync(d, { recursive: true, force: true }) } catch {}
  }
}, 30_000)

describe('POST status provenance survives dev-server persistence without changing display status', () => {
  it('keeps invalid POST evidence unknown, while valid idle ignores a forged marker', async () => {
    const { base, tempStatus } = await bootDevServer({ OFFICE_DISABLE_FILE_WATCHER: '1' })
    const statusFile = join(tempStatus, 'office-status.json')
    for (const body of [
      { type: 'office-status', agents: [{ role: 'dev' }] },
      { type: 'office-status', agents: [
        { role: 'dev', status: 'idle' }, { role: 'hacker', status: 'working' }, null,
      ] },
    ]) {
      const response = await fetch(`${base}/api/status`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      expect(response.status).toBe(200)
      const persisted = JSON.parse(readFileSync(statusFile, 'utf8'))
      expect(persisted._postStatusInvalid).toBe(true)
      const merged = await (await fetch(`${base}/api/status`)).json()
      expect(merged.agents[0].status).toBe('idle')
      expect(merged.observedActivity?.state).toBe('unknown')
      expect(merged._postStatusInvalid).toBeUndefined()
    }

    const valid = await fetch(`${base}/api/status`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'office-status', agents: [{ role: 'dev', status: 'idle' }], _postStatusInvalid: true }),
    })
    expect(valid.status).toBe(200)
    expect(JSON.parse(readFileSync(statusFile, 'utf8'))._postStatusInvalid).toBeUndefined()
    expect((await (await fetch(`${base}/api/status`)).json()).observedActivity?.state).toBe('all-idle')
  }, 25_000)
})

// ─── F-1: fallback must not react to files under OFFICE_STATUS_DIR ────────────

describe('F-1 file-watcher fallback scope (must not fabricate status from OFFICE_STATUS_DIR writes)', () => {
  it('editing a non-office-status file inside OFFICE_STATUS_DIR never produces a merged status', async () => {
    const { base, tempStatus } = await bootDevServer()

    // Simulates a Claude Code transcript / debug file living under ~/.claude (here: the
    // isolated OFFICE_STATUS_DIR) — NOT a legitimate project source edit.
    const foreignFile = join(tempStatus, 'debug-log.txt')
    writeFileSync(foreignFile, 'line 1\n')
    await new Promise((r) => setTimeout(r, 300))
    appendFileSync(foreignFile, 'line 2\n')  // guarantee a 'change' event fires

    // Give the (1500ms-debounced) fallback writer every chance to fire before asserting
    // it did NOT.
    await new Promise((r) => setTimeout(r, 2000))

    const res = await fetch(`${base}/api/status`)
    expect(res.status).toBe(200)
    const body = await res.text()
    expect(body).toBe('null')
  }, 25_000)

  it('R-3: OFFICE_STATUS_DIR nested INSIDE the project root is still excluded', async () => {
    const tempRoot = mkdtempTracked('avo-dev-parity-root-')
    writeFileSync(join(tempRoot, 'index.html'), '<!doctype html><html><body></body></html>')
    const nestedStatusDir = join(tempRoot, '.status-nested')
    mkdirSync(nestedStatusDir, { recursive: true })

    const savedDir = process.env.OFFICE_STATUS_DIR
    process.env.OFFICE_STATUS_DIR = nestedStatusDir
    const server = await createServer({
      configFile: 'vite.config.mjs',
      root: tempRoot,
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { port: 0, strictPort: false, host: '127.0.0.1' },
    })
    await server.listen()
    if (savedDir === undefined) delete process.env.OFFICE_STATUS_DIR
    else process.env.OFFICE_STATUS_DIR = savedDir
    servers.push(server)
    const base = `http://127.0.0.1:${server.httpServer.address().port}`

    const foreignFile = join(nestedStatusDir, 'debug-log.txt')
    writeFileSync(foreignFile, 'line 1\n')
    await new Promise((r) => setTimeout(r, 300))
    appendFileSync(foreignFile, 'line 2\n')
    await new Promise((r) => setTimeout(r, 2000))

    const res = await fetch(`${base}/api/status`)
    expect(await res.text()).toBe('null')
  }, 25_000)

  it('R2-1: a project rooted under a .claude segment (e.g. .claude/worktrees/<name>) still gets fallback status', async () => {
    // Reproduces the reviewer's exact probe: root = <scratch>/.claude/worktrees/<name>. Every
    // worktree this repo's own convention creates is rooted exactly like this — the absolute-
    // path substring regex silenced the fallback for every one of them.
    const uniqueBase = mkdtempTracked('avo-dev-parity-nested-')
    const nestedRoot = join(uniqueBase, '.claude', 'worktrees', 'proj')
    mkdirSync(nestedRoot, { recursive: true })
    writeFileSync(join(nestedRoot, 'index.html'), '<!doctype html><html><body></body></html>')
    const tempStatus = mkdtempTracked('avo-dev-parity-status-')

    const savedDir = process.env.OFFICE_STATUS_DIR
    process.env.OFFICE_STATUS_DIR = tempStatus
    const server = await createServer({
      configFile: 'vite.config.mjs',
      root: nestedRoot,
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { port: 0, strictPort: false, host: '127.0.0.1' },
    })
    await server.listen()
    if (savedDir === undefined) delete process.env.OFFICE_STATUS_DIR
    else process.env.OFFICE_STATUS_DIR = savedDir
    servers.push(server)
    const base = `http://127.0.0.1:${server.httpServer.address().port}`

    const scratchFile = join(nestedRoot, 'src-a.jsx')
    writeFileSync(scratchFile, '// a\n')
    await new Promise((r) => setTimeout(r, 300))
    appendFileSync(scratchFile, '// edit\n')
    await new Promise((r) => setTimeout(r, 2000))

    const merged = await (await fetch(`${base}/api/status`)).json()
    expect(merged, 'a .claude-rooted project must still get a fallback status').not.toBeNull()
    expect(merged.agents.find((a) => a.role === 'dev')?.status).toBe('working')
  }, 25_000)
})

// ─── F-3: officeStatusPlugin watcher must react to add/unlink ─────────────────

describe('F-3 SSE push on new/removed session files (add/unlink), not just change', () => {
  it('creating a brand-new session file pushes an SSE update without waiting for a change event', async () => {
    const { base, tempStatus } = await bootDevServer()

    // A single continuous pump loop (NOT a series of racing reader.read() calls — a stream
    // reader only supports one outstanding read() at a time; racing a fresh read() against a
    // timeout on every retry leaves earlier read() calls dangling and can silently swallow the
    // very chunk being waited for). An AbortController bounds the whole pump instead.
    const controller = new AbortController()
    const streamRes = await fetch(`${base}/api/status/stream`, { signal: controller.signal })
    expect(streamRes.status).toBe(200)
    const reader = streamRes.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let found = null
    const overallTimer = setTimeout(() => controller.abort(), 5000)

    const pump = (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let idx
          while ((idx = buffer.indexOf('\n\n')) !== -1) {
            const chunk = buffer.slice(0, idx)
            buffer = buffer.slice(idx + 2)
            const match = chunk.match(/^event: status\ndata: (.+)$/s)
            if (match) {
              const payload = JSON.parse(match[1])
              if ((payload.agents ?? []).some((a) => a.role.includes('dev'))) {
                found = payload
                return
              }
            }
          }
        }
      } catch {}  // aborted — expected on timeout
    })()

    // Give the connection a moment to settle, then create the NEW session file (an 'add'
    // event — not an edit of an existing file, so no 'change' event fires for it at all).
    await new Promise((r) => setTimeout(r, 300))
    const sessionFile = join(tempStatus, 'office-status-parityslug.json')
    writeFileSync(sessionFile, JSON.stringify({
      _seq: String(Date.now()),
      // NOT tempRoot: PROJECT_ROOT inside vite.config.mjs is resolveProjectRoot() (this
      // process's actual cwd / OFFICE_PROJECT_ROOT), independent of Vite's `root:` server
      // config — this is JSON payload data, not a filesystem write, so it carries none of
      // the R-4 test-isolation hazard.
      _cwd: ROOT,
      type: 'office-status',
      agents: [{ role: 'dev', status: 'working' }],
    }))

    await pump
    clearTimeout(overallTimer)
    // reader.cancel() alone closes the underlying stream/connection — calling
    // controller.abort() too (after the body may already be settled) raced an unhandled
    // rejection out of undici's fetch internals.
    try { reader.cancel() } catch {}

    expect(found, 'expected an SSE push after creating a new session file (add event)').toBeTruthy()
  }, 25_000)
})

// ─── F-5: the status-dir watcher must not be recursive ────────────────────────

describe('F-5 status dir is watched at its top level only (never the whole tree below it)', () => {
  // The default status dir is ~/.claude, which also holds every Claude Code transcript, file
  // history and plugin. The dev server used to hand that dir to Vite's recursive chokidar
  // watcher; on a long-used machine (6,612 directories, 32,507 files) registering it blocked the
  // event loop at startup and every request timed out for over a minute (2026-12-22). Recursion
  // is observable without a big tree: a status-named file written two levels DOWN must not cause
  // a push, while one written at the top level must.
  it('a status-named file in a nested folder does not push; one at the top level does', async () => {
    const { base, tempStatus } = await bootDevServer()
    const nestedDir = join(tempStatus, 'projects', 'deep')
    mkdirSync(nestedDir, { recursive: true })

    const controller = new AbortController()
    const streamRes = await fetch(`${base}/api/status/stream`, { signal: controller.signal })
    expect(streamRes.status).toBe(200)
    const reader = streamRes.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let pushes = 0
    const pump = (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let idx
          while ((idx = buffer.indexOf('\n\n')) !== -1) {
            const chunk = buffer.slice(0, idx)
            buffer = buffer.slice(idx + 2)
            if (/^event: status\n/.test(chunk)) pushes++
          }
        }
      } catch {}  // cancelled at the end of the test
    })()
    const statusFile = (role) => JSON.stringify({
      _seq: String(Date.now()),
      _cwd: ROOT,
      type: 'office-status',
      agents: [{ role, status: 'working' }],
    })
    const waitForPushes = async (atLeast, ms) => {
      for (const deadline = Date.now() + ms; Date.now() < deadline;) {
        if (pushes >= atLeast) return true
        await new Promise((r) => setTimeout(r, 50))
      }
      return pushes >= atLeast
    }

    // Top level first: proves the stream is live, and leaves a status on disk so a later
    // (wrong) nested-triggered scan would have something to broadcast.
    await new Promise((r) => setTimeout(r, 300))
    writeFileSync(join(tempStatus, 'office-status-toplevel.json'), statusFile('dev'))
    expect(await waitForPushes(1, 10_000), 'a top-level status file must push').toBe(true)
    await new Promise((r) => setTimeout(r, 600))  // let the debounce and any duplicate event settle
    const before = pushes

    writeFileSync(join(nestedDir, 'office-status-nested.json'), statusFile('qa'))
    await new Promise((r) => setTimeout(r, 2000))
    const afterNested = pushes

    // Liveness again, so "no push" above cannot be a dead stream.
    writeFileSync(join(tempStatus, 'office-status-toplevel2.json'), statusFile('ops'))
    const aliveAfter = await waitForPushes(afterNested + 1, 10_000)
    try { reader.cancel() } catch {}
    await pump

    expect(afterNested, 'a nested status-named file must not push: the watcher is recursive').toBe(before)
    expect(aliveAfter, 'the stream must still push for a top-level file afterwards').toBe(true)
  }, 45_000)
})

// ─── AVO-269: one file-to-role rule for every writer ────────────────────────

describe('the file watcher fallback gives the Claude hook role for an edited file', () => {
  it('a stylesheet edit lights up the designer, also when the project lies under a docs folder', async () => {
    const { base, tempRoot } = await bootDevServer({}, join('docs', 'app'))
    const file = join(tempRoot, 'theme.css')
    writeFileSync(file, 'a {}\n')
    await new Promise((r) => setTimeout(r, 200))
    appendFileSync(file, 'b {}\n')
    let roles
    for (let i = 0; i < 60 && !roles?.length; i++) {
      await new Promise((r) => setTimeout(r, 250))
      roles = (await (await fetch(`${base}/api/status`)).json())?.agents?.map((a) => a.role)
    }
    expect(roles).toEqual(['designer'])
  }, 45_000)
})

// ─── F-2: fallback overwrite-protection window must match the stale window, not 10s ─────

describe('F-2 fallback overwrite protection outlives 10s (matches the multi-minute stale window)', () => {
  it('a webhook-set blocked status survives past 10s when a file-watcher edit follows', async () => {
    const { base, tempRoot } = await bootDevServer()

    const eventRes = await fetch(`${base}/api/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'build-failed' }),
    })
    expect(eventRes.status).toBe(200)

    let merged = await (await fetch(`${base}/api/status`)).json()
    expect(merged.agents.find((a) => a.role === 'ops')?.status).toBe('blocked')

    // Wait past the OLD 10s guard window (but well inside the 5-minute stale window).
    await new Promise((r) => setTimeout(r, 10_800))

    // Trigger the file-watcher fallback via a real project-root edit — inside the isolated
    // temp project root, never the real checkout (R-4: a running dev server elsewhere could
    // otherwise pick up an edit made directly to the repo).
    const scratchFile = join(tempRoot, `scratch-${process.pid}.jsx`)
    scratchFiles.push(scratchFile)
    writeFileSync(scratchFile, '// scratch\n')
    await new Promise((r) => setTimeout(r, 200))
    appendFileSync(scratchFile, '// edit\n')

    await new Promise((r) => setTimeout(r, 2000))

    merged = await (await fetch(`${base}/api/status`)).json()
    const ops = merged.agents.find((a) => a.role === 'ops')
    expect(ops?.status, 'webhook-set blocked status must not be overwritten by the file-watcher fallback within the stale window').toBe('blocked')
  }, 30_000)
})

// ─── R-1: the "hooks are actively running" guard must stay short and per-instance-only ────

describe('R-1 hook-file guard does not silence the fallback for a foreign project (review regression)', () => {
  it('a 30s-old hook file from ANOTHER project (different _cwd) does not suppress this project\'s fallback', async () => {
    const { base, tempStatus, tempRoot } = await bootDevServer()

    // A hook file written by a DIFFERENT project sharing the same status dir (the normal
    // ~/.claude case), 30s old — older than the 10s "hook is live right now" window, younger
    // than the old (wrongly widened to 5-minute) window this regression test guards against.
    const foreignHookFile = join(tempStatus, 'office-status-otherproject.json')
    writeFileSync(foreignHookFile, JSON.stringify({
      _seq: String(Date.now() - 30_000),
      _cwd: join(tmpdir(), 'some-other-project-entirely'),
      type: 'office-status',
      source: 'claude-cli',
      agents: [{ role: 'dev', status: 'idle' }],
    }))

    const scratchFile = join(tempRoot, `r1-scratch-${process.pid}.jsx`)
    scratchFiles.push(scratchFile)
    writeFileSync(scratchFile, '// r1 scratch\n')
    await new Promise((r) => setTimeout(r, 300))
    appendFileSync(scratchFile, '// r1 edit\n')

    // Keep editing until the watcher reacts, instead of one edit and a fixed 2 s wait. Under a
    // loaded full-suite run the watcher was not live yet when the single edit happened, so the
    // event was lost for good and the test read `null` (seen on unchanged main and again on
    // 2026-12-22; a longer wait alone did not help). The assertions are unchanged.
    let merged = null
    for (const deadline = Date.now() + 15_000; Date.now() < deadline;) {
      await new Promise((r) => setTimeout(r, 500))
      merged = await (await fetch(`${base}/api/status`)).json()
      if (merged) break
      appendFileSync(scratchFile, '// r1 edit again\n')
    }
    expect(merged, 'the fallback must still produce a status despite the foreign hook file').not.toBeNull()
    const dev = merged.agents.find((a) => a.role === 'dev')
    expect(dev?.status).toBe('working')
  }, 45_000)
})

// ─── F-4: dev CORS must be governed by the plugin, not Vite's built-in cors middleware ────

describe('F-4 dev CORS parity (plugin logic is authoritative, not Vite\'s default cors middleware)', () => {
  it('an explicitly allowed non-loopback origin gets its own ACAO header on preflight', async () => {
    const { base } = await bootDevServer({ OFFICE_API_ALLOWED_ORIGINS: 'https://office.example' })

    const res = await fetch(`${base}/api/event`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://office.example', 'Access-Control-Request-Method': 'POST' },
    })
    expect(res.headers.get('access-control-allow-origin')).toBe('https://office.example')
  }, 25_000)

  it('a loopback origin NOT in an explicit allowlist is rejected (403), matching prod', async () => {
    const { base } = await bootDevServer({ OFFICE_API_ALLOWED_ORIGINS: 'https://office.example' })

    const res = await fetch(`${base}/api/event`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' },
    })
    expect(res.status).toBe(403)
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  }, 25_000)

  it('a disallowed non-loopback origin with no allowlist configured is rejected (403), matching prod', async () => {
    const { base } = await bootDevServer()

    const res = await fetch(`${base}/api/event`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
    })
    expect(res.status).toBe(403)
  }, 25_000)
})

// ─── F-5: previously-unguarded scanAndMerge call sites must not crash the dev server ──────

describe('F-5 unguarded scanAndMerge call sites are hardened', () => {
  it('a malformed session file does not crash the SSE endpoint', async () => {
    const { base, tempStatus } = await bootDevServer()

    mkdirSync(tempStatus, { recursive: true })
    writeFileSync(join(tempStatus, 'office-status-corrupt.json'), '{not valid json')

    const res = await fetch(`${base}/api/status/stream`)
    expect(res.status).toBe(200)
    try { res.body.cancel() } catch {}

    // Server must still be alive and answering normally afterward.
    const health = await fetch(`${base}/api/health`)
    expect(health.status).toBe(200)
  }, 25_000)

  it('a malformed session file edited after an SSE client connects does not crash the debounced broadcast', async () => {
    const { base, tempStatus } = await bootDevServer()

    const streamRes = await fetch(`${base}/api/status/stream`)
    expect(streamRes.status).toBe(200)

    const corruptFile = join(tempStatus, 'office-status-corrupt2.json')
    writeFileSync(corruptFile, '{"_seq": "' + Date.now() + '", "agents": "not-an-array-but-truthy-should-not-crash-scanAndMerge-itself"')
    await new Promise((r) => setTimeout(r, 300))
    appendFileSync(corruptFile, 'still not valid json')

    await new Promise((r) => setTimeout(r, 500))
    try { streamRes.body.cancel() } catch {}

    const health = await fetch(`${base}/api/health`)
    expect(health.status).toBe(200)
  }, 25_000)
})

// ─── AVO-234: the default launch prunes stale status files too ────────────────

describe('AVO-234 the dev server sweeps the status dir', () => {
  it('removes an old slugged file at startup and keeps the main and young files', async () => {
    const tempStatus = mkdtempTracked('avo-dev-parity-status-')
    const old = new Date(Date.now() - 2 * 3_600_000)
    for (const name of ['office-status.json', 'office-status-old.json', 'office-status-young.json']) {
      writeFileSync(join(tempStatus, name), '{}')
      if (!name.includes('young')) utimesSync(join(tempStatus, name), old, old)
    }
    await bootDevServer({ OFFICE_STATUS_DIR: tempStatus, OFFICE_DISABLE_FILE_WATCHER: '1' })

    expect(existsSync(join(tempStatus, 'office-status-old.json'))).toBe(false)
    expect(existsSync(join(tempStatus, 'office-status.json'))).toBe(true)
    expect(existsSync(join(tempStatus, 'office-status-young.json'))).toBe(true)
  }, 25_000)
})

describe('AVO-234 nothing is swept unless the dev server starts', () => {
  it('leaves old files alone on config load, build setup and a server that never listens', async () => {
    const tempStatus = mkdtempTracked('avo-dev-parity-status-')
    const stale = join(tempStatus, 'office-status-old.json')
    writeFileSync(stale, '{}')
    const old = new Date(Date.now() - 2 * 3_600_000)
    utimesSync(stale, old, old)
    const saved = process.env.OFFICE_STATUS_DIR
    process.env.OFFICE_STATUS_DIR = tempStatus
    try {
      const inline = { configFile: 'vite.config.mjs', root: mkdtempTracked('avo-dev-parity-root-'), logLevel: 'silent' }
      await loadConfigFromFile({ command: 'build', mode: 'production' }, join(ROOT, 'vite.config.mjs'))
      await resolveConfig(inline, 'build')
      // What a test runner does: create the server, run every configureServer, never listen.
      servers.push(await createServer({
        ...inline,
        optimizeDeps: { noDiscovery: true, include: [] },
        server: { middlewareMode: true, ws: false },
      }))
    } finally {
      if (saved === undefined) delete process.env.OFFICE_STATUS_DIR
      else process.env.OFFICE_STATUS_DIR = saved
    }
    expect(existsSync(stale)).toBe(true)

    await bootDevServer({ OFFICE_STATUS_DIR: tempStatus, OFFICE_DISABLE_FILE_WATCHER: '1' })
    expect(existsSync(stale)).toBe(false)
  }, 25_000)
})

// ─── AC-14: both servers return the same health shape ─────────────────────────

describe('AC-14 /api/health parity between the dev server and server.mjs', () => {
  it('both report the watched folder, the hook version and the skipped counts, with no path', async () => {
    if (!existsSync(join(ROOT, 'dist', 'index.html'))) {
      throw new Error('dist/index.html not found — run `npm run build` first (server.mjs requires the bundle).')
    }
    const project = mkdtempTracked('avo-health-project-')
    const home = mkdtempTracked('avo-health-home-')
    const status = mkdtempTracked('avo-health-status-')
    const file = (name, data) => writeFileSync(join(status, name), JSON.stringify({
      type: 'office-status', source: 'claude-cli', _cwd: project, _seq: String(Date.now()), agents: [], ...data,
    }))
    file('office-status-mine.json', {})
    file('office-status-secretother.json', { _cwd: join(tmpdir(), 'secret-other-project') })
    file('office-status-ahead.json', { _seq: String(Date.now() + 3_600_000) })

    const dev = await bootDevServer({ OFFICE_PROJECT_ROOT: project, OFFICE_STATUS_DIR: status, OFFICE_DISABLE_FILE_WATCHER: '1' })
    const port = await new Promise((resolve, reject) => {
      const probe = createNetServer()
      probe.on('error', reject)
      probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)) })
    })
    const serve = spawn(process.execPath, ['server.mjs', `--port=${port}`, '--no-open'], {
      cwd: ROOT,
      stdio: 'ignore',
      env: { ...process.env, HOME: home, USERPROFILE: home, OFFICE_API_TOKEN: '', OFFICE_PROJECT_ROOT: project, OFFICE_STATUS_DIR: status },
    })
    try {
      let prod = null
      for (const deadline = Date.now() + 15_000; !prod && Date.now() < deadline;) {
        try { prod = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json() }
        catch { await new Promise((r) => setTimeout(r, 150)) }
      }
      const devBody = await (await fetch(`${dev.base}/api/health`)).json()
      const packaged = readFileSync(join(ROOT, 'public/hooks/office-status-hook.js'), 'utf8')
        .match(/const HOOK_VERSION\s*=\s*'([^']+)'/)[1]
      const expected = {
        ok: true,
        hookSessionCount: 1,
        fileWatcherPresent: false,
        watching: path.basename(project),
        hook: { packaged, seen: 'unversioned', outdated: true },
        skipped: { otherProject: 1, futureClock: 1 },
      }
      const { uptime: _a, ...devRest } = devBody
      const { uptime: _b, ...prodRest } = prod
      expect(devRest).toEqual(expected)
      expect(prodRest).toEqual(expected)
      for (const body of [devBody, prod]) {
        expect(JSON.stringify(body)).not.toContain(tmpdir())
        expect(JSON.stringify(body)).not.toContain('secret')
      }
    } finally {
      serve.kill()
    }
  }, 45_000)
})

// ─── Writer side of AVO-250: no fallback write while this project has a current session ───

describe('fallback writer and current hook sessions', () => {
  async function editWithHookSession({ sameProject, ageMs }) {
    const project = mkdtempTracked('avo-dev-parity-project-')
    const { tempStatus, tempRoot } = await bootDevServer({ OFFICE_PROJECT_ROOT: project })
    writeFileSync(join(tempStatus, 'office-status-session.json'), JSON.stringify({
      _seq: String(Date.now() - ageMs),
      _cwd: sameProject ? project : mkdtempTracked('avo-dev-parity-other-'),
      type: 'office-status',
      source: 'claude-cli',
      agents: [{ role: 'dev', status: 'awaiting-approval' }],
    }))
    const scratchFile = join(tempRoot, 'edited.jsx')
    writeFileSync(scratchFile, '// scratch\n')
    await new Promise((r) => setTimeout(r, 300))
    appendFileSync(scratchFile, '// edit\n')
    await new Promise((r) => setTimeout(r, 2000))
    return existsSync(join(tempStatus, 'office-status.json'))
  }

  it('writes nothing while a session of this project is inside the stale window', async () => {
    expect(await editWithHookSession({ sameProject: true, ageMs: 30_000 })).toBe(false)
  }, 25_000)

  it('writes again once that session has expired', async () => {
    expect(await editWithHookSession({ sameProject: true, ageMs: 301_000 })).toBe(true)
  }, 25_000)

  it('is not blocked by another project\'s session that is active right now', async () => {
    expect(await editWithHookSession({ sameProject: false, ageMs: 1_000 })).toBe(true)
  }, 25_000)
})

// ─── BUG-16 / SEC-7: transport parity with server.mjs ─────────────────────────

describe('API routes match the exact path only', () => {
  it('a longer path is not answered by the API, and a query string still is', async () => {
    const { base } = await bootDevServer({ OFFICE_DISABLE_FILE_WATCHER: '1' })
    for (const p of ['/api/health/foo', '/api/event/bar', '/api/lang/x', '/api/status/x', '/api/status/stream/x', '/API/health', '/api/health/']) {
      const res = await fetch(`${base}${p}`, { signal: AbortSignal.timeout(5000) })
      expect(res.headers.get('content-type') || '', p).not.toMatch(/json|event-stream/)
      expect(res.status, p).not.toBe(405)
    }
    for (const p of ['/api/health?x=1', '/api/status?t=1']) {
      expect((await fetch(`${base}${p}`)).headers.get('content-type'), p).toMatch(/json/)
    }
  }, 25_000)
})

describe('SSE heartbeat', () => {
  it('arrives within 20 s, well under the 30 s proxy read timeout', async () => {
    const { base } = await bootDevServer({ OFFICE_DISABLE_FILE_WATCHER: '1' })
    const res = await fetch(`${base}/api/status/stream`, { signal: AbortSignal.timeout(20_000) })
    const reader = res.body.getReader()
    let seen = ''
    while (!seen.includes(':heartbeat')) {
      const { value, done } = await reader.read()
      if (done) break
      seen += new TextDecoder().decode(value)
    }
    expect(seen).toContain(':heartbeat')
    await reader.cancel()
  }, 30_000)
})

describe('an oversized POST that keeps sending', () => {
  it('gets the 413 and is then disconnected', async () => {
    const { server } = await bootDevServer({ OFFICE_DISABLE_FILE_WATCHER: '1' })
    const port = server.httpServer.address().port
    for (const path of ['/api/status', '/api/event', '/api/lang']) {
      const res = await new Promise((resolve) => {
        const sock = connect(port, '127.0.0.1')
        let data = '', feed
        const giveUp = setTimeout(() => finish(false), 7000)
        function finish(closed) {
          clearInterval(feed); clearTimeout(giveUp); sock.destroy()
          resolve({ closed, firstLine: data.split('\r\n')[0] })
        }
        sock.on('connect', () => {
          sock.write(`POST ${path} HTTP/1.1\r\nHost: localhost\r\nContent-Length: 100000000\r\n\r\n${'x'.repeat(20000)}`)
          feed = setInterval(() => { if (sock.writable) sock.write('x'.repeat(1000)) }, 100)
        })
        sock.on('data', d => { data += d })
        sock.on('error', () => {})
        sock.on('close', () => finish(true))
      })
      expect(res.firstLine, path).toContain('413')
      expect(res.closed, path).toBe(true)
    }
    const big = await fetch(`http://127.0.0.1:${port}/api/status`, { method: 'POST', body: 'x'.repeat(5_000_000) })
    expect(big.status).toBe(413)
  }, 40_000)
})

describe('the dev fallback writer', () => {
  it.skipIf(process.platform === 'win32')('does not block on a FIFO in the status dir', async () => {
    const { base, tempStatus, tempRoot } = await bootDevServer()
    const pipe = join(tempStatus, 'office-status-pipe.json')
    execFileSync('mkfifo', [pipe])
    // Release a blocked reader after 6 s so a regression fails instead of hanging the worker.
    const rescue = spawn('sh', ['-c', `sleep 6; while :; do echo '{}' > "${pipe}"; sleep 1; done`], { stdio: 'ignore' })
    try {
      const src = join(tempRoot, 'edited.js')
      writeFileSync(src, '1\n')
      scratchFiles.push(src)
      const started = Date.now()
      await new Promise((r) => setTimeout(r, 300))
      appendFileSync(src, '2\n')
      await new Promise((r) => setTimeout(r, 2500))
      await fetch(`${base}/api/status`)
      expect(Date.now() - started).toBeLessThan(5000)
    } finally {
      rescue.kill()
    }
  }, 25_000)
})

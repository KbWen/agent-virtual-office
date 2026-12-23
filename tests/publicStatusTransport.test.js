/**
 * AVO-255 — no public delivery path carries an absolute path, a home folder or a private
 * producer field. One table, run against both servers (server.mjs and the Vite dev server).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { spawn } from 'node:child_process'
import { createServer as createViteServer } from 'vite'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import path from 'node:path'
import { createServer as createNetServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { pollFileStatusOnce, createFilePollingState } from '../src/inference/inferStatus.js'
import { routeExternalAgents } from '../src/inference/agentRouter.js'
import { useOfficeStore } from '../src/systems/store.js'
import { findSharedFilePair } from '../src/systems/pairHuddle.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temps = []
const temp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); temps.push(d); return d }

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createNetServer()
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)) })
    srv.on('error', reject)
  })
}

async function bootProd() {
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) throw new Error('run `npm run build` first')
  const statusDir = temp('avo-pub-status-'), project = temp('avo-pub-project-'), home = temp('avo-pub-home-')
  const port = await freePort()
  const env = { ...process.env, HOME: home, USERPROFILE: home, OFFICE_STATUS_DIR: statusDir, OFFICE_PROJECT_ROOT: project }
  delete env.OFFICE_API_TOKEN
  const proc = spawn(process.execPath, ['server.mjs', `--port=${port}`, '--no-open'], { cwd: ROOT, env, stdio: 'ignore' })
  const base = `http://127.0.0.1:${port}`
  const deadline = Date.now() + 20_000
  for (;;) {
    try { if ((await fetch(`${base}/api/health`)).ok) break } catch { /* not up yet */ }
    if (Date.now() > deadline) { proc.kill(); throw new Error('server.mjs did not start') }
    await new Promise(r => setTimeout(r, 100))
  }
  return { base, statusDir, project, close: () => new Promise(r => { proc.once('exit', r); proc.kill() }) }
}

async function bootDev() {
  const statusDir = temp('avo-pub-status-'), project = temp('avo-pub-project-'), viteRoot = temp('avo-pub-vite-')
  writeFileSync(join(viteRoot, 'index.html'), '<!doctype html><html><body></body></html>')
  const vars = { OFFICE_STATUS_DIR: statusDir, OFFICE_PROJECT_ROOT: project, OFFICE_DISABLE_FILE_WATCHER: '1', OFFICE_API_TOKEN: undefined, OFFICE_API_ALLOWED_ORIGINS: undefined }
  const saved = {}
  for (const [k, v] of Object.entries(vars)) { saved[k] = process.env[k]; if (v === undefined) delete process.env[k]; else process.env[k] = v }
  let server
  try {
    server = await createViteServer({
      configFile: join(ROOT, 'vite.config.mjs'), root: viteRoot, logLevel: 'silent',
      optimizeDeps: { noDiscovery: true, include: [] }, server: { port: 0, strictPort: false, host: '127.0.0.1' },
    })
    await server.listen()
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  }
  return { base: `http://127.0.0.1:${server.httpServer.address().port}`, statusDir, project, close: () => server.close() }
}

/** Every string (keys included) anywhere in the payload. */
function strings(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) { out.push(k); strings(v, out) }
  }
  return out
}
const ABSOLUTE = /(^|[\s"'(=:：])(\/(home|Users|root|tmp|var)\b|[A-Za-z]:[\\/]|\\\\[^\\\s]+\\|~[\\/])/
function expectClean(payload) {
  for (const s of strings(payload)) {
    expect(s).not.toMatch(ABSOLUTE)
    expect(s).not.toContain('alice')
    expect(s).not.toContain('SECRET')
    if (s.startsWith('_')) expect(['_seq', '_hint']).toContain(s)
  }
}

let seq = Date.now()
const nextSeq = () => String(++seq)

function legacyFile(project, agents, extra = {}) {
  return {
    _seq: nextSeq(), _cwd: project, type: 'office-status', source: 'claude-cli', agents,
    activeCount: agents.length, workflow: 'Sprint 12/24 and/or /home/alice/work/plan.md',
    _sessionOwnerHash: 'SECRET-owner', _promptId: 'SECRET-prompt', _hookVersion: '9.9.9',
    _geminiOrder: 'SECRET', _sourceEventKey: 'SECRET', transcript_path: '/home/alice/SECRET.jsonl',
    observedActivity: { state: 'all-idle', expiresAt: 1, path: '/home/alice' },
    tokens: { ctx: 1, out: 2, model: 'm', _raw: 'SECRET', cwd: '/home/alice' },
    helpers: [{ id: 'h1', parentRole: 'dev', label: 'Read /Users/alice/notes/todo.md', cwd: '/Users/alice', _x: 'SECRET' }],
    effort: 'high', mood: 'smooth', moodDuration: 1000,
    ...extra,
  }
}
const agent = (role, activeFile, extra = {}) => ({
  role, status: 'working', task: 'Edit', label: 'Edit src/app.js', hint: null, reasonCode: null, skill: null,
  activeFile, activeFileKey: 'SECRET-forged', _private: 'SECRET', cwd: '/home/alice/p', input: { file_path: activeFile }, ...extra,
})

function write(dir, name, data) { writeFileSync(join(dir, name), JSON.stringify(data)) }

async function sseReader(base) {
  const controller = new AbortController()
  const res = await fetch(`${base}/api/status/stream`, { signal: controller.signal })
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  return {
    async next() {
      for (;;) {
        const m = buffer.match(/event: status\ndata: (.*)\n\n/)
        if (m) { buffer = buffer.slice(m.index + m[0].length); return JSON.parse(m[1]) }
        const { value, done } = await reader.read()
        if (done) throw new Error('stream ended')
        buffer += decoder.decode(value, { stream: true })
      }
    },
    close() { controller.abort() },
  }
}

const getJson = async (base) => (await fetch(`${base}/api/status`)).json()

describe.each([['server.mjs', bootProd], ['vite dev server', bootDev]])('public status — %s', (_name, boot) => {
  let s
  beforeAll(async () => { s = await boot() }, 60_000)
  afterAll(async () => {
    await s?.close()
    for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
  }, 30_000)
  beforeEach(() => {
    for (const f of readdirSync(s.statusDir)) if (f.startsWith('office-status')) rmSync(join(s.statusDir, f))
  })

  it('one session: allowlisted fields only, base name plus key, same bytes and 304', async () => {
    const file = legacyFile(s.project, [agent('dev', '/home/alice/work/src/index.js', { label: 'Edit /home/alice/work/src/index.js' })])
    file.sessionSlug = 'forged'
    write(s.statusDir, 'office-status.json', file)
    const res = await fetch(`${s.base}/api/status`)
    const text = await res.text()
    const body = JSON.parse(text)
    expectClean(body)
    expect(body.agents[0].activeFile).toBe('index.js')
    expect(body.agents[0].activeFileKey).toMatch(/^[0-9a-f]{16}$/)
    expect(body.agents[0].label).toBe('Edit index.js')
    expect(body.workflow).toBe('Sprint 12/24 and/or plan.md')
    expect(body.sessionSlug).toBe('main') // the scan's, not the file's
    expect(body).toMatchObject({ source: 'claude-cli', effort: 'high', mood: 'smooth', moodDuration: 1000, tokens: { ctx: 1, out: 2, model: 'm' } })
    expect(body.helpers).toEqual([{ id: 'h1', parentRole: 'dev', label: 'Read todo.md' }])
    expect(await (await fetch(`${s.base}/api/status`)).text()).toBe(text)
    const cached = await fetch(`${s.base}/api/status`, { headers: { 'If-None-Match': res.headers.get('etag') } })
    expect(cached.status).toBe(304)
    // disk keeps its full content
    expect(JSON.parse(readFileSync(join(s.statusDir, 'office-status.json'), 'utf-8'))).toEqual(file)
  })

  it.each([
    ['same file', '/home/alice/a/index.js', '/home/alice/a/index.js', true],
    ['same base name, other folder', '/home/alice/a/index.js', '/home/alice/b/index.js', false],
    ['Windows separators and case', 'C:\\Users\\alice\\A\\Index.js', 'c:/users/alice/a/index.js', true],
    ['Windows other folder', 'C:\\Users\\alice\\a\\index.js', 'C:\\Users\\alice\\b\\index.js', false],
    ['UNC path', '\\\\SECRET-host\\share\\index.js', '\\\\SECRET-host\\share\\index.js', true],
  ])('two sessions, %s: pairing survives a real round trip', async (_t, one, two, pairs) => {
    write(s.statusDir, 'office-status-one.json', legacyFile(s.project, [agent('dev', one)]))
    write(s.statusDir, 'office-status-two.json', legacyFile(s.project, [agent('qa', two)]))
    const body = await getJson(s.base)
    expectClean(body)
    expect(body.sessionCount).toBe(2)
    const [a, b] = body.agents
    expect(a.activeFile.toLowerCase()).toBe('index.js')
    expect(b.activeFile.toLowerCase()).toBe('index.js')
    expect(a.activeFileKey === b.activeFileKey).toBe(pairs)

    useOfficeStore.setState({ externalStatus: {}, statusSource: 'organic', activeWorkflow: null })
    let msg = null
    await pollFileStatusOnce((u, o) => fetch(s.base + u, o), createFilePollingState(), m => { msg = m })
    useOfficeStore.getState().applyExternalStatus(routeExternalAgents(msg.agents), { source: msg.source })
    const pair = findSharedFilePair(useOfficeStore.getState().externalStatus, Date.now(), 90_000)
    expect(Boolean(pair)).toBe(pairs)
  })

  it('SSE snapshot and push after a file change', async () => {
    write(s.statusDir, 'office-status.json', legacyFile(s.project, [agent('dev', '/home/alice/a/one.js')]))
    const sse = await sseReader(s.base)
    try {
      const snapshot = await sse.next()
      expectClean(snapshot)
      expect(snapshot.agents[0].activeFile).toBe('one.js')
      write(s.statusDir, 'office-status.json', legacyFile(s.project, [agent('dev', '/home/alice/a/two.js')]))
      let pushed = await sse.next()
      while (pushed.agents[0].activeFile !== 'two.js') pushed = await sse.next()
      expectClean(pushed)
      expect(pushed.agents[0].activeFileKey).not.toBe(snapshot.agents[0].activeFileKey)
    } finally { sse.close() }
  }, 20_000)

  it('POSTed status cannot supply its own key or private fields', async () => {
    const res = await fetch(`${s.base}/api/status`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'office-status', _private: 'SECRET', agents: [
        { role: 'dev', status: 'working', activeFile: '/root/x/app.js', activeFileKey: '0123456789abcdef', _p: 'SECRET' },
        { role: 'qa', status: 'working', activeFileKey: '0123456789abcdef' },
      ] }),
    })
    expect(res.ok).toBe(true)
    const body = await getJson(s.base)
    expectClean(body)
    expect(body.agents[0].activeFile).toBe('app.js')
    expect(body.agents[0].activeFileKey).not.toBe('0123456789abcdef')
    expect(body.agents[1].activeFileKey).toBeUndefined()
  })
})

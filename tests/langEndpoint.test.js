import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

// BUG-10, server side: /api/lang writes per user (the Claude hook reads it there), whatever
// OFFICE_STATUS_DIR says, and an unwritable home is an error status that names no path.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temps = []
const procs = []
const temp = (prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); temps.push(d); return d }

const freePort = () => new Promise((resolve, reject) => {
  const srv = createServer()
  srv.on('error', reject)
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)) })
})

async function boot(kind, home) {
  const port = await freePort()
  const statusDir = temp('avo-lang-status-')
  const env = { ...process.env, HOME: home, USERPROFILE: home, OFFICE_STATUS_DIR: statusDir, OFFICE_DISABLE_FILE_WATCHER: '1' }
  delete env.OFFICE_API_TOKEN
  delete env.OFFICE_API_ALLOWED_ORIGINS
  let args = ['server.mjs', `--port=${port}`, '--no-open']
  if (kind === 'vite') {
    const root = temp('avo-lang-root-')
    writeFileSync(join(root, 'index.html'), '<!doctype html><html><body></body></html>')
    const vite = pathToFileURL(join(ROOT, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href
    args = ['--input-type=module', '-e', `import { createServer } from ${JSON.stringify(vite)}
      const s = await createServer({ configFile: ${JSON.stringify(join(ROOT, 'vite.config.mjs'))}, root: ${JSON.stringify(root)},
        logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] }, server: { port: ${port}, strictPort: true, host: '127.0.0.1' } })
      await s.listen()`]
  }
  const proc = spawn(process.execPath, args, { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'pipe'] })
  procs.push(proc)
  let stderr = ''
  proc.stderr.on('data', (d) => { stderr += d })
  const base = `http://127.0.0.1:${port}`
  const post = (lang) => fetch(`${base}/api/lang`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: lang })
  for (const deadline = Date.now() + 20_000; ;) {
    try { await fetch(`${base}/api/lang`, { method: 'OPTIONS' }); break }
    catch (err) { if (Date.now() > deadline || proc.exitCode !== null) throw new Error(`${kind} did not start: ${stderr}`, { cause: err }) }
    await new Promise((r) => setTimeout(r, 150))
  }
  return { post, statusDir, proc }
}

beforeAll(() => {
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) throw new Error('dist/index.html not found — run `npm run build` first.')
})
afterAll(() => {
  for (const p of procs) p.kill()
  for (const d of temps) rmSync(d, { recursive: true, force: true })
})

describe.each(['server', 'vite'])('/api/lang storage (%s)', (kind) => {
  it('writes under the home directory when the status directory is redirected', async () => {
    const home = temp('avo-lang-home-')
    const { post, statusDir } = await boot(kind, home)
    const res = await post('zh-TW')
    expect(res.status).toBe(200)
    expect(readFileSync(join(home, '.claude', 'office-lang'), 'utf8')).toBe('zh-TW')
    expect(existsSync(join(statusDir, 'office-lang'))).toBe(false)
  }, 30_000)

  // A file where a directory is needed fails for every user, root and Windows included.
  it.each([
    ['home is not a directory', (dir) => { const f = join(dir, 'home'); writeFileSync(f, ''); return f }],
    ['~/.claude is a file', (dir) => { writeFileSync(join(dir, '.claude'), ''); return dir }],
    ['office-lang cannot be replaced', (dir) => { mkdirSync(join(dir, '.claude', 'office-lang'), { recursive: true }); return dir }],
  ])('answers 500 without a path and stays up when %s', async (_, makeHome) => {
    const home = makeHome(temp('avo-lang-bad-'))
    const { post, proc } = await boot(kind, home)
    for (let i = 0; i < 2; i++) {
      const res = await post('en')
      expect(res.status).toBe(500)
      const body = await res.text()
      expect(JSON.parse(body).ok).toBe(false)
      expect(body).not.toContain(tmpdir())
    }
    expect(proc.exitCode).toBe(null)
  }, 30_000)
})

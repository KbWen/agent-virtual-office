// Only content-hashed files may be cached for good: a file from public/ keeps its name when an
// upgrade changes it, so an "immutable" copy would survive the upgrade.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let home, server, base

beforeAll(async () => {
  if (!existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('dist/ not found: run `npm run build` first.')
  home = mkdtempSync(path.join(tmpdir(), 'avo-static-cache-'))
  mkdirSync(path.join(home, '.claude'))
  const port = await new Promise((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => { const { port: p } = probe.address(); probe.close(() => resolve(p)) })
  })
  base = `http://127.0.0.1:${port}`
  server = spawn(process.execPath, ['server.mjs', `--port=${port}`, '--no-open'], {
    cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, HOME: home, USERPROFILE: home, OFFICE_STATUS_DIR: path.join(home, '.claude'), OFFICE_ANTIGRAVITY_MODE: 'off' },
  })
  const deadline = Date.now() + 20_000
  while (!(await fetch(`${base}/api/health`).then((r) => r.ok, () => false))) {
    if (Date.now() > deadline) throw new Error('server did not start')
    await new Promise((r) => setTimeout(r, 100))
  }
}, 60_000)

afterAll(async () => {
  if (server && server.exitCode === null) { const gone = new Promise((r) => server.once('exit', r)); server.kill(); await gone }
  if (home) rmSync(home, { recursive: true, force: true })
}, 60_000)

const cacheControl = async (url) => {
  const res = await fetch(base + url)
  expect(res.status, url).toBe(200)
  return res.headers.get('cache-control')
}

describe('static cache headers', () => {
  it('caches the hashed bundle for good', async () => {
    const hashed = readdirSync(path.join(ROOT, 'dist', 'assets')).filter((f) => /\.(js|css)$/.test(f))
    expect(hashed.length).toBeGreaterThanOrEqual(2)
    for (const file of hashed) expect(await cacheControl(`/assets/${file}`), file).toBe('public, max-age=31536000, immutable')
  })

  it.each([
    '/', '/bridge.html', '/bridge-ui.js', '/hooks/office-status-hook.js', '/hooks/generic-llm-bridge.js',
    '/assets/characters/pixel-v1/arch.png', '/assets/characters/pixel-v1/arch-walk-side-0.png', '/assets/characters/pixel-v1/arch-pointing-board.png',
  ])('asks again for %s, whose name does not change', async (url) => {
    expect(await cacheControl(url)).toBe('no-cache')
  })

  it('answers an unchanged sprite with 304 and no body', async () => {
    const url = `${base}/assets/characters/pixel-v1/arch-walk-side-0.png?v=12345678`
    const first = await fetch(url)
    const again = await fetch(url, { headers: { 'If-None-Match': first.headers.get('etag') } })
    expect(again.status).toBe(304)
    expect((await again.arrayBuffer()).byteLength).toBe(0)
  })
})

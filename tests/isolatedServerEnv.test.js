import { afterAll, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { createServer } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createIsolatedServerEnv, resolvePort } from '../scripts/isolatedServerEnv.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-operator-home-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

describe('createIsolatedServerEnv', () => {
  it('replaces the home folder and office settings, keeps the rest, and cleans up', () => {
    const iso = createIsolatedServerEnv({
      PATH: '/bin', Home: tmp, UserProfile: tmp,
      OFFICE_STATUS_DIR: tmp, OFFICE_PROJECT_ROOT: tmp, OFFICE_API_TOKEN: 'x', OFFICE_ANTIGRAVITY_ROOT: tmp,
    })
    expect(iso.env).toEqual({
      PATH: '/bin', HOME: iso.home, USERPROFILE: iso.home,
      OFFICE_STATUS_DIR: path.join(iso.home, '.claude'),
      OFFICE_ANTIGRAVITY_MODE: 'off', OFFICE_DISABLE_FILE_WATCHER: '1',
    })
    expect(fs.existsSync(iso.statusDir)).toBe(true)
    iso.cleanup()
    expect(fs.existsSync(iso.home)).toBe(false)
  })

  it('a server started with it does not serve the operator\'s status', async () => {
    fs.mkdirSync(path.join(tmp, '.claude'), { recursive: true })
    fs.writeFileSync(path.join(tmp, '.claude', 'office-status.json'), JSON.stringify({
      type: 'office-status', _seq: Date.now(),
      agents: [{ role: 'dev', status: 'blocked', task: 'OPERATOR-MARKER' }],
    }))
    const iso = createIsolatedServerEnv({ ...process.env, HOME: tmp, USERPROFILE: tmp })
    const port = await resolvePort()
    const child = spawn(process.execPath, ['server.mjs', `--port=${port}`, '--no-open'],
      { cwd: ROOT, env: iso.env, stdio: 'ignore' })
    try {
      let body = null
      for (const until = Date.now() + 40_000; body === null && Date.now() < until;) {
        try { body = await (await fetch(`http://127.0.0.1:${port}/api/status`)).text() }
        catch { await new Promise(r => setTimeout(r, 100)) } // not listening yet
      }
      expect(body).not.toBeNull()
      expect(body).not.toContain('OPERATOR-MARKER')
    } finally {
      const exited = new Promise(r => child.once('exit', r))
      child.kill('SIGKILL')
      await exited
      iso.cleanup()
    }
  }, 60_000)
})

describe('resolvePort', () => {
  it('picks a free port, and refuses a requested one that is taken or invalid', async () => {
    const holder = createServer()
    await new Promise(r => holder.listen(0, '127.0.0.1', r))
    const taken = holder.address().port
    try {
      expect(await resolvePort(undefined)).not.toBe(taken)
      await expect(resolvePort(String(taken), 'SMOKE_PORT')).rejects.toThrow(/SMOKE_PORT .* not available/)
      await expect(resolvePort('abc', 'SMOKE_PORT')).rejects.toThrow(/integer port/)
    } finally {
      await new Promise(r => holder.close(r))
    }
    expect(await resolvePort(String(taken))).toBe(taken)
  })
})

describe('scripts that start an office server', () => {
  const dir = path.join(ROOT, 'scripts')
  const starters = fs.readdirSync(dir).filter(f => f.endsWith('.mjs')).filter((f) => {
    const src = fs.readFileSync(path.join(dir, f), 'utf8')
    // pack-smoke isolates the installed package's own HOME itself.
    return f !== 'pack-smoke.mjs' && /spawn\(/.test(src) && /'server\.mjs'|vite\.js/.test(src)
  })

  it('are found', () => expect(starters.length).toBeGreaterThanOrEqual(8))

  it.each(starters)('%s uses the isolated env', (file) => {
    const src = fs.readFileSync(path.join(dir, file), 'utf8')
    expect(src).toContain('createIsolatedServerEnv()')
    expect(src).toContain('env: isolated.env')
    expect(src).not.toContain('...process.env')
  })
})

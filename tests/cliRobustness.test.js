/**
 * cliRobustness.test.js — BUG-17 / SEC-9: setup without hard links, stopping the dev server,
 * uninstall with a linked hook path, and the dependency fallback. Every run uses an isolated
 * HOME and project directory; npm is stubbed, so nothing is installed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

vi.setConfig({ testTimeout: 60_000 })

const cliPath = path.resolve('bin/cli.js')
let root, home, project, launcher, serverPids

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-cli-robust-'))
  home = path.join(root, 'home')
  project = path.join(root, 'project')
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  fs.mkdirSync(project)
  launcher = null
  serverPids = []
})
afterEach(() => {
  for (const pid of [launcher?.pid, ...serverPids]) {
    if (!pid || !alive(pid)) continue
    try { process.kill(pid, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error } // ended by itself
  }
  fs.rmSync(root, { recursive: true, force: true })
})

const env = extra => ({ ...process.env, HOME: home, USERPROFILE: home, OFFICE_STATUS_DIR: path.join(home, '.claude'), ...extra })
const run = (args, nodeArgs = []) => spawnSync(process.execPath, [...nodeArgs, cliPath, ...args], {
  cwd: project, env: env(), encoding: 'utf8', timeout: 30_000,
})
const preload = (name, source) => {
  const file = path.join(root, name)
  fs.writeFileSync(file, source)
  return file
}
const read = file => fs.readFileSync(file, 'utf8')
const listing = dir => fs.readdirSync(dir, { recursive: true }).map(String).sort()

// `intruder` stands for a file another program creates at the destination just before the commit.
const noHardLinks = (code, intruder = null) => ['-r', preload('no-link.cjs', `const fs = require('node:fs')
fs.linkSync = (from, to) => {
  const intruder = ${JSON.stringify(intruder)}
  if (intruder && String(to).endsWith(intruder)) fs.writeFileSync(to, 'user file')
  throw Object.assign(new Error('link unavailable'), { code: ${JSON.stringify(code)} })
}
`)]

describe('setup on a filesystem without hard links', () => {
  it.each(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EISDIR'])('installs the Codex hooks when link reports %s', code => {
    const result = run(['setup', '--platform', 'codex'], noHardLinks(code))
    expect(result.status, result.stderr).toBe(0)
    const hooks = path.join(project, '.codex', 'hooks')
    for (const name of ['office-status-codex-hook.js', 'office-status-codex.js']) {
      expect(read(path.join(hooks, name))).toBe(read(path.resolve('public/hooks', name)))
    }
    expect(listing(hooks)).toEqual(['.avo-codex-owned.json', 'office-status-codex-hook.js', 'office-status-codex.js'])
  })

  it('keeps a file that appears at a Codex destination and reports the failure', () => {
    const result = run(['setup', '--platform', 'codex'], noHardLinks('ENOTSUP', 'office-status-codex.js'))
    expect(result.status).toBe(1)
    const hooks = path.join(project, '.codex', 'hooks')
    expect(read(path.join(hooks, 'office-status-codex.js'))).toBe('user file')
    expect(listing(hooks)).toEqual(['office-status-codex.js'])
    expect(fs.existsSync(path.join(project, '.codex', 'hooks.json'))).toBe(false)
  })

  const geminiSettings = () => path.join(project, '.gemini', 'settings.json')
  const writeGeminiSettings = () => {
    fs.mkdirSync(path.dirname(geminiSettings()), { recursive: true })
    fs.writeFileSync(geminiSettings(), '{"theme":"dark"}', { mode: 0o600 })
  }

  it('backs up existing Gemini settings, keeping their permissions', () => {
    writeGeminiSettings()
    const result = run(['setup', '--platform', 'gemini'], noHardLinks('EPERM'))
    expect(result.status, result.stderr).toBe(0)
    const backup = geminiSettings() + '.avo-gemini-backup'
    expect(read(backup)).toBe('{"theme":"dark"}')
    if (process.platform !== 'win32') expect(fs.statSync(backup).mode & 0o777).toBe(0o600)
    expect(listing(path.join(project, '.gemini'))).toEqual(['hooks', path.join('hooks', 'office-status-gemini.js'), 'settings.json', 'settings.json.avo-gemini-backup'])
  })

  it('keeps a file that appears at the Gemini backup path and changes no settings', () => {
    writeGeminiSettings()
    const result = run(['setup', '--platform', 'gemini'], noHardLinks('EPERM', '.avo-gemini-backup'))
    expect(result.status).toBe(1)
    expect(read(geminiSettings() + '.avo-gemini-backup')).toBe('user file')
    expect(read(geminiSettings())).toBe('{"theme":"dark"}')
  })

  it('replaces an empty Gemini backup left by an interrupted setup', () => {
    writeGeminiSettings()
    fs.writeFileSync(geminiSettings() + '.avo-gemini-backup', '')
    expect(run(['setup', '--platform', 'gemini']).status).toBe(0)
    expect(read(geminiSettings() + '.avo-gemini-backup')).toBe('{"theme":"dark"}')
  })
})

// Without hard links, a power cut between claim and rename leaves an empty file at the destination.
describe('Codex setup after an interrupted install', () => {
  const HOOK = 'office-status-codex-hook.js'
  const HELPER = 'office-status-codex.js'
  const OWNED = '.avo-codex-owned.json'
  const hooksDir = () => path.join(project, '.codex', 'hooks')
  const setup = (nodeArgs) => run(['setup', '--platform', 'codex'], nodeArgs)
  const snapshot = () => Object.fromEntries(listing(hooksDir()).map(name => [name, read(path.join(hooksDir(), name))]))
  // Files are committed in the order hook, helper, manifest: everything before `empty` is complete.
  function interruptedAt(empty) {
    expect(setup().status).toBe(0)
    const clean = snapshot()
    fs.rmSync(path.join(project, '.codex'), { recursive: true })
    fs.mkdirSync(hooksDir(), { recursive: true })
    const order = [HOOK, HELPER, OWNED]
    for (const name of order.slice(0, order.indexOf(empty))) fs.writeFileSync(path.join(hooksDir(), name), clean[name])
    fs.writeFileSync(path.join(hooksDir(), empty), '')
    return clean
  }

  it.each([HOOK, HELPER, OWNED])('replaces an empty %s and matches a clean install', empty => {
    const clean = interruptedAt(empty)
    const result = setup()
    expect(result.status, result.stderr).toBe(0)
    expect(snapshot()).toEqual(clean)
  })

  it.each([HOOK, HELPER, OWNED])('leaves nothing new behind when the retry with an empty %s fails', empty => {
    interruptedAt(empty)
    const before = snapshot()
    const result = setup(['-r', preload('no-settings.cjs', `const fs = require('node:fs')
const real = fs.renameSync
fs.renameSync = (from, to) => {
  if (String(to).endsWith('hooks.json')) throw new Error('denied')
  return real(from, to)
}
`)])
    expect(result.status).toBe(1)
    for (const [name, contents] of Object.entries(snapshot())) expect(contents, name).toBe(before[name])
    expect(fs.existsSync(path.join(project, '.codex', 'hooks.json'))).toBe(false)
  })

  it.skipIf(process.platform === 'win32')('still refuses a link to an empty file', () => {
    const target = path.join(root, 'empty.js')
    fs.writeFileSync(target, '')
    fs.mkdirSync(hooksDir(), { recursive: true })
    fs.symlinkSync(target, path.join(hooksDir(), HOOK))
    expect(setup().status).toBe(1)
    expect(fs.lstatSync(path.join(hooksDir(), HOOK)).isSymbolicLink()).toBe(true)
    expect(read(target)).toBe('')
  })

  it.each([HOOK, HELPER])('uninstall removes an empty %s', empty => {
    interruptedAt(empty)
    const result = run(['uninstall', '--platform', 'codex'])
    expect(result.status, result.stderr).toBe(0)
    expect(fs.existsSync(path.join(hooksDir(), empty))).toBe(false)
  })
})

describe('uninstall with a linked Claude hook path', () => {
  const hookPath = () => path.join(home, '.claude', 'office-status-hook.js')

  // setup never creates a link, so a link there is the user's (a dotfile manager, for instance).
  it.skipIf(process.platform === 'win32').each([['a hook script', true], ['nothing', false]])(
    'keeps and lists a link that points to %s', (_name, targetExists) => {
      expect(run(['setup']).status).toBe(0)
      const target = path.join(root, 'dotfiles-hook.js')
      if (targetExists) fs.copyFileSync(hookPath(), target)
      fs.unlinkSync(hookPath())
      fs.symlinkSync(target, hookPath())
      const result = run(['uninstall'])
      expect(result.status, result.stderr).toBe(0)
      expect(result.stdout).toContain(`${hookPath()} (symbolic link`)
      expect(fs.lstatSync(hookPath()).isSymbolicLink()).toBe(true)
      expect(fs.existsSync(target)).toBe(targetExists)
    })
})

const alive = pid => {
  try { process.kill(pid, 0) } catch { return false }
  try { return !/\)\s+Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')) } catch {
    return !fs.existsSync('/proc/self/stat') // no /proc here; with one, it was reaped just now
  }
}
const freePort = () => new Promise(resolve => {
  const server = net.createServer()
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close(() => resolve(port))
  })
})
const portIsFree = port => new Promise(resolve => {
  const server = net.createServer()
  server.once('error', () => resolve(false))
  server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
})

// The real launcher and the real Vite child; /proc is how the child is found.
describe.skipIf(process.platform !== 'linux')('stopping the dev launcher', () => {
  async function start(nodeArgs = [], extraEnv = {}) {
    const port = await freePort()
    launcher = spawn(process.execPath, [...nodeArgs, cliPath, '--no-open', '--no-host', `--port=${port}`], {
      cwd: project, env: env(extraEnv), stdio: 'ignore',
    })
    const exit = new Promise(resolve => launcher.once('exit', (code, signal) => resolve({ code, signal })))
    await vi.waitFor(async () => {
      const response = await fetch(`http://localhost:${port}/api/health`)
      await response.body?.cancel()
      expect(response.ok).toBe(true)
    }, { timeout: 30_000, interval: 200 })
    serverPids = read(`/proc/${launcher.pid}/task/${launcher.pid}/children`).trim().split(/\s+/).map(Number)
    expect(serverPids).toHaveLength(1)
    return { port, exit }
  }

  async function expectStopped(port, exit) {
    expect(await exit).toEqual({ code: 0, signal: null })
    expect(serverPids.filter(alive)).toEqual([])
    expect(await portIsFree(port)).toBe(true)
  }

  it.each(['SIGINT', 'SIGTERM'])('on %s exits only once the server is gone', async signal => {
    const { port, exit } = await start()
    launcher.kill(signal)
    await expectStopped(port, exit)
  })

  it('force-stops a server that ignores the signal', async () => {
    const stubborn = preload('stubborn.cjs', `if (/vite/.test(process.argv[1] || '')) {
  process.on('SIGTERM', () => {})
  process.removeAllListeners = () => process
  process.exit = () => {}
  setInterval(() => {}, 1000)
}
`)
    const { exit } = await start([], { NODE_OPTIONS: `--require ${stubborn}` })
    launcher.kill('SIGTERM')
    expect(await exit).toEqual({ code: 1, signal: null })
    await vi.waitFor(() => expect(serverPids.filter(alive)).toEqual([]), { timeout: 5_000 })
  })

  // Only the branch is exercised: platform is faked and taskkill is a stand-in. Not run on Windows.
  it('on Windows stops the whole server tree with taskkill', async () => {
    const log = path.join(root, 'taskkill.log')
    const fake = preload('fake-windows.cjs', `const cp = require('node:child_process')
const fs = require('node:fs')
Object.defineProperty(process, 'platform', { value: 'win32' })
const real = cp.execSync
cp.execSync = (command, options) => {
  const match = /^taskkill \\/T \\/F \\/PID (\\d+)$/.exec(command)
  if (!match) return real(command, options)
  fs.appendFileSync(${JSON.stringify(log)}, command)
  process.kill(Number(match[1]), 'SIGKILL')
}
`)
    const { port, exit } = await start(['-r', fake])
    launcher.kill('SIGINT')
    await expectStopped(port, exit)
    expect(read(log)).toBe(`taskkill /T /F /PID ${serverPids[0]}`)
  })
})

describe.skipIf(process.platform === 'win32')('installing missing dependencies', () => {
  function launchWithoutDependencies(lockfile) {
    const pkg = path.join(root, 'package')
    const bin = path.join(root, 'stub-bin')
    const log = path.join(root, 'npm.log')
    fs.mkdirSync(path.join(pkg, 'bin'), { recursive: true })
    fs.mkdirSync(bin)
    fs.copyFileSync(cliPath, path.join(pkg, 'bin', 'cli.js'))
    if (lockfile) fs.writeFileSync(path.join(pkg, lockfile), '{}')
    fs.writeFileSync(path.join(bin, 'npm'), `#!/bin/sh\necho "$@" >> '${log}'\nexit 1\n`, { mode: 0o755 })
    const result = spawnSync(process.execPath, [path.join(pkg, 'bin', 'cli.js'), '--no-open'], {
      cwd: project, env: env({ PATH: `${bin}${path.delimiter}${process.env.PATH}` }), encoding: 'utf8', timeout: 30_000,
    })
    expect(result.status).toBe(1)
    return { npm: read(log).trim(), stderr: result.stderr }
  }

  it.each(['package-lock.json', 'npm-shrinkwrap.json'])('uses npm ci when %s is present', lockfile => {
    const { npm, stderr } = launchWithoutDependencies(lockfile)
    expect(npm).toBe('ci --prefer-offline --no-audit --no-fund')
    expect(stderr).toContain('&& npm ci')
  })

  it('uses npm install without a lockfile', () => {
    const { npm, stderr } = launchWithoutDependencies(null)
    expect(npm).toBe('install --prefer-offline --no-audit --no-fund')
    expect(stderr).toContain('&& npm install')
  })
})

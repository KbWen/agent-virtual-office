/**
 * cliArgs.test.js — AVO-242: --help / --version never install, remove or start anything, and an
 * unknown subcommand is an error. Real child processes with an isolated HOME and project; a
 * preload replaces spawn/execSync so no server (or install) can ever start from here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

vi.setConfig({ testTimeout: 60_000 })

const cliPath = path.resolve('bin/cli.js')
const version = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')).version
const SPAWNED = 'AVO_TEST_SPAWN_BLOCKED'
let root, home, project, preload

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-cli-args-'))
  home = path.join(root, 'home')
  project = path.join(root, 'project')
  fs.mkdirSync(home)
  fs.mkdirSync(project)
  preload = path.join(root, 'block-spawn.cjs')
  fs.writeFileSync(preload, `const cp = require('node:child_process')
cp.spawn = cp.execSync = (file, args) => { process.stdout.write('${SPAWNED} ' + JSON.stringify(args ?? [])); process.exit(99) }
`)
})
afterEach(() => { try { fs.rmSync(root, { recursive: true, force: true }) } catch {} })

const run = (...args) => spawnSync(process.execPath, ['-r', preload, cliPath, ...args], {
  cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8', timeout: 30_000,
})
const snapshot = dir => fs.readdirSync(dir, { recursive: true }).map(String).sort()

describe('--help / -h', () => {
  it.each([
    [['--help']], [['-h']], [['setup', '--help']], [['setup', '-h']], [['serve', '--help']],
    [['setup', '--platform', 'codex', '--help']], [['uninstall', '--platform=gemini', '-h']], [['setpu', '--help']],
  ])('%j prints help, exits 0 and changes nothing', args => {
    const result = run(...args)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(result.stdout).not.toContain(SPAWNED)
    expect(snapshot(home)).toEqual([])
    expect(snapshot(project)).toEqual([])
  })

  it('uninstall --help leaves an installation in place', () => {
    expect(run('setup').status).toBe(0)
    const before = snapshot(home)
    const settings = fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8')
    const result = run('uninstall', '--help')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(snapshot(home)).toEqual(before)
    expect(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8')).toBe(settings)
  })
})

describe('--version / -v', () => {
  it.each(['--version', '-v'])('%s prints the package version and exits 0', flag => {
    const result = run(flag)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout.trim()).toBe(version)
    expect(snapshot(home)).toEqual([])
  })
})

describe('unknown subcommand', () => {
  it.each([[['setpu']], [['--no-open', 'start']]])('%j is an error, not a server start', args => {
    const result = run(...args)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`Unknown command "${args.at(-1)}"`)
    expect(result.stderr).toContain('Usage:')
    expect(result.stdout).not.toContain(SPAWNED)
  })

  it.each([
    [[]], [['--no-host', '--no-open', '--port=5199', '--lang=zh-TW']], [['--lang', 'zh-TW']], [['--port', '5199']],
  ])('%j still reaches the launcher', args => {
    const result = run(...args)
    expect(result.stderr).not.toContain('Unknown command')
    expect(result.stdout).toContain(SPAWNED)
  })
})

describe('subcommand position', () => {
  it.each([
    [['--no-open', 'setup']], [['--lang', 'zh-TW', 'setup']], [['--port', '5242', 'uninstall']], [['--no-host', 'serve']],
  ])('%j is rejected and changes nothing', args => {
    const result = run(...args)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('must come first')
    expect(result.stderr).toContain('Usage:')
    expect(result.stdout).not.toContain(SPAWNED)
    expect(snapshot(home)).toEqual([])
  })
})

describe('space-separated and value-less flags', () => {
  it('--port 5242 starts on that port', () => {
    const result = run('--port', '5242', '--no-open')
    expect(result.stdout).toContain('"--port","5242"')
  })

  it('--lang with an unsupported space-separated value is rejected', () => {
    const result = run('--lang', 'fr')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Invalid --lang: fr')
  })

  it('serve forwards a space-separated port in the form the server reads', () => {
    const copy = path.join(root, 'package')
    fs.mkdirSync(path.join(copy, 'bin'), { recursive: true })
    fs.mkdirSync(path.join(copy, 'dist'))
    fs.copyFileSync(cliPath, path.join(copy, 'bin', 'cli.js'))
    fs.writeFileSync(path.join(copy, 'dist', 'index.html'), '')
    fs.writeFileSync(path.join(copy, 'server.mjs'), 'console.log(JSON.stringify(process.argv.slice(2)))')
    const result = spawnSync(process.execPath, [path.join(copy, 'bin', 'cli.js'), 'serve', '--port', '5242'], {
      cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8', timeout: 30_000,
    })
    expect(result.stdout).toContain('["--port=5242"]')
  })

  it.each([
    [['--port'], '--port=5174'], [['--port', '--no-open'], '--port=5174'], [['--lang'], '--lang=zh-TW'],
    [['--platform'], '--platform=codex'], [['--platform', 'codex'], '--platform=codex'],
  ])('%j is an error that shows %s', (args, form) => {
    const result = run(...args)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(form)
    expect(result.stdout).not.toContain(SPAWNED)
  })
})

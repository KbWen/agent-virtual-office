/**
 * cliUninstall.test.js — AVO-228: registrations are removed before the hook script, a failure is
 * loud and keeps the script, a byte-order mark is accepted, and the files the tool creates are
 * removed. Every run uses an isolated HOME and project directory.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

vi.setConfig({ testTimeout: 60_000 })

const cliPath = path.resolve('bin/cli.js')
const BOM = '\uFEFF'
let root, home, project, claude, settingsPath, hookPath

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-cli-uninstall-'))
  home = path.join(root, 'home')
  project = path.join(root, 'project')
  claude = path.join(home, '.claude')
  settingsPath = path.join(claude, 'settings.json')
  hookPath = path.join(claude, 'office-status-hook.js')
  fs.mkdirSync(claude, { recursive: true })
  fs.mkdirSync(project)
})
afterEach(() => { try { fs.rmSync(root, { recursive: true, force: true }) } catch {} })

const run = (args, nodeArgs = []) => spawnSync(process.execPath, [...nodeArgs, cliPath, ...args], {
  cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8', timeout: 30_000,
})
const install = () => expect(run(['setup']).status).toBe(0)
const put = (relative, contents = 'x') => {
  const file = path.join(claude, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, contents)
  return file
}
const hex = n => 'a'.repeat(n)
const LEGACY_SH = '#!/bin/bash\n# Agent Virtual Office — Claude Code Hook\n#\necho\n'
const register = (command, event = 'Stop') => {
  const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
  settings.hooks[event] = [...(settings.hooks[event] ?? []), { hooks: [{ type: 'command', command }] }]
  fs.writeFileSync(settingsPath, JSON.stringify(settings))
}
const denyUnlink = name => {
  const preload = path.join(root, 'deny-unlink.cjs')
  fs.writeFileSync(preload, `const fs = require('node:fs')
const real = fs.unlinkSync
fs.unlinkSync = file => {
  if (require('node:path').basename(String(file)) === ${JSON.stringify(name)}) throw Object.assign(new Error('denied'), { code: 'EPERM' })
  return real(file)
}
`)
  return ['-r', preload]
}

describe('uninstall fails loudly and keeps the hook when registrations stay', () => {
  it.each([
    ['invalid JSON', '{ "hooks": { // comment\n'],
    ['a non-object root', '[]'],
  ])('settings with %s', (_name, contents) => {
    install()
    fs.writeFileSync(settingsPath, contents)
    const capture = put('office-hook-capture.jsonl')
    const result = run(['uninstall'])
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(settingsPath)
    expect(result.stderr).toContain(hookPath)
    expect(result.stdout).not.toContain('hooks removed')
    expect(fs.existsSync(hookPath)).toBe(true)
    expect(fs.existsSync(capture)).toBe(true)
    expect(fs.readFileSync(settingsPath, 'utf8')).toBe(contents)
  })

  it('settings that cannot be written', () => {
    install()
    const before = fs.readFileSync(settingsPath, 'utf8')
    const preload = path.join(root, 'deny-settings-write.cjs')
    fs.writeFileSync(preload, `const fs = require('node:fs')
for (const name of ['writeFileSync', 'renameSync']) {
  const real = fs[name]
  fs[name] = (...args) => {
    if (String(args[name === 'renameSync' ? 1 : 0]).includes('settings.json')) throw Object.assign(new Error('denied'), { code: 'EACCES' })
    return real(...args)
  }
}
`)
    const result = run(['uninstall'], ['-r', preload])
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(settingsPath)
    expect(result.stdout).not.toContain('hooks removed')
    expect(fs.existsSync(hookPath)).toBe(true)
    expect(fs.readFileSync(settingsPath, 'utf8')).toBe(before)
  })

  it.each(['absolute', 'tilde'])('an edited registration still points at the script (%s path)', form => {
    install()
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
    const target = form === 'tilde' ? '~/.claude/office-status-hook.js' : hookPath.replace(/\\/g, '/')
    const edited = `node "${target}" --extra`
    settings.hooks.Stop = [{ hooks: [{ type: 'command', command: edited }] }]
    fs.writeFileSync(settingsPath, JSON.stringify(settings))
    const result = run(['uninstall'])
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(hookPath)
    expect(result.stderr).toContain(settingsPath)
    expect(fs.existsSync(hookPath)).toBe(true)
    const after = JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
    expect(after.hooks).toEqual({ Stop: [{ hooks: [{ type: 'command', command: edited }] }] })
  })
})

describe('byte-order mark', () => {
  it('setup and uninstall accept a settings file that starts with one', () => {
    fs.writeFileSync(settingsPath, BOM + JSON.stringify({ model: 'keep' }))
    const setup = run(['setup'])
    expect(setup.status, setup.stderr).toBe(0)
    fs.writeFileSync(settingsPath, BOM + fs.readFileSync(settingsPath, 'utf8'))
    const uninstall = run(['uninstall'])
    expect(uninstall.status, uninstall.stderr).toBe(0)
    expect(JSON.parse(fs.readFileSync(settingsPath, 'utf8'))).toEqual({ model: 'keep' })
    expect(fs.existsSync(hookPath)).toBe(false)
  })

  it('setup accepts a project settings file that starts with one', () => {
    fs.mkdirSync(path.join(project, '.claude'))
    fs.writeFileSync(path.join(project, '.claude', 'settings.json'), BOM + '{}')
    const setup = run(['setup'])
    expect(setup.status, setup.stderr).toBe(0)
  })

  it.each([
    ['codex', ['.codex', 'hooks.json']],
    ['gemini', ['.gemini', 'settings.json']],
  ])('%s project settings are accepted too', (platform, parts) => {
    const file = path.join(project, ...parts)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, BOM + '{}')
    for (const command of ['setup', 'uninstall']) {
      const result = run([command, '--platform', platform])
      expect(result.status, result.stderr).toBe(0)
      fs.writeFileSync(file, BOM + fs.readFileSync(file, 'utf8').replace(BOM, ''))
    }
  })
})

describe('what a successful uninstall removes and keeps', () => {
  it('removes the files the tool created and leaves every other file', () => {
    install()
    const removed = [
      'office-hook-capture', 'office-hook-capture.jsonl', 'office-hook-capture.jsonl.1',
      `office-status-hook.js.tmp.12.abc123`,
      `.office-status-codex-hook-${hex(24)}.state`, `.office-status-codex-hook-${hex(24)}.lock`,
      `.office-status-codex-hook-${hex(24)}.state.tmp.12.${hex(12)}`,
      `.office-status-codex-hook-${hex(24)}.lock.stale.12.${hex(12)}`,
      `office-status-gemini-${hex(24)}.json.lock`,
      `office-status-antigravity-${hex(24)}.json.antigravity-lock`,
      `office-status-gemini-${hex(24)}.json.lock.reclaim-${hex(16)}-0`,
      `office-status-antigravity-${hex(24)}.json.antigravity-lock.reclaim-${hex(16)}-1`,
      `office-session-launch/${hex(64)}.json`, `office-session-launch/${hex(64)}.json.12.${hex(8)}.tmp`,
    ].map(name => put(name))
    removed.push(put('office-status-hook.sh', LEGACY_SH))
    put('office-status-repo-main-1a2b.json.lock/owner')
    removed.push(path.join(claude, 'office-status-repo-main-1a2b.json.lock'), path.join(claude, 'office-session-launch'))
    const foreign = [
      'office-hook-capture-notes.txt', 'office-hook-capture.jsonl.bak', 'office-status-hook.sh.orig',
      '.office-status-codex-hook-mine.state', 'notes.json', 'CLAUDE.md',
    ].map(name => put(name, 'mine'))
    const backup = put(`office-status-hook.js.avo-claude-backup`)

    const result = run(['uninstall'])
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('hooks removed')
    expect(removed.filter(file => fs.existsSync(file))).toEqual([])
    expect(fs.existsSync(hookPath)).toBe(false)
    expect(foreign.filter(file => !fs.existsSync(file))).toEqual([])
    expect(fs.existsSync(backup)).toBe(true)
    expect(result.stdout).toMatch(/Kept on purpose/)
    expect(result.stdout).toContain(backup)
  })

  it('keeps a launch-record folder that holds a file the tool did not create', () => {
    const mine = put('office-session-launch/mine.txt')
    const record = put(`office-session-launch/${hex(64)}.json`)
    const result = run(['uninstall'])
    expect(result.status, result.stderr).toBe(0)
    expect(fs.existsSync(record)).toBe(false)
    expect(fs.existsSync(mine)).toBe(true)
    expect(result.stdout).toContain(path.join(claude, 'office-session-launch'))
  })

  it('reports an unrecognized hook script it leaves in place', () => {
    put('office-status-hook.js', 'console.log("mine")')
    const result = run(['uninstall'])
    expect(result.status, result.stderr).toBe(0)
    expect(fs.existsSync(hookPath)).toBe(true)
    expect(result.stdout).toContain(hookPath)
  })
})

describe('a script is kept while any registration still names it', () => {
  it.each([
    'node "$HOME"/.claude/office-status-hook.js',
    'node "${HOME}"/.claude/office-status-hook.js',
    'node ~/.claude//office-status-hook.js',
    'cd ~/.claude && node office-status-hook.js',
  ])('%s', command => {
    install()
    register(command, 'Notification')
    const result = run(['uninstall'])
    expect(result.status).toBe(1)
    expect(fs.existsSync(hookPath)).toBe(true)
    expect(result.stdout).not.toContain('hooks removed')
    expect(result.stderr).toContain('hooks.Notification[0].hooks[0].command')
    expect(result.stderr).toContain(settingsPath)
  })

  it('a legacy shell registration keeps the script without claiming it was edited', () => {
    install()
    const script = put('office-status-hook.sh', LEGACY_SH)
    register(`bash ${script.replace(/\\/g, '/')}`)
    const result = run(['uninstall'])
    expect(result.status).toBe(1)
    expect(fs.existsSync(script)).toBe(true)
    expect(result.stderr).toContain(script)
    expect(result.stderr).toContain('hooks.Stop[0].hooks[0].command')
    expect(result.stderr).not.toContain('edited')
    expect(fs.existsSync(hookPath)).toBe(false)
  })

  it.each([
    ['codex', ['.codex', 'hooks.json'], ['office-status-codex-hook.js', 'office-status-codex.js']],
    ['gemini', ['.gemini', 'settings.json'], ['office-status-gemini.js']],
  ])('%s: an edited owned entry is preserved, listed, and fails the uninstall', (platform, parts, scripts) => {
    expect(run(['setup', '--platform', platform]).status).toBe(0)
    const file = path.join(project, ...parts)
    const settings = JSON.parse(fs.readFileSync(file, 'utf8'))
    const event = Object.keys(settings.hooks)[0]
    settings.hooks[event][0].hooks[0].timeout = 9999
    const edited = settings.hooks[event]
    fs.writeFileSync(file, JSON.stringify(settings))
    const result = run(['uninstall', '--platform', platform])
    expect(result.status).toBe(1)
    expect(result.stdout).not.toContain('uninstall complete')
    expect(result.stderr).toContain(`hooks.${event}[0].hooks[0].command`)
    expect(result.stderr).toContain(file)
    for (const name of scripts) expect(fs.existsSync(path.join(path.dirname(file), 'hooks', name)), name).toBe(true)
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).hooks).toEqual({ [event]: edited })
  })

  it.each([
    ['codex', 'office-status-codex.js'],
    ['gemini', 'office-status-gemini.js'],
  ])('%s: a script that cannot be removed fails the uninstall', (platform, script) => {
    expect(run(['setup', '--platform', platform]).status).toBe(0)
    const result = run(['uninstall', '--platform', platform], denyUnlink(script))
    expect(result.status).toBe(1)
    expect(result.stdout).not.toContain('uninstall complete')
    expect(result.stderr).toContain(script)
  })
})

describe('the legacy shell hook is removed only when it is recognisably this tool\'s', () => {
  it('keeps and lists a user file of that name', () => {
    const mine = put('office-status-hook.sh', '#!/bin/bash\necho mine\n')
    const result = run(['uninstall'])
    expect(result.status, result.stderr).toBe(0)
    expect(fs.existsSync(mine)).toBe(true)
    expect(result.stdout).toContain(mine)
  })

  it('removes the shipped script, with CRLF line endings too', () => {
    const shipped = fs.readFileSync(path.resolve('public/hooks/office-status-hook.sh'), 'utf8')
    const script = put('office-status-hook.sh', shipped.replace(/\r?\n/g, '\r\n'))
    const result = run(['uninstall'])
    expect(result.status, result.stderr).toBe(0)
    expect(fs.existsSync(script)).toBe(false)
  })
})

describe('failed removals', () => {
  it.each(['office-status-hook.js', 'office-lang', `${hex(64)}.json`])('%s is reported and exits 1', name => {
    install()
    const file = name === 'office-status-hook.js' ? hookPath : put(name.endsWith('.json') ? `office-session-launch/${name}` : name)
    const result = run(['uninstall'], denyUnlink(name))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`Could not remove:\n    ${file}`)
    expect(result.stdout).not.toContain('hooks removed')
  })

  it('a directory that only matches a file-name pattern is kept, not a failure', () => {
    const directory = path.dirname(put('office-status.json/mine.txt'))
    const launch = path.dirname(put(`office-session-launch/${hex(64)}.json/mine.txt`))
    const result = run(['uninstall'])
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(directory)
    expect(result.stderr).not.toContain('Could not remove')
    expect(fs.existsSync(path.join(launch, 'mine.txt'))).toBe(true)
  })
})

describe('kept list notes', () => {
  const cleanRun = env => spawnSync(process.execPath, [cliPath, 'uninstall'], {
    cwd: project, env: { ...process.env, HOME: home, USERPROFILE: home, OFFICE_STATUS_DIR: '', ...env }, encoding: 'utf8', timeout: 30_000,
  })

  it('says a custom OFFICE_STATUS_DIR is not cleaned, only when it is set', () => {
    const custom = path.join(root, 'status')
    expect(cleanRun({ OFFICE_STATUS_DIR: custom }).stdout).toContain(`${custom} (OFFICE_STATUS_DIR`)
    expect(cleanRun({}).stdout).not.toContain('OFFICE_STATUS_DIR')
  })

  it.skipIf(process.platform === 'win32')('says a symlinked launch-record folder is skipped', () => {
    const elsewhere = path.join(root, 'elsewhere')
    fs.mkdirSync(elsewhere)
    const link = path.join(claude, 'office-session-launch')
    fs.symlinkSync(elsewhere, link)
    const result = cleanRun({})
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(`${link} (symbolic link`)
  })
})

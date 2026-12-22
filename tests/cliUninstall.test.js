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
      'office-status-hook.sh', `office-status-hook.js.tmp.12.abc123`,
      `.office-status-codex-hook-${hex(24)}.state`, `.office-status-codex-hook-${hex(24)}.lock`,
      `.office-status-codex-hook-${hex(24)}.state.tmp.12.${hex(12)}`,
      `.office-status-codex-hook-${hex(24)}.lock.stale.12.${hex(12)}`,
      `office-status-gemini-${hex(24)}.json.lock`,
      `office-status-antigravity-${hex(24)}.json.antigravity-lock`,
      `office-session-launch/${hex(64)}.json`, `office-session-launch/${hex(64)}.json.12.${hex(8)}.tmp`,
    ].map(name => put(name))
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

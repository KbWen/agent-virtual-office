/**
 * cliClaudeHookQuoting.test.js — SEC-1: the registered Claude hook command must name the hook file
 * literally, whatever characters the home path holds. POSIX cases run it through a real /bin/sh.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

vi.setConfig({ testTimeout: 60_000 })

const cli = path.resolve('bin/cli.js')
const roots = []
afterEach(() => { while (roots.length) fs.rmSync(roots.pop(), { recursive: true, force: true }) })

function makeHome(name) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-quote-'))
  roots.push(root)
  const home = path.join(root, name)
  const cwd = path.join(root, 'cwd')
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  fs.mkdirSync(cwd)
  return { home, cwd, settingsPath: path.join(home, '.claude', 'settings.json'), hook: path.join(home, '.claude', 'office-status-hook.js') }
}

function run(command, { home, cwd }, nodeArgs = []) {
  execFileSync(process.execPath, [...nodeArgs, cli, command], { cwd, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8' })
}

const read = ({ settingsPath }) => JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
const commands = (settings, event) => (settings.hooks?.[event] ?? []).flatMap(group => group.hooks).map(hook => hook.command)
const EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'SubagentStart', 'SubagentStop', 'UserPromptSubmit', 'Stop', 'PermissionDenied', 'StopFailure', 'PermissionRequest', 'SessionEnd']
const legacyCommand = ({ hook }) => `node "${hook.replace(/\\/g, '/')}"`

// Runs the registered command as a POSIX shell would and proves the hook itself did the work.
function executeRegistered(command, { home, cwd }) {
  const env = { ...process.env, HOME: home, USERPROFILE: home }
  delete env.OFFICE_STATUS_DIR
  const result = spawnSync('/bin/sh', ['-c', command], {
    cwd, env, encoding: 'utf8', timeout: 30_000,
    input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'quoting', cwd, prompt: 'hi' }),
  })
  expect(result.status, result.stderr).toBe(0)
  expect(fs.readdirSync(path.join(home, '.claude')).some(name => /^office-status.*\.json$/.test(name))).toBe(true)
  expect(fs.readdirSync(cwd).filter(name => name.startsWith('avo-marker'))).toEqual([])
}

const NAMES = [
  'plain', 'with space', 'ünï 中文', "o'brien", 'say "hi"', 'a$HOME', 'a$(touch avo-marker)',
  'a`touch avo-marker`', 'back\\slash', 'mix \'"$`\\ end',
]

describe.skipIf(process.platform === 'win32')('Claude hook command in a POSIX shell', () => {
  it.each(NAMES)('setup, setup, uninstall with home %j', name => {
    const at = makeHome(name)
    fs.writeFileSync(at.settingsPath, JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo foreign' }] }] } }))
    run('setup', at)
    run('setup', at)
    const settings = read(at)
    for (const event of EVENTS) expect(commands(settings, event).filter(c => c !== 'echo foreign')).toHaveLength(1)
    executeRegistered(commands(settings, 'UserPromptSubmit')[0], at)
    run('uninstall', at)
    expect(read(at).hooks).toEqual({ PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo foreign' }] }] })
    expect(fs.existsSync(at.hook)).toBe(false)
  })

  it.each(NAMES)('upgrades a legacy entry in place with home %j and leaves look-alikes', name => {
    const at = makeHome(name)
    const foreign = [`${legacyCommand(at)} --extra`, `node '${at.hook}.bak'`, 'node "/elsewhere/office-status-hook.js"']
    fs.writeFileSync(at.settingsPath, JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [
      { type: 'command', command: legacyCommand(at) }, ...foreign.map(command => ({ type: 'command', command })),
    ] }] } }))
    run('setup', at)
    const settings = read(at)
    expect(settings.hooks.PreToolUse).toHaveLength(1)
    expect(settings.hooks.PreToolUse[0].matcher).toBe('Bash')
    const registered = commands(settings, 'PreToolUse').filter(c => !foreign.includes(c))
    expect(registered).toHaveLength(1)
    executeRegistered(registered[0], at)
    // Look-alikes name the script, so uninstall keeps the file but removes only the owned entries.
    const uninstall = spawnSync(process.execPath, [cli, 'uninstall'], { cwd: at.cwd, env: { ...process.env, HOME: at.home, USERPROFILE: at.home }, encoding: 'utf8' })
    expect(uninstall.status).toBe(1)
    expect(commands(read(at), 'PreToolUse')).toEqual(foreign)
    for (const event of EVENTS.slice(1)) expect(commands(read(at), event)).toEqual([])
  })

  it('rewrites an unquoted entry that is alone in its group', () => {
    const at = makeHome('plain')
    fs.writeFileSync(at.settingsPath, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: `node ${at.hook}` }] }] } }))
    run('setup', at)
    expect(commands(read(at), 'Stop')).toEqual([`node "${at.hook}"`])
  })

  it.each(NAMES)('uninstall removes a legacy entry with home %j', name => {
    const at = makeHome(name)
    fs.writeFileSync(at.settingsPath, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: legacyCommand(at) }] }] } }))
    run('uninstall', at)
    expect(read(at).hooks).toBeUndefined()
  })

  it.each(['plain', 'with space', 'ünï 中文', "o'brien"])('keeps the previous bytes for home %j', name => {
    const at = makeHome(name)
    run('setup', at)
    expect(commands(read(at), 'Stop')).toEqual([`node "${at.hook}"`])
  })
})

// PowerShell and Git Bash both expand `$` inside double quotes; ordinary paths must not change.
describe.skipIf(process.platform === 'win32')('Claude hook command on Windows (platform faked)', () => {
  function windowsSetup(name) {
    const at = makeHome(name)
    const preload = path.join(at.cwd, '..', 'win32.cjs')
    fs.writeFileSync(preload, "Object.defineProperty(process, 'platform', { value: 'win32' })\n")
    run('setup', at, ['--require', preload])
    return { at, command: commands(read(at), 'Stop')[0] }
  }

  it.each(['plain', 'with space', "o'brien"])('keeps the double-quoted form for home %j', name => {
    const { at, command } = windowsSetup(name)
    expect(command).toBe(`node "${at.hook}"`)
  })

  it.each(['a$HOME', 'a`touch avo-marker`'])('single-quotes home %j', name => {
    const { at, command } = windowsSetup(name)
    expect(command).toBe(`node '${at.hook}'`)
    executeRegistered(command, at)
    // The earlier double-quoted entry is upgraded, not duplicated, and uninstall removes the new form.
    fs.writeFileSync(at.settingsPath, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: `node "${at.hook}"` }] }] } }))
    const preload = ['--require', path.join(at.cwd, '..', 'win32.cjs')]
    run('setup', at, preload)
    expect(commands(read(at), 'Stop')).toEqual([command])
    run('uninstall', at, preload)
    expect(read(at).hooks).toBeUndefined()
  })
})

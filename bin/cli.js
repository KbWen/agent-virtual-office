#!/usr/bin/env node

const { execSync, spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')

const root = path.resolve(__dirname, '..')
const args = process.argv.slice(2)
const command = args[0]

function printHelp() {
  console.log(`
  agent-virtual-office — Pixel-art virtual office for AI agents

  Usage:
    npx github:KbWen/agent-virtual-office [options]
    npx github:KbWen/agent-virtual-office setup       Install Claude Code hooks (one-time)
    npx github:KbWen/agent-virtual-office setup --platform codex
                                         Install Codex CLI hooks in this project
    npx github:KbWen/agent-virtual-office setup --platform gemini
                                         Install Gemini CLI hooks in this project
    npx github:KbWen/agent-virtual-office uninstall   Remove Claude Code hooks
    npx github:KbWen/agent-virtual-office uninstall --platform codex
                                         Remove this project's Codex CLI hooks
    npx github:KbWen/agent-virtual-office uninstall --platform gemini
                                         Remove this project's Gemini CLI hooks
    node bin/cli.js serve             In a clone: serve the built bundle (no Vite needed)

  Options:
    --port=PORT    Port number (default: 5174)
    --lang=LANG    Language: en, zh-TW (default: auto-detect)
    --no-open      Don't open browser automatically
    --host         Let other devices on your network open the office (default: this
                   computer only). Set OFFICE_API_TOKEN to protect writes
    --no-host      This computer only (the default); wins over --host
    --help, -h     Show this help
    --version, -v  Show the version

  Quick start:
    npx github:KbWen/agent-virtual-office setup   # one-time: install hooks
    npx github:KbWen/agent-virtual-office        # start locally (dev mode)

  Production / static deploy (needs a clone; the GitHub install has no built bundle):
    npm run build                    # build to dist/
    node server.mjs                  # serve dist/ + /api/status

  Then use Claude Code in any project — the office lights up automatically.
`)
}

// Answered before any subcommand runs, so `setup --help` and `uninstall --help` change nothing.
if (args.includes('--help') || args.includes('-h')) {
  printHelp()
  process.exit(0)
}
if (args.includes('--version') || args.includes('-v')) {
  console.log(require(path.join(root, 'package.json')).version)
  process.exit(0)
}
// A mistyped or misplaced subcommand must not fall through to starting the server.
const COMMANDS = ['setup', 'uninstall', 'serve']
const USAGE = '  Usage: npx github:KbWen/agent-virtual-office [setup|uninstall|serve] [options]  (--help for details)'
const misplaced = args.slice(1).find(arg => COMMANDS.includes(arg))
if (misplaced) {
  console.error(`  Error: The subcommand "${misplaced}" must come first, before any options.`)
  console.error(USAGE)
  process.exit(1)
}
const positional = args.find((arg, i) => !arg.startsWith('-') && !['--platform', '--port', '--lang'].includes(args[i - 1]))
if (positional !== undefined && !COMMANDS.includes(positional)) {
  console.error(`  Error: Unknown command "${positional}".`)
  console.error(USAGE)
  process.exit(1)
}

// `--port 5242` and `--lang zh-TW` are read as their `=` forms, so a value is never silently
// dropped. `--platform codex` is read by parsePlatformSelector, for setup and uninstall only.
const FLAG_FORMS = { '--port': '--port=5174', '--lang': '--lang=zh-TW', '--platform': '--platform=codex' }
for (let i = 0; i < args.length; i++) {
  if (!Object.prototype.hasOwnProperty.call(FLAG_FORMS, args[i])) continue
  const platform = args[i] === '--platform'
  if (platform && (command === 'setup' || command === 'uninstall')) continue
  if (!platform && args[i + 1] !== undefined && !args[i + 1].startsWith('-')) {
    args.splice(i, 2, `${args[i]}=${args[i + 1]}`)
    continue
  }
  console.error(platform
    ? `  Error: --platform applies to setup and uninstall only, for example: setup ${FLAG_FORMS[args[i]]}`
    : `  Error: ${args[i]} needs a value, for example: ${FLAG_FORMS[args[i]]}`)
  process.exit(1)
}

// Both servers are spawned with `cwd: root` so Vite can resolve its own config and sources.
// That makes their process.cwd() the package directory — under `npx` the npx cache — while
// the hooks stamp each session file with the real project directory. Without forwarding the
// invoking cwd, every hook file looks foreign and is filtered out, leaving only file-watcher
// fallback data (`source: 'file-watcher'`, `_hint: 'no-hooks'`). This process is never
// chdir'd, so its cwd is still the directory the user launched us from. An explicitly set
// OFFICE_PROJECT_ROOT wins, so multi-worktree setups can point the office at one root.
// Reported by @whoffmandesign (#201).
function childEnv() {
  return { ...process.env, OFFICE_PROJECT_ROOT: process.env.OFFICE_PROJECT_ROOT || process.cwd() }
}

// 2026-09-26 audit finding 6: `setup`'s atomic write (tmp + renameSync) used to target
// `settingsPath` directly. On POSIX, renaming a file ONTO a path that is itself a symlink
// replaces the symlink with a regular file — silently breaking any dotfile-symlink setup
// (chezmoi, GNU stow, etc.) that points `~/.claude/settings.json` somewhere else. Resolve
// through the symlink first so the write lands on its target instead. Non-symlink paths
// (the common case) are returned unchanged — this never throws.
function resolveWriteTarget(p) {
  try {
    if (fs.lstatSync(p).isSymbolicLink()) return fs.realpathSync(p)
  } catch { /* doesn't exist yet, or lstat failed — write to the path as given */ }
  return p
}

// What link reports on filesystems without hard links (Windows FAT/exFAT says EISDIR).
const NO_HARD_LINK = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EISDIR'])

// Moves a finished temp file to `destination`, failing with EEXIST rather than replacing a file.
// Without hard links: claim the name with an exclusive create, then rename over our own claim.
function moveNoClobber(temp, destination) {
  try {
    fs.linkSync(temp, destination)
  } catch (error) {
    if (!error || !NO_HARD_LINK.has(error.code)) throw error
    fs.closeSync(fs.openSync(destination, 'wx', 0o600))
    try { fs.renameSync(temp, destination) } catch (renameError) {
      try { fs.unlinkSync(destination) } catch {} // our empty claim; the rename error is reported
      throw renameError
    }
    return
  }
  fs.unlinkSync(temp)
}

// Shared atomic-write helper for both `setup` and `uninstall`'s settings.json rewrite.
// Resolves a symlinked target first (see resolveWriteTarget), then tmp-write + rename, with a
// direct-write fallback for the rare rename failure (e.g. Windows EBUSY). NEVER throws;
// returns true on success.
function atomicWriteSettings(settingsPath, contents) {
  const target = resolveWriteTarget(settingsPath)
  const tmp = target + '.tmp.' + process.pid + '.' +
    (Math.random().toString(36).slice(2) + '000000').slice(0, 6)
  try {
    fs.writeFileSync(tmp, contents)
    fs.renameSync(tmp, target)
    return true
  } catch {
    try { fs.unlinkSync(tmp) } catch {}
    try { fs.writeFileSync(target, contents); return true } catch { return false }
  }
}

const GEMINI_EVENTS = ['BeforeAgent', 'BeforeTool', 'AfterTool', 'AfterAgent', 'Notification', 'SessionEnd']
const GEMINI_HOOK_TIMEOUT = 2000
const GEMINI_HOOK_DESCRIPTION = 'Publish private Agent Virtual Office status from Gemini CLI.'

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// Some Windows editors save a UTF-8 byte-order mark, which JSON.parse rejects.
function parseJsonSettings(contents) {
  return JSON.parse(String(contents).replace(/^\uFEFF/, ''))
}

function shellQuotePowerShell(value) {
  return "'" + value.replace(/'/g, "''") + "'"
}

function shellQuotePosix(value) {
  return "'" + value.replace(/'/g, "'\\''") + "'"
}

function geminiHookCommand(scriptPath) {
  if (process.platform === 'win32') {
    return `& ${shellQuotePowerShell(process.execPath)} ${shellQuotePowerShell(scriptPath)}`
  }
  return `${shellQuotePosix(process.execPath)} ${shellQuotePosix(scriptPath)}`
}

function readGeminiSettings(settingsPath) {
  let settings = {}
  let exists = false
  try {
    fs.lstatSync(settingsPath)
    exists = true
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error
  }
  if (exists) {
    settings = parseJsonSettings(fs.readFileSync(settingsPath, 'utf8'))
    if (!isPlainObject(settings)) throw new Error('settings.json root must be an object')
  }
  if (settings.hooks !== undefined && !isPlainObject(settings.hooks)) {
    throw new Error('settings.json hooks must be an object')
  }
  for (const event of GEMINI_EVENTS) {
    if (settings.hooks && settings.hooks[event] !== undefined && !Array.isArray(settings.hooks[event])) {
      throw new Error(`settings.json hooks.${event} must be an array`)
    }
  }
  return { settings, exists }
}

function geminiOwnedHookName(event) {
  return `avo-office-status-gemini-${event}`
}

function geminiHookConfig(event, command) {
  return {
    name: geminiOwnedHookName(event),
    type: 'command',
    command,
    timeout: GEMINI_HOOK_TIMEOUT,
    description: GEMINI_HOOK_DESCRIPTION,
  }
}

function hasExactKeys(value, expectedKeys) {
  return isPlainObject(value) && Object.keys(value).length === expectedKeys.length &&
    expectedKeys.every(key => Object.prototype.hasOwnProperty.call(value, key))
}

function isGeminiOwnedHook(hook, event, command) {
  return hasExactKeys(hook, ['name', 'type', 'command', 'timeout', 'description']) &&
    hook.name === geminiOwnedHookName(event) &&
    hook.type === 'command' && hook.command === command &&
    hook.timeout === GEMINI_HOOK_TIMEOUT && hook.description === GEMINI_HOOK_DESCRIPTION
}

function isGeminiOwnedGroup(group, event, command) {
  return hasExactKeys(group, ['matcher', 'hooks']) && group.matcher === '*' &&
    Array.isArray(group.hooks) && group.hooks.some(hook => isGeminiOwnedHook(hook, event, command))
}

function hasEditedGeminiRegistration(settings, command) {
  if (!settings.hooks) return false
  return GEMINI_EVENTS.some(event => (settings.hooks[event] || []).some(group =>
    isPlainObject(group) && Array.isArray(group.hooks) && group.hooks.some(hook =>
      isPlainObject(hook) && hook.name === geminiOwnedHookName(event) &&
      (!isGeminiOwnedHook(hook, event, command) || !isGeminiOwnedGroup(group, event, command)),
    ),
  ))
}

function mergeGeminiHook(settings, event, hookConfig) {
  if (!settings.hooks) settings.hooks = {}
  const groups = settings.hooks[event] || []
  const name = hookConfig.name
  let inserted = false
  const merged = []

  for (const group of groups) {
    if (!isPlainObject(group) || !Array.isArray(group.hooks)) {
      merged.push(group)
      continue
    }
    const owned = isGeminiOwnedGroup(group, event, hookConfig.command)
    if (!owned) {
      merged.push(group)
      continue
    }
    const remainingHooks = []
    for (const hook of group.hooks) {
      if (isGeminiOwnedHook(hook, event, hookConfig.command)) {
        if (!inserted) {
          remainingHooks.push({ ...hook, ...hookConfig, name })
          inserted = true
        }
      } else {
        remainingHooks.push(hook)
      }
    }
    if (remainingHooks.length) merged.push({ ...group, hooks: remainingHooks })
  }
  if (!inserted) merged.push({ matcher: '*', hooks: [hookConfig] })
  settings.hooks[event] = merged
}

function removeGeminiHooks(settings, command) {
  if (!settings.hooks) return
  for (const event of GEMINI_EVENTS) {
    const groups = settings.hooks[event]
    if (!Array.isArray(groups)) continue
    const kept = []
    for (const group of groups) {
      if (!isPlainObject(group) || !Array.isArray(group.hooks)) {
        kept.push(group)
        continue
      }
      const hooks = group.hooks.filter(hook => !isGeminiOwnedGroup(group, event, command) ||
        !isGeminiOwnedHook(hook, event, command))
      if (hooks.length) kept.push(hooks.length === group.hooks.length ? group : { ...group, hooks })
    }
    if (kept.length) settings.hooks[event] = kept
    else delete settings.hooks[event]
  }
  if (Object.keys(settings.hooks).length === 0) delete settings.hooks
}

function atomicWriteGeminiSettings(target, contents) {
  const tmp = target + '.tmp.' + process.pid + '.' +
    (Math.random().toString(36).slice(2) + '000000').slice(0, 6)
  try {
    fs.writeFileSync(tmp, contents)
    fs.renameSync(tmp, target)
    return true
  } catch {
    try { fs.unlinkSync(tmp) } catch {}
    return false
  }
}

// Every string under `hooks` that names the script's file, as a settings path such as
// `hooks.Stop[0].hooks[0].command`. Matching the base name covers any way of writing the folder.
function findScriptRegistrations(value, scriptName, where = 'hooks') {
  if (typeof value === 'string') return value.toLowerCase().includes(scriptName.toLowerCase()) ? [where] : []
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, item]) =>
    findScriptRegistrations(item, scriptName, Array.isArray(value) ? `${where}[${key}]` : `${where}.${key}`))
}

// Prints why an uninstall is incomplete. `registered` holds { script, places } for each script
// that was kept because a registration still names it.
function reportIncompleteUninstall(settingsPath, registered, failures) {
  if (registered.length) {
    console.error(`\n  Error: Hook registrations in ${settingsPath} still name a Virtual Office script, so they were not removed.`)
    for (const { script, places } of registered) {
      console.error('  Kept script: ' + script)
      for (const place of places) console.error('    named by ' + place)
    }
    console.error('  Delete those entries, then run uninstall again.')
  }
  if (failures.length) console.error('\n  Error: Could not remove:\n    ' + [...new Set(failures)].join('\n    '))
}

function parsePlatformSelector(argv) {
  const equalsArg = argv.find(arg => arg.startsWith('--platform='))
  const flagIndex = argv.indexOf('--platform')
  if (equalsArg) return { selected: true, value: equalsArg.slice('--platform='.length) }
  if (flagIndex !== -1) return { selected: true, value: argv[flagIndex + 1] }
  return { selected: false, value: undefined }
}

const CODEX_EVENTS = ['UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'Stop', 'SessionEnd']
const CODEX_HOOK_TIMEOUT_SECONDS = 2
const CLAUDE_EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'SubagentStart', 'SubagentStop', 'UserPromptSubmit', 'Stop', 'PermissionDenied', 'StopFailure', 'PermissionRequest', 'SessionEnd']

// Ordinary paths keep the earlier `node "<path>"` bytes. A path the shell would rewrite inside double
// quotes is single-quoted instead. On Windows the hook may run in Git Bash or PowerShell: single
// quotes are literal in both, but the two escape an apostrophe differently, so that case stays as is.
function claudeHookCommand(hookDest) {
  if (process.platform === 'win32') {
    const scriptPath = hookDest.replace(/\\/g, '/')
    return /[$`]/.test(scriptPath) && !scriptPath.includes("'")
      ? `node ${shellQuotePowerShell(scriptPath)}`
      : `node "${scriptPath}"`
  }
  // A backslash is part of a POSIX file name, so it must not be turned into a separator.
  return /["$`\\]/.test(hookDest) ? `node ${shellQuotePosix(hookDest)}` : `node "${hookDest}"`
}

// Also matches what earlier versions registered, so setup upgrades it and uninstall removes it.
function exactClaudeCommand(command, hookDest) {
  if (typeof command !== 'string') return false
  if (command === claudeHookCommand(hookDest)) return true
  const normalized = command.replace(/\\/g, '/')
  const normalizedPath = hookDest.replace(/\\/g, '/')
  const current = `node "${normalizedPath}"`
  const bare = `node ${normalizedPath}`
  const legacy = 'node public/hooks/office-status-hook.js'
  const safeBarePath = /^[A-Za-z0-9_./:\\-]+$/.test(normalizedPath)
  return normalized === current || (safeBarePath && normalized === bare) || command === legacy
}

function claudeHookIdentity(contents) {
  const source = (Buffer.isBuffer(contents) ? contents.toString('utf8') : String(contents)).replace(/\r\n/g, '\n')
  const hasHeader = source.startsWith('#!/usr/bin/env node\n/**\n * Agent Virtual Office — Claude Code Hook')
  const hasId = /(?:const|var|let) HOOK_ID\s*=\s*['"]agent-virtual-office\/claude-hook['"]/.test(source)
  const version = source.match(/(?:const|var|let) HOOK_VERSION\s*=\s*['"]([0-9]+\.[0-9]+\.[0-9]+)['"]/)?.[1]
  return hasHeader && hasId && version ? { id: 'agent-virtual-office/claude-hook', version } : null
}

function claudeLegacyHookIdentity(contents) {
  const source = (Buffer.isBuffer(contents) ? contents.toString('utf8') : String(contents)).replace(/\r\n/g, '\n')
  const hasHeader = source.startsWith('#!/usr/bin/env node\n/**\n * Agent Virtual Office — Claude Code Hook')
  const hasVersion = /(?:const|var|let) HOOK_VERSION\s*=\s*['"]([0-9]+\.[0-9]+\.[0-9]+)['"]/.test(source)
  const hasStableId = /(?:const|var|let) HOOK_ID\s*=/.test(source)
  return hasHeader && hasVersion && !hasStableId
}

function validateProjectClaudeSettings(projectRoot) {
  const file = path.join(projectRoot, '.claude', 'settings.json')
  let stat
  try { stat = fs.lstatSync(file) } catch (error) {
    if (error && error.code === 'ENOENT') return
    throw new Error('cannot inspect project Claude settings safely')
  }
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('unsafe project Claude settings path')
  const settings = parseJsonSettings(fs.readFileSync(file, 'utf8'))
  if (!isPlainObject(settings) || (settings.hooks !== undefined && !isPlainObject(settings.hooks))) {
    throw new Error('unsupported project Claude settings structure')
  }
  if (settings.hooks) for (const event of CLAUDE_EVENTS) {
    if (settings.hooks[event] !== undefined && !Array.isArray(settings.hooks[event])) {
      throw new Error('unsupported project Claude event structure')
    }
  }
}

function writeClaudeHookSafely(source, destination, nominatedLegacyHash) {
  const backup = destination + '.avo-claude-backup'
  let existing = null
  try {
    const stat = fs.lstatSync(destination)
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('unsafe Claude hook path')
    existing = fs.readFileSync(destination)
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error
  }
  if (existing && existing.equals(source)) return { action: 'up-to-date', previous: existing, backupCreatedPath: null, backupPath: null }
  const currentOwned = existing && claudeHookIdentity(existing)
  const nominatedHashValid = typeof nominatedLegacyHash === 'string' && /^[a-f0-9]{64}$/i.test(nominatedLegacyHash) &&
    require('node:crypto').createHash('sha256').update(existing || Buffer.alloc(0)).digest('hex') === nominatedLegacyHash.toLowerCase()
  const nominatedLegacy = existing && nominatedHashValid && claudeLegacyHookIdentity(existing)
  if (existing && !currentOwned && !nominatedLegacy) throw new Error('existing Claude hook is not verifiably AVO-owned')
  let createdBackupPath = null
  let backupPath = null
  if (existing) {
    let baseBackupExists = false
    try {
      const stat = fs.lstatSync(backup)
      baseBackupExists = true
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('unsafe Claude hook backup')
      if (fs.readFileSync(backup).equals(existing)) backupPath = backup
    } catch (error) {
      if (!error || error.code !== 'ENOENT') throw error
    }
    if (baseBackupExists && !backupPath) {
      if (!currentOwned) throw new Error('Claude hook backup does not match the nominated legacy bytes')
      const versionBackup = `${backup}.${require('node:crypto').createHash('sha256').update(existing).digest('hex')}`
      try {
        const stat = fs.lstatSync(versionBackup)
        if (!stat.isFile() || stat.isSymbolicLink() || !fs.readFileSync(versionBackup).equals(existing)) {
          throw new Error('Claude hook version backup does not match the prior installed bytes')
        }
        backupPath = versionBackup
      } catch (error) {
        if (!error || error.code !== 'ENOENT') throw error
        fs.copyFileSync(destination, versionBackup, fs.constants.COPYFILE_EXCL)
        createdBackupPath = versionBackup
        if (!fs.readFileSync(versionBackup).equals(existing)) throw new Error('Claude hook version backup verification failed')
        backupPath = versionBackup
      }
    } else if (!backupPath) {
      fs.copyFileSync(destination, backup, fs.constants.COPYFILE_EXCL)
      createdBackupPath = backup
      if (!fs.readFileSync(backup).equals(existing)) throw new Error('Claude hook backup verification failed')
      backupPath = backup
    }
  }
  const temp = `${destination}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 8)}`
  try {
    fs.writeFileSync(temp, source, { flag: 'wx', mode: 0o600 })
    fs.renameSync(temp, destination)
    if (!fs.readFileSync(destination).equals(source)) throw new Error('Claude hook verification failed')
  } catch (error) {
    try { fs.unlinkSync(temp) } catch {}
    if (existing) { try { fs.writeFileSync(destination, existing) } catch {} }
    else { try { fs.unlinkSync(destination) } catch {} }
    if (createdBackupPath) { try { fs.unlinkSync(createdBackupPath) } catch {} }
    throw error
  }
  return { action: existing ? 'updated' : 'installed', previous: existing, backupCreatedPath: createdBackupPath, backupPath }
}

function rollbackClaudeHook(destination, previous, backupCreatedPath) {
  try {
    if (previous) fs.writeFileSync(destination, previous)
    else fs.unlinkSync(destination)
  } catch {}
  if (backupCreatedPath) { try { fs.unlinkSync(backupCreatedPath) } catch {} }
}

function removeKnownProjectClaudeHooks(projectRoot) {
  const file = path.join(projectRoot, '.claude', 'settings.json')
  let stat
  try { stat = fs.lstatSync(file) } catch (error) {
    if (error && error.code === 'ENOENT') return null
    throw new Error('cannot inspect project Claude settings safely')
  }
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('unsafe project Claude settings path')
  let original
  try { original = fs.readFileSync(file) } catch { throw new Error('cannot read project Claude settings safely') }
  const settings = parseJsonSettings(original)
  if (!isPlainObject(settings) || (settings.hooks !== undefined && !isPlainObject(settings.hooks))) {
    throw new Error('unsupported project Claude settings structure')
  }
  let changed = false
  if (settings.hooks) for (const event of CLAUDE_EVENTS) {
    const groups = settings.hooks[event]
    if (groups === undefined) continue
    if (!Array.isArray(groups)) throw new Error('unsupported project Claude event structure')
    const kept = []
    for (const group of groups) {
      if (!isPlainObject(group) || !Array.isArray(group.hooks)) { kept.push(group); continue }
      const hooks = group.hooks.filter(hook => !(isPlainObject(hook) && hook.type === 'command' && exactClaudeCommand(hook.command, path.join(projectRoot, '.claude', 'office-status-hook.js'))))
      if (hooks.length !== group.hooks.length) changed = true
      if (hooks.length) kept.push(hooks.length === group.hooks.length ? group : { ...group, hooks })
    }
    if (kept.length) settings.hooks[event] = kept
    else delete settings.hooks[event]
  }
  if (settings.hooks && Object.keys(settings.hooks).length === 0) delete settings.hooks
  if (!changed) return null
  const backup = file + '.avo-claude-backup'
  let backupCreated = false
  if (fs.existsSync(backup)) {
    const stat = fs.lstatSync(backup)
    if (!stat.isFile() || stat.isSymbolicLink() || !fs.readFileSync(backup).equals(original)) {
      throw new Error('project Claude backup does not match the pre-migration settings')
    }
  } else {
    fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL)
    backupCreated = true
    if (!fs.readFileSync(backup).equals(original)) {
      try { fs.unlinkSync(backup) } catch {}
      throw new Error('project Claude backup verification failed')
    }
  }
  if (!atomicWriteSettings(file, JSON.stringify(settings, null, 2))) {
    try { fs.writeFileSync(file, original) } catch {}
    if (backupCreated) { try { fs.unlinkSync(backup) } catch {} }
    throw new Error('cannot update project Claude settings')
  }
  return { file, original, backup }
}

function codexHookCommand(scriptPath) {
  if (process.platform === 'win32') {
    return `& ${shellQuotePowerShell(process.execPath)} ${shellQuotePowerShell(scriptPath)}`
  }
  return `${shellQuotePosix(process.execPath)} ${shellQuotePosix(scriptPath)}`
}

function readCodexHooks(file) {
  let settings = {}
  let exists = false
  try { fs.lstatSync(file); exists = true } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error
  }
  if (exists) {
    const stat = fs.lstatSync(file)
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('unsafe hooks.json path')
    settings = parseJsonSettings(fs.readFileSync(file, 'utf8'))
    if (!isPlainObject(settings)) throw new Error('hooks.json root must be an object')
  }
  if (settings.hooks !== undefined && !isPlainObject(settings.hooks)) throw new Error('hooks.json hooks must be an object')
  for (const event of CODEX_EVENTS) {
    if (settings.hooks?.[event] !== undefined && !Array.isArray(settings.hooks[event])) {
      throw new Error(`hooks.json hooks.${event} must be an array`)
    }
  }
  return { settings, exists }
}

function codexOwnedEntry(hook, command) {
  return hasExactKeys(hook, ['type', 'command', 'timeout']) && hook.type === 'command' &&
    hook.command === command && hook.timeout === CODEX_HOOK_TIMEOUT_SECONDS
}

function codexOwnedGroupShape(group) {
  return isPlainObject(group) && Array.isArray(group.hooks) &&
    (hasExactKeys(group, ['hooks']) || (hasExactKeys(group, ['matcher', 'hooks']) && group.matcher === '*'))
}

function hasEditedCodexRegistration(settings, command) {
  if (!settings.hooks) return false
  return CODEX_EVENTS.some(event => (settings.hooks[event] || []).some(group =>
    isPlainObject(group) && Array.isArray(group.hooks) && group.hooks.some(hook =>
      isPlainObject(hook) && typeof hook.command === 'string' &&
      hook.command.includes('office-status-codex-hook.js') &&
      (!codexOwnedEntry(hook, command) || !codexOwnedGroupShape(group)),
    ),
  ))
}

function mergeCodexRegistration(settings, event, command) {
  if (!settings.hooks) settings.hooks = {}
  const groups = settings.hooks[event] || []
  let inserted = false
  const merged = []
  for (const group of groups) {
    if (!isPlainObject(group) || !Array.isArray(group.hooks)) { merged.push(group); continue }
    const matching = group.hooks.some(hook => codexOwnedEntry(hook, command))
    if (!matching || !codexOwnedGroupShape(group)) { merged.push(group); continue }
    const hooks = []
    for (const hook of group.hooks) {
      if (!codexOwnedEntry(hook, command)) { hooks.push(hook); continue }
      if (!inserted) {
        hooks.push({ type: 'command', command, timeout: CODEX_HOOK_TIMEOUT_SECONDS })
        inserted = true
      }
    }
    if (hooks.length) merged.push({ ...group, hooks })
  }
  if (!inserted) merged.push({ hooks: [{ type: 'command', command, timeout: CODEX_HOOK_TIMEOUT_SECONDS }] })
  settings.hooks[event] = merged
}

function removeCodexRegistrations(settings, command) {
  if (!settings.hooks) return
  for (const event of CODEX_EVENTS) {
    const groups = settings.hooks[event]
    if (!Array.isArray(groups)) continue
    const kept = []
    for (const group of groups) {
      if (!isPlainObject(group) || !Array.isArray(group.hooks)) { kept.push(group); continue }
      const hooks = codexOwnedGroupShape(group) ? group.hooks.filter(hook => !codexOwnedEntry(hook, command)) : group.hooks
      if (hooks.length) kept.push(hooks.length === group.hooks.length ? group : { ...group, hooks })
    }
    if (kept.length) settings.hooks[event] = kept
    else delete settings.hooks[event]
  }
  if (Object.keys(settings.hooks).length === 0) delete settings.hooks
}

function writeCodexHooks(file, contents) {
  const temp = `${file}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 8)}`
  try {
    fs.writeFileSync(temp, contents, { flag: 'wx' })
    fs.renameSync(temp, file)
    return true
  } catch {
    try { fs.unlinkSync(temp) } catch {}
    return false
  }
}

function codexHash(bytes) {
  return require('node:crypto').createHash('sha256').update(bytes).digest('hex')
}

function stageCodexFile(destination, contents) {
  const temp = `${destination}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 10)}`
  try {
    fs.writeFileSync(temp, contents, { flag: 'wx', mode: 0o600 })
    return temp
  } catch (error) {
    try { fs.unlinkSync(temp) } catch {}
    throw error
  }
}

function commitCodexFile(temp, destination, replace) {
  if (replace) fs.renameSync(temp, destination)
  else moveNoClobber(temp, destination)
  return true
}

function isEmptyFile(file) {
  try {
    const stat = fs.lstatSync(file)
    return stat.isFile() && stat.size === 0
  } catch { return false } // missing or unreadable: the regular checks report it
}

function readCodexOwnership(manifestPath) {
  try {
    const stat = fs.lstatSync(manifestPath)
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('unsafe ownership metadata')
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    const allowedKeys = ['version', 'files', 'settingsBackupHash']
    if (!isPlainObject(parsed) || Object.keys(parsed).some(key => !allowedKeys.includes(key)) ||
        !Object.prototype.hasOwnProperty.call(parsed, 'version') || !Object.prototype.hasOwnProperty.call(parsed, 'files') ||
        parsed.version !== 1 || !isPlainObject(parsed.files) ||
        (parsed.settingsBackupHash !== undefined && parsed.settingsBackupHash !== null && !/^[a-f0-9]{64}$/.test(parsed.settingsBackupHash)) ||
        Object.keys(parsed.files).some(name => !['office-status-codex-hook.js', 'office-status-codex.js'].includes(name) || !/^[a-f0-9]{64}$/.test(parsed.files[name]))) {
      throw new Error('invalid ownership metadata')
    }
    return { exists: true, parsed, bytes: fs.readFileSync(manifestPath) }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { exists: false, parsed: { version: 1, files: {} }, bytes: null }
    throw error
  }
}

function runCodexProjectCommand(action) {
  const projectRoot = process.cwd()
  const codexDir = path.join(projectRoot, '.codex')
  const hooksDir = path.join(codexDir, 'hooks')
  const settingsPath = path.join(codexDir, 'hooks.json')
  const hookDest = path.join(hooksDir, 'office-status-codex-hook.js')
  const helperDest = path.join(hooksDir, 'office-status-codex.js')
  const ownershipPath = path.join(hooksDir, '.avo-codex-owned.json')
  const settingsBackup = settingsPath + '.avo-codex-backup'
  let hooksDirExisted = false
  for (const directory of [codexDir, hooksDir]) {
    try {
      const stat = fs.lstatSync(directory)
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        console.error('  Error: Refusing an unsafe Codex hook directory; no project files were changed.')
        process.exit(1)
      }
      if (directory === hooksDir) hooksDirExisted = true
    } catch (error) {
      if (!error || error.code !== 'ENOENT') {
        console.error('  Error: Cannot safely inspect a Codex hook directory; no project files were changed.')
        process.exit(1)
      }
    }
  }
  const sources = ['office-status-codex-hook.js', 'office-status-codex.js'].map(name =>
    fs.readFileSync(path.join(root, 'public', 'hooks', name)),
  )
  let parsed
  try { parsed = readCodexHooks(settingsPath) } catch {
    console.error('  Error: Cannot safely read .codex/hooks.json (invalid JSON or unsupported structure).')
    console.error('  No project files were changed.')
    process.exit(1)
  }
  const command = codexHookCommand(hookDest)
  if (action === 'setup' && hasEditedCodexRegistration(parsed.settings, command)) {
    console.error('  Error: An AVO Codex hook entry was edited; it was preserved.')
    console.error('  Restore the AVO entry before retrying setup.')
    process.exit(1)
  }
  const destinations = [hookDest, helperDest]
  const names = ['office-status-codex-hook.js', 'office-status-codex.js']
  // Empty files are what an interrupted claim leaves (see moveNoClobber): setup treats them as
  // absent, and any complete script beside them as its own.
  const leftovers = action === 'setup' ? [...destinations, ownershipPath].filter(isEmptyFile) : []
  let ownership
  try {
    ownership = leftovers.includes(ownershipPath)
      ? { exists: false, parsed: { version: 1, files: {} }, bytes: null }
      : readCodexOwnership(ownershipPath)
  } catch {
    console.error('  Error: Codex ownership metadata is invalid or unsafe; no project files were changed.')
    process.exit(1)
  }
  const existed = []
  const priorBytes = []
  const owned = []
  for (let i = 0; i < destinations.length; i++) {
    if (leftovers.includes(destinations[i])) {
      existed[i] = false
      continue
    }
    try {
      const stat = fs.lstatSync(destinations[i])
      if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('unsafe hook path')
      existed[i] = true
      priorBytes[i] = fs.readFileSync(destinations[i])
      owned[i] = ownership.parsed.files[names[i]] === codexHash(priorBytes[i]) ||
        (leftovers.length > 0 && priorBytes[i].equals(sources[i]))
      if (action === 'setup' && !priorBytes[i].equals(sources[i]) && !owned[i]) {
        console.error('  Error: An installed Codex hook differs from its recorded owned version; it was preserved.')
        process.exit(1)
      }
    } catch (error) {
      if (!error || error.code !== 'ENOENT') {
        console.error('  Error: Cannot safely inspect a Codex hook path; no project files were changed.')
        process.exit(1)
      }
      existed[i] = false
    }
  }
  if (action === 'setup' && parsed.exists && fs.existsSync(settingsBackup)) {
    // Existing backup is retained; it is the rollback point from the first successful install.
  }
  if (action === 'setup') for (const event of CODEX_EVENTS) mergeCodexRegistration(parsed.settings, event, command)
  else removeCodexRegistrations(parsed.settings, command)
  const updated = JSON.stringify(parsed.settings, null, 2)
  const oldBytes = parsed.exists ? fs.readFileSync(settingsPath) : null
  const settingsChanged = action === 'setup' || (parsed.exists && JSON.stringify(parseJsonSettings(oldBytes)) !== JSON.stringify(parsed.settings))
  let settingsBackupHash = ownership.parsed.settingsBackupHash
  if (action === 'setup') {
    let backupBytes = null
    try {
      const stat = fs.lstatSync(settingsBackup)
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('unsafe Codex settings backup')
      backupBytes = fs.readFileSync(settingsBackup)
    } catch (error) {
      if (!error || error.code !== 'ENOENT') {
        console.error('  Error: Codex settings backup is unsafe; no project files were changed.')
        process.exit(1)
      }
    }
    if (ownership.exists && settingsBackupHash === null) {
      if (backupBytes) {
        console.error('  Error: Unexpected Codex settings backup; no project files were changed.')
        process.exit(1)
      }
    } else if (ownership.exists && settingsBackupHash) {
      if (!backupBytes || codexHash(backupBytes) !== settingsBackupHash) {
        console.error('  Error: Codex settings backup does not match recorded ownership; no project files were changed.')
        process.exit(1)
      }
    } else if (backupBytes) {
      if (!parsed.exists || !backupBytes.equals(oldBytes)) {
        console.error('  Error: Existing Codex settings backup does not match the pre-install settings; no project files were changed.')
        process.exit(1)
      }
      settingsBackupHash = codexHash(backupBytes)
    } else if (!ownership.exists && parsed.exists) {
      settingsBackupHash = codexHash(oldBytes)
    } else if (!ownership.exists) {
      settingsBackupHash = null
    } else if (settingsBackupHash === undefined) {
      settingsBackupHash = null
    }
  }
  const installed = []
  let createdBackup = false
  const staged = []
  let ownershipTemp = null
  const rollbackBackups = []
  let ownershipCommitted = false
  const originalOwnershipBytes = ownership.bytes
  try {
    if (action === 'setup') {
      fs.mkdirSync(hooksDir, { recursive: true })
      for (let i = 0; i < destinations.length; i++) {
        if (existed[i] && priorBytes[i].equals(sources[i])) continue
        if (existed[i]) {
          const backup = `${destinations[i]}.avo-codex-backup.${codexHash(priorBytes[i])}`
          if (fs.existsSync(backup)) {
            if (!fs.readFileSync(backup).equals(priorBytes[i])) throw new Error('Codex script backup mismatch')
          } else {
            fs.copyFileSync(destinations[i], backup, fs.constants.COPYFILE_EXCL)
            rollbackBackups.push(backup)
            if (!fs.readFileSync(backup).equals(priorBytes[i])) throw new Error('Codex script backup verification failed')
          }
        }
        staged[i] = stageCodexFile(destinations[i], sources[i])
      }
      const nextFiles = { ...ownership.parsed.files }
      for (let i = 0; i < destinations.length; i++) {
        if (!existed[i] || owned[i]) nextFiles[names[i]] = codexHash(sources[i])
      }
      const nextOwnership = { version: 1, files: nextFiles }
      nextOwnership.settingsBackupHash = settingsBackupHash
      const ownershipContents = JSON.stringify(nextOwnership, null, 2)
      ownershipTemp = stageCodexFile(ownershipPath, ownershipContents)
      if (parsed.exists && settingsChanged && settingsBackupHash && !fs.existsSync(settingsBackup)) {
        fs.copyFileSync(settingsPath, settingsBackup, fs.constants.COPYFILE_EXCL)
        createdBackup = true
        if (!fs.readFileSync(settingsBackup).equals(oldBytes)) throw new Error('Codex settings backup verification failed')
      }
      // Removed only now, so a setup that fails earlier can still recognise the interrupted one.
      for (const file of leftovers) if (isEmptyFile(file)) fs.unlinkSync(file)
      for (let i = 0; i < destinations.length; i++) if (staged[i]) {
        commitCodexFile(staged[i], destinations[i], Boolean(existed[i]))
        staged[i] = null
        if (!existed[i]) installed.push(i)
      }
      commitCodexFile(ownershipTemp, ownershipPath, ownership.exists)
      ownershipTemp = null
      ownershipCommitted = true
    }
    if (settingsChanged && !writeCodexHooks(settingsPath, updated)) throw new Error('hooks.json write failed')
  } catch (error) {
    for (const temp of staged) {
      if (typeof temp === 'string') { try { fs.unlinkSync(temp) } catch {} }
    }
    if (ownershipTemp) { try { fs.unlinkSync(ownershipTemp) } catch {} }
    if (action === 'setup') for (let i = 0; i < destinations.length; i++) {
      if (existed[i] && owned[i] && !priorBytes[i].equals(sources[i])) {
        const restoreTemp = `${destinations[i]}.restore.${process.pid}.${Math.random().toString(36).slice(2, 8)}`
        try { fs.writeFileSync(restoreTemp, priorBytes[i], { flag: 'wx' }); fs.renameSync(restoreTemp, destinations[i]) } catch { try { fs.unlinkSync(restoreTemp) } catch {} }
      } else if (installed.includes(i)) { try { fs.unlinkSync(destinations[i]) } catch {} }
    }
    if (ownershipCommitted) {
      try {
        if (originalOwnershipBytes) {
          const restore = stageCodexFile(ownershipPath, originalOwnershipBytes)
          commitCodexFile(restore, ownershipPath, true)
        } else fs.unlinkSync(ownershipPath)
      } catch {}
    }
    for (const backup of rollbackBackups) { try { fs.unlinkSync(backup) } catch {} }
    if (createdBackup) { try { fs.unlinkSync(settingsBackup) } catch {} }
    if (action === 'setup' && !hooksDirExisted) { try { fs.rmdirSync(hooksDir) } catch {} }
    console.error(`  Error: Codex ${action} failed; changes were rolled back where possible.`)
    process.exit(1)
  }
  if (action === 'uninstall') {
    const places = names.map(name => findScriptRegistrations(parsed.settings.hooks, name))
    const failures = []
    const retained = { ...ownership.parsed.files }
    for (let i = 0; i < destinations.length; i++) {
      try {
        // The adapter loads the helper, so a registered adapter keeps both.
        const referenced = places[i].length > 0 || (i === 1 && places[0].length > 0)
        if (!referenced && existed[i] && (owned[i] || priorBytes[i].length === 0)) {
          fs.unlinkSync(destinations[i])
          delete retained[names[i]]
        }
      } catch {
        failures.push(destinations[i])
      }
    }
    try {
      const settingsBackupVerified = ownership.parsed.settingsBackupHash && (() => {
        try {
          const stat = fs.lstatSync(settingsBackup)
          return stat.isFile() && !stat.isSymbolicLink() && codexHash(fs.readFileSync(settingsBackup)) === ownership.parsed.settingsBackupHash
        } catch { return false }
      })()
      if (Object.keys(retained).length || settingsBackupVerified) {
        const remainingOwnership = { version: 1, files: retained }
        if (Object.prototype.hasOwnProperty.call(ownership.parsed, 'settingsBackupHash')) {
          remainingOwnership.settingsBackupHash = ownership.parsed.settingsBackupHash
        }
        const temp = stageCodexFile(ownershipPath, JSON.stringify(remainingOwnership, null, 2))
        commitCodexFile(temp, ownershipPath, true)
      } else if (ownership.exists) fs.unlinkSync(ownershipPath)
    } catch {
      failures.push(ownershipPath)
    }
    const registered = destinations.map((script, i) => ({ script, places: places[i] })).filter(entry => entry.places.length)
    if (registered.length || failures.length) {
      reportIncompleteUninstall(settingsPath, registered, failures)
      process.exit(1)
    }
  }
  const setupGuidance = action === 'setup'
    ? `\n  Desktop hooks are optional. Open or reload a chat for this project; if "Review hook" appears, expand all six entries, verify the project paths, select the intended hooks, and choose "Allow selected items". They stay inactive until approved and the session reloads.\n  Choose "Not now" to leave automatic Codex observation off; the office remains usable. Manual alternatives: docs/INTEGRATIONS.md#native-codex-lifecycle-hooks. This setup applies to this project only. CLI users can review with /hooks.`
    : ''
  console.log(`\n  Codex project hook ${action} complete.\n  Settings: ${settingsPath}${setupGuidance}\n`)
  process.exit(0)
}

// SHA-256 of the LF-normalised content of every earlier released Gemini hook. Such a file is ours
// and unedited: setup may update it and uninstall may remove it.
const GEMINI_EARLIER_HOOK_HASHES = [
  'da727fa1544ddd612abd0cdbe6bc50089708cc964ef1d60eeee4f8a0e1827470', // AVO-198 (cd0c193)
]

function isEarlierGeminiHook(bytes) {
  const text = bytes.toString('utf8').replace(/\r\n/g, '\n')
  return GEMINI_EARLIER_HOOK_HASHES.includes(require('node:crypto').createHash('sha256').update(text).digest('hex'))
}

function runGeminiProjectCommand(action) {
  const projectRoot = process.cwd()
  const geminiDir = path.join(projectRoot, '.gemini')
  const hooksDir = path.join(geminiDir, 'hooks')
  const settingsPath = path.join(geminiDir, 'settings.json')
  const hookDest = path.join(hooksDir, 'office-status-gemini.js')
  const hookSrc = path.join(root, 'public', 'hooks', 'office-status-gemini.js')

  let parsed
  try {
    parsed = readGeminiSettings(settingsPath)
  } catch (error) {
    console.error(`  Error: Cannot safely read ${settingsPath} (invalid JSON or unsupported structure).`)
    console.error('  No project files were changed.')
    process.exit(1)
  }

  let sourceBytes = null
  if (action === 'setup') {
    try {
      sourceBytes = fs.readFileSync(hookSrc)
    } catch {
      console.error('  Error: Gemini hook source not found at ' + hookSrc)
      console.error('  Your installation may be corrupted. Reinstall the package and retry.')
      process.exit(1)
    }
  }

  const hookCommand = geminiHookCommand(hookDest)
  if (action === 'setup' && hasEditedGeminiRegistration(parsed.settings, hookCommand)) {
    console.error('  Error: An AVO Gemini hook entry was edited in settings.json; it was preserved.')
    console.error('  Restore the AVO entry before retrying setup.')
    process.exit(1)
  }
  let scriptExists = false
  let earlierBytes = null
  try {
    const st = fs.lstatSync(hookDest)
    scriptExists = true
    if (st.isSymbolicLink() || !st.isFile()) {
      if (action === 'setup') {
        console.error('  Error: Refusing to replace a non-regular Gemini hook path: ' + hookDest)
        process.exit(1)
      }
    } else if (action === 'setup') {
      const installed = fs.readFileSync(hookDest)
      if (!installed.equals(sourceBytes)) {
        if (!isEarlierGeminiHook(installed)) {
          console.error('  Error: Existing Gemini hook differs from the package source: ' + hookDest)
          console.error('  Preserve or move the file manually before retrying setup.')
          process.exit(1)
        }
        earlierBytes = installed
      }
    }
  } catch (error) {
    if (!error || error.code !== 'ENOENT') {
      console.error('  Error: Cannot inspect Gemini hook path ' + hookDest)
      process.exit(1)
    }
  }

  const settings = parsed.settings
  if (action === 'setup') {
    for (const event of GEMINI_EVENTS) {
      mergeGeminiHook(settings, event, geminiHookConfig(event, hookCommand))
    }
  } else {
    removeGeminiHooks(settings, hookCommand)
  }

  let settingsChanged = false
  let settingsContents = ''
  if (parsed.exists || action === 'setup') {
    settingsContents = JSON.stringify(settings, null, 2)
    settingsChanged = !parsed.exists
    // Compare parsed values to avoid changing an already-installed file's bytes on repeat setup.
    if (parsed.exists) {
      try { settingsChanged = JSON.stringify(parseJsonSettings(fs.readFileSync(settingsPath, 'utf8'))) !== JSON.stringify(settings) } catch { settingsChanged = true }
    }
  }

  let installedScript = false
  let createdBackup = false
  let createdGeminiDir = false
  let createdHooksDir = false
  const settingsTarget = resolveWriteTarget(settingsPath)
  const backupPath = settingsTarget + '.avo-gemini-backup'
  try {
    if (action === 'setup') {
      const hadGeminiDir = fs.existsSync(geminiDir)
      const hadHooksDir = fs.existsSync(hooksDir)
      fs.mkdirSync(hooksDir, { recursive: true })
      createdGeminiDir = !hadGeminiDir
      createdHooksDir = !hadHooksDir
      if (!scriptExists || earlierBytes) {
        const stagedScript = hookDest + '.tmp.' + process.pid + '.' + Math.random().toString(36).slice(2, 8)
        fs.writeFileSync(stagedScript, sourceBytes)
        try { fs.renameSync(stagedScript, hookDest) } catch (error) {
          try { fs.unlinkSync(stagedScript) } catch {}
          throw error
        }
        installedScript = true
        if (earlierBytes) console.log('  Updated: ' + hookDest)
      }

      // An empty backup is what an interrupted claim leaves (see moveNoClobber); it holds nothing.
      try {
        const st = fs.lstatSync(backupPath)
        if (parsed.exists && settingsChanged && st.isFile() && st.size === 0) fs.unlinkSync(backupPath)
      } catch {} // no backup yet; any other problem surfaces in the backup step below
      if (parsed.exists && settingsChanged && !fs.existsSync(backupPath)) {
        // Keep the settings target present while preserving the exact pre-install inode.
        try {
          fs.linkSync(settingsTarget, backupPath)
        } catch (error) {
          if (!error || !NO_HARD_LINK.has(error.code)) throw error
          const temp = `${backupPath}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 8)}`
          try {
            fs.copyFileSync(settingsTarget, temp, fs.constants.COPYFILE_EXCL) // keeps the file mode
            moveNoClobber(temp, backupPath)
          } finally {
            try { fs.unlinkSync(temp) } catch {} // already moved on success
          }
        }
        createdBackup = true
      }
      if (settingsChanged && !atomicWriteGeminiSettings(settingsTarget, settingsContents)) {
        throw new Error('atomic settings write failed')
      }
    } else {
      if (settingsChanged && !atomicWriteGeminiSettings(settingsTarget, settingsContents)) {
        throw new Error('atomic settings write failed')
      }
    }
  } catch (error) {
    if (installedScript) {
      try {
        if (fs.readFileSync(hookDest).equals(sourceBytes)) {
          if (earlierBytes) fs.writeFileSync(hookDest, earlierBytes)
          else fs.unlinkSync(hookDest)
        }
      } catch {}
    }
    if (createdBackup) {
      try { fs.unlinkSync(backupPath) } catch {}
    }
    if (createdHooksDir) {
      try { fs.rmdirSync(hooksDir) } catch {}
    }
    if (createdGeminiDir) {
      try { fs.rmdirSync(geminiDir) } catch {}
    }
    console.error(`  Error: Gemini ${action} failed (${error && error.message}).`)
    console.error('  No hook commands were executed.')
    process.exit(1)
  }

  if (action === 'uninstall') {
    const places = findScriptRegistrations(settings.hooks, path.basename(hookDest))
    const failures = []
    if (scriptExists && !places.length) {
      try {
        sourceBytes = fs.readFileSync(hookSrc)
        const st = fs.lstatSync(hookDest)
        const regular = st.isFile() && !st.isSymbolicLink()
        const installed = regular ? fs.readFileSync(hookDest) : null
        if (regular && (installed.equals(sourceBytes) || isEarlierGeminiHook(installed))) {
          fs.unlinkSync(hookDest)
          console.log('  Removed: ' + hookDest)
        } else {
          console.log('\n  Kept on purpose:\n    ' + hookDest + ' (not recognized as an unedited Virtual Office hook)')
        }
      } catch {
        failures.push(hookDest)
      }
    }
    if (places.length || failures.length) {
      reportIncompleteUninstall(settingsPath, places.length ? [{ script: hookDest, places }] : [], failures)
      process.exit(1)
    }
  }

  console.log(`\n  Gemini project hook ${action} complete.\n  Settings: ${settingsPath}\n`)
  process.exit(0)
}

const platformSelector = parsePlatformSelector(args.slice(1))
if ((command === 'setup' || command === 'uninstall') && platformSelector.selected) {
  if (platformSelector.value === 'gemini') {
    runGeminiProjectCommand(command)
  } else if (platformSelector.value === 'codex') {
    runCodexProjectCommand(command)
  } else if (platformSelector.value !== 'claude') {
    console.error(`  Error: Unsupported platform "${platformSelector.value || ''}". Supported platforms: claude, codex, gemini.`)
    process.exit(1)
  }
}

// ─── setup: one-click Claude Code hook installation ───
if (command === 'setup') {
  const claudeDir = path.join(os.homedir(), '.claude')
  const settingsPath = path.join(claudeDir, 'settings.json')
  const hookSrc = path.join(root, 'public', 'hooks', 'office-status-hook.js')
  const legacyMigrationArg = args.find(arg => arg.startsWith('--migrate-legacy-claude='))
  const nominatedLegacyHash = legacyMigrationArg ? legacyMigrationArg.slice('--migrate-legacy-claude='.length) : undefined

  // Ensure ~/.claude exists
  if (!fs.existsSync(claudeDir)) fs.mkdirSync(claudeDir, { recursive: true })

  const hookDest = path.join(claudeDir, 'office-status-hook.js')
  if (!fs.existsSync(hookSrc)) {
    console.error('  Error: Hook source not found at ' + hookSrc)
    console.error('  Your installation may be corrupted. Try reinstalling:')
    console.error('    npx github:KbWen/agent-virtual-office setup')
    process.exit(1)
  }
  let hookBytes
  try {
    hookBytes = fs.readFileSync(hookSrc)
  } catch {
    console.error('  Error: Hook source not found at ' + hookSrc)
    process.exit(1)
  }

  // Read or create settings.json
  let settings = {}
  let settingsOriginalBytes = null
  if (fs.existsSync(settingsPath)) {
    try {
      settingsOriginalBytes = fs.readFileSync(settingsPath)
      const parsed = parseJsonSettings(settingsOriginalBytes)
      if (!isPlainObject(parsed)) throw new Error('settings root must be an object')
      settings = parsed
    } catch (e) {
      console.error('  Error: ' + settingsPath + ' contains invalid JSON.')
      console.error('  Please fix or back up the file, then re-run setup.')
      process.exit(1)
    }
  }
  if (settings.hooks !== undefined && !isPlainObject(settings.hooks)) {
    console.error('  Error: ' + settingsPath + ' has an unsupported hooks structure.')
    console.error('  No installed hook files or settings were changed.')
    process.exit(1)
  }
  if (settings.hooks) for (const event of CLAUDE_EVENTS) {
    if (settings.hooks[event] !== undefined && !Array.isArray(settings.hooks[event])) {
      console.error(`  Error: ${settingsPath} has an unsupported hooks.${event} structure.`)
      console.error('  No installed hook files or settings were changed.')
      process.exit(1)
    }
  }

  try { validateProjectClaudeSettings(process.cwd()) } catch {
    console.error('  Error: Project Claude settings are malformed or unsafe; no hook files or settings were changed.')
    process.exit(1)
  }

  let hookAction
  let hookPrevious = null
  let hookBackupCreated = false
  try {
    const installed = writeClaudeHookSafely(hookBytes, hookDest, nominatedLegacyHash)
    hookAction = installed.action
    hookPrevious = installed.previous
    hookBackupCreated = installed.backupCreatedPath
  } catch {
    console.error('  Error: The installed Claude hook is unsafe, edited, or could not be verified; it was preserved.')
    console.error('  Keep a copy of the file, then restore a known AVO hook before retrying setup.')
    process.exit(1)
  }

  // Build hook command (node works on all platforms, no jq/bash dependency)
  const hookEntry = { type: 'command', command: claudeHookCommand(hookDest) }

  // Add hooks for all relevant events
  // Register only lifecycle events that can support an honest office state.
  if (!settings.hooks || typeof settings.hooks !== 'object' || Array.isArray(settings.hooks)) settings.hooks = {}
  for (const event of CLAUDE_EVENTS) {
    if (!Array.isArray(settings.hooks[event])) settings.hooks[event] = []
    const existing = settings.hooks[event]
    let inserted = false
    const merged = []
    for (const group of existing) {
      if (!isPlainObject(group) || !Array.isArray(group.hooks)) { merged.push(group); continue }
      const retained = group.hooks.filter(hook => !(isPlainObject(hook) && hook.type === 'command' && exactClaudeCommand(hook.command, hookDest)))
      const hadOwned = retained.length !== group.hooks.length
      if (hadOwned && !inserted) { retained.push(hookEntry); inserted = true }
      // Not a length check: swapping one owned hook for the new entry leaves the length unchanged.
      if (retained.length) merged.push(hadOwned ? { ...group, hooks: retained } : group)
    }
    if (!inserted) merged.push({ hooks: [hookEntry] })
    settings.hooks[event] = merged
  }

  // Write back atomically to prevent corruption on crash/disk-full. tmp name = pid + random
  // suffix so two concurrent setup runs (or a leftover tmp from a prior crashed run) never
  // collide on the same path — matches the atomicWrite convention in server.mjs / the hooks.
  // atomicWriteSettings also resolves settingsPath through a symlink first (finding 6) so a
  // dotfile-symlink setup pointing ~/.claude/settings.json elsewhere isn't silently broken.
  if (!atomicWriteSettings(settingsPath, JSON.stringify(settings, null, 2))) {
    rollbackClaudeHook(hookDest, hookPrevious, hookBackupCreated)
    console.error('  Error: Cannot write to ' + settingsPath)
    console.error('  Check file permissions for ~/.claude/')
    process.exit(1)
  }

  try {
    removeKnownProjectClaudeHooks(process.cwd())
  } catch {
    if (settingsOriginalBytes) {
      try { atomicWriteSettings(settingsPath, settingsOriginalBytes.toString('utf8')) } catch {}
    } else { try { fs.unlinkSync(settingsPath) } catch {} }
    rollbackClaudeHook(hookDest, hookPrevious, hookBackupCreated)
    console.error('  Error: Could not safely migrate known project-local Claude hooks.')
    console.error('  The project settings were preserved; the global setup changes were rolled back where possible.')
    process.exit(1)
  }

  console.log(`
  Virtual Office setup complete!

  Hook ${hookAction}:  ${hookDest}
  Settings updated: ${settingsPath}

  Now run:
    npx github:KbWen/agent-virtual-office

  Requires: Claude Code (https://claude.ai/code) must be installed.
  Then use Claude Code in any project — the office will light up automatically.
  `)
  process.exit(0)
}

// ─── uninstall: remove hooks ───

// Names this tool creates directly inside ~/.claude. Each pattern is anchored to the tool's own
// prefix and suffix shape, so a user's file next to them never matches.
const CLAUDE_OWNED_FILES = [
  /^office-status(-[^.]+)?\.json(\.(tmp|rollback)\.\d+\.[a-z0-9]+)?$/,
  /^office-skill-[^.]+\.json(\.tmp\.\d+\.[a-z0-9]+)?$/,
  /^office-lang(\.tmp\.\d+\.[a-z0-9]+)?$/,
  /^office-hook-capture(\.jsonl(\.1)?)?$/,
  /^office-status-hook\.js\.tmp\.\d+\.[a-z0-9]+$/,
  /^\.office-status-codex-hook-[0-9a-f]{24}\.(state(\.tmp\.\d+\.[0-9a-f]{12})?|lock(\.stale\.\d+\.[0-9a-f]{12})?)$/,
  /^office-status-gemini-[0-9a-f]{24}\.json(\.lock(\.reclaim-[0-9a-f]{16}-\d+)?|\.\d+\.[0-9a-f]{16}\.tmp)$/,
  /^office-status-antigravity-[0-9a-f]{24}\.json(\.antigravity-lock(\.reclaim-[0-9a-f]{16}-\d+)?|\.tmp-[0-9a-f-]{36})$/,
]
// The Claude hook's write lock is a directory holding one `owner` file.
const CLAUDE_LOCK_DIR = /^office-status(-[^.]+)?\.json\.lock(\.stale\.\d+\.\d+\.[a-z0-9]+)?$/
const LAUNCH_RECORD_FILES = /^[0-9a-f]{64}\.json(\.\d+\.[0-9a-f]+\.tmp)?$/
const CLAUDE_HOOK_BACKUP = /^office-status-hook\.js\.avo-claude-backup(\.[0-9a-f]{64})?$/

// Removes the exact hook registrations. Returns the remaining `hooks` value, or exits before
// anything has been deleted when the settings cannot be read or written.
function removeClaudeRegistrations(settingsPath, hookDest) {
  const abort = reason => {
    console.error(`  Error: ${reason}: ${settingsPath}`)
    console.error('  Nothing was removed. Any hook registrations are still in that file, and the hook script stays at:')
    console.error('    ' + hookDest)
    console.error('  Fix the file (or delete the office-status-hook entries under "hooks"), then run uninstall again.')
    process.exit(1)
  }
  let original
  try { original = fs.readFileSync(settingsPath) } catch (error) {
    if (error && error.code === 'ENOENT') return undefined
    abort('Cannot read the settings file')
  }
  let settings
  try { settings = parseJsonSettings(original) } catch { abort('The settings file is not valid JSON') }
  if (!isPlainObject(settings)) abort('The settings file does not hold a JSON object')
  if (!isPlainObject(settings.hooks)) return settings.hooks

  let changed = false
  for (const event of CLAUDE_EVENTS) {
    if (!Array.isArray(settings.hooks[event])) continue
    // Null-guard both the group and the hook: a malformed or foreign entry (e.g. `null` in the
    // array, or a hook with no `command`) is left as it is.
    const retained = []
    for (const group of settings.hooks[event]) {
      if (!group || !Array.isArray(group.hooks)) { retained.push(group); continue }
      const hooks = group.hooks.filter(hh => !(hh && hh.type === 'command' && exactClaudeCommand(hh.command, hookDest)))
      if (hooks.length !== group.hooks.length) changed = true
      if (hooks.length) retained.push(hooks.length === group.hooks.length ? group : { ...group, hooks })
    }
    if (retained.length) settings.hooks[event] = retained
    else delete settings.hooks[event]
  }
  const remaining = settings.hooks
  if (!changed) return remaining
  if (Object.keys(settings.hooks).length === 0) delete settings.hooks
  // Atomic write through a symlinked settings.json, as `setup` does.
  if (!atomicWriteSettings(settingsPath, JSON.stringify(settings, null, 2))) abort('Cannot write the settings file')
  console.log('  Cleaned: ' + settingsPath)
  return remaining
}

// One unremovable entry (permissions, a race with a live hook) must not stop the rest. Every
// path left behind is recorded in `failures`, which fails the uninstall at the end.
function removeOwned(filePath, remove, failures) {
  try {
    remove()
    console.log('  Removed: ' + filePath)
  } catch (error) {
    if (error && error.code === 'ENOENT') return
    failures.push(filePath)
    console.warn('  Warning: Could not remove ' + filePath + ' (' + (error && error.message) + ')')
  }
}

function listDirectory(directory, failures) {
  try { return fs.readdirSync(directory) } catch (error) {
    if (!error || error.code !== 'ENOENT') {
      failures.push('files in ' + directory)
      console.warn('  Warning: Could not clean up files in ' + directory)
    }
    return []
  }
}

// The old shell hook predates hook identities; its header comment is what marks it as ours.
function isLegacyShellHook(contents) {
  return /^#![^\n]*\n# Agent Virtual Office — Claude Code Hook\n/.test(contents.toString('utf8').replace(/\r\n/g, '\n'))
}

if (command === 'uninstall') {
  const claudeDir = path.join(os.homedir(), '.claude')
  const settingsPath = path.join(claudeDir, 'settings.json')
  const hookDest = path.join(claudeDir, 'office-status-hook.js')
  const hookDestLegacy = path.join(claudeDir, 'office-status-hook.sh')
  const currentHookSource = (() => { try { return fs.readFileSync(path.join(root, 'public', 'hooks', 'office-status-hook.js')) } catch { return null } })()

  // Registrations first: a script is deleted only once nothing registered names it.
  const remainingHooks = removeClaudeRegistrations(settingsPath, hookDest)
  const registered = [hookDest, hookDestLegacy]
    .map(script => ({ script, places: findScriptRegistrations(remainingHooks, path.basename(script)) }))
    .filter(entry => entry.places.length)
  const isRegistered = script => registered.some(entry => entry.script === script)
  const kept = []
  const failures = []

  // Remove only a byte-identical current hook or a recognizable installed AVO hook.
  let hookStat = null
  try { hookStat = fs.lstatSync(hookDest) } catch {} // missing, or unreadable: the read below reports it
  if (!isRegistered(hookDest) && hookStat && hookStat.isSymbolicLink()) {
    // setup never creates a link, so this one is the user's.
    kept.push(hookDest + ' (symbolic link, so it was skipped)')
  } else if (!isRegistered(hookDest) && fs.existsSync(hookDest)) {
    try {
      const contents = fs.readFileSync(hookDest)
      if ((currentHookSource && contents.equals(currentHookSource)) || claudeHookIdentity(contents)) {
        removeOwned(hookDest, () => fs.unlinkSync(hookDest), failures)
      } else kept.push(hookDest + ' (not recognized as an unedited Virtual Office hook)')
    } catch (error) {
      if (error && error.code === 'EISDIR') kept.push(hookDest + ' (a directory, not a hook script)')
      else {
        failures.push(hookDest)
        console.warn('  Warning: Could not inspect ' + hookDest)
      }
    }
  }

  for (const name of listDirectory(claudeDir, failures)) {
    const filePath = path.join(claudeDir, name)
    if (CLAUDE_HOOK_BACKUP.test(name)) { kept.push(filePath + ' (backup of an earlier hook)'); continue }
    let isDirectory = false
    try { isDirectory = fs.lstatSync(filePath).isDirectory() } catch { continue }
    const ownedFileName = CLAUDE_OWNED_FILES.some(pattern => pattern.test(name))
    if (isDirectory && CLAUDE_LOCK_DIR.test(name)) {
      removeOwned(filePath, () => {
        try { fs.unlinkSync(path.join(filePath, 'owner')) } catch {}
        fs.rmdirSync(filePath)
      }, failures)
    } else if (isDirectory) {
      if (ownedFileName) kept.push(filePath + ' (a directory, not a file this tool writes)')
    } else if (ownedFileName || CLAUDE_LOCK_DIR.test(name)) {
      removeOwned(filePath, () => fs.unlinkSync(filePath), failures)
    }
  }
  if (!isRegistered(hookDestLegacy) && fs.existsSync(hookDestLegacy)) {
    let ours = false
    try {
      ours = fs.lstatSync(hookDestLegacy).isFile() && isLegacyShellHook(fs.readFileSync(hookDestLegacy))
    } catch {}
    if (ours) removeOwned(hookDestLegacy, () => fs.unlinkSync(hookDestLegacy), failures)
    else kept.push(hookDestLegacy + ' (not recognized as a Virtual Office hook)')
  }

  // Launch records: only the record names the hook writes; the folder goes once it is empty.
  const launchDir = path.join(claudeDir, 'office-session-launch')
  let launchStat = null
  try { launchStat = fs.lstatSync(launchDir) } catch {}
  if (launchStat && launchStat.isSymbolicLink()) {
    kept.push(launchDir + ' (symbolic link, so it was skipped)')
  } else if (launchStat && launchStat.isDirectory()) {
    for (const name of listDirectory(launchDir, failures)) {
      if (!LAUNCH_RECORD_FILES.test(name)) continue
      const record = path.join(launchDir, name)
      try { if (!fs.lstatSync(record).isDirectory()) fs.unlinkSync(record) } catch (error) {
        if (!error || error.code !== 'ENOENT') failures.push(record)
      }
    }
    const left = listDirectory(launchDir, failures).map(name => path.join(launchDir, name))
    if (!left.length) removeOwned(launchDir, () => fs.rmdirSync(launchDir), failures)
    else if (left.some(entry => !failures.includes(entry))) {
      kept.push(launchDir + ' (holds files that were not created by this tool)')
    }
  }

  const customStatusDir = process.env.OFFICE_STATUS_DIR
  if (customStatusDir && path.resolve(customStatusDir) !== claudeDir) {
    kept.push(customStatusDir + ' (OFFICE_STATUS_DIR: files there are not cleaned)')
  }
  const projectBackup = path.join(process.cwd(), '.claude', 'settings.json.avo-claude-backup')
  if (fs.existsSync(projectBackup)) kept.push(projectBackup + ' (backup of your project settings)')
  if (kept.length) console.log('\n  Kept on purpose:\n    ' + kept.join('\n    '))

  if (registered.length || failures.length) {
    reportIncompleteUninstall(settingsPath, registered, failures)
    process.exit(1)
  }
  console.log('\n  Virtual Office hooks removed.\n')
  process.exit(0)
}

// Forwards SIGINT/SIGTERM to a server child; the caller's child.on('close') does the exiting.
// Returns whether a stop was requested. After 12s (server.mjs drains for 10s) the child is killed.
function forwardStopSignals(child) {
  let stopping = false
  function forwardSignal(sig) {
    if (stopping) return
    stopping = true
    if (process.platform === 'win32') {
      if (child.exitCode === null && child.signalCode === null) {
        // Silent: the child may be gone already, and the timer below covers a failed taskkill.
        try { execSync(`taskkill /T /F /PID ${child.pid}`, { stdio: 'ignore' }) } catch {}
      }
    } else {
      try { child.kill(sig) } catch {} // already gone: 'close' follows
    }
    // no .unref() — this timer must keep the process alive so it can force-exit a stuck child
    setTimeout(() => {
      try { child.kill('SIGKILL') } catch {} // already gone
      process.exit(1)
    }, 12000)
  }
  process.on('SIGINT',  () => forwardSignal('SIGINT'))
  process.on('SIGTERM', () => forwardSignal('SIGTERM'))
  return () => stopping
}

// ─── serve: production static server ───────────────────────────────────────
if (command === 'serve') {
  const serverScript = path.join(root, 'server.mjs')
  if (!fs.existsSync(serverScript)) {
    console.error('  Error: server.mjs not found. Your installation may be corrupted.')
    console.error('    git clone https://github.com/KbWen/agent-virtual-office.git')
    process.exit(1)
  }
  if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) {
    console.error('  Error: production bundle not found. The GitHub install does not include one.')
    console.error('  Build it in a clone, then start the server there:')
    console.error('    git clone https://github.com/KbWen/agent-virtual-office.git')
    console.error('    cd agent-virtual-office && npm install && npm run build')
    console.error('    node server.mjs')
    process.exit(1)
  }
  // Forward remaining flags to server.mjs
  const serverArgs = args.slice(1)
  const child = spawn(process.execPath, [serverScript, ...serverArgs], {
    cwd: root,
    env: childEnv(),
    stdio: 'inherit',
    shell: false,
  })
  child.on('error', (err) => {
    console.error(`\n  Failed to start production server: ${err.message}\n`)
    process.exit(1)
  })
  child.on('close', (code, signal) => {
    // SIGINT/SIGTERM = user-initiated clean stop → exit 0
    // SIGKILL/crash signal = abnormal → exit 1 so supervisors restart
    const cleanSignal = signal === 'SIGINT' || signal === 'SIGTERM'
    process.exit(cleanSignal ? 0 : (signal ? 1 : (code || 0)))
  })
  forwardStopSignals(child)
  // Don't fall through to dev server
  return
}

// Parse flags
const port = args.find(a => a.startsWith('--port='))?.split('=')[1] || '5174'
if (!/^\d+$/.test(port) || parseInt(port, 10) < 1 || parseInt(port, 10) > 65535) {
  console.error('  Invalid port: ' + port + '. Must be 1-65535.')
  process.exit(1)
}
const lang = args.find(a => a.startsWith('--lang='))?.split('=')[1]
if (lang && lang !== 'en' && lang !== 'zh-TW') {
  console.error('  Invalid --lang: ' + lang + '. Use "en" or "zh-TW".')
  process.exit(1)
}
const open = !args.includes('--no-open')

// Resolve Vite's CLI entry via Node module resolution. This honors npm's
// dependency hoisting — when this package is installed as a dependency (or
// globally), Vite lands in a PARENT node_modules, not `<pkg>/node_modules`.
// A plain `fs.existsSync(root/node_modules/vite)` check would miss it and
// trigger a redundant `npm install` on every launch. require.resolve walks
// the parent chain the same way `require('vite')` would.
function resolveViteBin() {
  try {
    const pkgPath = require.resolve('vite/package.json', { paths: [root] })
    const pkg = require(pkgPath)
    const binRel = typeof pkg.bin === 'string' ? pkg.bin : (pkg.bin && pkg.bin.vite)
    if (!binRel) return null
    const binAbs = path.join(path.dirname(pkgPath), binRel)
    return fs.existsSync(binAbs) ? binAbs : null
  } catch {
    return null
  }
}

// A clone ships a lockfile, so install exactly what it pins; the npm package has none.
const installCommand = ['package-lock.json', 'npm-shrinkwrap.json']
  .some(name => fs.existsSync(path.join(root, name))) ? 'ci' : 'install'

// Install deps only if Vite genuinely can't be resolved from here.
let viteBinJs = resolveViteBin()
if (!viteBinJs) {
  console.log('Installing dependencies...')
  try {
    execSync(`npm ${installCommand} --prefer-offline --no-audit --no-fund`, { cwd: root, stdio: 'inherit' })
  } catch {
    console.error('  Failed to install dependencies. Try running manually:')
    console.error(`    cd "${root}" && npm ${installCommand}`)
    process.exit(1)
  }
  viteBinJs = resolveViteBin()
}
if (!viteBinJs) {
  console.error('  Could not locate Vite even after install.')
  console.error(`  Try running manually: cd "${root}" && npm ${installCommand}`)
  process.exit(1)
}

// Build URL
const url = `http://localhost:${port}${lang ? `?lang=${lang}` : ''}`

// Start vite dev server
// Local only unless asked (AVO-273): status names, tasks and branches, and reads need no token.
const host = args.includes('--host') && !args.includes('--no-host')

console.log(`
  Starting Agent Virtual Office...
  Local:   ${url}
  Panel:   ${url}${lang ? '&' : '?'}mode=panel
  API:     http://localhost:${port}/api/status
`)

if (host) {
  console.log(`  Network mode enabled (--host). LAN devices can access the office.`)
  console.log(`  To restrict to localhost only, drop --host`)
  if (process.platform === 'win32') {
    console.log(`  Note: Windows Firewall may prompt you to allow access.`)
  }
  console.log()
  // Parity with server.mjs's production warning: the same --host, so the same warning.
  if (!process.env.OFFICE_API_TOKEN?.trim()) {
    console.warn('  WARNING: --host is set but OFFICE_API_TOKEN is not.')
    console.warn('  Anyone on the network can write to /api/status without authentication.')
    console.warn('  Set OFFICE_API_TOKEN=<secret> to require a token for writes.\n')
  }
} else {
  console.log(`  This computer only. To open it from another device, add --host\n`)
}

// Run Vite's CLI entry directly with this Node binary. Avoids depending on
// the `.bin/vite` shim (which also moves under hoisting) and the per-platform
// shell-quoting dance — `process.execPath` + the resolved JS path is portable.
const viteFlags = ['--port', port]
// Passed both ways so the launcher does not depend on the config file for where it listens.
viteFlags.push('--host', ...(host ? [] : ['127.0.0.1']))
const vite = spawn(process.execPath, [viteBinJs, ...viteFlags], {
  cwd: root,
  env: childEnv(),
  stdio: 'inherit',
  shell: false,
})
vite.on('error', (err) => {
  console.error(`\n  Failed to start Vite: ${err.message}`)
  console.error(`  Try running manually: cd "${root}" && npx vite --port ${port}\n`)
  process.exit(1)
})

// Open browser after a short delay
if (open) {
  setTimeout(() => {
    const opener = process.platform === 'win32' ? 'start' :
                   process.platform === 'darwin' ? 'open' : 'xdg-open'
    // Skip browser open on headless Linux / WSL (no display server)
    if (opener === 'xdg-open' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
      console.log(`  Open in browser: ${url}`)
      return
    }
    try {
      const cmd = opener === 'start' ? `start "" "${url}"` : `${opener} "${url}"`
      execSync(cmd, { stdio: 'ignore' })
    } catch {
      console.log(`  Open in browser: ${url}`)
    }
  }, 2000)
}

const isStopping = forwardStopSignals(vite)
vite.on('close', (code) => {
  if (isStopping()) process.exit(0) // a requested stop: Vite's own signal exit code is not an error
  if (code) {
    console.error(`\n  Vite exited with code ${code}. If port ${port} is in use, try:`)
    console.error(`    npx github:KbWen/agent-virtual-office --port=${parseInt(port) + 1}\n`)
  }
  process.exit(code || 0)
})

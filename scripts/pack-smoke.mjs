#!/usr/bin/env node
/**
 * pack-smoke.mjs — npm-pack install smoke harness (AVO-151)
 *
 * Packs the repo into a tarball, installs it in a fresh temp project, then
 * asserts these contract properties of the published artifact, all under a throwaway HOME:
 *
 *   Assertion 1: setup exits 0; all configured Claude hook events are registered; hook file exists.
 *   Assertion 2: setup is idempotent — a second run adds no duplicate entries.
 *   Assertion 3: packed Codex setup installs both scripts and writes a project-scoped status.
 *   Assertion 4: the installed Claude hook runs standalone — pipe a __noop__ event → exit 0,
 *                no non-benign stderr (mirrors hookWriteLock.test.js filter).
 *   Assertion 5: packed Gemini setup registers its events and the copied hook runs.
 *   Assertion 6: uninstall removes the registrations and scripts for Claude, Codex and Gemini.
 *   Assertion 7: Quick-Start boot — dev mode serves HTML at / within 120s.
 *
 * Dev-mode readiness note (discovered in cli.js lines 280-375):
 *   The default launch (`node bin/cli.js`) starts Vite dev server, NOT server.mjs.
 *   Vite does NOT expose /api/health — that endpoint only exists in server.mjs (serve).
 *   Therefore: poll GET / for HTTP 200 + body containing '<div id="root"' (index.html
 *   mount point, confirmed at line 24 of index.html). Budget: 120s (first run installs
 *   dev deps via npm install if Vite can't be resolved).
 *
 * EXIT CODES:
 *   0  — all assertions passed
 *   1  — any assertion failed or unexpected error (diagnostics on stderr)
 *
 * USAGE:
 *   npm run smoke:pack          # from repo root
 *   node scripts/pack-smoke.mjs
 */

import { execSync, spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { exitOnSignals } from './isolatedServerEnv.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

// ── Canonical Claude hook event list ──────────────────────────────────────────
// hooks-config.json is the hand-wiring SSoT; parity tests ensure CLI setup matches it.
const HOOK_EVENTS = Object.keys(JSON.parse(readFileSync(
  path.join(ROOT, 'public', 'hooks', 'hooks-config.json'), 'utf8',
)).hooks)
const GEMINI_EVENTS = ['BeforeAgent', 'BeforeTool', 'AfterTool', 'AfterAgent', 'Notification', 'SessionEnd']
const CODEX_HOOK_EVENTS = [
  'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'Stop', 'SessionEnd',
]

// ── Helpers ────────────────────────────────────────────────────────────────────

/** Print failure and exit 1. */
function fail(label, ...lines) {
  process.stderr.write(`\nFAIL [${label}]\n`)
  for (const line of lines) process.stderr.write(`  ${line}\n`)
  process.exit(1)
}

/** Find a free TCP port by asking the OS for an ephemeral port. */
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
    srv.on('error', reject)
  })
}

/** Poll fn() every intervalMs until it returns true or deadline expires. */
async function poll(fn, deadlineMs, intervalMs = 500) {
  const deadline = Date.now() + deadlineMs
  while (Date.now() < deadline) {
    if (await fn()) return true
    await new Promise(r => setTimeout(r, intervalMs))
  }
  return false
}

/** Kill a process tree (Windows: taskkill /T /F; POSIX: SIGTERM then SIGKILL). */
async function killTree(child) {
  if (!child || child.exitCode !== null) return
  if (process.platform === 'win32') {
    try { execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' }) } catch {}
  } else {
    try { child.kill('SIGTERM') } catch {}
    await new Promise(r => setTimeout(r, 2000))
    try { if (child.exitCode === null) child.kill('SIGKILL') } catch {}
  }
}

// ── State ──────────────────────────────────────────────────────────────────────
let tmpDir = null
let tarballPath = null
let devChild = null

async function cleanup() {
  await killTree(devChild)
  if (tarballPath && existsSync(tarballPath)) {
    try { rmSync(tarballPath) } catch {}
  }
  if (tmpDir && existsSync(tmpDir)) {
    try { rmSync(tmpDir, { recursive: true, force: true }) } catch {}
  }
}

// Ensure cleanup on any exit path
process.on('exit', () => {
  // Synchronous best-effort kill on exit (cleanup already ran in try/finally for normal path)
  if (devChild && devChild.exitCode === null) {
    if (process.platform === 'win32') {
      try { execSync(`taskkill /pid ${devChild.pid} /T /F`, { stdio: 'ignore' }) } catch {}
    } else {
      try { devChild.kill('SIGKILL') } catch {}
    }
  }
  if (tarballPath && existsSync(tarballPath)) { try { rmSync(tarballPath) } catch {} }
  if (tmpDir && existsSync(tmpDir)) { try { rmSync(tmpDir, { recursive: true, force: true }) } catch {} }
})

// ── Main ───────────────────────────────────────────────────────────────────────
exitOnSignals()

let port
try {
  port = await getFreePort()
} catch (e) {
  fail('port-probe', `Could not find a free port: ${e.message}`)
}

try {
  // ── Step 0: npm pack ─────────────────────────────────────────────────────────
  console.log('[pack-smoke] Step 0: npm pack...')
  const packDest = os.tmpdir()
  let packOutput
  try {
    packOutput = execSync(`npm pack --pack-destination "${packDest}"`, {
      cwd: ROOT,
      encoding: 'utf-8',
    }).trim()
  } catch (e) {
    fail('npm-pack', `npm pack failed: ${e.message}`, e.stderr || '')
  }
  // npm pack outputs the tarball filename (last non-empty line)
  const packLines = packOutput.split('\n').map(l => l.trim()).filter(Boolean)
  const tarballName = packLines[packLines.length - 1]
  tarballPath = path.join(packDest, tarballName)
  if (!existsSync(tarballPath)) {
    fail('npm-pack', `Tarball not found at expected path: ${tarballPath}`, `pack stdout: ${packOutput}`)
  }
  console.log(`[pack-smoke] Tarball: ${tarballPath}`)

  // ── Step 1: Create temp project, npm init + install tarball ─────────────────
  console.log('[pack-smoke] Step 1: creating temp project...')
  tmpDir = mkdtempSync(path.join(os.tmpdir(), 'avo-pack-smoke-'))
  console.log(`[pack-smoke] Temp dir: ${tmpDir}`)

  try {
    execSync('npm init -y', { cwd: tmpDir, stdio: 'pipe' })
  } catch (e) {
    fail('npm-init', `npm init -y failed: ${e.message}`)
  }

  console.log('[pack-smoke] Installing tarball (this installs all dependencies)...')
  try {
    execSync(`npm install "${tarballPath}"`, {
      cwd: tmpDir,
      stdio: 'inherit',
    })
  } catch (e) {
    fail('npm-install', `npm install <tarball> failed: ${e.message}`)
  }

  const cliPath = path.join(tmpDir, 'node_modules', 'agent-virtual-office', 'bin', 'cli.js')
  const hookSrcPath = path.join(tmpDir, 'node_modules', 'agent-virtual-office', 'public', 'hooks', 'office-status-hook.js')
  const codexHookSrcPath = path.join(tmpDir, 'node_modules', 'agent-virtual-office', 'public', 'hooks', 'office-status-codex-hook.js')
  const codexHelperSrcPath = path.join(tmpDir, 'node_modules', 'agent-virtual-office', 'public', 'hooks', 'office-status-codex.js')
  if (!existsSync(cliPath)) {
    fail('install-check', `bin/cli.js not found at: ${cliPath}`, 'Check package.json "files" whitelist includes bin/')
  }
  if (!existsSync(hookSrcPath)) {
    fail('install-check', `Hook source not found at: ${hookSrcPath}`, 'Check package.json "files" whitelist includes public/')
  }
  if (!existsSync(codexHookSrcPath) || !existsSync(codexHelperSrcPath)) {
    fail('install-check', 'Codex native hook source or helper is missing from the packed artifact.', 'Check package.json "files" whitelist includes public/hooks/.')
  }
  console.log('[pack-smoke] Install OK — cli.js and hook source present.')

  // ── Assertion 1: setup exits 0; all events registered; hook path exists ──────
  console.log('[pack-smoke] Assertion 1: running setup...')

  // Use a per-test home dir so we don't pollute the real ~/.claude/settings.json
  const fakeHome = path.join(tmpDir, 'fake-home')
  const fakeClaudeDir = path.join(fakeHome, '.claude')
  // cli.js reads os.homedir() — we override via HOME (POSIX) / USERPROFILE (Windows)
  // The operator's OFFICE_* settings (status dir, token, ...) must not steer the packed CLI.
  const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^OFFICE_/i.test(k)))
  const homeEnv = {
    ...baseEnv,
    HOME: fakeHome,
    USERPROFILE: fakeHome,
    // Prevent npm from reading/writing the real user config during the child runs
    npm_config_userconfig: path.join(fakeHome, '.npmrc'),
  }

  let setupOut1, setupErr1
  try {
    const result = execSync(`node "${cliPath}" setup`, {
      cwd: tmpDir,
      env: homeEnv,
      encoding: 'utf-8',
      stdio: 'pipe',
    })
    setupOut1 = result
  } catch (e) {
    fail('assertion-1-setup-exit', `setup exited non-zero: ${e.message}`, `stdout: ${e.stdout}`, `stderr: ${e.stderr}`)
  }
  console.log('[pack-smoke]   setup exited 0.')

  // Parse settings.json
  const settingsPath = path.join(fakeClaudeDir, 'settings.json')
  if (!existsSync(settingsPath)) {
    fail('assertion-1-settings', `settings.json not created at: ${settingsPath}`)
  }
  let settings
  try {
    settings = JSON.parse(readFileSync(settingsPath, 'utf-8'))
  } catch (e) {
    fail('assertion-1-settings-parse', `settings.json is not valid JSON: ${e.message}`)
  }

  // Verify all hook events are registered
  const missingEvents = []
  for (const event of HOOK_EVENTS) {
    const entries = settings?.hooks?.[event]
    if (!Array.isArray(entries) || entries.length === 0) {
      missingEvents.push(event)
    }
  }
  if (missingEvents.length > 0) {
    fail('assertion-1-events', `Missing hook registrations for: ${missingEvents.join(', ')}`)
  }
  console.log(`[pack-smoke]   All ${HOOK_EVENTS.length} events registered.`)

  // Verify hook command path exists on disk
  // cli.js copies hook to <home>/.claude/office-status-hook.js and registers that path
  const hookDest = path.join(fakeClaudeDir, 'office-status-hook.js')
  if (!existsSync(hookDest)) {
    fail('assertion-1-hookfile', `Hook file not found at: ${hookDest}`)
  }
  // Also verify settings.json references a path that contains 'office-status-hook'
  const sampleEvent = HOOK_EVENTS[0]
  const sampleEntries = settings.hooks[sampleEvent]
  const hookCmds = sampleEntries.flatMap(e => (e.hooks || []).map(h => h.command || ''))
  if (!hookCmds.some(cmd => cmd.includes('office-status-hook'))) {
    fail('assertion-1-hookref', `settings.json hook command does not reference office-status-hook`, `commands found: ${JSON.stringify(hookCmds)}`)
  }
  console.log('[pack-smoke]   Hook file exists on disk and referenced in settings.json.')
  console.log('[pack-smoke] Assertion 1: PASS')

  // ── Assertion 2: idempotency — second setup run adds no duplicates ────────────
  console.log('[pack-smoke] Assertion 2: running setup again (idempotency)...')
  try {
    execSync(`node "${cliPath}" setup`, {
      cwd: tmpDir,
      env: homeEnv,
      encoding: 'utf-8',
      stdio: 'pipe',
    })
  } catch (e) {
    fail('assertion-2-setup2-exit', `Second setup exited non-zero: ${e.message}`, e.stderr || '')
  }

  let settings2
  try {
    settings2 = JSON.parse(readFileSync(settingsPath, 'utf-8'))
  } catch (e) {
    fail('assertion-2-parse', `settings.json invalid after second setup: ${e.message}`)
  }

  const dupEvents = []
  for (const event of HOOK_EVENTS) {
    const entries = settings2?.hooks?.[event] || []
    const count = entries.filter(e =>
      (e.hooks || []).some(h => h.command && h.command.includes('office-status-hook'))
    ).length
    if (count > 1) dupEvents.push(`${event} (count=${count})`)
  }
  if (dupEvents.length > 0) {
    fail('assertion-2-duplicates', `Duplicate hook entries after second setup:`, ...dupEvents)
  }
  console.log('[pack-smoke]   No duplicates. Per-event count === 1.')
  console.log('[pack-smoke] Assertion 2: PASS')

  // ── Assertion 3: packed Codex native setup installs and runs standalone ──────
  console.log('[pack-smoke] Assertion 3: packed Codex native hook setup...')
  const codexProject = path.join(tmpDir, 'codex-project')
  const codexHome = path.join(tmpDir, 'codex-home')
  const codexDataDir = path.join(tmpDir, 'codex-status')
  mkdirSync(codexProject, { recursive: true })
  const codexEnv = {
    ...homeEnv,
    HOME: codexHome,
    USERPROFILE: codexHome,
    OFFICE_STATUS_DIR: codexDataDir,
  }
  try {
    execSync(`node "${cliPath}" setup --platform codex`, {
      cwd: codexProject,
      env: codexEnv,
      encoding: 'utf-8',
      stdio: 'pipe',
    })
  } catch (e) {
    fail('assertion-3-codex-setup', `Packed Codex setup failed: ${e.message}`, e.stderr || '')
  }
  const codexSettingsPath = path.join(codexProject, '.codex', 'hooks.json')
  let codexSettings
  try { codexSettings = JSON.parse(readFileSync(codexSettingsPath, 'utf8')) } catch (e) {
    fail('assertion-3-codex-settings', `Packed Codex hooks.json is missing or invalid: ${e.message}`)
  }
  const codexHookPath = path.join(codexProject, '.codex', 'hooks', 'office-status-codex-hook.js')
  const codexHelperPath = path.join(codexProject, '.codex', 'hooks', 'office-status-codex.js')
  if (!existsSync(codexHookPath) || !existsSync(codexHelperPath)) {
    fail('assertion-3-codex-files', 'Packed setup did not copy both Codex adapter scripts.')
  }
  if (Object.keys(codexSettings?.hooks || {}).sort().join(',') !== [...CODEX_HOOK_EVENTS].sort().join(',')) {
    fail('assertion-3-codex-events', 'Packed Codex setup did not register exactly the six core events.')
  }
  const codexEvent = JSON.stringify({
    hook_event_name: 'UserPromptSubmit',
    cwd: codexProject,
    session_id: 'pack-smoke-session',
    turn_id: 'pack-smoke-turn',
  })
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [codexHookPath], {
      cwd: codexProject,
      env: codexEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stderr = ''
    child.stderr.on('data', data => { stderr += data.toString() })
    child.stdin.end(codexEvent)
    child.on('error', reject)
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`Packed Codex adapter exited ${code}: ${stderr.slice(0, 400)}`)))
  }).catch(e => fail('assertion-3-codex-adapter', e.message))
  const codexStatusFiles = readdirSync(codexDataDir).filter(file => /^office-status-codex-hook-.*\.json$/.test(file))
  if (codexStatusFiles.length !== 1) fail('assertion-3-codex-status', `Expected one Codex status file, found ${codexStatusFiles.length}.`)
  let codexStatus
  try { codexStatus = JSON.parse(readFileSync(path.join(codexDataDir, codexStatusFiles[0]), 'utf8')) } catch (e) {
    fail('assertion-3-codex-status', `Codex status file is invalid: ${e.message}`)
  }
  if (codexStatus.source !== 'codex-cli' || path.resolve(codexStatus._cwd) !== path.resolve(codexProject) || codexStatus.agents?.[0]?.status !== 'working') {
    fail('assertion-3-codex-status', 'Packed Codex status did not carry the expected source, cwd, and working status.')
  }
  console.log('[pack-smoke]   Packed Codex setup copied both scripts, registered six events, and wrote a project-scoped working status.')
  console.log('[pack-smoke] Assertion 3: PASS')

  // ── Assertion 4: standalone Claude hook exits 0 with __noop__ event ──────────
  console.log('[pack-smoke] Assertion 4: standalone hook test...')
  const noopEvent = JSON.stringify({ hook_event_name: '__noop__' })

  await new Promise((resolve, reject) => {
    const hookChild = spawn(process.execPath, [hookDest], {
      env: homeEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stderrBuf = ''
    let stdoutBuf = ''
    hookChild.stdout.on('data', d => { stdoutBuf += d.toString() })
    hookChild.stderr.on('data', d => { stderrBuf += d.toString() })
    hookChild.stdin.write(noopEvent)
    hookChild.stdin.end()

    hookChild.on('error', err => reject(new Error(`spawn error: ${err.message}`)))
    hookChild.on('close', code => {
      if (code !== 0) {
        reject(new Error(`hook exited ${code}. stderr: ${stderrBuf.slice(0, 500)}`))
        return
      }
      // Filter out benign [office-hook] prefixed messages (mirrors hookWriteLock.test.js)
      const nonBenignStderr = stderrBuf.split('\n').filter(line => {
        const trimmed = line.trim()
        return trimmed.length > 0 && !trimmed.includes('[office-hook]')
      }).join('\n')
      if (nonBenignStderr.length > 0) {
        reject(new Error(`hook produced non-benign stderr:\n${nonBenignStderr.slice(0, 500)}`))
        return
      }
      resolve()
    })
  }).catch(e => fail('assertion-4-hook', e.message))

  console.log('[pack-smoke]   Hook exited 0, no non-benign stderr.')
  console.log('[pack-smoke] Assertion 4: PASS')

  // ── Assertion 5: packed Gemini project setup installs and the hook runs ─────
  console.log('[pack-smoke] Assertion 5: packed Gemini hook setup...')
  const geminiProject = path.join(tmpDir, 'gemini-project')
  mkdirSync(geminiProject, { recursive: true })
  const geminiEnv = { ...homeEnv, OFFICE_STATUS_DIR: path.join(tmpDir, 'gemini-status') }
  const runCli = (label, cliArgs, cwd, env) => {
    try {
      execSync(`node "${cliPath}" ${cliArgs}`, { cwd, env, encoding: 'utf-8', stdio: 'pipe' })
    } catch (e) {
      fail(label, `\`${cliArgs}\` exited non-zero: ${e.message}`, `stdout: ${e.stdout}`, `stderr: ${e.stderr}`)
    }
  }
  runCli('assertion-5-gemini-setup', 'setup --platform gemini', geminiProject, geminiEnv)
  const geminiSettingsPath = path.join(geminiProject, '.gemini', 'settings.json')
  const geminiHookPath = path.join(geminiProject, '.gemini', 'hooks', 'office-status-gemini.js')
  const readText = (file) => readFileSync(file, 'utf8')
  const geminiSettings = JSON.parse(readText(geminiSettingsPath))
  const unregistered = GEMINI_EVENTS.filter(ev => !JSON.stringify(geminiSettings.hooks?.[ev] || []).includes('office-status-gemini'))
  if (unregistered.length) fail('assertion-5-gemini-events', `Missing Gemini registrations: ${unregistered.join(', ')}`)
  if (!existsSync(geminiHookPath)) fail('assertion-5-gemini-file', `Gemini hook not copied to ${geminiHookPath}`)
  try {
    execSync(`node "${geminiHookPath}"`, {
      cwd: geminiProject, env: geminiEnv, stdio: 'pipe',
      input: JSON.stringify({ hook_event_name: 'BeforeAgent', cwd: geminiProject, session_id: 'pack-smoke' }),
    })
  } catch (e) {
    fail('assertion-5-gemini-hook', `Packed Gemini hook exited non-zero: ${e.message}`)
  }
  console.log('[pack-smoke] Assertion 5: PASS')

  // ── Assertion 6: uninstall removes registrations and scripts, all platforms ─
  console.log('[pack-smoke] Assertion 6: uninstall for Claude, Codex and Gemini...')
  runCli('assertion-6-claude', 'uninstall', tmpDir, homeEnv)
  runCli('assertion-6-codex', 'uninstall --platform codex', codexProject, codexEnv)
  runCli('assertion-6-gemini', 'uninstall --platform gemini', geminiProject, geminiEnv)
  for (const settingsFile of [settingsPath, codexSettingsPath, geminiSettingsPath]) {
    if (existsSync(settingsFile) && readText(settingsFile).includes('office-status')) {
      fail('assertion-6-registrations', `Uninstall left a registration in ${settingsFile}`)
    }
  }
  const leftScripts = [hookDest, codexHookPath, codexHelperPath, geminiHookPath].filter(f => existsSync(f))
  if (leftScripts.length) fail('assertion-6-scripts', 'Uninstall left scripts behind:', ...leftScripts)
  console.log('[pack-smoke] Assertion 6: PASS')

  // ── Assertion 7: Quick-Start boot — dev mode serves HTML at / ─────────────────
  // Dev mode readiness design:
  //   cli.js default mode spawns Vite (not server.mjs). Vite does NOT expose
  //   /api/health — only server.mjs (serve command) does. We poll GET / for
  //   HTTP 200 + '<div id="root"' (index.html mount, confirmed in index.html:24).
  //   Budget: 120s (first run may npm-install dev deps via npm install if Vite
  //   can't be resolved; in practice deps are in node_modules already so it skips).
  console.log(`[pack-smoke] Assertion 7: Quick-Start boot on port ${port}...`)
  console.log('[pack-smoke]   (polls GET / for 200+HTML; dev mode has no /api/health)')

  devChild = spawn(process.execPath, [cliPath, `--port=${port}`, '--no-open'], {
    cwd: tmpDir,
    env: { ...homeEnv, OFFICE_ANTIGRAVITY_MODE: 'off', OFFICE_DISABLE_FILE_WATCHER: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let devStdout = ''
  let devStderr = ''
  devChild.stdout.on('data', d => { devStdout += d.toString() })
  devChild.stderr.on('data', d => { devStderr += d.toString() })
  devChild.on('error', err => {
    fail('assertion-7-spawn', `Failed to spawn dev server: ${err.message}`)
  })

  // Check if child died early
  let devExited = false
  let devExitCode = null
  devChild.on('close', code => {
    devExited = true
    devExitCode = code
  })

  const BOOT_TIMEOUT_MS = 120_000
  const ready = await poll(async () => {
    if (devExited) return false // child crashed — stop polling
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`)
      if (res.ok) {
        const body = await res.text()
        return body.includes('<div id="root"')
      }
      return false
    } catch {
      return false
    }
  }, BOOT_TIMEOUT_MS, 1000)

  if (!ready) {
    const reason = devExited
      ? `Dev server exited prematurely with code ${devExitCode}`
      : `Dev server did not respond within ${BOOT_TIMEOUT_MS}ms`
    fail('assertion-7-boot',
      reason,
      `stdout (tail): ${devStdout.slice(-600)}`,
      `stderr (tail): ${devStderr.slice(-600)}`
    )
  }

  // GET / → 200 + HTML with app mount
  let rootBody = ''
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`)
    if (!res.ok) {
      fail('assertion-7-root', `GET / returned ${res.status} (expected 200)`)
    }
    rootBody = await res.text()
  } catch (e) {
    fail('assertion-7-root', `GET / threw: ${e.message}`)
  }

  if (!rootBody.includes('<div id="root"')) {
    fail('assertion-7-root-content',
      `GET / body does not contain '<div id="root"'`,
      `body snippet: ${rootBody.slice(0, 300)}`
    )
  }

  console.log('[pack-smoke]   Dev server responded with HTML containing app mount.')
  console.log('[pack-smoke] Assertion 7: PASS')

  console.log('\n[pack-smoke] ALL ASSERTIONS PASSED\n')

} finally {
  await cleanup()
}

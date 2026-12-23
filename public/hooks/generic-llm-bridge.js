#!/usr/bin/env node
/**
 * Agent Virtual Office — Generic LLM Bridge
 *
 * Connects any LLM tool (Copilot, Cursor, Aider, ollama, Continue.dev, etc.) to the
 * pixel-art office by watching file changes and POSTing status updates.
 *
 * Usage:
 *   node generic-llm-bridge.js [options]
 *
 * Options:
 *   --port 5174       Office dev server port (default: 5174)
 *   --watch .         Directory to watch (default: current directory)
 *   --source copilot  Name shown in office (default: generic)
 *
 * Set OFFICE_API_TOKEN to the server's value when the server requires one.
 *
 * No dependencies — just Node.js.
 */

'use strict'

const fs = require('fs')
const path = require('path')
const http = require('http')
const os = require('os')

// ─── CLI args ─────────────────────────────────────────────────────────────────

// 2026-09-26 audit finding 5: the shipped docs (docs/INTEGRATIONS.md lines 201/215) invoke this
// script with `--port=5174` (one argv token), but parseArgs only recognized the two-token
// `--port 5174` form — the `=` form was silently ignored, falling back to the default port.
// Support both forms for every flag: `--flag value` and `--flag=value`.
function parseArgs(argv) {
  const args = { port: 5174, watch: process.cwd(), source: 'generic' }
  for (let i = 2; i < argv.length; i++) {
    const tok = argv[i]
    const eq = tok.indexOf('=')
    let flag, inlineValue
    if (eq !== -1 && tok.startsWith('--')) {
      flag = tok.slice(0, eq)
      inlineValue = tok.slice(eq + 1)
    } else {
      flag = tok
      inlineValue = undefined
    }
    const takeValue = () => {
      if (inlineValue !== undefined) return inlineValue
      const next = argv[i + 1]
      if (next !== undefined) i++
      return next
    }
    if (flag === '--port') { const v = takeValue(); if (v !== undefined) args.port = /^\d+$/.test(v) ? parseInt(v, 10) : NaN }
    else if (flag === '--watch') { const v = takeValue(); if (v) args.watch = path.resolve(v) }
    else if (flag === '--source') { const v = takeValue(); if (v) args.source = v }
  }
  if (!args.port || args.port < 1 || args.port > 65535) {
    console.error(`[bridge] Invalid port: ${args.port}. Must be 1-65535.`)
    process.exit(1)
  }
  return args
}

// ─── File-to-role mapping ─────────────────────────────────────────────────────

// The Claude hook's rules (office-status-hook.js), so an edit lights up the same character whoever
// reports it. A copy because this script runs on its own; tests/roleListParity.test.js compares them.
function fileToRole(filePath) {
  if (!filePath) return 'dev'
  const f = filePath.replace(/\\/g, '/').toLowerCase()
  const base = path.posix.basename(f)
  if (/\.(test|spec)\.(js|ts|jsx|tsx|py|rb|go|java|cjs|mjs)$/.test(base) || /\/(tests?|__tests?|specs?)\//.test(f)) return 'qa'
  if (/^dockerfile/.test(base) || /docker-compose/.test(base) || /\/(\.github|\.gitlab|\.circleci|\.buildkite|\.drone)\//.test(f)) return 'ops'
  if (/\.(ya?ml|toml)$/.test(base) && !/^package/.test(base)) return 'ops'
  if (/\.(md|mdx|txt|rst|adoc)$/.test(base) || /\/(docs?|wiki|notes?)\//.test(f)) return 'res'
  if (/\/(adr|architecture)\//.test(f) || /\.(puml|drawio)$/.test(base)) return 'arch'
  if (/\.(css|scss|less|sass|svg|figma|sketch|xd|ai|png|jpe?g|gif|webp|ico)$/.test(base) || /\/(design|ui|ux|styles?|themes?|assets?)\//.test(f)) return 'designer'
  return 'dev'
}

// ─── Labels ───────────────────────────────────────────────────────────────────

// Same language resolution as office-status-hook.js: the office writes the viewer's choice to
// ~/.claude/office-lang, and 'en' is the default because the browser-side i18n default is 'en'.
// Before this every label this bridge produced was hard-coded Traditional Chinese, so an
// English office showed Chinese status text with no way to change it.
function detectHookLang() {
  try {
    const langFile = path.join(os.homedir(), '.claude', 'office-lang')
    const lang = fs.readFileSync(langFile, 'utf-8').trim()
    if (lang === 'en' || lang === 'zh-TW') return lang
  } catch {}
  return 'en'
}

const LANG = detectHookLang()

function workingLabel(filePath, role) {
  const base = path.basename(filePath || '')
  // With a filename the label is already language-neutral (emoji + the file's own name).
  if (!base) return LANG === 'en' ? '✏️ Editing code' : '✏️ 改 code 中'
  if (role === 'qa') return `🧪 ${base}`
  if (role === 'res') return `📝 ${base}`
  return `✏️ ${base}`
}

const DONE_LABELS = LANG === 'en'
  ? ['✅ Done', '✅ Complete']
  : ['✅ 搞定', '✅ 完成']
function doneLabel() { return DONE_LABELS[Math.floor(Math.random() * DONE_LABELS.length)] }
const IDLE_LABEL = LANG === 'en' ? '☕ Waiting for instructions' : '☕ 等指令中'

// ─── POST to /api/status ──────────────────────────────────────────────────────

function postStatus(port, agents, source) {
  const activeCount = agents.filter(a => a.status === 'working' || a.status === 'blocked').length
  const payload = JSON.stringify({
    _seq: String(Date.now()),
    type: 'office-status',
    agents,
    activeCount,
    source,
  })

  // The bridge only ever connects to localhost, so the token does not leave this machine.
  const token = process.env.OFFICE_API_TOKEN?.trim()
  const options = {
    hostname: 'localhost',
    port,
    path: '/api/status',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
      ...(token ? { 'X-Office-Token': token } : {}),
    },
  }

  let req
  try {
    req = http.request(options, (res) => {
      res.resume()
      if (res.statusCode === 401) {
        console.warn('[bridge] 401 Unauthorized — update dropped. Set OFFICE_API_TOKEN for the bridge to the same value as the server.')
      }
    })
  } catch {
    // Node rejects a header value with control or non-Latin-1 characters; never echo it.
    console.warn('[bridge] OFFICE_API_TOKEN cannot be sent as an HTTP header — update dropped.')
    return
  }

  req.on('error', () => {
    // Silently ignore — office server may not be running yet
  })

  req.setTimeout(3000, () => { req.destroy() })
  req.write(payload)
  req.end()
}

// ─── Claude-cli guard — skip if a real Claude hook wrote recently ─────────────

// True when one path is the other or lies inside it, so both sessions can see the same edits.
function sameProject(a, b) {
  const real = p => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }
  const inside = (from, to) => {
    const rel = path.relative(from, to)
    return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)
  }
  const [x, y] = [real(a), real(b)]
  return inside(x, y) || inside(y, x)
}

function claudeWroteRecently(watchDir) {
  const dirs = [path.join(os.homedir(), '.claude')]
  if (process.env.OFFICE_STATUS_DIR) dirs.push(path.resolve(process.env.OFFICE_STATUS_DIR))
  const now = Date.now()
  for (const dir of dirs) {
    try {
      for (const file of fs.readdirSync(dir)) {
        if (!file.match(/^office-status(-[^.]+)?\.json$/)) continue
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8'))
          if (parsed.source !== 'claude-cli') continue
          // A file without _cwd cannot be placed, so it still suppresses.
          if (watchDir && typeof parsed._cwd === 'string' && !sameProject(watchDir, parsed._cwd)) continue
          const seq = parseInt(parsed._seq, 10)
          if (seq && now - seq < 15000) return true
        } catch {} // a half-written or foreign file is not a recent write
      }
    } catch {} // no status directory yet
  }
  return false
}

// ─── State ────────────────────────────────────────────────────────────────────

// activeRoles: Map<role, { file: string, lastSeen: number }>
const activeRoles = new Map()
// debounceTimers: Map<role, NodeJS.Timeout>
const debounceTimers = new Map()

const DEBOUNCE_MS = 2000
const IDLE_TIMEOUT_MS = 15000

let idleTimer = null
let doneTimer = null

// ─── Core logic ───────────────────────────────────────────────────────────────

function buildAgents() {
  const agents = []
  for (const [role, entry] of activeRoles) {
    agents.push({
      role: role,
      status: 'working',
      label: workingLabel(entry.file, role),
      task: 'Edit',
    })
  }
  return agents
}

function flushWorking(port, source, watchDir) {
  if (claudeWroteRecently(watchDir)) return
  const agents = buildAgents()
  if (agents.length === 0) return
  postStatus(port, agents, source)
}

function flushIdleThenDone(port, source, watchDir) {
  // Forget the burst even when suppressed: finished edits must not show as working later.
  if (claudeWroteRecently(watchDir)) return activeRoles.clear()

  // First: mark all tracked agents as idle
  const idleAgents = []
  for (const role of activeRoles.keys()) {
    idleAgents.push({ role: role, status: 'idle', label: IDLE_LABEL, task: null })
  }
  if (idleAgents.length > 0) postStatus(port, idleAgents, source)

  // Then after 2s: mark them done
  doneTimer = setTimeout(() => {
    doneTimer = null
    if (claudeWroteRecently(watchDir)) return activeRoles.clear()
    const doneAgents = []
    for (const role of activeRoles.keys()) {
      doneAgents.push({ role: role, status: 'done', label: doneLabel(), task: null })
    }
    if (doneAgents.length > 0) postStatus(port, doneAgents, source)
    activeRoles.clear()
  }, 2000)
}

function resetIdleTimer(port, source, watchDir) {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    flushIdleThenDone(port, source, watchDir)
  }, IDLE_TIMEOUT_MS)
}

function onFileChange(filePath, port, source, watchDir) {
  // The path inside the project: a folder above it must not decide.
  const role = fileToRole(`/${path.relative(watchDir, filePath)}`)

  // A new edit supersedes a pending "done"; the roles it covered are already posted idle.
  if (doneTimer) {
    clearTimeout(doneTimer)
    doneTimer = null
    activeRoles.clear()
  }

  // Update tracking
  activeRoles.set(role, { file: filePath, lastSeen: Date.now() })

  // Per-role debounce. Only watched events count: an uncommitted `git diff` is history, not work.
  if (debounceTimers.has(role)) clearTimeout(debounceTimers.get(role))
  debounceTimers.set(role, setTimeout(() => {
    debounceTimers.delete(role)
    flushWorking(port, source, watchDir)
  }, DEBOUNCE_MS))

  resetIdleTimer(port, source, watchDir)
}

// ─── File watcher ─────────────────────────────────────────────────────────────

// Paths to ignore (avoid noise from build artifacts, caches, and the status file itself).
// 2026-09-26 audit finding 5: the old single unanchored regex matched `\.git` and `dist` as
// SUBSTRINGS anywhere in the path — `.git` also matched `.github/…` (permanently killing the
// `.github` → `ops` rule in fileToRole(), since the watcher filtered those paths out before
// fileToRole ever saw them) and `dist` matched any filename containing it, e.g. `distance.js`.
// Split into a path-segment-anchored directory check and a basename-only check: `office-status`
// is INTENTIONALLY still a substring match on the basename — it exists to filter out the
// bridge's own hook/status files by name (e.g. `office-status-hook.js`), not a directory.
const IGNORE_DIR_RE = /(^|[\\/])(node_modules|\.git|dist|\.next|\.nuxt|\.turbo)([\\/]|$)/
const IGNORE_FILE_RE = /office-status/
// 2026-09-26 review finding LOW #6: the anchored regex above still tested the ABSOLUTE path —
// a --watch dir living under any ancestor directory named node_modules/.git/dist/.next/.nuxt/
// .turbo (e.g. a project checked out at /builds/dist/my-project) matched every single event and
// silently ignored the entire watch. Test the path RELATIVE to the watched project instead, so
// only segments INSIDE the watched tree can trigger the ignore rule. `watchDir` is optional so
// existing callers that only have an absolute path (none remain in this file, kept for safety)
// degrade to the old absolute-path behavior rather than throwing.
function shouldIgnorePath(fullPath, watchDir) {
  const rel = watchDir ? path.relative(watchDir, fullPath) : fullPath
  const norm = rel.replace(/\\/g, '/')
  if (IGNORE_DIR_RE.test(norm)) return true
  return IGNORE_FILE_RE.test(path.basename(norm))
}

function startWatcher(watchDir, port, source) {
  let watcher

  try {
    // Try recursive watch first (macOS/Windows native support)
    watcher = fs.watch(watchDir, { recursive: true }, (eventType, filename) => {
      if (!filename) return
      const full = path.join(watchDir, filename)
      if (shouldIgnorePath(full, watchDir)) return
      onFileChange(full, port, source, watchDir)
    })
  } catch {
    // Fall back to watching src/ only (Linux without inotify flags)
    const srcDir = path.join(watchDir, 'src')
    const target = fs.existsSync(srcDir) ? srcDir : watchDir
    try {
      watcher = fs.watch(target, { recursive: false }, (eventType, filename) => {
        if (!filename) return
        const full = path.join(target, filename)
        if (shouldIgnorePath(full, watchDir)) return
        onFileChange(full, port, source, watchDir)
      })
      console.warn(`[bridge] Recursive watch unavailable — watching ${target} only`)
    } catch (err) {
      console.error(`[bridge] Could not start file watcher: ${err.message}`)
      process.exit(1)
    }
  }

  watcher.on('error', (err) => {
    console.error(`[bridge] Watcher error: ${err.message}`)
    shutdown(port, source, watcher)
  })

  return watcher
}

// ─── Graceful shutdown ────────────────────────────────────────────────────────

function shutdown(port, source, watcher) {
  console.log('\n[bridge] Shutting down — posting final done status...')

  if (idleTimer) clearTimeout(idleTimer)
  if (doneTimer) clearTimeout(doneTimer)
  for (const t of debounceTimers.values()) clearTimeout(t)

  watcher.close()

  const roles = activeRoles.size > 0 ? [...activeRoles.keys()] : ['dev']
  const doneAgents = roles.map(role => ({
    role: role,
    status: 'done',
    label: doneLabel(),
    task: null,
  }))

  postStatus(port, doneAgents, source)

  // Give the POST time to flush before exit
  setTimeout(() => process.exit(0), 500)
}

// ─── Main ─────────────────────────────────────────────────────────────────────

function main() {
  const { port, watch: watchDir, source } = parseArgs(process.argv)

  if (!fs.existsSync(watchDir)) {
    console.error(`[bridge] Watch directory does not exist: ${watchDir}`)
    process.exit(1)
  }

  console.log(`🏢 Office bridge started — watching ${watchDir} → localhost:${port} (source: ${source})`)
  console.log('[bridge] Press Ctrl+C to stop.')

  const watcher = startWatcher(watchDir, port, source)

  process.on('SIGINT', () => shutdown(port, source, watcher))
  process.on('SIGTERM', () => shutdown(port, source, watcher))
}

// Guard direct execution vs `require()` so unit tests can exercise the pure helpers
// (parseArgs, shouldIgnorePath, fileToRole) without starting a real file watcher / HTTP client.
if (require.main === module) {
  main()
}

module.exports = {
  parseArgs, fileToRole, shouldIgnorePath, IGNORE_DIR_RE, IGNORE_FILE_RE,
  postStatus, claudeWroteRecently, onFileChange, flushIdleThenDone,
}

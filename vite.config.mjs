import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createHash, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { normalizePost, nextSeq, VALID_ROLES, VALID_STATUSES } from './src/utils/statusContract.mjs'
import { scanAndMerge, getSessionStats, resolveProjectRoot, readPackagedHookVersion, STALE_MS } from './src/server/scanSessions.mjs'
import { startStatusSweep } from './src/server/sweepStatusDir.mjs'
import { startAntigravityWatcher } from './src/server/antigravityWatcher.mjs'
import { parseAllowedHostsEnv } from './src/utils/hostAllowlist.mjs'

// Middleware: Universal status API
//   GET  /api/status → read current status (browser polls this)
//   POST /api/status → update status (any tool can curl this)
//
// Usage from any tool:
//   curl -X POST http://localhost:5174/api/status \
//     -H "Content-Type: application/json" \
//     -d '{"dev":"working","qa":"testing","workflow":"Sprint 42"}'
//
// Shorthand format: { "dev": "working", "qa": "blocked", "workflow": "name" }
// Full format:      { "type": "office-status", "agents": [...], "workflow": "name" }

// Shared status file path (shared between plugins).
//
// OFFICE_STATUS_DIR overrides the directory the dev server reads status from. It exists so a
// visual shot can run against an EMPTY directory: otherwise the operator's own live Claude Code
// hook traffic lands here every few seconds and overwrites any staged scene, which is why every
// prior visual judgement in this repo was taken under uncontrolled conditions.
//
// This is NOT a status mock and adds no fabrication capability — `applyExternalStatus` staging
// already exists and is what every `scripts/*-shot.mjs` uses. This only removes the contention.
// It also cannot reach a shipped office: the status API below is registered under
// `configureServer` ONLY, so it does not run for `vite build` / `vite preview` / the packaged
// serve path, and this file is Node build tooling that is never bundled into the browser payload.
const STATUS_DIR = process.env.OFFICE_STATUS_DIR || path.join(os.homedir(), '.claude')

// OFFICE_DISABLE_FILE_WATCHER=1 turns off the file-watcher fallback below. OFFICE_STATUS_DIR alone
// does NOT make a measurement run hermetic: the watcher manufactures agent status from edits to the
// PROJECT ITSELF and writes it into whatever STATUS_DIR is pointed at, isolated or not. So a soak or
// rhythm run measured while anyone edits a served file is reading its own operator back. Caught for
// real: a hermetic-by-OFFICE_STATUS_DIR rhythm run aborted with `external agent status arrived
// (dev, res)` because tests and docs were being edited while it sampled.
//
// Same blast radius as OFFICE_STATUS_DIR: this file is Node build tooling that is never bundled,
// and the watcher is registered under `configureServer` ONLY, so it cannot reach `vite build` /
// `vite preview` / the packaged serve path. It adds no fabrication capability -- it only removes a
// source of it.
const FILE_WATCHER_DISABLED = process.env.OFFICE_DISABLE_FILE_WATCHER === '1'
const STATUS_PATH = path.join(STATUS_DIR, 'office-status.json')

// Fallback overwrite-protection window for the BARE status file only (see writeStatus below).
// Reuses scanSessions.mjs's STALE_MS so a fallback write can never clobber a webhook/API-set
// status before scanAndMerge itself would call it stale (prod has no fallback at all and simply
// leaves such a status in place until the real stale window elapses — this matches that).
// NOT used for the separate "hooks are actively running" guard below, which stays short
// (HOOK_ACTIVE_MS) — see that guard's comment for why.
const FALLBACK_PROTECT_MS = STALE_MS

// "Don't fabricate status while hooks are actively running" guard window (writeStatus below).
// Short and deliberately NOT STALE_MS/FALLBACK_PROTECT_MS: this loop scans EVERY slugged hook
// file in the shared status dir with no _cwd filter, so a long window means any OTHER project's
// hook file — written on every tool call, from a Claude session that may be idle for minutes —
// suppresses THIS project's fallback almost permanently. 10s is enough to detect "a hook is
// live right now" without silencing the fallback for unrelated foreign sessions.
const HOOK_ACTIVE_MS = 10_000

// The project directory session files are matched against. Vite's own cwd is the package
// root when launched via bin/cli.js (and therefore npx), so it cannot be used here —
// see resolveProjectRoot() in src/server/scanSessions.mjs.
const PROJECT_ROOT = resolveProjectRoot()
const PACKAGED_HOOK_VERSION = readPackagedHookVersion()

const LOOPBACK_ORIGIN_RE = /^https?:\/\/(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i

const isWin = process.platform === 'win32'

// Auto-detect server's LAN IPs for CORS when --host is active
function getServerIPs() {
  const ips = new Set(['localhost', '127.0.0.1', '[::1]'])
  try {
    const interfaces = os.networkInterfaces()
    for (const iface of Object.values(interfaces)) {
      for (const addr of iface) {
        if (!addr.internal) {
          ips.add(addr.family === 'IPv6' ? `[${addr.address}]` : addr.address)
        }
      }
    }
  } catch {}
  return ips
}

const SERVER_IPS = getServerIPs()

// fix/dev-allowed-hosts: OFFICE_ALLOWED_HOSTS (server.mjs's production Host allowlist, PR
// #246) previously had no effect here — Vite 8 validates the Host header itself via its own
// `server.allowedHosts`/hostValidationMiddleware, but this config never populated it, so a
// developer reaching this dev server through a custom hostname or reverse proxy got Vite's
// default 403 regardless of what OFFICE_ALLOWED_HOSTS said. Reuses the SAME env-parsing step
// server.mjs uses (src/utils/hostAllowlist.mjs) so the two transports agree on what the env
// var means: a bare entry matches exactly, a leading-dot entry (`.example.com`) matches that
// host AND any subdomain — Vite's own `allowedHosts` wildcard shape (node_modules/vite/dist/
// node/chunks/node.js: isHostAllowedInternal) already implements exactly this leading-dot
// rule natively, and already always allows `localhost`/`*.localhost`/IP literals on its own,
// so nothing else needs to be passed through here. Left unset (`[]`) when the env var is
// empty, which is Vite's own default — this must never become `true` (that would disable
// Vite's Host validation entirely).
const ALLOWED_HOSTS_ENV = parseAllowedHostsEnv(process.env.OFFICE_ALLOWED_HOSTS)

// Monotonic _seq: shared SINGLE counter imported from statusContract.mjs above.
// /api/status (inside normalizePost) and /api/event (nextSeq) write the same status file and
// must ride one clock, matching server.mjs.

// Constant-time token comparison — prevents timing oracle attacks.
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}

// Atomic write: temp file + rename to prevent partial-read corruption.
function atomicWrite(filePath, content) {
  const tmp = filePath + '.tmp.' + process.pid + '.' + (Math.random().toString(36).slice(2) + '000000').slice(0, 6)
  try {
    fs.writeFileSync(tmp, content)
    fs.renameSync(tmp, filePath)
    return true
  } catch {
    let ok = false
    try { fs.writeFileSync(filePath, content); ok = true } catch {}
    try { fs.unlinkSync(tmp) } catch {}
    return ok
  }
}

export function getOfficeApiConfig(env = process.env) {
  const token = env.OFFICE_API_TOKEN?.trim() || null
  const allowedOrigins = (env.OFFICE_API_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  return {
    token,
    allowedOrigins,
  }
}

export function isAllowedOrigin(origin, config = getOfficeApiConfig()) {
  if (!origin) return true
  if (config.allowedOrigins.length > 0) return config.allowedOrigins.includes(origin)
  // Allow loopback + any of this machine's own IPs (for --host LAN access)
  try {
    const url = new URL(origin)
    if (SERVER_IPS.has(url.hostname)) return true
  } catch {}
  return LOOPBACK_ORIGIN_RE.test(origin)
}

export function getAllowedOriginHeader(origin, config = getOfficeApiConfig()) {
  if (!origin || !isAllowedOrigin(origin, config)) return null
  return origin
}

export function isAuthorizedOfficeRequest(req, config = getOfficeApiConfig()) {
  if (!config.token) return true
  const h = req.headers['x-office-token']
  const a = req.headers.authorization
  // Evaluate both before OR-ing — avoids timing oracle from short-circuit evaluation.
  const m1 = typeof h === 'string' && safeEqual(h, config.token)
  const m2 = typeof a === 'string' && safeEqual(a, `Bearer ${config.token}`)
  return m1 || m2
}

function officeStatusPlugin() {
  const statusPath = STATUS_PATH
  const apiConfig = getOfficeApiConfig()
  let stopAntigravity = () => {}
  // Keep source replay fences on disk; the browser sees the existing status contract.
  function publicStatusJson(value) {
    return JSON.stringify(value, (key, field) =>
      ['_geminiOrder', '_sourceEventKey', '_sourceTimestamp', '_sourceIdle'].includes(key) ? undefined : field)
  }

  // Simple rate limiter: max 30 POST requests per 10 seconds per IP
  const postCounts = new Map()
  const RATE_WINDOW = 10000
  const RATE_LIMIT = 30

  // SSE clients — receives pushes from both POST updates and file-watcher events
  const sseClients = new Set()

  function broadcastSSE(merged) {
    if (sseClients.size === 0) return
    const payload = `event: status\ndata: ${publicStatusJson(merged)}\n\n`
    for (const client of [...sseClients]) {
      try { client.write(payload) } catch { sseClients.delete(client) }
    }
  }

  // M4: keyed on IP only — shared 30 POST/10s budget across all write endpoints
  function checkRateLimit(req) {
    if (req.method !== 'POST') return true
    const ip = req.socket?.remoteAddress || 'unknown'
    const now = Date.now()
    const ts = postCounts.get(ip) || []
    const fresh = ts.filter(t => now - t < RATE_WINDOW)
    if (fresh.length >= RATE_LIMIT) { postCounts.set(ip, fresh); return false }
    fresh.push(now)
    postCounts.set(ip, fresh)
    return true
  }

  return {
    name: 'office-status-api',
    closeBundle() { stopAntigravity() },
    configureServer(server) {
      const observer = startAntigravityWatcher({ projectRoot: PROJECT_ROOT, statusDir: STATUS_DIR })
      stopAntigravity = () => {
        observer.stop()
        process.off('SIGTERM', stopAntigravity)
        process.off('exit', stopAntigravity)
      }
      server.httpServer?.once('close', stopAntigravity)
      const stopSweep = startStatusSweep(STATUS_DIR)
      server.httpServer?.once('close', stopSweep)
      process.once('SIGTERM', stopAntigravity)
      process.once('exit', stopAntigravity)
      server.middlewares.use('/api/status', (req, res, next) => {
        // Pass sub-paths (e.g. /stream) to their own handlers registered below.
        // Gate on pathname only — connect strips the mount prefix so /api/status?t=1
        // arrives as req.url === '/?t=1'. Comparing req.url directly to '/' would fail
        // for any query string. Split on '?' and compare path segment only.
        const statusPathname = req.url ? req.url.split('?')[0] : '/'
        if (statusPathname !== '/') { next(); return }
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-cache')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        const allowedOrigin = getAllowedOriginHeader(req.headers.origin, apiConfig)
        if (allowedOrigin) res.setHeader('Access-Control-Allow-Origin', allowedOrigin)
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-None-Match, X-Office-Token, Authorization')
        res.setHeader('Vary', 'Origin')

        // CORS preflight
        if (req.method === 'OPTIONS') {
          if (!isAllowedOrigin(req.headers.origin, apiConfig)) {
            res.statusCode = 403
            res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }))
            return
          }
          res.setHeader('Access-Control-Max-Age', '600')
          res.statusCode = 204
          res.end()
          return
        }

        // GET → merge all active session files (multi-worktree support)
        // Scan/dedup/merge delegated to shared scanAndMerge (src/server/scanSessions.mjs)
        if (req.method === 'GET') {
          try {
            const clientEtag = req.headers['if-none-match']
            const merged = scanAndMerge(path.dirname(statusPath), PROJECT_ROOT)
            if (!merged) { res.end('null'); return }
            const data = publicStatusJson(merged)
            const etag = '"' + createHash('md5').update(data).digest('hex').slice(0, 12) + '"'
            if (clientEtag === etag) { res.statusCode = 304; res.end(); return }
            res.setHeader('ETag', etag)
            res.end(data)
          } catch {
            res.end('null')
          }
          return
        }

        // POST → update status (16KB limit to prevent abuse)
        if (req.method === 'POST') {
          const reqOrigin = req.headers.origin
          if (reqOrigin && !isAllowedOrigin(reqOrigin, apiConfig)) {
            res.statusCode = 403
            res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }))
            return
          }
          if (!isAuthorizedOfficeRequest(req, apiConfig)) {
            res.statusCode = 401
            res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }))
            return
          }
          if (!checkRateLimit(req)) {
            res.statusCode = 429
            res.end(JSON.stringify({ ok: false, error: 'Too many requests' }))
            return
          }
          req.setEncoding('utf-8')
          let body = '', aborted = false, receivedBytes = 0
          const MAX_BODY = 16 * 1024
          req.on('data', chunk => {
            if (aborted) return
            receivedBytes += Buffer.byteLength(chunk, 'utf8')
            if (receivedBytes > MAX_BODY) {
              aborted = true
              res.statusCode = 413
              res.end(JSON.stringify({ ok: false, error: 'Body too large' }))
              req.resume()
              return
            }
            body += chunk
          })
          req.on('end', () => {
            if (aborted) return
            let normalized
            try {
              const parsed = JSON.parse(body)
              normalized = normalizePost(parsed)
              normalized._cwd = PROJECT_ROOT
              const dir = path.dirname(statusPath)
              if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
              if (!atomicWrite(statusPath, JSON.stringify(normalized, null, 2))) {
                res.statusCode = 500
                return res.end(JSON.stringify({ ok: false, error: 'Write failed' }))
              }
            } catch {
              res.statusCode = 400
              res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }))
              return
            }
            // Write succeeded — respond 200 BEFORE the SSE broadcast. The broadcast is a
            // best-effort side-effect (push to already-connected clients); if scanAndMerge
            // or broadcastSSE throws, the client must NOT be told its valid, persisted
            // update was rejected. Misreporting a 400 here would make clients retry/double-post.
            res.end(JSON.stringify({ ok: true, agents: normalized.agents?.length ?? 0 }))
            // Skip the broadcast scan entirely when no SSE clients are connected —
            // scanAndMerge re-reads and re-parses every status file in ~/.claude/.
            // Running it for a broadcast that has no recipients is pure waste.
            if (sseClients.size > 0) {
              try {
                const sseData = scanAndMerge(path.dirname(statusPath), PROJECT_ROOT)
                if (sseData) broadcastSSE(sseData)
              } catch {}
            }
          })
          return
        }

        res.setHeader('Allow', 'GET, POST, OPTIONS')
        res.statusCode = 405
        res.end(JSON.stringify({ error: 'Method not allowed' }))
      })

      // SSE push: GET /api/status/stream
      // Clients receive an immediate snapshot then pushed updates on every hook write
      // or API POST — no polling needed when connected.
      server.middlewares.use('/api/status/stream', (req, res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
        const allowedSse = getAllowedOriginHeader(req.headers.origin, apiConfig)
        if (allowedSse) res.setHeader('Access-Control-Allow-Origin', allowedSse)
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'X-Office-Token, Authorization')
        res.setHeader('Vary', 'Origin')
        if (req.method === 'OPTIONS') {
          if (!isAllowedOrigin(req.headers.origin, apiConfig)) {
            res.setHeader('Content-Type', 'application/json')
            res.statusCode = 403; res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' })); return
          }
          res.setHeader('Access-Control-Max-Age', '600')
          res.statusCode = 204; res.end(); return
        }
        if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); res.statusCode = 405; res.end(); return }
        res.setHeader('Content-Type', 'text/event-stream')
        res.setHeader('Cache-Control', 'no-cache')
        res.setHeader('X-Accel-Buffering', 'no')  // disable Nginx response buffering
        res.flushHeaders()
        sseClients.add(res)
        req.on('close', () => sseClients.delete(res))
        req.on('error', () => sseClients.delete(res))
        res.on('error', () => sseClients.delete(res))
        // try/catch: an uncaught scanAndMerge throw here would crash the dev server (mirrors
        // server.mjs's SSE-connect guard).
        let snapshot = null
        try { snapshot = scanAndMerge(path.dirname(statusPath), PROJECT_ROOT) } catch {}
        if (snapshot) {
          try { res.write(`event: status\ndata: ${publicStatusJson(snapshot)}\n\n`) }
          catch { sseClients.delete(res) }
        }
      })

      // Watch the status dir for hook-written file changes and push via SSE
      // (hooks write directly to disk, not through POST, so we can't intercept them otherwise).
      //
      // A plain NON-recursive fs.watch — the watcher server.mjs uses in production — and NOT
      // `server.watcher.add(watchDir)`. Vite's shared chokidar watcher is recursive, and the
      // default status dir is ~/.claude, which also holds every Claude Code transcript, file
      // history and plugin (measured 2026-12-22 on a long-used machine: 6,612 directories and
      // 32,507 files). Registering all of that blocked the dev server's event loop at startup:
      // every request timed out for over a minute, against about 3 s with a small status dir,
      // and each transcript write then travelled through the watcher. Only office-status*.json
      // files directly inside the dir are ever of interest.
      const watchDir = path.dirname(statusPath)
      // Debounce: an atomic temp-file rename fires two watcher events on some
      // platforms (one for the tmp unlink, one for the rename target). Without
      // debouncing, a single hook write triggers two full scanAndMerge passes
      // and two SSE broadcasts. Mirrors server.mjs's 80ms watcher debounce.
      let watchDebounce = null
      const onWatchChange = (file) => {
        if (!path.basename(file).match(/^office-status(-[^.]+)?\.json$/)) return
        if (sseClients.size === 0) return
        clearTimeout(watchDebounce)
        watchDebounce = setTimeout(() => {
          // try/catch: this runs in a timer callback with NO outer guard, so an uncaught
          // throw would crash the whole Vite dev process. Mirrors server.mjs's watcher guard.
          try {
            const merged = scanAndMerge(path.dirname(statusPath), PROJECT_ROOT)
            if (merged) broadcastSSE(merged)
          } catch {}
        }, 80)
        if (watchDebounce.unref) watchDebounce.unref()
      }
      // fs.watch reports a new session file (add) and a finished/removed one (unlink) as
      // 'rename' and a rewrite as 'change'. All three need an immediate SSE push — otherwise
      // the browser waits for the next poll — so the event type is not inspected.
      let statusDirWatcher = null
      try {
        if (!fs.existsSync(watchDir)) fs.mkdirSync(watchDir, { recursive: true })
        statusDirWatcher = fs.watch(watchDir, { persistent: false }, (_event, filename) => {
          if (filename) onWatchChange(String(filename))
        })
        // An unhandled 'error' event (the dir removed while watched, EPERM on Windows) would
        // crash the whole dev process; losing the push only falls back to the browser's poll.
        statusDirWatcher.on('error', () => {})
      } catch {}
      server.httpServer?.on('close', () => {
        try { statusDirWatcher?.close() } catch {}
        clearTimeout(watchDebounce)
      })

      // Heartbeat: keep SSE connections alive through proxies and load balancers
      const sseHeartbeat = setInterval(() => {
        if (sseClients.size === 0) return
        for (const client of [...sseClients]) {
          try { client.write(':heartbeat\n\n') } catch { sseClients.delete(client) }
        }
      }, 30_000)
      if (sseHeartbeat.unref) sseHeartbeat.unref()
      if (server.httpServer) {
        server.httpServer.on('close', () => clearInterval(sseHeartbeat))
      } else {
        // middleware mode: httpServer is null, fall back to SIGTERM/exit cleanup
        const cleanup = () => clearInterval(sseHeartbeat)
        process.once('SIGTERM', cleanup)
        process.once('exit', cleanup)
      }

      const EVENT_TO_STATUS = {
        'pr-merged':      [{ role: 'ops', status: 'done',    label: '🚀 PR merged!' },
                           { role: 'dev', status: 'done',    label: '✅ Shipped!' }],
        'pr-opened':      [{ role: 'dev', status: 'working', label: '📋 PR opened' }],
        'pr-reviewed':    [{ role: 'qa',  status: 'done',    label: '✅ PR reviewed' }],
        'test-passed':    [{ role: 'qa',  status: 'done',    label: '✅ Tests passed!' }],
        'test-failed':    [{ role: 'qa',  status: 'blocked', label: '❌ Tests failed' }],
        'build-success':  [{ role: 'ops', status: 'done',    label: '🏗️ Build success' }],
        'build-failed':   [{ role: 'ops', status: 'blocked', label: '💥 Build failed' }],
        'deploy-start':   [{ role: 'ops', status: 'working', label: '🚀 Deploying...' }],
        'deploy-success': [{ role: 'ops', status: 'done',    label: '🎉 Deployed!' }],
        'deploy-failed':  [{ role: 'ops', status: 'blocked', label: '💥 Deploy failed' }],
        'release':           [{ role: 'ops', status: 'done',    label: '🎉 Released!' },
                            { role: 'dev', status: 'done',    label: '🎉 Ship it!' },
                            { role: 'qa',  status: 'done',    label: '✅ Quality approved' }],
        'review-approved':   [{ role: 'qa',  status: 'done',    label: '✅ Review approved' }],
        'release-cut':       [{ role: 'ops', status: 'working', label: '📦 Cutting release...' }],
        'rollback':          [{ role: 'ops', status: 'blocked', label: '⏪ Rolling back' }],
        'incident-start':    [{ role: 'ops', status: 'blocked', label: '🚨 Incident started' },
                              { role: 'dev', status: 'working', label: '🔥 Investigating...' }],
        'incident-resolved': [{ role: 'ops', status: 'done',    label: '✅ Incident resolved' }],
      }

      server.middlewares.use('/api/lang', (req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Vary', 'Origin')
        const allowedOriginL = getAllowedOriginHeader(req.headers.origin, apiConfig)
        if (allowedOriginL) res.setHeader('Access-Control-Allow-Origin', allowedOriginL)
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-None-Match, X-Office-Token, Authorization')
        if (req.method === 'OPTIONS') {
          if (!isAllowedOrigin(req.headers.origin, apiConfig)) {
            res.statusCode = 403
            res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }))
            return
          }
          res.setHeader('Access-Control-Max-Age', '600')
          res.statusCode = 204
          res.end()
          return
        }
        if (req.method === 'POST') {
          const reqOriginL = req.headers.origin
          if (reqOriginL && !isAllowedOrigin(reqOriginL, apiConfig)) {
            res.statusCode = 403
            res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }))
            return
          }
          if (!isAuthorizedOfficeRequest(req, apiConfig)) {
            res.statusCode = 401
            res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }))
            return
          }
          if (!checkRateLimit(req)) {
            res.statusCode = 429
            res.end(JSON.stringify({ ok: false, error: 'Too many requests' }))
            return
          }
          req.setEncoding('utf-8')
          let body = '', langAborted = false, langReceivedBytes = 0
          const MAX_LANG_BODY = 16  // lang codes are tiny
          req.on('data', chunk => {
            if (langAborted) return
            langReceivedBytes += Buffer.byteLength(chunk, 'utf8')
            if (langReceivedBytes > MAX_LANG_BODY) {
              langAborted = true
              res.statusCode = 413
              res.end(JSON.stringify({ ok: false, error: 'Body too large' }))
              req.resume()
              return
            }
            body += chunk
          })
          req.on('end', () => {
            if (langAborted) return
            const lang = body.trim()
            if (lang === 'en' || lang === 'zh-TW') {
              const langFile = path.join(os.homedir(), '.claude', 'office-lang')
              try {
                const dir = path.dirname(langFile)
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
                if (!atomicWrite(langFile, lang)) {
                  res.statusCode = 500
                  res.end(JSON.stringify({ ok: false, error: 'Write failed' }))
                  return
                }
                res.statusCode = 200
                res.end(JSON.stringify({ ok: true }))
              } catch {
                res.statusCode = 500
                res.end(JSON.stringify({ ok: false }))
              }
            } else {
              res.statusCode = 400
              res.end(JSON.stringify({ ok: false, error: 'Invalid lang' }))
            }
          })
          return
        }
        res.setHeader('Allow', 'POST, OPTIONS')
        res.statusCode = 405
        res.end(JSON.stringify({ error: 'Method not allowed' }))
      })

      // ─── /api/event — one-shot CI/CD webhook ────────────────────────────
      // Usage:
      //   curl -X POST http://localhost:5174/api/event \
      //     -H "Content-Type: application/json" \
      //     -d '{"event":"pr-merged"}'
      //
      // Supported events: pr-merged, pr-opened, pr-reviewed, review-approved,
      //   test-passed, test-failed, build-success, build-failed,
      //   deploy-start, deploy-success, deploy-failed,
      //   release, release-cut, rollback, incident-start, incident-resolved
      //
      // Custom: { "event": "custom", "role": "qa", "status": "blocked", "label": "❌ flaky test" }

      server.middlewares.use('/api/event', (req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        const allowedOrigin = getAllowedOriginHeader(req.headers.origin, apiConfig)
        if (allowedOrigin) res.setHeader('Access-Control-Allow-Origin', allowedOrigin)
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-None-Match, X-Office-Token, Authorization')
        res.setHeader('Vary', 'Origin')

        if (req.method === 'OPTIONS') {
          if (!isAllowedOrigin(req.headers.origin, apiConfig)) {
            res.statusCode = 403
            res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }))
            return
          }
          res.setHeader('Access-Control-Max-Age', '600')
          res.statusCode = 204
          res.end()
          return
        }
        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST, OPTIONS')
          res.statusCode = 405
          res.end(JSON.stringify({ error: 'Method not allowed' }))
          return
        }
        const reqOriginE = req.headers.origin
        if (reqOriginE && !isAllowedOrigin(reqOriginE, apiConfig)) {
          res.statusCode = 403
          res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }))
          return
        }
        if (!isAuthorizedOfficeRequest(req, apiConfig)) {
          res.statusCode = 401
          res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }))
          return
        }
        if (!checkRateLimit(req)) {
          res.statusCode = 429
          res.end(JSON.stringify({ ok: false, error: 'Too many requests' }))
          return
        }

        req.setEncoding('utf-8')
        let body = '', aborted = false, receivedBytes = 0
        req.on('data', chunk => {
          if (aborted) return
          receivedBytes += Buffer.byteLength(chunk, 'utf8')
          if (receivedBytes > 8192) { aborted = true; res.statusCode = 413; res.end(JSON.stringify({ ok: false, error: 'Payload too large' })); req.resume(); return }
          body += chunk
        })
        req.on('end', () => {
          if (aborted) return
          let eventName = ''
          let agents
          try {
            const parsed = JSON.parse(body)
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              res.statusCode = 400; res.end(JSON.stringify({ ok: false, error: 'Invalid payload' })); return
            }
            eventName = typeof parsed.event === 'string' ? parsed.event : ''

            if (eventName === 'custom' && parsed.role && parsed.status) {
              if (!VALID_ROLES.includes(parsed.role) || !VALID_STATUSES.includes(parsed.status)) {
                res.statusCode = 400
                res.end(JSON.stringify({ ok: false, error: `Invalid role or status` }))
                return
              }
              agents = [{ role: parsed.role, status: parsed.status, label: (typeof parsed.label === 'string' ? parsed.label.slice(0, 200) : eventName.slice(0, 200)) }]
            } else {
              agents = Object.prototype.hasOwnProperty.call(EVENT_TO_STATUS, eventName) ? EVENT_TO_STATUS[eventName] : undefined
              if (!agents) {
                res.statusCode = 400
                res.end(JSON.stringify({ ok: false, error: 'Unknown event' }))
                return
              }
              // Allow label override
              if (typeof parsed.label === 'string') agents = agents.map((a, i) => i === 0 ? { ...a, label: parsed.label.slice(0, 200) } : a)
            }

            const output = {
              _seq: nextSeq(),
              _cwd: PROJECT_ROOT,
              type: 'office-status',
              agents,
              activeCount: agents.filter(a => a.status === 'working' || a.status === 'blocked' || a.status === 'planning' || a.status === 'awaiting-approval').length,
              workflow: typeof parsed.workflow === 'string' ? parsed.workflow.slice(0, 200) : null,
              source: 'webhook',
            }
            const dir = path.dirname(statusPath)
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
            if (!atomicWrite(statusPath, JSON.stringify(output, null, 2))) {
              res.statusCode = 500
              res.end(JSON.stringify({ ok: false, error: 'Write failed' }))
              return
            }
          } catch {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }))
            return
          }
          // Write succeeded — respond before the best-effort SSE broadcast so a
          // scanAndMerge/broadcastSSE failure cannot misreport a persisted event as a 400.
          res.end(JSON.stringify({ ok: true, event: eventName, agents: agents.length }))
          // Skip the broadcast scan when no SSE clients are connected (see POST handler).
          if (sseClients.size > 0) {
            try {
              const sseData = scanAndMerge(path.dirname(statusPath), PROJECT_ROOT)
              if (sseData) broadcastSSE(sseData)
            } catch {}
          }
        })
      })

      server.middlewares.use('/api/health', (req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        const allowedH = getAllowedOriginHeader(req.headers.origin, apiConfig)
        if (allowedH) res.setHeader('Access-Control-Allow-Origin', allowedH)
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
        res.setHeader('Vary', 'Origin')
        if (req.method === 'OPTIONS') {
          if (!isAllowedOrigin(req.headers.origin, apiConfig)) {
            res.statusCode = 403; res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' })); return
          }
          res.setHeader('Access-Control-Max-Age', '600')
          res.statusCode = 204; res.end(); return
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.setHeader('Allow', 'GET, HEAD, OPTIONS')
          res.statusCode = 405; res.end(JSON.stringify({ error: 'Method not allowed' })); return
        }
        const stats = getSessionStats(path.dirname(statusPath), PROJECT_ROOT, PACKAGED_HOOK_VERSION)
        res.end(JSON.stringify({ ok: true, uptime: Math.floor(process.uptime()), ...stats }))
      })

      // Sweep rate-limiter map so it doesn't grow unbounded under IP rotation.
      const rlSweep = setInterval(() => {
        const cutoff = Date.now() - RATE_WINDOW
        for (const [ip, ts] of postCounts) {
          const fresh = ts.filter(t => t >= cutoff)
          if (fresh.length === 0) postCounts.delete(ip)
          else postCounts.set(ip, fresh)
        }
      }, 600_000)
      if (rlSweep.unref) rlSweep.unref()
      if (server.httpServer) {
        server.httpServer.once('close', () => clearInterval(rlSweep))
      } else {
        process.once('exit', () => clearInterval(rlSweep))
      }
    }
  }
}

// ─── Zero-config fallback: watch ~/.claude/office-status.json + project files ───
// When hooks aren't installed (e.g. worktree, new setup), the office can still
// detect development activity by watching file changes via Vite's built-in watcher.

function fileWatcherFallbackPlugin() {
  const statusPath = STATUS_PATH
  const DEBOUNCE_MS = 1500
  const recentEdits = new Map()  // role → { file, time }

  // Map file path/extension to agent roles (test/spec checked first)
  function fileToRole(file) {
    if (/\.(test|spec)\./i.test(file)) return 'qa'
    if (/tests?[/\\]/i.test(file)) return 'qa'
    if (/\.(jsx?|tsx?|vue|svelte)$/i.test(file)) return 'dev'
    if (/\.(css|scss|less|tailwind)/i.test(file)) return 'dev'
    if (/\.(json|ya?ml|toml|env)/i.test(file)) return 'ops'
    if (/\.(md|txt|doc)/i.test(file)) return 'res'
    return 'dev'
  }

  function shortName(filePath) {
    return path.basename(filePath)
  }

  function writeStatus(role, file) {
    const now = Date.now()
    // Per-role debounce (so editing test + src simultaneously both register)
    const last = recentEdits.get(role)
    if (last && now - last.time < DEBOUNCE_MS) return

    // Don't write when hooks are actively running. Hooks write to office-status-<slug>.json,
    // not this bare file. scanAndMerge's strict-pass exclusion is the real dedup, but
    // skipping writes reduces filesystem noise and unnecessary SSE broadcasts.
    try {
      const hookDir = path.dirname(statusPath)
      const hookFiles = fs.readdirSync(hookDir)
      for (const f of hookFiles) {
        if (!/^office-status-.+\.json$/.test(f)) continue
        try {
          const d = JSON.parse(fs.readFileSync(path.join(hookDir, f), 'utf-8'))
          if (d.source !== 'file-watcher' && d._seq && now - parseInt(d._seq, 10) < HOOK_ACTIVE_MS) return
        } catch {}  // file may have been deleted/truncated between readdir and read
      }
    } catch {}
    // Also skip if a recent non-file-watcher write was made to the bare file (curl/API/webhook).
    // Window matches FALLBACK_PROTECT_MS (not a short 10s) — a 10s window let this fallback
    // overwrite a webhook/API-set status (e.g. a CI "build failed" blocked state) well before
    // it actually went stale, since prod (server.mjs) has no fallback at all and simply leaves
    // such a status in place until the real stale window elapses.
    try {
      const existing = JSON.parse(fs.readFileSync(statusPath, 'utf-8'))
      if (existing.source && existing.source !== 'file-watcher' && existing._seq
          && now - parseInt(existing._seq, 10) < FALLBACK_PROTECT_MS) return
    } catch {}

    recentEdits.set(role, { file, time: now })

    // Build agents list from all recent edits (within 15s)
    const agents = []
    for (const [r, entry] of recentEdits) {
      if (now - entry.time < 15000) {
        agents.push({ role: r, task: 'Edit', status: 'working', label: `✏️ ${shortName(entry.file)}` })
      } else {
        recentEdits.delete(r)
      }
    }

    const output = {
      _seq: nextSeq(),
      type: 'office-status',
      agents,
      activeCount: agents.length,
      source: 'file-watcher',
    }

    try {
      const dir = path.dirname(statusPath)
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      atomicWrite(statusPath, JSON.stringify(output, null, 2))
    } catch {}
  }

  // Extra chokidar ignore for the project tree, filled in by configureServer below. The
  // array is read when Vite creates its watcher, before the project root is added to it.
  let ignoreInProject = () => false

  return {
    name: 'office-file-watcher-fallback',
    config() {
      if (FILE_WATCHER_DISABLED) return
      return { server: { watch: { ignored: [(file) => ignoreInProject(file)] } } }
    },
    configureServer(server) {
      // Measurement runs opt out entirely: see OFFICE_DISABLE_FILE_WATCHER above.
      if (FILE_WATCHER_DISABLED) return
      // officeStatusPlugin once extended this SAME shared chokidar watcher to cover STATUS_DIR
      // (~/.claude by default; it now uses its own non-recursive fs.watch), and a status dir
      // can still sit inside a watched tree. Without a project-root check here, any write
      // under such a STATUS_DIR (a Claude Code transcript
      // projects/**/<uuid>.jsonl, a debug/*.txt log, etc.) reaches this handler too and gets
      // misread as a project source edit, fabricating a fake agent status with no `_cwd` that
      // then shows up in ANY project's office (scanSessions.mjs's strict pass admits a bare,
      // no-_cwd office-status.json unconditionally). Only react to edits actually inside the
      // project this dev server is serving.
      // The user's project, NOT server.config.root: started through bin/cli.js the Vite root
      // is the package folder, where the user never edits anything.
      const projectRoot = path.resolve(PROJECT_ROOT)
      const viteRoot = path.resolve(server.config.root)
      const projectRootLower = isWin ? projectRoot.toLowerCase() : projectRoot
      function isUnderProjectRoot(file) {
        const resolved = path.resolve(file)
        const cmp = isWin ? resolved.toLowerCase() : resolved
        return cmp === projectRootLower || cmp.startsWith(projectRootLower + path.sep)
      }
      // Also exclude STATUS_DIR explicitly, even when it happens to live INSIDE the project
      // root (e.g. a relative OFFICE_STATUS_DIR) — isUnderProjectRoot alone would admit it.
      const statusDirResolved = path.resolve(path.dirname(statusPath))
      const statusDirLower = isWin ? statusDirResolved.toLowerCase() : statusDirResolved
      function isUnderStatusDir(file) {
        const resolved = path.resolve(file)
        const cmp = isWin ? resolved.toLowerCase() : resolved
        return cmp === statusDirLower || cmp.startsWith(statusDirLower + path.sep)
      }
      // Ignored path segments, matched against the path RELATIVE TO projectRoot (not the
      // absolute path) — an absolute-path substring test false-matches any project whose
      // ancestor directories happen to contain one of these names anywhere above the root
      // (e.g. EVERY project checked out under a `.claude/worktrees/**` path, including this
      // repo's own convention — the fallback was silently dead for all of them), and also
      // false-matches a real source file like "distance.js" containing "dist" as a substring.
      // Segment equality avoids both: only an exact path COMPONENT ('node_modules', 'dist',
      // '.git', '.claude') inside the project is skipped.
      const IGNORED_SEGMENTS = new Set(['node_modules', 'dist', '.git', '.claude'])
      function hasIgnoredSegment(resolvedFile) {
        return path.relative(projectRoot, resolvedFile).split(path.sep).some((seg) => IGNORED_SEGMENTS.has(seg))
      }
      // Vite's watcher covers only its own root, so add the project when it lies elsewhere.
      // Never the home folder, a filesystem root or anything above the home folder: a
      // recursive watch over those stalls the server.
      const homeFromProject = path.relative(projectRoot, os.homedir())
      const tooBroad = !homeFromProject.startsWith('..') && !path.isAbsolute(homeFromProject)
      const isInside = (dir, file) => {
        const rel = path.relative(dir, file)
        return !rel.startsWith('..') && !path.isAbsolute(rel)
      }
      if (tooBroad) {
        console.warn('  File watcher: not watching a project folder that contains the home folder.')
      } else if (!isInside(viteRoot, projectRoot)) {
        ignoreInProject = (file) => {
          const resolved = path.resolve(file)
          if (resolved === projectRoot || !isInside(projectRoot, resolved) || isInside(viteRoot, resolved)) return false
          if (hasIgnoredSegment(resolved) || isUnderStatusDir(resolved)) return true
          // A link could lead anywhere, the status dir included.
          try { return fs.lstatSync(resolved).isSymbolicLink() } catch { return false }
        }
        server.watcher.add(projectRoot)
      }

      // Watch project source files for changes
      const onFallbackChange = (file) => {
        if (!isUnderProjectRoot(file)) return
        if (isUnderStatusDir(file)) return
        if (hasIgnoredSegment(path.resolve(file))) return
        if (file.includes('office-status')) return
        const role = fileToRole(file)
        writeStatus(role, file)
      }
      server.watcher.on('change', onFallbackChange)
      server.httpServer?.on('close', () => server.watcher.off('change', onFallbackChange))
    }
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), officeStatusPlugin(), fileWatcherFallbackPlugin()],
  server: {
    strictPort: true,
    // Vite registers its own permissive-loopback CORS middleware BEFORE plugin middlewares,
    // so it always answers OPTIONS preflights itself and unconditionally adds
    // Access-Control-Allow-Origin for loopback GETs — both bypass this file's own
    // isAllowedOrigin/OFFICE_API_ALLOWED_ORIGINS logic, which is the one that matches
    // server.mjs (production). Disabling Vite's cors here makes the plugin logic the sole
    // authority in dev too, same as prod.
    cors: false,
    // Maps OFFICE_ALLOWED_HOSTS into Vite's own Host-header check (see ALLOWED_HOSTS_ENV
    // above). Omitted (not merely `[]`) when unset so Vite's own default is truly unchanged
    // rather than an explicit empty array that happens to equal it.
    ...(ALLOWED_HOSTS_ENV.length > 0 ? { allowedHosts: ALLOWED_HOSTS_ENV } : {}),
  },
  build: {
    rollupOptions: {
      // One self-contained bundle: the office is embedded as a single <script>, so a
      // code-split chunk graph would just add fetches. `inlineDynamicImports` was the old
      // spelling of this and Rollup now warns that it is deprecated in favour of
      // `codeSplitting: false`; the emitted output is identical (verified: same single
      // dist/assets/index-*.js, same byte count).
      output: { codeSplitting: false }
    }
  }
})

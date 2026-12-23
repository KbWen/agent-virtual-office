/**
 * Shared session scan/dedup/merge pipeline for vite.config.mjs and server.mjs.
 *
 * Single source of truth for GET /api/status logic.
 *
 * Scan strategy:
 *   1. Strict pass  — sessions whose _cwd matches projectRoot; excludes file-watcher.
 *   2. Fallback pass — any non-stale session, including file-watcher (last resort for
 *      zero-config users who haven't installed hooks yet).
 * Dedup:
 *   Remove bare office-status.json when it is a _seq-duplicate of a slugged session.
 *   Keyed by filename (not slug) so a branch literally named "main" does not collide
 *   with the bare file.
 * Merge:
 *   Single session → pass-through.
 *   Multi-session  → one representative (most urgent) agent per session.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { OBSERVED_ACTIVITY_TTL_MS, VALID_ROLES as ROLE_IDS } from '../utils/statusContract.mjs'

const STATUS_FILE_RE = /^office-status(-[^.]+)?\.json$/
const isWin = process.platform === 'win32'
const VALID_ROLES = new Set(ROLE_IDS)
const VALID_SOURCE_STATUSES = new Set(['idle', 'working', 'thinking', 'blocked', 'done', 'planning', 'awaiting-approval'])

// Shared TTL constants — keep in sync between scanAndMerge and getSessionStats.
// STALE_MS is exported: vite.config.mjs's dev-only file-watcher fallback reuses it as the
// overwrite-protection window against a webhook/API-set status, so a fallback write can never
// clobber a real status before scanAndMerge itself would call it stale.
export const STALE_MS = OBSERVED_ACTIVITY_TTL_MS // sessions older than 5 min are stale
const FUTURE_MS = 300_000  // sessions more than 5 min in the future are implausible (NTP jump)
// A fully-finished session's only representative is 'done'. Render that terminal "wrapping up"
// beat for this long, then drop it — instead of letting the sprite loiter until STALE_MS (5 min)
// as a motionless green corpse. Multi-worktree finish-waves otherwise stack several dead sprites
// on the floor, exactly the clutter the REDUCE bias exists to avoid (panel review 2026-07-01).
const DONE_RENDER_MS = 45_000

function pathsEqual(a, b) {
  return isWin ? a.toLowerCase() === b.toLowerCase() : a === b
}

// ─── Same-repository membership (ADR-002 amendment 2026-12-16) ─────────────────
// A session working in a linked git worktree stamps `_cwd` with that worktree, not the
// project root. It belongs to the project when both checkouts share one git common dir
// (`<main>/.git`). Only absolute local paths are inspected — never UNC/device paths, so a
// crafted `_cwd` or `gitdir:` cannot make the server touch a network share — and results
// are cached briefly with a bounded size (the matcher runs per session file per scan).
const GIT_COMMON_TTL_MS = 30_000
const GIT_COMMON_CACHE_MAX = 256
const gitCommonCache = new Map()

function isLocalAbsolute(p) {
  return typeof p === 'string' && path.isAbsolute(p) && !p.startsWith('\\\\') && !p.startsWith('//')
}

function readGitCommonDir(dir) {
  const dotGit = path.join(dir, '.git')
  const st = fs.statSync(dotGit)
  let common
  if (st.isDirectory()) {
    common = dotGit
  } else if (st.isFile()) {
    const m = (readRegularFile(dotGit, MAX_GIT_POINTER_BYTES) ?? '').trim().match(/^gitdir:\s*(.+)$/)
    if (!m) return null
    const gitDir = path.resolve(dir, m[1].trim())
    if (!isLocalAbsolute(gitDir)) return null
    common = gitDir
    try { common = path.resolve(gitDir, (readRegularFile(path.join(gitDir, 'commondir'), MAX_GIT_POINTER_BYTES) ?? '').trim()) } catch { /* not a linked worktree */ }
    if (!isLocalAbsolute(common)) return null
  } else {
    return null
  }
  try { return fs.realpathSync.native(common) } catch { return path.resolve(common) }
}

export function gitCommonDirOf(dir, now = Date.now()) {
  if (!isLocalAbsolute(dir)) return null
  const key = path.resolve(dir)
  if (!isLocalAbsolute(key)) return null
  const hit = gitCommonCache.get(key)
  if (hit && now - hit.at < GIT_COMMON_TTL_MS) return hit.common
  let common = null
  try { common = readGitCommonDir(key) } catch { common = null }
  gitCommonCache.delete(key)
  if (gitCommonCache.size >= GIT_COMMON_CACHE_MAX) gitCommonCache.delete(gitCommonCache.keys().next().value)
  gitCommonCache.set(key, { common, at: now })
  return common
}

// Producers can stamp either the launch directory or its physical path. Resolve
// only the configured project, never a path supplied by another session. A linked
// worktree (or the main checkout) of the project's repository also matches.
export function projectMatcher(projectRoot) {
  const logical = path.resolve(projectRoot)
  let physical = logical
  try { physical = fs.realpathSync.native(logical) } catch { /* Keep literal matching for unavailable roots. */ }
  let rootCommon
  return cwd => {
    if (typeof cwd !== 'string' || !cwd.trim()) return false
    const candidate = path.resolve(cwd)
    if (pathsEqual(candidate, logical) || pathsEqual(candidate, physical)) return true
    if (rootCommon === undefined) rootCommon = gitCommonDirOf(logical)
    if (!rootCommon) return false
    const common = gitCommonDirOf(candidate)
    return !!common && pathsEqual(common, rootCommon)
  }
}

/**
 * The project directory that session files are matched against.
 *
 * Both servers are spawned by `bin/cli.js` with `cwd` set to the PACKAGE root (Vite must
 * resolve its own config and sources from there), so under `npx` the
 * process cwd is the npx cache directory — not the project the user launched us from.
 * Hooks stamp `_cwd` with the real project, so every hook file then looks foreign and is
 * filtered out, leaving only file-watcher fallback data. `bin/cli.js` forwards the invoking
 * cwd as OFFICE_PROJECT_ROOT; an explicitly set value wins (useful for multi-worktree
 * setups), and the process.cwd() default keeps `npm run dev` unchanged.
 *
 * MUST be used for BOTH the read sites (scanAndMerge/getSessionStats) and the write sites
 * that stamp `_cwd` on POSTed payloads — a root that differs between the two makes the
 * server filter out its own writes.
 */
export function resolveProjectRoot(env = process.env, cwd = process.cwd()) {
  const override = env.OFFICE_PROJECT_ROOT
  return typeof override === 'string' && override.trim() !== ''
    ? path.resolve(override)
    : cwd
}

function hasValidBaseRole(role) {
  if (typeof role !== 'string' || role.length === 0) return false
  const sep = role.lastIndexOf('~')
  const base = sep === -1 ? role : role.slice(sep + 1)
  return VALID_ROLES.has(base)
}

function deriveObservedActivity(sessions, matchesProject, fromFallback, now) {
  if (fromFallback || sessions.length === 0) return null
  let oldestSeq = Infinity
  let sawUnknown = false
  let sawNotIdle = false

  for (const { data } of sessions) {
    if (!matchesProject(data._cwd) ||
      typeof data.source !== 'string' || !data.source || data.source === 'file-watcher') return null

    // normalizePost keeps its legacy renderer fallback (`idle`) for malformed POST
    // statuses. This deny-only server marker preserves that raw invalidity on disk.
    if (data._postStatusInvalid === true) sawUnknown = true

    const rawSeq = data._seq
    const seqText = typeof rawSeq === 'number' ? String(rawSeq) : rawSeq
    if (typeof seqText !== 'string' || !/^\d+$/.test(seqText)) return null
    const seq = Number(seqText)
    if (!Number.isSafeInteger(seq) || seq <= 0 || seq > now) return null
    const expiresAt = seq + OBSERVED_ACTIVITY_TTL_MS
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= now) return null
    if (seq < oldestSeq) oldestSeq = seq

    if (Object.prototype.hasOwnProperty.call(data, 'helpers')) {
      if (!Array.isArray(data.helpers)) sawUnknown = true
      else if (data.helpers.length > 0) sawNotIdle = true
    }
    if (!Array.isArray(data.agents) || data.agents.length === 0) {
      sawUnknown = true
      continue
    }
    for (const agent of data.agents) {
      if (!agent || typeof agent !== 'object' || !hasValidBaseRole(agent.role) ||
        !VALID_SOURCE_STATUSES.has(agent.status)) {
        sawUnknown = true
        continue
      }
      if (agent.status !== 'idle') sawNotIdle = true
    }
  }

  const expiresAt = oldestSeq + OBSERVED_ACTIVITY_TTL_MS
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + OBSERVED_ACTIVITY_TTL_MS) return null
  return {
    state: sawNotIdle ? 'not-idle' : sawUnknown ? 'unknown' : 'all-idle',
    expiresAt,
  }
}

// ─── bounded reads ────────────────────────────────────────────────────────
// A FIFO blocks the event loop and a huge file bloats the server, so only regular files up to a
// size cap are read. The largest status file a producer can write (8 roles and 64 helpers, every
// 200-character field escaped) is about 150 KB; 1 MiB leaves room.
export const MAX_STATUS_FILE_BYTES = 1024 * 1024
const MAX_GIT_POINTER_BYTES = 8192
// O_NONBLOCK: opening a FIFO that has no writer would otherwise block (absent on Windows).
const READ_FLAGS = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0)

let skipLogged = false
function logSkippedOnce() {
  if (skipLogged) return
  skipLogged = true
  console.warn('  Skipped a status or git file that is not a regular file or is too large; further cases are not logged.')
}

/**
 * The file's text, or null when it is not a regular file of at most maxBytes (checked on the
 * opened handle, so a swapped path cannot get past). Links are followed. Throws like fs on I/O errors.
 */
export function readRegularFile(file, maxBytes = MAX_STATUS_FILE_BYTES) {
  const fd = fs.openSync(file, READ_FLAGS)
  try {
    const st = fs.fstatSync(fd)
    if (!st.isFile() || st.size > maxBytes) { logSkippedOnce(); return null }
    const buffer = Buffer.alloc(st.size)
    let length = 0
    while (length < buffer.length) {
      const read = fs.readSync(fd, buffer, length, buffer.length - length, null)
      if (read === 0) break
      length += read
    }
    return buffer.toString('utf-8', 0, length)
  } finally {
    fs.closeSync(fd)
  }
}

// ─── mtime-based parse cache ──────────────────────────────────────────────
// scanAndMerge runs on every GET /api/status poll, every SSE connect, and every
// file-watcher debounce. It used to readFileSync + JSON.parse EVERY status file on
// EVERY call. In the typical case — one active worktree — a single edit changes one
// file, yet all the others were re-read and re-parsed for nothing.
//
// Root-cause fix: cache parsed payloads keyed on (mtimeMs, size). A statSync is far
// cheaper than readFileSync+JSON.parse (no buffer allocation, no UTF-8 decode, no JSON
// parse). When a file's stat signature is unchanged since the last scan, reuse the
// cached parsed object — turning per-call work from O(all sessions) into O(changed
// sessions). Atomic rename writes always bump mtime; size is a second discriminator so
// a same-coarse-tick rewrite of different length is still detected.
const _parseCache = new Map()  // fullPath -> { mtimeMs, size, parsed }
const PARSE_CACHE_MAX = 256

/**
 * Read + parse a status file with an mtime/size cache. Returns the parsed object,
 * or null when the file cannot be stat'd / read / parsed (caller skips it — same as
 * the previous inline try/catch `continue`). The returned object is the SHARED cached
 * instance — callers MUST treat it as read-only (scanAndMerge already only spreads /
 * reads fields, never mutates a session's `data`).
 */
function readSessionFileCached(fullPath) {
  let st
  try {
    st = fs.statSync(fullPath)
  } catch {
    return null  // file vanished between readdir and stat
  }
  // Every producer stamps _seq when it writes, so a file not modified within the stale window
  // cannot be fresh: skip it before reading, and keep it out of the cache.
  if (Date.now() - st.mtimeMs > STALE_MS) {
    _parseCache.delete(fullPath)
    return null
  }
  const cached = _parseCache.get(fullPath)
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.parsed
  }
  // Not even opened: opening a device file can have side effects of its own.
  if (!st.isFile() || st.size > MAX_STATUS_FILE_BYTES) {
    logSkippedOnce()
    _parseCache.delete(fullPath)
    return null
  }
  let parsed
  try {
    parsed = JSON.parse(readRegularFile(fullPath))  // null (swapped since the stat) parses to null
  } catch {
    // Drop any stale cache entry for this path; a malformed file is re-read next call
    // (malformed files are the rare exception, not the hot path — not worth caching).
    _parseCache.delete(fullPath)
    return null
  }
  // Bounded prune: worktree count is realistically small (<30); 256 is generous head-
  // room. When exceeded, clear the whole cache — a cold rebuild costs one normal scan
  // and keeps the map from growing unbounded as transient worktree slugs come and go.
  if (_parseCache.size >= PARSE_CACHE_MAX) _parseCache.clear()
  _parseCache.set(fullPath, { mtimeMs: st.mtimeMs, size: st.size, parsed })
  return parsed
}

/**
 * Newest `_seq` of this project's slugged session files (0 = none). A watcher file written
 * before that session reaches STALE_MS was hidden by it, and must not surface afterwards
 * (AVO-250). Only files changed within 2 x STALE_MS can matter: an older session expired
 * before any watcher file that is still fresh was written.
 */
export function latestHookSeq(dir, matchesProject, now = Date.now()) {
  let files
  try { files = fs.readdirSync(dir) } catch { return 0 }  // no status dir: no sessions
  let latest = 0
  for (const file of files) {
    if (file === 'office-status.json' || !STATUS_FILE_RE.test(file)) continue
    try {
      const fullPath = path.join(dir, file)
      const stat = fs.statSync(fullPath)
      if (!stat.isFile() || now - stat.mtimeMs > 2 * STALE_MS) continue  // reading a pipe would never return
      const data = JSON.parse(fs.readFileSync(fullPath, 'utf-8'))
      if (data.source === 'file-watcher' || !data._cwd || !matchesProject(data._cwd)) continue
      const seq = parseInt(data._seq, 10)
      if (seq > latest && seq <= now + FUTURE_MS) latest = seq
    } catch { /* vanished or half-written: the live pass skips it too */ }
  }
  return latest
}

/**
 * Scan, dedup, and merge all active session files.
 *
 * @param {string} dir         - Directory to scan (usually ~/.claude/)
 * @param {string} projectRoot - CWD of the serving process (for strict matching)
 * @returns {object|null}      - Merged status payload, or null if nothing active
 */
export function scanAndMerge(dir, projectRoot) {
  const now = Date.now()
  const sessions = []
  let fromFallback = false
  const matchesProject = projectMatcher(projectRoot)

  function scanDir(strict) {
    if (!fs.existsSync(dir)) return
    let files
    try { files = fs.readdirSync(dir) } catch { return }  // dir is a file or permission denied
    for (const file of files) {
      if (!STATUS_FILE_RE.test(file)) continue
      try {
        const parsed = readSessionFileCached(path.join(dir, file))
        if (!parsed) continue  // unreadable / unparsable — skip (cache miss returns null)
        const seq = parseInt(parsed._seq, 10)
        // Skip stale or implausibly far future (e.g. NTP jump)
        if (!seq || now - seq > STALE_MS || seq > now + FUTURE_MS) continue
        if (strict) {
          if (parsed._cwd && !matchesProject(parsed._cwd)) continue
          if (!parsed._cwd && file !== 'office-status.json') continue
          // File-watcher fires on every JS edit — exclude from strict to avoid
          // polluting multi-session views. Fallback pass includes it as last resort.
          if (parsed.source === 'file-watcher') continue
        } else {
          // Fallback: include file-watcher and the no-_cwd bare file, but exclude:
          // 1. Sessions from a different project (explicit _cwd set but doesn't match)
          // 2. Slugged files with no _cwd that strict mode excluded — they are from old
          //    hook versions or foreign tools and would suppress _hint:'no-hooks'.
          if (parsed._cwd && !matchesProject(parsed._cwd)) continue
          if (!parsed._cwd && file !== 'office-status.json' && parsed.source !== 'file-watcher') continue
        }
        const slug = file === 'office-status.json'
          ? 'main'
          : file.replace(/^office-status-/, '').replace(/\.json$/, '')
        sessions.push({ slug, file, data: parsed })
      } catch {}
    }
  }

  scanDir(true)
  if (sessions.length === 0) {
    fromFallback = true
    scanDir(false)
    // The strict pass is empty, so any session of this project has expired by now.
    if (sessions.some(s => s.data.source === 'file-watcher')) {
      const hookSeq = latestHookSeq(dir, matchesProject, now)
      if (hookSeq) {
        const hidden = s => s.data.source === 'file-watcher' && parseInt(s.data._seq, 10) <= hookSeq + STALE_MS
        for (let i = sessions.length - 1; i >= 0; i--) if (hidden(sessions[i])) sessions.splice(i, 1)
      }
    }
  }

  if (sessions.length === 0) return null

  // Dedup: bare office-status.json is a hook duplicate when its _seq is within 2s
  // of any slugged session. Use file name as key (not slug) so branch="main" is safe.
  // Only apply timing dedup when the bare file was written by the hook (source='claude-cli');
  // POST/API writes are independent sessions and must not be dropped by timing proximity.
  if (sessions.length > 1) {
    const bareIdx = sessions.findIndex(s => s.file === 'office-status.json')
    if (bareIdx !== -1 && sessions[bareIdx].data.source === 'claude-cli') {
      const bareSeq = parseInt(sessions[bareIdx].data._seq, 10) || 0
      const bareWorkflow = sessions[bareIdx].data.workflow
      const isDup = sessions.some((s, i) =>
        i !== bareIdx && Math.abs((parseInt(s.data._seq, 10) || 0) - bareSeq) < 2000)
      const hasUniqueWorkflow = bareWorkflow &&
        !sessions.some((s, i) => i !== bareIdx && s.data.workflow === bareWorkflow)
      if (isDup && !hasUniqueWorkflow) sessions.splice(bareIdx, 1)
    }
  }

  if (sessions.length === 0) return null

  // C1: sort sessions deterministically before merging so JSON output is stable
  // (fs.readdirSync order is platform-dependent — unstable order → different JSON hash → no 304)
  sessions.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))

  // Derive trust separately from representative selection: multi-session rendering may
  // intentionally produce no sprites for idle agents, while the source snapshot remains
  // useful evidence when every contributing file is explicitly scoped and fresh.
  const observedActivity = deriveObservedActivity(sessions, matchesProject, fromFallback, now)

  let merged
  if (sessions.length === 1) {
    merged = { ...sessions[0].data }
    delete merged._cwd
    merged.sessionSlug = sessions[0].slug // as in the multi-session `slug~role`, never from the file
    // parentId is server-owned (multi-session only); never take it from a session file.
    if (Array.isArray(merged.helpers)) {
      merged.helpers = merged.helpers.map(h => {
        if (!h || typeof h !== 'object') return h
        const helper = { ...h }
        delete helper.parentId
        return helper
      })
    }
  } else {
    const LIVE_STATUSES = new Set(['blocked', 'awaiting-approval', 'working', 'planning'])
    const PRI = { blocked: 0, 'awaiting-approval': 1, working: 2, planning: 3, done: 4 }
    const allAgents = []
    let workflow = null
    for (const { slug, data } of sessions) {
      // Pick the single most urgent agent from this session. Between equally urgent ones the
      // role that leads helpers wins, so they keep a lead on screen; then role, so the sort is
      // stable across calls (C1).
      const leads = new Set((Array.isArray(data.helpers) ? data.helpers : []).map(h => h?.parentRole))
      // `agents` is only validated to be JSON-parseable upstream, never schema-checked, so a
      // corrupt / old-hook-version / foreign-tool file can carry a truthy NON-ARRAY value
      // (string/number/object). `(data.agents || [])` let that through to `.filter` and threw
      // a TypeError that crashed the server at the unguarded SSE-connect + watch-debounce
      // callers. Array.isArray is the precise guard — a non-array session contributes no agent.
      const pick = (Array.isArray(data.agents) ? data.agents : [])
        .filter(a => a && typeof a === 'object' && hasValidBaseRole(a.role) && typeof a.status === 'string' && Object.prototype.hasOwnProperty.call(PRI, a.status))
        .sort((a, b) => {
          const pd = (PRI[a.status] ?? 9) - (PRI[b.status] ?? 9)
          return pd || leads.has(b.role) - leads.has(a.role) || (a.role < b.role ? -1 : a.role > b.role ? 1 : 0)
        })[0]
      if (pick && typeof pick.role === 'string') {
        // Terminal 'done' representatives render only for DONE_RENDER_MS (a brief "just
        // finished" beat), then drop — so a finished session's sprite doesn't loiter for
        // the full STALE_MS. Live statuses are unaffected; idle is already filtered above.
        if (pick.status === 'done' && (now - (parseInt(data._seq, 10) || 0)) > DONE_RENDER_MS) continue
        // Only adopt workflow from a LIVE session. Done terminal sessions still render (for
        // the window above) but must not become a phantom active banner.
        if (!workflow && LIVE_STATUSES.has(pick.status) && data.workflow) workflow = data.workflow
        allAgents.push({ ...pick, role: `${slug}~${pick.role}`, session: slug })
      }
    }
    // C2: _seq is the max child _seq so the client's lastAppliedSeq stale-drop guard
    // stays armed during multi-session. A session exit can transiently lower _seq, but
    // the remaining session's next write advances it again within seconds. Colon-joined
    // strings fail the /^\d+$/ guard in inferStatus.js and silently disarm it entirely.
    // Plain loop instead of Math.max(...sessions.map(...)) — avoids the intermediate
    // mapped array and the argument-spread, both in the GET/SSE hot path.
    let maxSeqNum = 0
    for (const { data } of sessions) {
      const s = parseInt(data._seq, 10) || 0
      if (s > maxSeqNum) maxSeqNum = s
    }
    const maxSeq = String(maxSeqNum)
    let activeCount = 0
    for (const a of allAgents) if (LIVE_STATUSES.has(a.status)) activeCount++
    merged = {
      _seq: maxSeq,
      type: 'office-status',
      agents: allAgents,
      activeCount,
      workflow,
      source: 'multi-session',
      sessionCount: sessions.length,
    }
    // M6: carry forward mood from the most-recent *active* session that has one.
    // Restrict to sessions that contributed an active agent — same rationale as workflow:
    // a finished session (all agents done) must not inject its mood over an unrelated active
    // session whose own agents carry no mood of their own.
    const activeSlugs = new Set()
    for (const a of allAgents) if (LIVE_STATUSES.has(a.status)) activeSlugs.add(a.session)
    const moodSession = [...sessions]
      .filter(s => activeSlugs.has(s.slug))
      .sort((a, b) => (parseInt(b.data._seq, 10) || 0) - (parseInt(a.data._seq, 10) || 0))
      .find(s => s.data.mood)
    if (moodSession) {
      merged.mood = moodSession.data.mood
      if (moodSession.data.moodDuration != null) merged.moodDuration = moodSession.data.moodDuration
    }
    // AVO-108 / AVO-102: carry token usage + effort from the most-recent active session too,
    // mirroring mood — otherwise the token meter / thinking aura freeze at a stale value across
    // multiple concurrent worktrees (the single-session path passes them through via the spread).
    const recentActive = [...sessions]
      .filter(s => activeSlugs.has(s.slug))
      .sort((a, b) => (parseInt(b.data._seq, 10) || 0) - (parseInt(a.data._seq, 10) || 0))
    const tokSession = recentActive.find(s => s.data.tokens)
    if (tokSession) merged.tokens = tokSession.data.tokens
    const effSession = recentActive.find(s => s.data.effort)
    if (effSession) merged.effort = effSession.data.effort
    // AVO-helpers: concatenate helpers from all RECENT ACTIVE sessions, filter to well-formed
    // entries, de-dupe by id, and cap at 64. helpers are hook-produced (not POST-settable);
    // no restriction to activeSlugs — helpers may be emitted by any non-stale session.
    const seenHelperIds = new Set()
    const allHelpers = []
    for (const { slug, data } of sessions) {
      if (!Array.isArray(data.helpers)) continue
      for (const h of data.helpers) {
        if (!h || typeof h !== 'object') continue
        if (typeof h.id !== 'string' || !h.id) continue
        if (typeof h.parentRole !== 'string' || !VALID_ROLES.has(h.parentRole)) continue
        if (seenHelperIds.has(h.id)) continue
        seenHelperIds.add(h.id)
        // parentId names this session's lead. If that character is not in the office, the
        // client draws nothing rather than hang the helper on another session's role.
        const entry = { id: h.id, parentRole: h.parentRole, parentId: `${slug}~${h.parentRole}` }
        if (typeof h.label === 'string') entry.label = h.label
        allHelpers.push(entry)
        if (allHelpers.length >= 64) break
      }
      if (allHelpers.length >= 64) break
    }
    // Always assign merged.helpers — even when empty — so an explicit cleared state
    // (all subagent helpers finished) propagates on the next tick instead of lingering
    // up to TTL (~60 s). A missing field is treated as "no information" by ingestion;
    // an explicit [] is treated as "cleared". Asymmetry with single-session (which
    // passes helpers through via spread, including absence) is intentional: the multi-
    // session path is the only place that aggregates across subagents and must own the
    // cleared signal.
    merged.helpers = allHelpers
  }

  // Zero-config signal: all data comes from file-watcher, meaning hooks aren't installed yet.
  if (fromFallback && sessions.every(s => s.data.source === 'file-watcher')) {
    merged._hint = 'no-hooks'
  }

  // A source file is never allowed to supply this server-owned summary. Recompute it
  // from the accepted scan inputs and attach it only when those inputs support a claim.
  delete merged.observedActivity
  delete merged._postStatusInvalid
  if (observedActivity) merged.observedActivity = observedActivity

  return merged
}

const PACKAGED_HOOK_PATH = new URL('../../public/hooks/office-status-hook.js', import.meta.url)

/** HOOK_VERSION of the Claude Code hook shipped with this package, or null if unreadable. */
export function readPackagedHookVersion(hookPath = fileURLToPath(PACKAGED_HOOK_PATH)) {
  try {
    const source = fs.readFileSync(hookPath, 'utf-8')
    return source.match(/(?:const|var|let) HOOK_VERSION\s*=\s*['"]([0-9]+\.[0-9]+\.[0-9]+)['"]/)?.[1] ?? null
  } catch (err) {
    console.warn(`  Health: packaged hook version unreadable (${err.code || err.message}).`)
    return null
  }
}

function compareVersions(a, b) {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] || 0) - (y[i] || 0)
    if (diff) return diff
  }
  return 0
}

// /home, /Users, one user's folder in them, or /root; optionally behind a drive letter or a UNC
// share, under /var, /export or /data (Fedora Atomic), or under a WSL or Git Bash drive mount.
const PROFILE_DIR_RE = /^(?:[A-Za-z]:|\\\\[^\\]+\\[^\\]+)?(?:[\\/](?:var|export|data)(?=[\\/]home)|(?:[\\/](?:mnt|cygdrive))?[\\/][a-z](?=[\\/]users))?[\\/](?:(?:home|users)(?:[\\/][^\\/]+)?|root|var[\\/]roothome)[\\/]*$/i

// Folder name the health response may show, or null when the root is the home folder or above
// it: that base name is the user name (or says nothing), and the response reaches the LAN.
function watchedName(projectRoot) {
  const real = p => {
    try { return fs.realpathSync.native(p) } catch { return path.resolve(p) }  // missing: literal path
  }
  const fromRoot = path.relative(real(projectRoot), real(os.homedir()))
  const holdsHome = fromRoot !== '..' && !fromRoot.startsWith(`..${path.sep}`) && !path.isAbsolute(fromRoot)
  if (holdsHome) return null
  // In a container the root is a host path: os.homedir() cannot name the host's home, and a
  // Windows path arrives joined onto the container cwd, where `/` basename keeps all of it.
  const windows = projectRoot.match(/(?:^|\/)([A-Za-z]:(?:[\\/].*)?|\\\\[^\\/]+\\.*)$/)?.[1]
  const shown = windows ?? path.resolve(projectRoot)
  if (PROFILE_DIR_RE.test(shown)) return null
  return (windows ? path.win32 : path).basename(shown) || null
}

/**
 * Lightweight stats for /api/health — does not do the full merge.
 * The response reaches LAN clients, so it carries counts and one folder base name only:
 * no path and no other project's name.
 *
 * @param {string} dir
 * @param {string} projectRoot
 * @param {string|null} [packagedHookVersion]
 * @returns {{ hookSessionCount: number, fileWatcherPresent: boolean, watching: string|null,
 *   hook: { packaged: string|null, seen: string|null, outdated: boolean },
 *   skipped: { otherProject: number, futureClock: number } }}
 */
export function getSessionStats(dir, projectRoot, packagedHookVersion = null) {
  const now = Date.now()
  let hookSessionCount = 0
  let fileWatcherPresent = false
  let seen = null  // lowest version among the Claude hook's files; 'unversioned' is lowest of all
  const skipped = { otherProject: 0, futureClock: 0 }
  let files = []
  try { files = fs.readdirSync(dir) } catch { /* no status dir yet: nothing to count */ }
  const matchesProject = projectMatcher(projectRoot)
  for (const file of files) {
    if (!STATUS_FILE_RE.test(file)) continue
    try {
      const parsed = readSessionFileCached(path.join(dir, file))
      if (!parsed) continue  // shared mtime/size cache — skip unreadable or old files
      const seq = parseInt(parsed._seq, 10)
      if (!seq || now - seq > STALE_MS) continue
      const fileWatcher = parsed.source === 'file-watcher'
      const mine = matchesProject(parsed._cwd) || (!parsed._cwd && file === 'office-status.json')
      if (!fileWatcher && parsed._cwd && !mine) { skipped.otherProject++; continue }
      if (seq > now + FUTURE_MS) {
        if (fileWatcher || mine) skipped.futureClock++
        continue
      }
      if (fileWatcher) {
        fileWatcherPresent = true
      } else if (mine) {
        hookSessionCount++
        if (parsed.source !== 'claude-cli' || seen === 'unversioned') continue
        const version = parsed._hookVersion
        if (typeof version !== 'string' || !/^\d+(\.\d+)*$/.test(version)) seen = 'unversioned'
        else if (seen === null || compareVersions(version, seen) < 0) seen = version
      }
    } catch {}
  }
  const outdated = !!packagedHookVersion && seen !== null &&
    (seen === 'unversioned' || compareVersions(seen, packagedHookVersion) < 0)
  return {
    hookSessionCount,
    fileWatcherPresent,
    watching: watchedName(projectRoot),
    hook: { packaged: packagedHookVersion, seen, outdated },
    skipped,
  }
}

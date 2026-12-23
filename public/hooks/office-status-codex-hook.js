#!/usr/bin/env node
'use strict'

// Native Codex lifecycle adapter. This intentionally keeps only one root-thread
// representative and writes through the existing Codex status normalizer.
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { normalizeCodexStatusPayload } = require('./office-status-codex.js')

const MAX_INPUT_BYTES = 64 * 1024
const MAX_SESSION_ID_LENGTH = 1024
const LOCK_WAIT_MS = 400
const LOCK_STALE_MS = 10_000
// Windows AV/indexers hold a handle for a moment. 3 × 15 ms stays far inside the 2 s hook timeout.
const TRANSIENT_CODES = new Set(['EBUSY', 'EPERM', 'EACCES'])
const RETRIES = 3
const RETRY_WAIT_MS = 15
const DISPLACED_LOCK_NAME = /^\.office-status-codex-hook-[0-9a-f]{24}\.lock\.stale\.\d+\.[0-9a-f]{12}$/
const sleepBuffer = new Int32Array(new SharedArrayBuffer(4))
let lastSeq = 0
const VALID_ROLES = ['pm', 'arch', 'dev', 'qa', 'ops', 'res', 'gate', 'designer']

function retryTransient(fn) {
  for (let attempt = 0; ; attempt++) {
    try { return fn() } catch (error) {
      if (attempt >= RETRIES || !TRANSIENT_CODES.has(error && error.code)) throw error
      Atomics.wait(sleepBuffer, 0, 0, RETRY_WAIT_MS)
    }
  }
}

function fixedDiagnostic() {
  process.stderr.write('office-status-codex-hook: event ignored\n')
}

function canonicalCwd(value) {
  if (typeof value !== 'string' || !value || value.includes('\0') || !path.isAbsolute(value)) return null
  try {
    const resolved = path.resolve(value)
    return fs.realpathSync.native(resolved)
  } catch {
    return null
  }
}

function identity(cwd, sessionId) {
  if (typeof sessionId !== 'string' || !sessionId.trim() || sessionId.length > MAX_SESSION_ID_LENGTH) return null
  const canonical = canonicalCwd(cwd)
  if (!canonical) return null
  const hashCwd = process.platform === 'win32' ? canonical.replace(/\\/g, '/').toLowerCase() : canonical
  const digest = crypto.createHash('sha256').update(`${hashCwd}\0${sessionId}`).digest('hex').slice(0, 24)
  return { cwd: canonical, digest }
}

function turnHash(value) {
  if (typeof value !== 'string' || !value || value.length > 2048 || /\s/.test(value)) return null
  return crypto.createHash('sha256').update(value).digest('hex')
}

function toolAssignment(name) {
  if (name === 'Bash' || name === 'PowerShell') return { role: 'ops', task: 'Run command' }
  if (name === 'apply_patch') return { role: 'dev', task: 'Edit files' }
  if (name === 'Read' || name === 'Grep' || name === 'Glob' || name === 'Search') return { role: 'res', task: 'Research code' }
  return { role: 'dev', task: 'Work on task' }
}

// ─── Token meter ───
// Same idea as readLatestTokenUsage in office-status-hook.js (a standalone copy: this
// script is installed into .codex/hooks/ without that file). The hook payload carries
// `transcript_path`, a rollout JSONL whose `event_msg` records of type `token_count` hold
// `info.last_token_usage` for the latest model request. Only the file tail is read.
// The tail starts at 64 KB and widens to 256 KB, then 1 MB, ONLY while no usage is found
// (a large tool output can follow the latest token_count) or, with no payload model, while
// no turn_context model is found yet. An explicit `tailBytes` reads exactly that window.
// Returns { ctx, out, model } or null; never throws.
//
// ctx = last_token_usage.input_tokens. In Codex (OpenAI convention) cached_input_tokens is
// a SUBSET of input_tokens: cached <= input and total = input + output held for all 1,339
// regular records in 1,347 real ones (Codex CLI 0.172), so cached is never added again.
// That is the prompt size of the latest request, the same quantity as the Claude meter's
// input + cache_creation + cache_read. The other 8 records follow a `compacted` record and
// carry only total_tokens (input = output = 0): Codex's own size of the compacted context.
// For those, ctx = total - output, so the meter drops after compaction instead of reading 0.
const TOKEN_TAIL_WINDOWS = [65536, 262144, 1048576]

function codexUsageTokens(u) {
  if (!u || typeof u !== 'object') return null
  const count = (v) => Number.isSafeInteger(v) && v >= 0 ? v : null
  const input = count(u.input_tokens)
  const out = count(u.output_tokens) ?? 0
  const total = count(u.total_tokens)
  const ctx = input ? input : total !== null && total > out ? total - out : 0
  return ctx > 0 || out > 0 ? { ctx, out } : null
}

function cleanModel(value) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : null
}

function readLatestCodexTokenUsage(transcriptPath, payloadModel, tailBytes) {
  // Local files only: a double-slash prefix is a UNC or device path.
  if (!transcriptPath || typeof transcriptPath !== 'string' || transcriptPath.includes('\0') ||
      !path.isAbsolute(transcriptPath) || /^[\\/]{2}/.test(transcriptPath)) return null
  try {
    const windows = tailBytes ? [tailBytes] : TOKEN_TAIL_WINDOWS
    // Non-blocking so a FIFO cannot stall the open; the type is checked on the opened handle.
    const fd = fs.openSync(transcriptPath, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0))
    let found = null
    try {
      const stat = fs.fstatSync(fd)
      if (!stat.isFile()) return null
      const size = stat.size
      let buf = Buffer.alloc(0)
      let covered = size  // bytes [covered, size) are already in buf
      for (const win of windows) {
        const start = Math.max(0, size - win)
        if (start < covered) {
          const more = Buffer.alloc(covered - start)
          fs.readSync(fd, more, 0, more.length, start)
          buf = Buffer.concat([more, buf])
          covered = start
        }
        // Scan backwards. The model is the hook payload's, else the nearest turn_context
        // at or before the usage line.
        let tokens = null
        let model = cleanModel(payloadModel)
        const lines = buf.toString('utf-8').split('\n')
        for (let k = lines.length - 1; k >= 0; k--) {
          const line = lines[k]
          const wantUsage = !tokens && line.includes('"token_count"')
          const wantModel = tokens && !model && line.includes('"turn_context"')
          if (!wantUsage && !wantModel) continue
          let o; try { o = JSON.parse(line) } catch { continue }
          const p = o && o.payload
          if (!p || typeof p !== 'object') continue
          if (wantUsage && o.type === 'event_msg' && p.type === 'token_count') {
            tokens = codexUsageTokens(p.info && p.info.last_token_usage)
          } else if (wantModel && o.type === 'turn_context') {
            model = cleanModel(p.model)
          }
          if (tokens && model) break
        }
        // Usage without a model keeps widening (when the payload had no model, the last
        // turn_context can sit far above the latest usage line).
        if (tokens) found = { ...tokens, model }
        if (tokens && model) return found
        if (start === 0) break  // whole file already read; a wider window finds nothing more
      }
    } finally { fs.closeSync(fd) }
    return found
  } catch { return null }
}

// A token-usage object previously written by this hook, validated before it is carried
// forward (the status file is untrusted input on read). Mirrors carriedTokens in
// office-status-hook.js. The status file is keyed by (cwd, session_id), so a carried
// meter always belongs to this same session.
function carriedTokens(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null
  const okInt = (n) => Number.isSafeInteger(n) && n >= 0
  if (!okInt(t.ctx) || !okInt(t.out)) return null
  return { ctx: t.ctx, out: t.out, model: typeof t.model === 'string' ? t.model.slice(0, 200) : null }
}

function validEvent(event) {
  return event && typeof event === 'object' && !Array.isArray(event) &&
    typeof event.hook_event_name === 'string'
}

function waitForLock(lockPath) {
  const deadline = Date.now() + LOCK_WAIT_MS
  let openError = null
  while (Date.now() <= deadline) {
    const token = crypto.randomBytes(16).toString('hex')
    let fd
    try {
      fd = fs.openSync(lockPath, 'wx', 0o600)
    } catch (error) {
      // Windows reports EPERM while the previous holder's delete is still pending.
      if (error && TRANSIENT_CODES.has(error.code)) {
        openError = error
        Atomics.wait(sleepBuffer, 0, 0, 5)
        continue
      }
      if (!error || error.code !== 'EEXIST') throw error
      openError = null
      try {
        const observedToken = fs.readFileSync(lockPath, 'utf8')
        const observed = fs.statSync(lockPath)
        if (Date.now() - observed.mtimeMs > LOCK_STALE_MS) {
          const evicted = `${lockPath}.stale.${process.pid}.${crypto.randomBytes(6).toString('hex')}`
          fs.renameSync(lockPath, evicted)
          let sameInstance = false
          try {
            const moved = fs.statSync(evicted)
            sameInstance = fs.readFileSync(evicted, 'utf8') === observedToken &&
              moved.dev === observed.dev && moved.ino === observed.ino && moved.mtimeMs === observed.mtimeMs
          } catch {} // unreadable: treated as not ours, so it is put back below
          if (sameInstance) {
            try { retryTransient(() => fs.unlinkSync(evicted)) } catch {} // swept by a later prompt
          } else {
            try { retryTransient(() => fs.renameSync(evicted, lockPath)) } catch { /* Preserve the displaced lock at its unique path. */ }
          }
        }
      } catch {} // the holder released or replaced it meanwhile: try again
      Atomics.wait(sleepBuffer, 0, 0, 5)
      continue
    }
    let owned
    try {
      fs.writeSync(fd, token)
      owned = fs.fstatSync(fd)
    } catch (error) {
      try { fs.closeSync(fd) } catch {} // the write error below is the one to report
      try { retryTransient(() => fs.unlinkSync(lockPath)) } catch {} // goes stale in LOCK_STALE_MS
      throw error
    }
    return () => {
      try { fs.closeSync(fd) } catch {} // nothing to do; the process is about to exit
      try {
        retryTransient(() => {
          const current = fs.statSync(lockPath)
          const currentToken = fs.readFileSync(lockPath, 'utf8')
          if (currentToken === token && current.dev === owned.dev && current.ino === owned.ino) fs.unlinkSync(lockPath)
        })
      } catch {} // already gone, or held open: it goes stale in LOCK_STALE_MS
    }
  }
  if (openError) throw openError
  return null
}

// Lock files an eviction could not remove or put back. Older than the stale window, none is held.
function sweepDisplacedLocks(dir) {
  try {
    for (const name of fs.readdirSync(dir)) {
      if (!DISPLACED_LOCK_NAME.test(name)) continue
      const file = path.join(dir, name)
      try {
        if (Date.now() - fs.statSync(file).mtimeMs > LOCK_STALE_MS) fs.unlinkSync(file)
      } catch {} // still held open or already removed: the next prompt tries again
    }
  } catch {} // unreadable status dir: the write below reports it
}

function atomicJson(file, value) {
  const temp = `${file}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`
  try {
    fs.writeFileSync(temp, JSON.stringify(value), { flag: 'wx', mode: 0o600 })
    retryTransient(() => fs.renameSync(temp, file))
  } finally {
    try { fs.unlinkSync(temp) } catch {} // normally already renamed away
  }
}

function readState(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!value || typeof value !== 'object') return null
    if (typeof value.closed !== 'boolean' || !VALID_ROLES.includes(value.role)) return null
    if (!['idle', 'working', 'done', 'planning', 'awaiting-approval'].includes(value.status)) return null
    if (typeof value.task !== 'string' || value.task.length > 40) return null
    const roles = [...new Set(Array.isArray(value.roles) ? value.roles.filter(role => VALID_ROLES.includes(role)) : [])]
      .slice(0, VALID_ROLES.length)
    if (!roles.includes(value.role)) roles.push(value.role)
    return { ...value, roles, planning: value.planning === true }
  } catch {
    return null
  }
}

function outputDir() {
  return path.resolve(process.env.OFFICE_STATUS_DIR || path.join(os.homedir(), '.claude'))
}

function writeEvent(event) {
  if (!validEvent(event)) return false
  const known = new Set(['UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'Stop', 'SessionEnd', 'Interrupt'])
  if (!known.has(event.hook_event_name)) return false
  const hasTurnId = Object.prototype.hasOwnProperty.call(event, 'turn_id')
  const incomingTurn = turnHash(event.turn_id)
  if (event.hook_event_name !== 'SessionEnd' && !incomingTurn) return false
  if (hasTurnId && !incomingTurn) return false
  if (['PreToolUse', 'PostToolUse', 'PermissionRequest'].includes(event.hook_event_name) &&
    (typeof event.tool_name !== 'string' || !event.tool_name.trim())) return false
  const id = identity(event.cwd, event.session_id)
  if (!id) return false
  // Read before taking the lock so a wide tail read never holds up a concurrent callback.
  const freshTokens = readLatestCodexTokenUsage(event.transcript_path, event.model)
  const dir = outputDir()
  fs.mkdirSync(dir, { recursive: true })
  const basename = `office-status-codex-hook-${id.digest}`
  const statusPath = path.join(dir, `${basename}.json`)
  const statePath = path.join(dir, `.${basename}.state`)
  const lockPath = path.join(dir, `.${basename}.lock`)
  const release = waitForLock(lockPath)
  if (!release) return false

  try {
    if (event.hook_event_name === 'UserPromptSubmit') sweepDisplacedLocks(dir)
    let state = readState(statePath) || {
      closed: true, turn: null, role: 'pm', roles: ['pm'], status: 'idle', task: 'Working on task', planning: false,
    }
    if (event.hook_event_name === 'UserPromptSubmit') {
      state = { closed: false, turn: incomingTurn, role: 'pm', roles: state.roles, status: event.permission_mode === 'plan' ? 'planning' : 'working', task: 'Working on task', planning: event.permission_mode === 'plan' }
    } else {
      if (state.turn && incomingTurn && state.turn !== incomingTurn) return false
      if (!state.turn && incomingTurn) state.turn = incomingTurn
      if (typeof event.permission_mode === 'string') state.planning = event.permission_mode === 'plan'
      if (event.hook_event_name === 'SessionEnd' || event.hook_event_name === 'Interrupt') {
        state.status = 'idle'
        state.closed = true
      } else if (state.closed) {
        return false
      } else if (event.hook_event_name === 'PreToolUse') {
        const assigned = toolAssignment(event.tool_name)
        state = { ...state, role: assigned.role, task: assigned.task, status: state.planning ? 'planning' : 'working' }
      } else if (event.hook_event_name === 'PermissionRequest') {
        const assigned = toolAssignment(event.tool_name)
        state = { ...state, role: assigned.role, task: assigned.task, status: 'awaiting-approval' }
      } else if (event.hook_event_name === 'PostToolUse') {
        const assigned = toolAssignment(event.tool_name)
        state = { ...state, role: assigned.role, task: assigned.task, status: state.planning ? 'planning' : 'working' }
      } else if (event.hook_event_name === 'Stop') {
        state.status = 'idle'
        state.closed = true
      }
    }
    if (!state.roles.includes(state.role)) state.roles.push(state.role)

    let priorTokens = null
    const prior = (() => {
      try {
        const previous = JSON.parse(fs.readFileSync(statusPath, 'utf8'))
        priorTokens = carriedTokens(previous && previous.tokens)
        return previous._seq
      } catch { return 0 }
    })()
    // This event's reading, else the meter this same session last wrote.
    const tokens = freshTokens || priorTokens
    const now = Date.now()
    const priorText = typeof prior === 'string' ? prior : Number.isSafeInteger(prior) ? String(prior) : ''
    const priorCandidate = /^\d+$/.test(priorText) ? Number(priorText) : 0
    const priorSeq = Number.isSafeInteger(priorCandidate) && priorCandidate > 0 && priorCandidate <= now ? priorCandidate : 0
    const ownSeq = Number.isSafeInteger(lastSeq) && lastSeq > 0 && lastSeq <= now ? lastSeq : 0
    lastSeq = Math.max(now, ownSeq + 1, priorSeq + 1)
    const normalized = normalizeCodexStatusPayload({
      type: 'office-status',
      agents: state.roles.map(role => ({
        role,
        status: role === state.role ? state.status : 'idle',
        task: role === state.role && state.status !== 'idle' ? state.task : null,
      })),
    })
    const output = { ...normalized, ...(tokens ? { tokens } : {}), _seq: String(lastSeq), _cwd: id.cwd }
    const priorStatus = (() => {
      try { return fs.readFileSync(statusPath) } catch { return null }
    })()
    atomicJson(statusPath, output)
    try {
      atomicJson(statePath, state)
    } catch (error) {
      if (priorStatus) {
        const temp = `${statusPath}.rollback.${process.pid}.${crypto.randomBytes(6).toString('hex')}`
        try {
          fs.writeFileSync(temp, priorStatus, { flag: 'wx', mode: 0o600 })
          retryTransient(() => fs.renameSync(temp, statusPath))
        } finally {
          try { fs.unlinkSync(temp) } catch {}
        }
      } else {
        try { fs.unlinkSync(statusPath) } catch {}
      }
      throw error
    }
    return true
  } finally {
    release()
  }
}

async function readInput() {
  let raw = ''
  let bytes = 0
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) {
    bytes += Buffer.byteLength(chunk, 'utf8')
    if (bytes > MAX_INPUT_BYTES) return null
    raw += chunk
  }
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return null }
}

async function main() {
  try {
    const event = await readInput()
    if (event) writeEvent(event)
  } catch {
    fixedDiagnostic()
  }
}

if (require.main === module) main().then(() => { process.exitCode = 0 }, () => {
  fixedDiagnostic()
  process.exitCode = 0
})

module.exports = {
  identity, toolAssignment, waitForLock, writeEvent,
  readLatestCodexTokenUsage, carriedTokens, TOKEN_TAIL_WINDOWS,
}

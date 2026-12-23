#!/usr/bin/env node
/**
 * Agent Virtual Office — Claude Code Hook (Node.js)
 *
 * Writes ~/.claude/office-status.json when skills/tools execute.
 * The office polls /api/status to pick up changes and show them as
 * character speech bubbles in the pixel-art office.
 *
 * Labels are designed to feel like office life while clearly showing
 * what step is happening: "✏️ 改 App.jsx", "⚡ npm test", "📖 讀 store.js"
 *
 * No dependencies — just Node.js (which you already have).
 *
 * ── Opt-in capture mode (AVO-153 / AC-1) ─────────────────────────────────────
 * When the marker file ~/.claude/office-hook-capture EXISTS, every raw stdin
 * event is appended as one JSON line to ~/.claude/office-hook-capture.jsonl
 * BEFORE processing.  Fully try/catch'd — a capture failure NEVER affects normal
 * hook processing.  Zero cost when the marker is absent (one statSync per call).
 *
 * To enable:  New-Item ~/.claude/office-hook-capture           (PowerShell)
 *             touch ~/.claude/office-hook-capture              (POSIX)
 * To disable: Remove-Item ~/.claude/office-hook-capture
 * Raw capture: ~/.claude/office-hook-capture.jsonl  (NEVER committed to the repo)
 * See: scripts/sanitize-hook-capture.mjs  — sanitize raw capture → fixture corpus
 * ─────────────────────────────────────────────────────────────────────────────
 */

const HOOK_VERSION = '1.3.0'
const HOOK_ID = 'agent-virtual-office/claude-hook'

const fs = require('fs')
const path = require('path')
const os = require('os')
const crypto = require('crypto')

// Monotonic _seq: plain integer, matches server.mjs / vite.config.mjs canonical form.
// Monotonic within a process run; two runs in the same ms can produce equal values,
// which is acceptable — staleness is checked against a 300s window, not 1ms precision.
let _seqLast = 0
function nextSeq() {
  const now = Date.now()
  _seqLast = now > _seqLast ? now : _seqLast + 1
  return String(_seqLast)
}

function hashUpstreamPromptId(promptId) {
  if (typeof promptId !== 'string' || !promptId.trim()) return null
  return crypto.createHash('sha256').update(promptId).digest('hex')
}

function hashSessionId(sessionId) {
  if (typeof sessionId !== 'string' || !sessionId.trim()) return null
  return crypto.createHash('sha256').update(sessionId).digest('hex')
}

function sessionOwnerMismatch(data, incomingOwnerHash) {
  if (!data || !Object.prototype.hasOwnProperty.call(data, '_sessionOwnerHash')
      || data._sessionOwnerHash == null) return false
  if (typeof data._sessionOwnerHash !== 'string' || !/^[a-f0-9]{64}$/.test(data._sessionOwnerHash)) return true
  return !incomingOwnerHash || data._sessionOwnerHash !== incomingOwnerHash
}

// ─── Bilingual labels ───
function detectHookLang() {
  try {
    const langFile = path.join(os.homedir(), '.claude', 'office-lang')
    const lang = fs.readFileSync(langFile, 'utf-8').trim()
    if (lang === 'en' || lang === 'zh-TW') return lang
  } catch {}
  return 'en' // default: English (matches browser-side i18n default)
}

const LANG = detectHookLang()

// ─── Bounded stdin ────────────────────────────────────────────────────────────
// Events are normally far below this (a base64 image is a few MB). A larger one is re-read
// with long string values clipped, wherever they sit, so the event still reaches the office.
const STDIN_MAX_CHARS = 8 * 1024 * 1024
const CLIPPED_STRING_CHARS = 64 * 1024

// Copies JSON text, keeping at most CLIPPED_STRING_CHARS characters of each decoded string (an
// escape counts as one and is never cut in half).
// end() returns null when even the clipped text is over STDIN_MAX_CHARS.
function createStringClipper() {
  const special = /["\\]/g
  const out = []
  let size = 0, kept = 0, inString = false, escape = ''
  const emit = (text) => {
    if (size > STDIN_MAX_CHARS) return
    size += text.length
    if (size > STDIN_MAX_CHARS) out.length = 0
    else out.push(text)
  }
  return {
    push(chunk) {
      let i = 0
      while (i < chunk.length && size <= STDIN_MAX_CHARS) {
        if (!inString) {
          const quote = chunk.indexOf('"', i)
          if (quote === -1) { emit(chunk.slice(i)); return }
          emit(chunk.slice(i, quote + 1))
          inString = true
          kept = 0
          i = quote + 1
        } else if (escape) {
          escape += chunk[i++]
          if (escape.length < (escape[1] === 'u' ? 6 : 2)) continue
          if (kept < CLIPPED_STRING_CHARS) { emit(escape); kept += 1 }
          escape = ''
        } else {
          special.lastIndex = i
          const match = special.exec(chunk)
          const end = match ? match.index : chunk.length
          const run = chunk.slice(i, Math.min(end, i + Math.max(0, CLIPPED_STRING_CHARS - kept)))
          if (run) { emit(run); kept += run.length }
          if (!match) return
          if (match[0] === '"') { emit('"'); inString = false }
          else escape = '\\'
          i = end + 1
        }
      }
    },
    end() { return size > STDIN_MAX_CHARS ? null : out.join('') },
  }
}

// Read hook event from stdin
let input = ''
let clipper = null
process.stdin.setEncoding('utf-8')
// Privacy/robustness fix (2026-09-26 audit finding 3): opt-in capture had no rotation or size
// cap. Raw events include full tool inputs/outputs (file contents, commands, stdout), so a
// long-running captured session grew this file unbounded. Rotate to a single ".1" generation
// once the live file exceeds CAPTURE_MAX_BYTES (checked before each append) — bounds total
// on-disk size to ~2x the cap without a dependency or a background timer. Pure-ish + exported
// for direct unit testing; NEVER throws (caller already wraps this in its own try/catch).
const CAPTURE_MAX_BYTES = 10 * 1024 * 1024  // 10 MB
function rotateCaptureFileIfNeeded(capturePath, maxBytes = CAPTURE_MAX_BYTES) {
  try {
    const st = fs.statSync(capturePath)
    if (st.size > maxBytes) {
      try { fs.renameSync(capturePath, capturePath + '.1') } catch {}
    }
  } catch {}  // ENOENT = first write ever — nothing to rotate
}

process.stdin.on('data', (chunk) => {
  if (clipper) return clipper.push(chunk)
  input += chunk
  if (input.length <= STDIN_MAX_CHARS) return
  clipper = createStringClipper()
  clipper.push(input)
  input = ''
})
process.stdin.on('end', () => {
  if (clipper) {
    input = clipper.end()
    clipper = null
    if (input === null) {
      // Nothing is written: half an event could publish a wrong state.
      process.stderr.write('[office-hook] status input too large\n')
      process.exit(0)
    }
  }
  // AC-1 (AVO-153): opt-in raw-event capture — statSync marker each invocation (cheap);
  // append raw JSON line to capture.jsonl BEFORE processing. Fully try/catch'd.
  try {
    const markerPath = path.join(os.homedir(), '.claude', 'office-hook-capture')
    try { fs.statSync(markerPath) } catch { /* marker absent — skip capture */ throw new Error('no-marker') }
    try {
      const capturePath = path.join(os.homedir(), '.claude', 'office-hook-capture.jsonl')
      // Raw events hold prompts and file contents: owner-only, also for a log made earlier.
      try {
        if (fs.statSync(capturePath).mode & 0o077) fs.chmodSync(capturePath, 0o600)
      } catch { /* no log yet, or a filesystem without modes: the append below still applies */ }
      rotateCaptureFileIfNeeded(capturePath)
      fs.appendFileSync(capturePath, input.trimEnd() + '\n', { mode: 0o600 })
    } catch { /* capture write failed — continue processing normally */ }
  } catch { /* no-marker sentinel or outer error — zero effect on processing */ }

  try {
    const event = JSON.parse(input)
    processEvent(event)
  } catch {
    process.stderr.write('[office-hook] invalid status input\n')
    process.exit(0)
  }
})

// Derive a session slug from the current git branch (or CWD basename as fallback).
// Each worktree writes to its own file so sessions don't overwrite each other.
// `dir` is the session's checkout (see sessionDir); with no argument it is process.cwd(),
// read at call time (the Codex hook's slug parity relies on this zero-arg form).
function getSessionSlug(dir = process.cwd()) {
  // Short hash of CWD for project disambiguation (two repos on the same branch name
  // would otherwise write to the same file and overwrite each other).
  const cwdHash = require('crypto').createHash('md5').update(dir).digest('hex').slice(0, 4)
  try {
    // Read .git/HEAD directly — avoids spawning a git process on every hook invocation
    // (git rev-parse adds ~10-30ms latency per Claude Code tool call).
    const gitEntry = path.join(dir, '.git')
    let headContent = null
    if (fs.existsSync(gitEntry)) {
      const stat = fs.statSync(gitEntry)
      if (stat.isFile()) {
        // Worktree: .git is a file "gitdir: <path>"
        const ref = fs.readFileSync(gitEntry, 'utf-8').trim()
        const m = ref.match(/^gitdir:\s*(.+)$/)
        // Resolve relative to the worktree root (.git file's dir), not process.cwd()
        if (m) headContent = fs.readFileSync(path.resolve(path.dirname(gitEntry), m[1], 'HEAD'), 'utf-8').trim()
      } else {
        headContent = fs.readFileSync(path.join(gitEntry, 'HEAD'), 'utf-8').trim()
      }
    }
    if (headContent) {
      const refMatch = headContent.match(/^ref:\s+refs\/heads\/(.+)$/)
      const branch = refMatch ? refMatch[1] : null  // null = detached HEAD → fall through
      if (branch) {
        const slug = branch.replace(/[^a-zA-Z0-9]/g, '-').replace(/-+/g, '-').slice(0, 28).replace(/^-+|-+$/g, '') || 'default'
        return `${slug}-${cwdHash}`
      }
    }
  } catch {}
  const cwdSlug = (path.basename(dir)
    .replace(/[^a-zA-Z0-9]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 28)
    .replace(/^-+|-+$/g, '')) || 'default'
  return `${cwdSlug}-${cwdHash}`
}

// ─── Session checkout: launch identity (ADR-002 amendment 2026-12-16 (2)) ───────
// The Claude desktop app runs global hooks with process.cwd() = the project's MAIN checkout
// while the session works in a linked worktree (the payload `cwd`). Naming the status file
// from process.cwd() made every desktop worktree session of a project share one file.
// Identity is decided ONCE per session: the first event that carries a session_id and an
// absolute payload cwd writes a launch record keyed by the session owner hash, and every later
// event reads it back. A mid-session `cd`/EnterWorktree therefore never moves the session onto
// another checkout's file. Transcripts are never read for identity (lossy folder names, long
// heads, forked history: spec docs/specs/desktop-worktree-launch-identity.md).
// null = "the process.cwd() checkout" (the pre-change identity). processEvent sets it per event.
let _sessionDir = null
function sessionDir() { return _sessionDir || process.cwd() }

function _samePath(a, b) {
  const ra = path.resolve(a), rb = path.resolve(b)
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb
}

// UNC (`\\server\share`), device (`\\?\`, `\\.\`) and `//host` paths are never inspected: a
// filesystem probe there can block on the network or hand credentials to a remote host.
function _isRemoteOrDevicePath(p) { return /^[\\/]{2}/.test(p) }

// Nearest directory at or above `start` that contains a `.git` entry, or null.
function findGitRoot(start) {
  let dir = path.resolve(start)
  for (let i = 0; i < 64; i++) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
  return null
}

// The repository's shared git directory for checkout root `dir`: `<main>/.git` for the main
// checkout and for every linked worktree (via `commondir`). A submodule resolves to its own
// `.git/modules/<name>` directory, so it never matches its superproject. null on any error.
function gitCommonDir(dir) {
  try {
    const dotGit = path.join(dir, '.git')
    const st = fs.statSync(dotGit)
    let common
    if (st.isDirectory()) {
      common = dotGit
    } else if (st.isFile()) {
      const m = fs.readFileSync(dotGit, 'utf-8').trim().match(/^gitdir:\s*(.+)$/)
      if (!m) return null
      const gitDir = path.resolve(dir, m[1].trim())
      common = gitDir
      try { common = path.resolve(gitDir, fs.readFileSync(path.join(gitDir, 'commondir'), 'utf-8').trim()) } catch {}
    } else {
      return null
    }
    try { return fs.realpathSync.native(common) } catch { return path.resolve(common) }
  } catch { return null }
}

function _validLaunchDir(d) {
  return typeof d === 'string' && d.length > 0 && d.length <= 4096 && !d.includes('\0') && path.isAbsolute(d)
    && !_isRemoteOrDevicePath(d)
}

// The checkout a session launched in, from its FIRST event's payload cwd. Returns null when the
// payload cwd is unusable (missing, relative, NUL) or the hook itself runs from a remote/device
// path: the caller then records nothing. Otherwise the git root above it when that root is a
// different checkout of the SAME repository as procCwd and procCwd is itself a checkout root;
// procCwd in every other case (no repository, another repository, a submodule, a remote payload
// path, a subdirectory launch) — the pre-change identity.
function resolveLaunchDir(eventCwd, procCwd = process.cwd()) {
  if (typeof eventCwd !== 'string' || !eventCwd || eventCwd.includes('\0') || !path.isAbsolute(eventCwd)) return null
  if (!_validLaunchDir(procCwd)) return null
  try {
    if (_isRemoteOrDevicePath(eventCwd)) return procCwd
    const root = findGitRoot(eventCwd)
    if (!root || _samePath(root, procCwd)) return procCwd
    const procRoot = findGitRoot(procCwd)
    if (!procRoot || !_samePath(procRoot, procCwd)) return procCwd
    const a = gitCommonDir(root)
    const b = a && gitCommonDir(procRoot)
    return a && b && _samePath(a, b) ? root : procCwd
  } catch { return procCwd }
}

// Records live next to the status files: ~/.claude, or beside OFFICE_STATUS_FILE when set.
function launchRecordDir() {
  const base = process.env.OFFICE_STATUS_FILE
    ? path.dirname(process.env.OFFICE_STATUS_FILE)
    : path.join(os.homedir(), '.claude')
  return path.join(base, 'office-session-launch')
}
const LAUNCH_RECORD_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000  // unread this long → pruned
const LAUNCH_RECORD_TOUCH_MS = 24 * 60 * 60 * 1000         // a read refreshes mtime at most daily
const LAUNCH_RECORD_NAME = /^[0-9a-f]{64}\.json$/
const LAUNCH_RECORD_TMP_NAME = /^[0-9a-f]{64}\.json\.[0-9]+\.[0-9a-f]+\.tmp$/

// A complete record is well under a kilobyte and written at once; content that is still unusable
// this long after its last write will not be finished by anyone.
const LAUNCH_RECORD_BROKEN_AGE_MS = 10_000

// True when `dir` itself cannot be entered, e.g. another user (sudo) created it with mode 0700.
function _isClosedDir(dir) {
  try { fs.accessSync(dir, fs.constants.X_OK); return false } catch (e) { return e.code === 'EACCES' }
}

// { state: 'closed' } | { state: 'missing' } | { state: 'unreadable' } | { state: 'broken', mtimeMs } | { state: 'ok', dir, mtimeMs }
// 'unreadable' is a read error other than ENOENT (EBUSY/EPERM from an indexer or AV scan on
// Windows) and passes; 'broken' is content that is empty or not a v1 record, and does not.
function readLaunchRecord(file) {
  let raw, st
  try {
    st = fs.statSync(file)
    raw = fs.readFileSync(file, 'utf-8')
  } catch (e) {
    // No record of ours can ever be read or written there.
    if (e && e.code === 'EACCES' && _isClosedDir(path.dirname(file))) return { state: 'closed' }
    // ENOTDIR (POSIX: a regular file sits where the record dir should be) means no record either.
    return { state: e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? 'missing' : 'unreadable' }
  }
  try {
    const rec = JSON.parse(raw)
    if (rec && rec.v === 1 && _validLaunchDir(rec.dir)) return { state: 'ok', dir: rec.dir, mtimeMs: st.mtimeMs }
  } catch { /* not JSON: broken, below */ }
  return { state: 'broken', mtimeMs: st.mtimeMs }
}

// True only when the recorded checkout is certainly no longer there (not on EPERM, EBUSY, ...).
function _isGone(dir) {
  try { fs.statSync(dir); return false } catch (e) { return e.code === 'ENOENT' || e.code === 'ENOTDIR' }
}

// A record that would hide its session for good: broken and abandoned, or naming a deleted
// checkout (the status file would carry a `_cwd` no server matches).
function _needsReplace(rec) {
  if (rec.state === 'broken') return Math.abs(Date.now() - rec.mtimeMs) > LAUNCH_RECORD_BROKEN_AGE_MS
  return rec.state === 'ok' && _isGone(rec.dir)
}

// Put `dir` in place of such a record. Events of one session take turns through an exclusively
// created claim file, so a second one cannot overwrite the first one's replacement. The claim is
// named like a temp file, so pruning and uninstall also remove one left by a crash.
function replaceLaunchRecord(file, dir) {
  const claim = `${file}.0.0.tmp`
  try {
    fs.closeSync(fs.openSync(claim, 'wx', 0o600))
  } catch {
    // Another event holds it. One left by a crash is cleared here for the next event.
    try {
      if (Math.abs(Date.now() - fs.statSync(claim).mtimeMs) > LAUNCH_RECORD_BROKEN_AGE_MS) fs.unlinkSync(claim)
    } catch { /* already released */ }
    return
  }
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  try {
    if (!_needsReplace(readLaunchRecord(file))) return  // repaired meanwhile
    fs.writeFileSync(tmp, JSON.stringify({ v: 1, dir }), { flag: 'wx', mode: 0o600 })
    fs.renameSync(tmp, file)
  } catch {
    // Not replaced (unwritable, or the file is held open): the next event tries again.
  } finally {
    try { fs.unlinkSync(tmp) } catch { /* renamed into place, or never written */ }
    try { fs.unlinkSync(claim) } catch { /* cleared as abandoned by a later event */ }
  }
}

// Create-once: write a complete temp file, then hard-link it into place. link() fails with
// EEXIST when a record already exists, so two racing first events yield exactly one record.
// Where hard links are unsupported, an exclusive create ('wx') of the final name is used.
// Returns true only when THIS call created the record.
function createLaunchRecord(file, dir) {
  const json = JSON.stringify({ v: 1, dir })
  let created = false
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  try {
    // Parents keep the default mode: a container reading ~/.claude must still traverse it.
    fs.mkdirSync(path.dirname(path.dirname(file)), { recursive: true })
    try { fs.mkdirSync(path.dirname(file), { mode: 0o700 }) } catch (e) {
      if (!e || e.code !== 'EEXIST') throw e
      // A record directory made by an earlier version was open to other users.
      try { fs.chmodSync(path.dirname(file), 0o700) } catch { /* not ours to change: keep its mode */ }
    }
    fs.writeFileSync(tmp, json, { flag: 'wx', mode: 0o600 })
    try {
      fs.linkSync(tmp, file)
      created = true
    } catch (e) {
      if (!e || e.code !== 'EEXIST') {
        try { fs.writeFileSync(file, json, { flag: 'wx', mode: 0o600 }); created = true } catch (writeError) {
          // A half-written record of our own (disk full) must not stay behind.
          if (writeError.code !== 'EEXIST') fs.rmSync(file, { force: true })
        }
      }
    }
  } catch {
    // Unwritable record dir → no record; the caller falls back to process.cwd() for this event.
  } finally {
    try { fs.unlinkSync(tmp) } catch {}
  }
  return created
}

// Remove records (and crash-orphaned temp files) untouched for LAUNCH_RECORD_MAX_AGE_MS. Only
// names this hook creates are considered; anything else in the directory is left alone.
function pruneLaunchRecords(recordDir = launchRecordDir(), now = Date.now()) {
  try {
    for (const f of fs.readdirSync(recordDir)) {
      if (!LAUNCH_RECORD_NAME.test(f) && !LAUNCH_RECORD_TMP_NAME.test(f)) continue
      const full = path.join(recordDir, f)
      try {
        const st = fs.lstatSync(full)
        if (st.isFile() && now - st.mtimeMs > LAUNCH_RECORD_MAX_AGE_MS) fs.unlinkSync(full)
      } catch {}
    }
  } catch {}
}

// A record that is present but not (yet) readable is re-read a few times: a transient sharing
// violation, or the empty instant of the 'wx' fallback, settles within milliseconds.
const LAUNCH_RECORD_READ_RETRIES = 3
function readLaunchRecordSettled(file) {
  let rec = readLaunchRecord(file)
  for (let i = 0; i < LAUNCH_RECORD_READ_RETRIES && (rec.state === 'unreadable' || rec.state === 'broken'); i++) {
    _syncSleep(25)
    rec = readLaunchRecord(file)
  }
  return rec
}

// The recorded checkout of this session, creating the record on its first event.
//   { dir }            — the recorded checkout
//   { dir: null }      — no record can exist (no session id, unusable payload cwd, a record dir
//                        this user cannot enter, or an unwritable one while the session's checkout
//                        IS process.cwd()): use process.cwd(), the pre-change identity
//   A broken record, or one naming a deleted checkout, is replaced from this event's cwd.
//   { skip: true }     — a record exists but cannot be used yet: write NOTHING for this event. Falling
//                        back to process.cwd() here would move a pinned session onto the main
//                        checkout's file for one event and could take that file over.
function sessionLaunchDir(sessionOwnerHash, eventCwd) {
  if (typeof sessionOwnerHash !== 'string' || !/^[a-f0-9]{64}$/.test(sessionOwnerHash)) return { dir: null }
  const file = path.join(launchRecordDir(), `${sessionOwnerHash}.json`)
  let rec = readLaunchRecordSettled(file)
  if (rec.state === 'closed') return { dir: null }  // every event of this user sees the same
  if (rec.state === 'missing') {
    const dir = resolveLaunchDir(eventCwd)
    if (!dir) return { dir: null }
    if (createLaunchRecord(file, dir)) {
      pruneLaunchRecords(path.dirname(file))
      return { dir }
    }
    rec = readLaunchRecordSettled(file)  // another first event of this session won the race
    // The record dir is not writable. A session whose checkout is process.cwd() keeps the
    // pre-change identity; one resolved to another checkout writes nothing rather than land on
    // the main checkout's file for this event and switch away from it once a record exists.
    if (rec.state === 'missing') return _samePath(dir, process.cwd()) ? { dir: null } : { skip: true }
  }
  if (_needsReplace(rec)) {
    const dir = resolveLaunchDir(eventCwd)
    if (!dir) return { dir: null }
    replaceLaunchRecord(file, dir)
    rec = readLaunchRecordSettled(file)
    if (_needsReplace(rec)) return { skip: true }
  }
  if (rec.state !== 'ok') return { skip: true }
  if (Date.now() - rec.mtimeMs > LAUNCH_RECORD_TOUCH_MS) {
    try { const t = new Date(); fs.utimesSync(file, t, t) } catch {}
  }
  return { dir: rec.dir }
}

// Status file per (home, checkout), computed once per process: a hook process handles one
// event, so the branch read from HEAD stays fixed for that event (as the load-time constant did).
const _statusFileByKey = new Map()
function statusFileFor(dir) {
  const home = os.homedir()
  const key = `${home}\0${dir}`
  let f = _statusFileByKey.get(key)
  if (!f) {
    f = path.join(home, '.claude', `office-status-${getSessionSlug(dir)}.json`)
    _statusFileByKey.set(key, f)
  }
  return f
}
// AVO-148 review fix: STATUS_FILE is a lazy function so tests can set OFFICE_STATUS_FILE env
// var after module load and have it take effect per-call.
// All read/write call sites use STATUS_FILE as a value; they now call getStatusFile() instead.
function getStatusFile() { return process.env.OFFICE_STATUS_FILE || statusFileFor(sessionDir()) }

// ─── Branch-hop ghost cleanup (owner bug 2026-06-11) ──────────────────────────
// The session slug embeds the git BRANCH, so switching branches mid-session moves the
// hook onto a NEW status file and leaves the old one fresh for up to the scanner's 5-min
// staleness window. scanSessions then sees TWO same-cwd "sessions" → the office flips
// into multi-session mode: composite slug~role ghosts spawn at the OVERFLOW slots (top
// hallway) and are evicted again when the old file finally goes stale — the reported
// "characters yanked to the top / vanish then reappear".
// One checkout has ONE current branch, and concurrent sessions in the same checkout read
// the same git HEAD per event — so a SLUGGED sibling claiming OUR cwd can only be this
// checkout's own pre-switch alias. Delete it at the source.
// Cheap prefilter: the filename's trailing 4-hex cwd-hash must match ours (readdir only);
// PROOF before unlink: parse the candidate and require _cwd === the session checkout exactly,
// so a 4-hex hash collision with another repo can never delete a foreign live session.
// The bare office-status.json is NEVER touched (server/POST writes it; scanner has its
// own bare-file dedup). Fully try/catch'd — cleanup failure never affects processing.
function cleanupGhostAliases() {
  try {
    const own = getStatusFile()
    const ownName = path.basename(own)
    const m = ownName.match(/^office-status-.+-([0-9a-f]{4})\.json$/)
    if (!m) return  // env-overridden / unexpected filename shape → skip the sweep
    const suffix = `-${m[1]}.json`
    const dir = path.dirname(own)
    const cwd = sessionDir()
    for (const f of fs.readdirSync(dir)) {
      if (f === ownName || f === 'office-status.json') continue
      if (!f.startsWith('office-status-') || !f.endsWith(suffix)) continue
      const full = path.join(dir, f)
      try {
        const parsed = JSON.parse(fs.readFileSync(full, 'utf-8'))
        // AVO audit remediation (2026-09-26, finding #1): _cwd match alone used to be treated
        // as proof of "our own pre-switch alias" — but a Codex-written file (or any other
        // future producer) can legitimately share both the cwd-hash suffix AND the exact same
        // _cwd (same checkout, same machine). Only `source === 'claude-cli'` proves the hook
        // itself wrote the sibling; every other/missing source is foreign — leave it alone
        // (honest-narrow: unknown provenance never authorizes a delete).
        if (parsed && parsed._cwd === cwd && parsed.source === 'claude-cli') fs.unlinkSync(full)
      } catch {}  // unreadable/foreign sibling → leave it; staleness window handles it
    }
  } catch {}
}

// ─── Write-lock helpers (AC-1..AC-3) ───────────────────────────────────────
// Lock primitive: a DIRECTORY at STATUS_FILE + '.lock' created with mkdirSync.
// mkdir is atomic on Windows and POSIX: only one caller succeeds; EEXIST = contested.
//
// Export the config object so tests can override the lock path and tune constants
// without forking the hook file.  Tests set OFFICE_STATUS_FILE env var to redirect
// STATUS_FILE (and the derived LOCK_DIR) to a temp path.
const STATUS_LOCK_CONFIG = {
  get lockDir() {
    return getStatusFile() + '.lock'
  },
  staleMs: 2000,   // lock dir older than this is considered stale → steal
  waitMs:  25,     // busy-wait sleep per retry (Atomics.wait — synchronous, bounded)
  maxRetries: 10,  // total retries → worst-case ≤ 10 × 25 ms = 250 ms
}

// Synchronous sleep via Atomics.wait (no event loop, no setTimeout, bounded exactly).
function _syncSleep(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) } catch {}
}

// AC-2 fix (2026-09-26 audit finding 2): write `json` to `target` via tmp-write + rename,
// retrying the rename a bounded number of times (short Atomics.wait sleep between attempts)
// before falling back to a direct, non-atomic write. On Windows, `renameSync` can fail with
// EBUSY/EPERM when AV/indexing transiently holds the target handle — the old code fell back to
// the truncating direct write on the FIRST such failure, and a reader racing that exact window
// could JSON.parse a partial file, hit its own catch{}, and silently reset workflow/helpers/
// promptIds/agents. Retrying first makes that outcome the exception, not the first response.
// NEVER throws. Total added latency is bounded: `retries` × `waitMs` (default ≤ 3×15 = 45ms).
function atomicWriteJson(target, json, opts) {
  const retries = (opts && opts.retries) || 3
  const waitMs = (opts && opts.waitMs) || 15
  for (let i = 0; i <= retries; i++) {
    const tmp = target + '.tmp.' + process.pid + '.' + (Math.random().toString(36).slice(2) + '000000').slice(0, 6)
    try {
      fs.writeFileSync(tmp, json)
      fs.renameSync(tmp, target)
      return true
    } catch {
      try { fs.unlinkSync(tmp) } catch {}
      if (i < retries) _syncSleep(waitMs)
    }
  }
  // Retry budget exhausted — fall back to a direct (non-atomic) write. A reader racing this
  // exact window could still observe a partial file; accepted in exchange for a bounded wait.
  try { fs.writeFileSync(target, json); return true } catch { return false }
}

// AC-1 fix (2026-09-26 audit finding 1): the lock dir carries a small owner-token FILE
// (`lockDir/owner`) written immediately after a successful mkdirSync. Only the process whose
// token matches the one currently on disk may remove the lock — this is what makes a steal safe
// even if two processes briefly disagree about staleness (see acquireStatusLock's steal path).
function _makeToken() {
  return `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}
function _ownerTokenPath(lockDir) {
  return path.join(lockDir, 'owner')
}
function _writeOwnerToken(lockDir, token) {
  try { fs.writeFileSync(_ownerTokenPath(lockDir), token) } catch {}
}
function _readOwnerToken(lockDir) {
  try { return fs.readFileSync(_ownerTokenPath(lockDir), 'utf-8') } catch { return null }
}

/**
 * Try to acquire the STATUS_FILE write-lock.
 * Returns { ok: true, token } on success, { ok: false } after exhausting the retry budget.
 * NEVER throws — any fs error degrades gracefully to { ok: false }.
 *
 * Stale lock (mtime older than staleMs) is stolen with an IDENTITY-VERIFIED renameSync steal
 * (2026-09-26 review finding HIGH #1 — corrects the PRIOR "atomic rename" fix, which was still
 * disprovable: rename-onto-a-unique-name IS exclusive against other racers targeting the exact
 * same syscall, but it does nothing to stop a stealer from renaming away a lock that a DIFFERENT
 * process already replaced with a brand-new, non-stale one in the window between "we observed
 * staleness" and "we renamed it away" — a real adversarial repro (fs.statSync interception)
 * proved two processes could both end up believing they held the lock).
 *
 * The fix: capture the stale lock's identity (owner token + the SAME mtime value already used
 * to judge it stale) BEFORE renaming, then — after the rename — re-read that identity from the
 * MOVED (`evicted`) directory and compare. Renaming a directory does not change its mtime or
 * contents, so if `evicted` still carries the identity we observed, nobody replaced it in the
 * interim and it is safe to claim. If it does NOT match, we just evicted a lock someone else
 * legitimately holds (their fresh recreate raced ours): best-effort rename it back (only
 * succeeds if `lockDir` is currently free) and go back to waiting — we do NOT claim ownership.
 *
 * Honest residual (2026-09-26 review round 3 — corrects the PRIOR "honest residual" paragraph,
 * which named the wrong window): the pre-rename identity-capture gap (owner-token read + mtime
 * read, just before the rename) is NOT where the remaining risk lives — the post-rename identity
 * check above is exactly what catches a mismatch caused by something changing in that gap. The
 * REAL residual is the MOVE-ASIDE / RENAME-BACK window itself, i.e. the time between "we just
 * renamed a lock away that turned out not to be ours" and "we finished putting it back." A fresh
 * adversarial repro (renameSync interception, 3 concurrent actors — scratchpad
 * `review-hookpriv2/threeway.cjs`) proved two distinct consequences land in that window:
 *   (a) A third acquirer can legitimately claim the now-VACANT canonical path before our
 *       rename-back runs. Our rename-back then fails (the target exists again), so we correctly
 *       do NOT claim ownership ourselves — but the process whose lock we mistakenly evicted (now
 *       stuck at the orphaned `evicted` path) and the third acquirer (now at the canonical path)
 *       both still believe they hold the lock. We clean up the orphaned `evicted` directory
 *       either way (see below) so it does not leak on disk, but we cannot un-ring that bell for
 *       the two processes that were already told `{ok:true}`.
 *   (b) The lock's rightful owner can release while its lock is sitting at the moved-aside path
 *       (its release only ever touches the CANONICAL path, finds nothing there, and no-ops).
 *       Our rename-back then succeeds and resurrects that lock — now unowned by any live process
 *       — at the canonical path. It sits there as a zombie until its mtime naturally exceeds
 *       `staleMs` again, at which point the normal steal path reclaims it exactly like any other
 *       crashed-holder lock.
 * Both consequences require ~3 concurrent hook invocations racing a genuinely stale (crashed
 * holder) lock within a sub-millisecond window — not reachable from ordinary single-writer
 * traffic. Their worst case is bounded and matches the SAME envelope the lock exists to narrow
 * in the first place: (a) one lost STATUS_FILE update from the evicted-but-not-restored process
 * (identical to the pre-lock baseline hazard), and (b) a bounded, self-healing unavailability
 * window of at most `staleMs` (~2s) before the zombie is reclaimed — not an unbounded wedge.
 * A filesystem has no directory-level compare-and-swap, so this is narrowed, not eliminated.
 */
function acquireStatusLock() {
  const { lockDir, staleMs, waitMs, maxRetries } = STATUS_LOCK_CONFIG
  const token = _makeToken()
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      fs.mkdirSync(lockDir)
      _writeOwnerToken(lockDir, token)
      return { ok: true, token }   // we own the lock — fresh-lock race is mkdir-atomic
    } catch (mkErr) {
      if (!mkErr || mkErr.code !== 'EEXIST') return { ok: false }  // unexpected error
      // Lock dir exists. Read its owner token BEFORE stat-ing it (minimizes, does not
      // eliminate, the identity-capture window — see the doc comment above) so both pieces of
      // "what is this lock's identity" are captured as close together as the filesystem allows.
      const preOwner = _readOwnerToken(lockDir)
      try {
        const st = fs.statSync(lockDir)
        if (Date.now() - st.mtimeMs > staleMs) {
          const evicted = `${lockDir}.stale.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`
          try {
            fs.renameSync(lockDir, evicted)
          } catch (renErr) {
            if (renErr && renErr.code === 'ENOENT') continue  // lost the steal race — retry loop
            // Windows can report EPERM/EBUSY/EACCES when another process holds an open handle
            // on a file inside the directory (e.g. its `owner` token file) — this means
            // CONTENDED, not gone. Treat it like a fresh held lock: sleep and retry within the
            // bound rather than giving up and proceeding unlocked immediately (finding LOW #3).
            if (renErr && ['EPERM', 'EBUSY', 'EACCES'].includes(renErr.code)) {
              if (attempt < maxRetries) _syncSleep(waitMs)
              continue
            }
            return { ok: false }  // unexpected rename failure — bail (proceed unlocked)
          }
          // Re-validate: did we just evict the SAME stale instance we observed, or did someone
          // else's fresh lock get swapped in between our stat and this rename?
          const postOwner = _readOwnerToken(evicted)
          let postMtime = null
          try { postMtime = fs.statSync(evicted).mtimeMs } catch { /* leave null — treated as mismatch below */ }
          const sameInstance = postOwner === preOwner && postMtime === st.mtimeMs
          if (!sameInstance) {
            // We evicted a lock that is NOT the stale one we judged — it now belongs to
            // whoever legitimately holds it. Put it back (best-effort; only succeeds if
            // lockDir is currently free) and retry from scratch. We never claim ownership here.
            let restored = false
            try { fs.renameSync(evicted, lockDir); restored = true } catch {
              // Restore failed — per the class (a) race in the doc comment above, a THIRD
              // process already claimed lockDir while we were mid-steal. `evicted` is now
              // unreachable cruft (nothing will ever look at this specific `.stale.*` path
              // again): clean it up rather than leaking it on disk.
            }
            if (!restored) { try { fs.rmSync(evicted, { recursive: true, force: true }) } catch {} }
            if (attempt < maxRetries) _syncSleep(waitMs)
            continue
          }
          // Confirmed: `evicted` is the same stale instance we judged a moment ago. Claim a
          // fresh lock immediately.
          try {
            fs.mkdirSync(lockDir)
            _writeOwnerToken(lockDir, token)
            try { fs.rmSync(evicted, { recursive: true, force: true }) } catch {}
            return { ok: true, token }
          } catch {
            // Should not normally happen (we just evicted the only prior occupant of this
            // path) — clean up the evicted dir and fall through to the retry loop.
            try { fs.rmSync(evicted, { recursive: true, force: true }) } catch {}
            continue
          }
        }
      } catch (stErr) {
        // ENOENT = the holder released between our EEXIST and this stat — the lock is
        // FREE now; retry mkdir immediately instead of giving up.
        if (stErr && stErr.code === 'ENOENT') continue
        return { ok: false }  // other stat failure — bail (proceed unlocked)
      }
      // Lock is fresh and held by someone else; busy-wait
      if (attempt < maxRetries) _syncSleep(waitMs)
    }
  }
  return { ok: false }  // budget exhausted — proceed unlocked (availability over consistency)
}

/**
 * Release the STATUS_FILE write-lock. Only call when lock.ok === true, passing the SAME
 * `token` returned by that acquireStatusLock() call. NEVER throws.
 *
 * Token-gated: if the lock dir currently holds a DIFFERENT token (another process stole it
 * after our staleMs window expired, e.g. we were descheduled past the stale threshold), this is
 * a no-op — removing it would delete a lock we no longer own out from under its new holder.
 * A missing/unreadable token file (legacy state, or the lock vanished already) is treated as
 * safe to clear. Called with no token (legacy zero-arg form) skips the ownership check entirely.
 *
 * Honest residual (review finding LOW #4): this is read-token-then-rmSync, not atomic — another
 * process could steal the lock in the gap between our token read and our rmSync call, and we'd
 * remove ITS fresh lock. Narrower than it looks in practice: a legitimate steal only happens
 * after `staleMs` (2s) of us NOT refreshing the lock, and we refresh (by virtue of still running
 * this exact function on our own still-held lock) essentially immediately after acquiring — so
 * the window this could bite in is the same order of magnitude as the acquire-side window
 * documented above, not a new, larger one. Also narrow: a `null` owner token (the brief window
 * between a fresh `mkdirSync` and its own `_writeOwnerToken` call, a few sync instructions wide)
 * is currently treated as "safe to remove" by the `owned !== null` check — this could, in
 * principle, let a release-with-token call race a fresh acquire whose token write hasn't landed
 * yet. Not closed here: doing so would require a rename-verify release symmetric to the acquire
 * fix above, which is more machinery than this LOW-severity, narrow window currently justifies
 * (per review: "document or use rename-verify release" — documenting per that explicit option).
 */
function releaseStatusLock(token) {
  const { lockDir } = STATUS_LOCK_CONFIG
  try {
    if (token !== undefined) {
      const owned = _readOwnerToken(lockDir)
      if (owned !== null && owned !== token) return  // someone else owns it now — do not remove
    }
    fs.rmSync(lockDir, { recursive: true, force: true })
  } catch {}
}

// ─── Shared role list — single source for Stop handler and merge logic ───
const VALID_HOOK_ROLES = ['pm', 'arch', 'dev', 'qa', 'ops', 'res', 'gate', 'designer']

// ─── Role mapping ───

function toolToRole(tool) {
  const map = {
    Edit: 'dev', Write: 'dev', NotebookEdit: 'dev',
    Bash: 'ops',
    // AVO-154: PowerShell is the user's primary shell tool on Windows — same ops role as Bash.
    // tool_input.command carries the command string, identical to Bash shape.
    PowerShell: 'ops',
    Read: 'res', Glob: 'res', Grep: 'res',
    Agent: 'pm', TodoWrite: 'pm',
    WebFetch: 'res', WebSearch: 'res',
    EnterPlanMode: 'arch', ExitPlanMode: 'arch',
    AskUserQuestion: 'gate',
    // Skill and ToolSearch are meta-tools — let the unknown-tool fallback ('dev') handle them.
    // They do not represent user-facing work units; no dedicated role mapping added.
  }
  return map[tool] || 'dev'
}

function skillToRoleExtended(name) {
  if (!name) return 'dev'
  if (/design|ui|ux|style|visual|brand/i.test(name)) return 'designer'
  return skillToRole(name)
}

// Smart file routing — override tool-based role for Edit/Write/Read based on file type
function fileToRole(filePath) {
  if (!filePath) return null
  const f = filePath.replace(/\\/g, '/').toLowerCase()
  const base = path.basename(f)

  // Test files → qa
  if (/\.(test|spec)\.(js|ts|jsx|tsx|py|rb|go|java|cjs|mjs)$/.test(base)) return 'qa'
  if (/\/(tests?|__tests?|specs?)\//i.test(f)) return 'qa'

  // CI/CD and infra → ops
  if (/^dockerfile/i.test(base)) return 'ops'
  if (/docker-compose/i.test(base)) return 'ops'
  if (/\/(\.github|\.gitlab|\.circleci|\.buildkite|\.drone)\//i.test(f)) return 'ops'
  if (/\.(ya?ml|toml)$/.test(base) && !/^package/.test(base)) return 'ops'

  // Docs / notes → res
  if (/\.(md|mdx|txt|rst|adoc)$/.test(base)) return 'res'
  if (/\/(docs?|wiki|notes?)\//i.test(f)) return 'res'

  // Architecture / ADR → arch
  if (/\/(adr|architecture)\//i.test(f)) return 'arch'
  if (/\.(puml|drawio)$/.test(base)) return 'arch'

  // Design / UI → designer
  if (/\.(css|scss|less|sass)$/.test(base)) return 'designer'
  if (/\.(svg|figma|sketch|xd|ai)$/.test(base)) return 'designer'
  if (/\/(design|ui|ux|styles?|themes?|assets?)\//i.test(f)) return 'designer'
  if (/\.(png|jpe?g|gif|webp|ico)$/.test(base)) return 'designer'

  return null  // null = fall through to tool-based mapping
}

// AVO-106: which tools publish `activeFile` (the co-EDITING signal that drives the pair overlay).
// ONLY write-class tools (Edit/Write) — Read is deliberately excluded: two agents merely reading the
// same file is not collaboration, so a pair overlay off co-reads would over-claim. Pure + exported.
function activeFileForTool(tool, fullPath) {
  return (tool === 'Edit' || tool === 'Write') ? (fullPath || null) : null
}

// Extract full file path from tool_input (for routing, not display)
function extractFilePath(tool, toolInput) {
  if (!toolInput || !['Edit', 'Write', 'Read'].includes(tool)) return null
  try {
    const input = typeof toolInput === 'string' ? JSON.parse(toolInput) : toolInput
    return input.file_path || input.path || null
  } catch { return null }
}

function skillToRole(name) {
  if (!name) return 'dev'
  const n = name.toLowerCase()

  // ── Specific compound patterns first (before generic keyword catch-alls) ──
  // CEO / exec review → gate (approval/policy authority)
  if (/ceo|exec|stakeholder|board/i.test(n)) return 'gate'
  // Engineering / architecture review → arch
  if (/eng.?review|arch.?review|plan.eng|technical.review|adr/i.test(n)) return 'arch'
  // Design / UI review → designer
  if (/design.?review|ui.?review|ux.?review|visual.?review/i.test(n)) return 'designer'
  // Security / compliance review → gate
  if (/security.?review|compliance.?review|pentest|vuln/i.test(n)) return 'gate'
  // Product / spec / intake → pm
  if (/product.?review|spec.?intake|prd|roadmap.?review/i.test(n)) return 'pm'

  // ── Generic keyword fallbacks ──
  if (/plan|spec|bootstrap|decide|intake|priorit|backlog/i.test(n)) return 'pm'
  if (/review|test|lint|classify|qa|quality/i.test(n)) return 'qa'
  if (/implement|code|fix|debug|build|feature/i.test(n)) return 'dev'
  if (/ship|deploy|handoff|retro|release|infra/i.test(n)) return 'ops'
  if (/research|explore|search|analyz|investigat/i.test(n)) return 'res'
  if (/architect|brainstorm|diagram|schema|rfc/i.test(n)) return 'arch'
  if (/security|gate|audit|comply|guard|permission/i.test(n)) return 'gate'
  if (/design|ui|ux|style|visual|brand|figma/i.test(n)) return 'designer'
  return 'dev'
}

// ─── Context extraction — pull the meaningful bit from tool_input ───

function shortFile(filePath) {
  if (!filePath) return null
  // Normalize backslashes so path.basename works on Linux with Windows-style paths
  return path.basename(filePath.replace(/\\/g, '/'))
}

function shortCommand(cmd) {
  if (!cmd) return null
  // "cd /some/path && npm run test" → "npm run test"
  // "git status" → "git status"
  const parts = cmd.split('&&').map(s => s.trim())
  const last = parts[parts.length - 1]
  // Truncate long commands
  return last.length > 30 ? last.slice(0, 27) + '...' : last
}

// AVO-126: a Bash bubble must read like office life, never like a terminal. Map the
// command to a friendly noun (no raw command, no filesystem path EVER) so the working
// ("⚡ tests"), done ("✅ tests done") and error ("❌ tests failed") frames all stay
// in-character. Unknown commands fall back to a generic noun, never the raw string.
function bashVibeLabel(cmd, lang = LANG) {
  const zh = lang === 'zh-TW'
  const fallback = zh ? '指令' : 'a command'
  if (!cmd || typeof cmd !== 'string') return fallback
  // Split the command into sub-commands on &&, ||, ;, |, and newlines, then classify each.
  // The Claude Code harness often wraps a command as `cd "<dir>" && <real cmd>` or
  // `bash -c "<real cmd>"`, so the meaningful program is rarely the WHOLE string and not
  // always the LAST segment. Scan every segment and return the FIRST meaningful office
  // noun, skipping trivial glue (cd/echo/sleep/pwd). Never returns a raw command or path.
  const classifySeg = (segRaw) => {
    let s = segRaw
    // Strip surrounding quotes + shell-wrapper prefixes (bash -c, sh -c, pwsh -Command, eval), iteratively.
    for (let i = 0; i < 3; i++) {
      s = s.replace(/^(['"])([\s\S]*)\1$/, '$2').trim()
      s = s.replace(/^(?:eval|bash|sh|zsh|dash|ksh|pwsh|powershell|cmd(?:\.exe)?)\b(?:\s+(?:-{1,2}[a-z]+|\/[a-z]+))*\s+/i, '').trim()
    }
    const prog = s.toLowerCase()
    if (!prog) return null
    // Program-anchored checks MUST run first so that compound commands like
    // 'git checkout build-fix' or 'git commit -m "add test"' match 'git' (^git anchor)
    // rather than the unanchored 'build'/'test' keyword checks below.
    // Invariant: no case below may match before a more-specific ^anchor case above it.
    if (/^git\b/.test(prog)) return 'git'
    if (/^(curl|wget|http|ping|ssh|scp|rsync)\b/.test(prog)) return zh ? '連線' : 'a fetch'
    if (/^(docker|kubectl|helm|terraform|pm2|systemctl|nginx|serve)\b/.test(prog)) return zh ? '部署' : 'ops'
    if (/^(python|python3|node|deno|bun|go|cargo|ruby|php|java|dotnet)\b/.test(prog)) return zh ? '程式' : 'a script'
    if (/^(ls|dir|find|cat|head|tail|grep|rg|less|more|tree|stat|wc|file)\b/.test(prog)) return zh ? '檔案' : 'files'
    if (/^(mkdir|rm|mv|cp|touch|chmod|chown|ln|tar|zip|unzip)\b/.test(prog)) return zh ? '檔案' : 'files'
    // Unanchored keyword checks — only reached when the program is not one of the above
    if (/(vitest|jest|pytest|mocha|\btest\b)/.test(prog)) return zh ? '測試' : 'tests'
    if (/(npm run build|vite build|\btsc\b|webpack|rollup|\bcompile\b|\bmake\b|\bbuild\b)/.test(prog)) return zh ? '建置' : 'the build'
    if (/(npm i\b|npm ci\b|npm install|yarn add|pnpm i\b|pnpm add|pip install|\binstall\b)/.test(prog)) return zh ? '套件' : 'deps'
    if (/(npm run|npm start|yarn |pnpm |npx )/.test(prog)) return zh ? '腳本' : 'a script'
    return null  // trivial glue (cd/echo/sleep/pwd/which) or unknown — skip
  }
  for (const seg of cmd.split(/&&|\|\||;|\n|\|/).map(s => s.trim()).filter(Boolean)) {
    const m = classifySeg(seg)
    if (m) return m
  }
  return fallback
}

// AVO-154: dual-read normalization — the runtime sends `tool_response` (object) on this
// platform, but the spec / future runtimes may send `tool_result` (string).  This helper
// returns a plain string for downstream checks (first-line heuristic, label building).
// Exported for unit tests.
//
// Priority:
//   1. event.tool_result if present (string → as-is; object → JSON.stringify)
//   2. event.tool_response if present and object → prefer .stderr (non-empty), else .stdout
//   3. event.tool_response if a string → as-is
//   4. fallback ''
//
// CONTRACT: this function NEVER throws; always returns a string.
function toolResultText(event) {
  if (event === null || event === undefined || typeof event !== 'object') return ''
  // Priority 1: tool_result (legacy / future runtimes)
  if (event.tool_result !== undefined) {
    const tr = event.tool_result
    if (typeof tr === 'string') return tr
    if (tr !== null && typeof tr === 'object') {
      try { return JSON.stringify(tr) } catch { return '' }
    }
    return ''
  }
  // Priority 2: tool_response (this runtime's shape)
  const resp = event.tool_response
  if (resp === undefined || resp === null) return ''
  if (typeof resp === 'string') return resp
  if (typeof resp === 'object' && !Array.isArray(resp)) {
    const stderr = typeof resp.stderr === 'string' ? resp.stderr : ''
    const stdout = typeof resp.stdout === 'string' ? resp.stdout : ''
    // Prefer stderr when non-empty (shell errors typically land there)
    return stderr || stdout
  }
  // Array or other object: stringify
  try { return JSON.stringify(resp) } catch { return '' }
}

// AVO-110 / #29: derive a language-neutral blocked-reason from ONLY the signals the hook
// can honestly observe. This is the honesty firewall — a specific reason is returned ONLY
// when the evidence proves it; every ambiguous case falls back to 'blocked-unknown' (the
// load-bearing default, mirroring the office pet's hide-on-blocker guarantee). It NEVER
// guesses: the documented trap is that bashVibeLabel returns the FIRST segment's noun while
// is_error is one boolean for the WHOLE compound command (wrong-segment attribution), so
// compound commands are refused outright.
//   - SAME-EVENT ANCHOR: only the TRUSTED explicit `is_error === true` unlocks a specific
//     reason; the first-line heuristic path (is_error undefined) → unknown.
//   - RUNNER-PRESENT: a launch failure (ENOENT/command not found/…) means the program never
//     ran, so "blocked on the test run" would over-claim → unknown.
//   - CD-GLUE: strip exactly ONE leading `cd "<path>" && ` wrapper (the Claude Code harness
//     shape); cd cannot be the failing program, so this is honest.
//   - SINGLE-SEGMENT GUARD: any remaining shell operator (&&,||,;,|,newline,&) → unknown.
//   - ANCHORED ALLOWLIST: ^-anchored program match only; the overloaded bare
//     \binstall\b/\bbuild\b/\bmake\b keywords are intentionally DROPPED.
function deriveBlockedReason({ isErrorExplicit, command, toolResultFirstLine } = {}) {
  const UNKNOWN = 'blocked-unknown'
  if (isErrorExplicit !== true) return UNKNOWN
  // A command this long may have been clipped on input, hiding a later operator.
  if (typeof command !== 'string' || !command.trim() || command.length >= CLIPPED_STRING_CHARS) return UNKNOWN
  const firstLine = typeof toolResultFirstLine === 'string' ? toolResultFirstLine.trim() : ''
  // errno tokens anchored at start (avoid mid-prose false positives); the "command/…: not
  // found" launch phrase may appear after the program name (`vitest: command not found`).
  if (/^(ENOENT|EACCES|EPERM|No such file)/i.test(firstLine) || /(command not found|: not found)\b/i.test(firstLine))
    return UNKNOWN
  // Strip ONE leading glue-only `cd "<path>" && ` prefix, then guard against any operator.
  const cmd = command.trim().replace(/^cd\s+(?:"[^"]*"|'[^']*'|\S+)\s+&&\s+/, '')
  if (/&&|\|\||;|\||\n|&/.test(cmd)) return UNKNOWN
  const c = cmd.trim().toLowerCase()
  if (/^(vitest|jest|pytest|mocha|npm (run )?test|yarn test|pnpm test)(?=$|\s)/.test(c)) return 'test-run-failed'
  if (/^(npm run build|vite build|tsc|webpack|rollup)(?=$|\s)/.test(c)) return 'build-failed'
  if (/^(npm (i|ci|install)|yarn add|pnpm (i|add)|pip install)(?=$|\s)/.test(c)) return 'deps-failed'
  return UNKNOWN
}

// AVO-110 EPHEMERAL gate (single source for both the fresh-write and the carry-forward sites):
// a reasonCode is retained ONLY while the agent is blocked. A non-blocked status (done/idle/…)
// returns null so no stale reason survives — even when another agent's event rebuilds this record.
function pickReason(status, reasonCode) {
  return status === 'blocked' && typeof reasonCode === 'string' ? reasonCode : null
}

// A sub-agent description with its leading "<path>:" removed, or null when a path would still
// show. Windows, UNC and ~ forms included; folder names may contain spaces.
function agentContext(description) {
  if (typeof description !== 'string' || !description) return null
  const root = /^(?:[A-Za-z]:(?=[\\/])|~(?=[\\/]))?[\\/]/
  let text = description.trim()
  if (root.test(text)) {
    const labelled = text.replace(/^(?:[A-Za-z]:|~)?[\\/][^:]*:\s+/, '')
    if (labelled !== text) text = labelled
    else {
      // Without a "<path>: " label, the words after a path may be the rest of a folder name that
      // has a space. Keep them only after a colon or a slash command ("/review ...").
      const head = /^(?:[A-Za-z]:|~)?[\\/][^\s:]*[:\s]*/.exec(text)[0]
      text = text.slice(head.length)
      if (!(/:\s*$/.test(head) || /^\/[a-z][a-z-]*\s+$/i.test(head)) || /[\\/]/.test(text)) return null
    }
  }
  if (/\\|(?:^|[^\w.])(?:[A-Za-z]:\/|~\/|\/[^\s/]+\/)/.test(text)) return null
  return text.trim().slice(0, 30) || null
}

function urlHost(url) {
  if (typeof url !== 'string' || !url) return null
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`).hostname
    return host.slice(0, 25) || null
  } catch { return null }  // not a URL: show the generic label, never the raw text
}

function extractContext(tool, toolInput, lang = LANG) {
  if (!toolInput) return null
  try {
    const input = typeof toolInput === 'string' ? JSON.parse(toolInput) : toolInput
    switch (tool) {
      case 'Edit':
      case 'Write':
      case 'Read':
        return shortFile(input.file_path || input.path)
      case 'Bash':
      case 'PowerShell':
        // AVO-126: never surface a raw shell command/path in a bubble — use an office-vibe noun.
        // AVO-154: PowerShell shares the same tool_input.command field as Bash.
        return bashVibeLabel(input.command || input.cmd, lang)
      case 'Glob': {
        // Basename-ize glob patterns — an absolute path like /home/user/src/**/*.test.js
        // is reduced to *.test.js so the bubble never leaks a filesystem path.
        const gPat = input.pattern || null
        if (!gPat) return null
        // If the pattern contains a slash, extract only the final path component / glob segment
        const gBase = gPat.replace(/\\/g, '/').split('/').pop() || gPat
        return gBase.slice(0, 30)
      }
      case 'Agent': {
        // Privacy fix (2026-09-26 audit finding 3): no `input.prompt` fallback any more — a
        // sub-agent's full prompt can carry arbitrary free text (product names, PII, etc.) that
        // `description` (a short human-authored label) does not. No description → no context,
        // same as any other tool with nothing to show (falls through to the generic label).
        return agentContext(input.description)
      }
      case 'WebFetch':
        // The host name only: never the path, the query string or a free-text query.
        return urlHost(input.url)
      case 'WebSearch':
        // Privacy fix (2026-09-26 audit finding 3): previously returned the raw search query
        // verbatim (bounded only by the generic 200-char field cap), unlike WebFetch (hostname
        // only) and Bash/PowerShell (office-vibe noun via AVO-126 — see bashVibeLabel and
        // docs/specs/ux-vibe-rebalance.md's "no raw text in a bubble" posture). A search query
        // can carry arbitrary free text, so it gets the same treatment: no context here means
        // toolLabel() falls through to its existing generic-noun fallback for WebSearch
        // ('🌐 Searching' / '🌐 搜尋中' etc.) instead of ever showing what was searched for.
        return null
      case 'TodoWrite':
        return input.todos?.length ? (lang === 'zh-TW' ? `${input.todos.length} 個任務` : `${input.todos.length} tasks`) : null
      case 'EnterPlanMode':
      case 'ExitPlanMode':
        return null
      // Grep patterns and AskUserQuestion text are free text: no context, generic label.
      default:
        return null
    }
  } catch {
    return null
  }
}

// ─── Labels — office vibe + clear step indication ───

function toolLabel(tool, context, isDone) {
  if (isDone) {
    const ctx = context ? ` ${context}` : ''
    // When context is present: use only the two context-bearing variants (indices 0 and 1)
    // so the context string is always visible in the bubble.
    // When context is absent: pick from all four labels (indices 0-3 are generic anyway).
    // The "* 2" multiplier on random was dead code that made labels 2 and 3 unreachable
    // when context was present — removed in favour of this explicit two-array pattern.
    if (context) {
      return pick(LANG === 'en'
        ? [`✅${ctx} done`, `✅${ctx} ready`]
        : [`✅${ctx} 好了`, `✅${ctx} 搞定`])
    }
    return pick(LANG === 'en'
      ? ['✅ Done!', '✅ Next', '✅ All good', '✅ Complete']
      : ['✅ 完成！', '✅ 下一個', '✅ 搞定了', '✅ OK'])
  }

  if (context) {
    const labels = {
      Edit:   LANG === 'en' ? `✏️ Edit ${context}`   : `✏️ 改 ${context}`,
      Write:  LANG === 'en' ? `📝 Write ${context}`  : `📝 寫 ${context}`,
      Read:   LANG === 'en' ? `📖 Read ${context}`   : `📖 讀 ${context}`,
      Bash:   `⚡ ${context}`,
      Glob:   LANG === 'en' ? `🔍 Find ${context}`   : `🔍 找 ${context}`,
      Agent:  `📋 ${context}`,
      TodoWrite:  `📋 ${context}`,
      WebFetch: `🌐 ${context}`,
      WebSearch: `🌐 ${context}`,
    }
    return labels[tool] || `💻 ${context}`
  }

  const fallback = LANG === 'en' ? {
    Edit:         ['✏️ Editing code', '✏️ Making changes'],
    Write:        ['📝 Writing file', '📝 Generating'],
    Read:         ['📖 Reading docs', '📖 Researching'],
    Glob:         ['🔍 Finding files', '🔍 Searching around'],
    Grep:         ['🔎 Searching code', '🔎 Looking for clues'],
    Bash:         ['⚡ Running command', '⚡ Terminal time'],
    Agent:        ['📋 Delegating task', '📋 Teamwork'],
    WebFetch:     ['🌐 Fetching data', '🌐 Browsing'],
    WebSearch:    ['🌐 Searching', '🌐 Looking it up'],
    NotebookEdit: ['📓 Editing notebook', '📓 Experimenting'],
    TodoWrite:    ['📋 Organizing tasks', '📋 Planning'],
    EnterPlanMode:['🏗️ Planning', '🏗️ Thinking it through'],
    ExitPlanMode: ['🏗️ Plan ready!', '🏗️ Got it figured out'],
    AskUserQuestion: ['🚪 Asking user', '🚪 Quick check'],
  } : {
    Edit:         ['✏️ 改 code 中', '✏️ 下刀了'],
    Write:        ['📝 寫新檔案', '📝 生成中'],
    Read:         ['📖 翻資料中', '📖 研究研究'],
    Glob:         ['🔍 找檔案中', '🔍 翻箱倒櫃'],
    Grep:         ['🔎 搜原始碼', '🔎 找線索中'],
    Bash:         ['⚡ 跑指令中', '⚡ 終端機出動'],
    Agent:        ['📋 派子任務', '📋 分工合作'],
    WebFetch:     ['🌐 查資料中', '🌐 上網看看'],
    WebSearch:    ['🌐 搜尋中', '🌐 找答案中'],
    NotebookEdit: ['📓 改 notebook', '📓 跑實驗中'],
    TodoWrite:    ['📋 整理任務中', '📋 排工作'],
    EnterPlanMode:['🏗️ 規劃架構中', '🏗️ 想想怎麼做'],
    ExitPlanMode: ['🏗️ 架構定案！', '🏗️ 計劃好了'],
    AskUserQuestion: ['🚪 問問看', '🚪 確認一下'],
  }
  return pick(fallback[tool] || (LANG === 'en' ? ['💻 Working', '💻 Busy'] : ['💻 處理中', '💻 忙著呢']))
}

function skillLabel(skill, isDone) {
  if (isDone) return pick(LANG === 'en'
    ? ['✅ Report done', '✅ Task complete', '✅ Wrapping up!']
    : ['✅ 報告完畢', '✅ 任務結束', '✅ 收工！'])

  if (LANG === 'en') {
    if (/plan/i.test(skill))                return '📊 Planning'
    if (/spec|bootstrap/i.test(skill))      return '📋 Writing spec'
    if (/review/i.test(skill))              return '🧐 Reviewing'
    if (/test/i.test(skill))                return '🧪 Testing'
    if (/implement|code/i.test(skill))      return '⌨️ Coding'
    if (/fix|debug/i.test(skill))           return '🔧 Debugging'
    if (/ship|deploy/i.test(skill))         return '🚀 Deploying'
    if (/research|explore/i.test(skill))    return '🔬 Researching'
    if (/architect|design/i.test(skill))    return '🏗️ Designing'
    if (/security|audit/i.test(skill))      return '🛡️ Security check'
    return `💼 ${skill}`
  }

  if (/plan/i.test(skill))                return '📊 規劃中'
  if (/spec|bootstrap/i.test(skill))      return '📋 寫規格中'
  if (/review/i.test(skill))              return '🧐 Review 中'
  if (/test/i.test(skill))                return '🧪 跑測試中'
  if (/implement|code/i.test(skill))      return '⌨️ 開發中'
  if (/fix|debug/i.test(skill))           return '🔧 修 bug 中'
  if (/ship|deploy/i.test(skill))         return '🚀 部署中'
  if (/research|explore/i.test(skill))    return '🔬 研究中'
  if (/architect|design/i.test(skill))    return '🏗️ 設計架構中'
  if (/security|audit/i.test(skill))      return '🛡️ 安全檢查中'
  return `💼 ${skill}`
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)] }

// ─── Skill context — persist skill→role across tool calls within a subagent ───
// When SubagentStart fires (e.g. /review), we save the skill's role to a temp file.
// PreToolUse/PostToolUse events within that subagent (same agent_id) read the file
// and use the skill's role instead of the tool/file-based role, keeping the right
// character active throughout the skill (e.g. QA stays working during /review).

function sanitizeId(id) {
  if (typeof id !== 'string') return 'unknown'
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'unknown'
}

function skillContextPath(agentId) {
  return path.join(os.homedir(), '.claude', `office-skill-${sanitizeId(agentId)}.json`)
}

function saveSkillContext(agentId, role, skillName) {
  try {
    const p = skillContextPath(agentId)
    const dir = path.dirname(p)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const json = JSON.stringify({ role, skillName })
    const tmp = p + '.tmp.' + process.pid + '.' + (Math.random().toString(36).slice(2) + '000000').slice(0, 6)
    try {
      fs.writeFileSync(tmp, json, { mode: 0o600 })
      fs.renameSync(tmp, p)
    } catch {
      try { fs.writeFileSync(p, json, { mode: 0o600 }) } catch {}
      try { fs.unlinkSync(tmp) } catch {}
    }
  } catch {}
}

function readSkillContext(agentId) {
  if (!agentId) return null
  try {
    return JSON.parse(fs.readFileSync(skillContextPath(agentId), 'utf-8'))
  } catch { return null }
}

function clearSkillContext(agentId) {
  try { fs.unlinkSync(skillContextPath(agentId)) } catch {}
}

// SubagentStop: should the workflow banner this stop pairs with be cleared?
// - Known owner (existingWorkflowAgentId set): clear ONLY on an exact agent_id match, so a
//   straggler stop for a finished subagent can't clobber a new same-type subagent's banner.
// - Orphaned banner (existingWorkflowAgentId null — a SubagentStart set the workflow without
//   an agent_id, so _workflowAgentId never got populated): an id match is impossible, so
//   clear when the stopping subagent's type matches the workflow string OR when no type is
//   supplied. An orphaned banner is already un-ownable; clearing it beats leaking it. (The
//   Stop handler is the hard backstop — `workflow: null` — but clearing here avoids a
//   mid-turn stuck banner.)
function shouldClearWorkflowOnSubagentStop(existingWorkflowAgentId, agentId, existingWorkflow, agentType) {
  if (existingWorkflowAgentId) return existingWorkflowAgentId === agentId
  const type = (agentType || '').slice(0, 200)
  return type === '' || existingWorkflow === type
}

// The "live" statuses, as src/utils/statusContract.mjs and scanSessions count them (hooks
// cannot import, so the list is repeated; a test compares the counts).
const LIVE_STATUSES = ['working', 'blocked', 'planning', 'awaiting-approval']
function countActive(agents) {
  return agents.filter(a => LIVE_STATUSES.includes(a.status)).length
}

// Should this event's output carry the Stop idle signal (_stopped:true) forward?
// The carry-forward protects Stop's idle state from being erased by a PostToolUse that wins a
// last-writer race with Stop. But `_stopped:true` (turn over / office idle) is mutually
// exclusive with `activeCount >= 1` (an agent is in a live status): emitting both is a
// self-contradictory state. A straggler PreToolUse that slips past the 30s entry guard asserts
// a working agent (activeCount 1) while recheckStopped is still true — the old unconditional
// carry produced `{_stopped:true, activeCount:1, working}`. Gating on activeCount===0 keeps the
// race protection for winding-down `done` events (which leave 0 active) yet clears the idle
// signal whenever the event genuinely asserts activity. UserPromptSubmit never carries it (it
// is the event that legitimately ends the stopped state).
function shouldCarryStoppedSignal(recheckStopped, hookEvent, activeCount) {
  return Boolean(recheckStopped) && hookEvent !== 'UserPromptSubmit' && activeCount === 0
}

// AVO-101: Claude Code carries `permission_mode` on every tool event. In plan mode it is
// 'plan' — the agent is architecting an approach with read-only tools before touching code.
// Surface that as a distinct 'planning' status (→ gantt-chart animation) instead of the
// generic 'working', so plan mode is visible in the office. Any other mode stays 'working'.
function statusForPreToolUse(permissionMode) {
  return permissionMode === 'plan' ? 'planning' : 'working'
}

// AVO-108: token usage isn't in the hook payload, but `transcript_path` points to a JSONL
// whose last assistant message carries `usage`. Read ONLY the file tail so cost is
// O(tail), not O(transcript) — a 3.6 MB transcript reads in <1 ms. Returns the current
// context size (input + cache_creation + cache_read) and the last response's output tokens,
// or null on any failure (never throws — the hook must stay fast and crash-proof).
// The default tail starts at 64 KB and widens to 256 KB, then 1 MB, ONLY while no usage is
// found: a tool result larger than 64 KB after the last assistant message hid the usage
// (8 of 300 real transcripts on 2026-12-16; 0 at 256 KB). An explicit `tailBytes` reads
// exactly that window.
const TOKEN_TAIL_WINDOWS = [65536, 262144, 1048576]
function readLatestTokenUsage(transcriptPath, tailBytes) {
  // The path comes from the event: an absolute local file only (same rule as a launch dir).
  if (!_validLaunchDir(transcriptPath)) return null
  try {
    const windows = tailBytes ? [tailBytes] : TOKEN_TAIL_WINDOWS
    // Non-blocking, so opening a FIFO returns at once; the type is checked on the open handle.
    const fd = fs.openSync(transcriptPath, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0))
    try {
      const st = fs.fstatSync(fd)
      if (!st.isFile()) return null
      const size = st.size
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
        // Scan backwards: the latest usage line is usually within the last few lines, so
        // most reads parse very little. Model falls back to the nearest earlier usage line.
        let usage = null, model = null
        const lines = buf.toString('utf-8').split('\n')
        for (let k = lines.length - 1; k >= 0; k--) {
          const line = lines[k]
          if (!line.includes('"usage"')) continue
          let o; try { o = JSON.parse(line) } catch { continue }
          const m = o && o.message
          if (!(m && m.usage && typeof m.usage === 'object')) continue
          if (!usage) usage = m.usage
          if (m.model) { model = m.model; break }
        }
        if (usage) {
          const ctx = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0)
          return { ctx, out: usage.output_tokens || 0, model: model || null }
        }
        if (start === 0) break  // whole file already read — a wider window finds nothing more
      }
    } finally { fs.closeSync(fd) }
    return null
  } catch { return null }
}

// A token-usage object previously written by this hook, validated before it is carried
// forward (the status file is untrusted input on read). null for anything malformed.
function carriedTokens(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null
  const okInt = (n) => Number.isSafeInteger(n) && n >= 0
  if (!okInt(t.ctx) || !okInt(t.out)) return null
  return { ctx: t.ctx, out: t.out, model: typeof t.model === 'string' ? t.model.slice(0, 200) : null }
}

// True when the existing status file was written for THIS session. Carry-forward of
// tokens/effort requires it, so a new session never inherits another session's meter.
function sameSessionOwner(existingOwnerHash, sessionOwnerHash) {
  return typeof sessionOwnerHash === 'string' && !!sessionOwnerHash && existingOwnerHash === sessionOwnerHash
}

// AVO-102: the model's effort level for this turn (low|medium|high|xhigh|max), carried on
// tool-context events. Returns the level string, or null when absent/unrecognized.
const HOOK_EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
function effortLevel(event) {
  const lvl = event && event.effort && event.effort.level
  return HOOK_EFFORT_LEVELS.includes(lvl) ? lvl : null
}

// ─── Helper-huddle: subagent helper list ops ───
// Produces a stable 4-char hex hash of a string, using the existing crypto module.
// Stability contract: same agentId → same hash across calls within a process run.
function helperHash(str) {
  if (!str) return (Math.random().toString(16) + '0000').slice(2, 6)
  try {
    return require('crypto').createHash('md5').update(str).digest('hex').slice(0, 4)
  } catch {
    // Fallback: simple djb2 truncated to 4 hex chars (no crypto dep required)
    let h = 5381
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h) ^ str.charCodeAt(i)
    return ((h >>> 0).toString(16) + '0000').slice(0, 4)
  }
}

// Returns a new helpers array with one helper appended for the given subagent.
// De-duplicates by id: if a helper with the same id already exists, it is replaced
// in-place (preserving position) rather than appended — prevents duplicate entries
// when SubagentStart re-fires for the same agent_id.
// Capped at 64 entries (oldest first-in is evicted when the cap is exceeded).
function helperAdd(helpers, role, agentId, agentType) {
  try {
    const safeHelpers = Array.isArray(helpers) ? helpers : []
    const id = role + '#' + helperHash(agentId || agentType || String(safeHelpers.length))
    const record = {
      id,
      parentRole: typeof role === 'string' ? role : 'dev',
      label: typeof agentType === 'string' ? agentType.slice(0, 200) : '',
    }
    // De-duplicate: replace existing record with same id rather than appending a second copy.
    const existingIdx = safeHelpers.findIndex(h => h && h.id === id)
    let next
    if (existingIdx !== -1) {
      next = [...safeHelpers.slice(0, existingIdx), record, ...safeHelpers.slice(existingIdx + 1)]
    } else {
      next = [...safeHelpers, record]
    }
    return next.length > 64 ? next.slice(next.length - 64) : next
  } catch { return Array.isArray(helpers) ? helpers : [] }
}

// Returns a new helpers array with the matching helper removed.
// Matches by id (role + '#' + hash(agentId)). When agentId is missing, removes the
// oldest helper for that role (best-effort, per contract).
function helperRemove(helpers, role, agentId) {
  try {
    const safeHelpers = Array.isArray(helpers) ? helpers : []
    if (!safeHelpers.length) return safeHelpers
    if (agentId) {
      // Known agent_id: remove exact match; if no match found, return unchanged.
      const targetId = role + '#' + helperHash(agentId)
      const idx = safeHelpers.findIndex(h => h && h.id === targetId)
      if (idx !== -1) return [...safeHelpers.slice(0, idx), ...safeHelpers.slice(idx + 1)]
      return safeHelpers
    }
    // No agent_id: best-effort — remove oldest helper for this role
    const idx = safeHelpers.findIndex(h => h && h.parentRole === role)
    if (idx !== -1) return [...safeHelpers.slice(0, idx), ...safeHelpers.slice(idx + 1)]
    return safeHelpers
  } catch { return Array.isArray(helpers) ? helpers : [] }
}

// AVO-237: the neutral row for a role whose earlier block or approval request is over.
function clearedWaitingRole(role) {
  return { role, task: null, status: 'idle', label: null, hint: null, reasonCode: null, activeFile: null }
}

// ─── Main ───

function processEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return
  const hookEvent = event.hook_event_name
  const upstreamPromptHash = hashUpstreamPromptId(event.prompt_id)
  const sessionOwnerHash = hashSessionId(event.session_id)
  const allowedEvents = new Set([
    'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure',
    'SubagentStart', 'SubagentStop', 'PermissionDenied', 'PermissionRequest',
    'StopFailure', 'Stop', 'SessionEnd', 'Notification',
  ])
  if (!allowedEvents.has(hookEvent)) return
  if (hookEvent === 'Notification' && event.notification_type !== 'permission_prompt') return
  if (['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest'].includes(hookEvent)
      && (typeof event.tool_name !== 'string' || !event.tool_name.trim())) return
  if (hookEvent === 'Notification' && (typeof event.tool_name !== 'string' || !event.tool_name.trim())) return

  // Which checkout this session works in (launch identity), decided before any status-file path
  // is derived: the recorded first-event checkout, else process.cwd() as before.
  const launch = sessionLaunchDir(sessionOwnerHash, event.cwd)
  _sessionDir = launch.dir && !_samePath(launch.dir, process.cwd()) ? launch.dir : null
  if (launch.skip) return
  // Sweep our own pre-branch-switch alias files first, so the very first event after
  // a `git checkout` removes the ghost before the scanner's next poll can merge it.
  cleanupGhostAliases()
  const tool = typeof event.tool_name === 'string' ? event.tool_name.trim() : ''
  const agentType = typeof event.agent_type === 'string' ? event.agent_type : ''
  const toolInput = event.tool_input || null
  const agentId = event.agent_id || null
  // AVO-108: cheap tail-read of the transcript for token usage. null when unavailable; the
  // store keeps its last value on null (presence semantics) so the chip never flickers.
  const tokens = readLatestTokenUsage(event.transcript_path)
  // AVO-102: effort level for this turn (drives the thinking aura). null when absent.
  const effort = effortLevel(event)
  // Stop/StopFailure meter fields: this event's values, else the same session's previous ones.
  const stopMeter = (data) => {
    const own = sameSessionOwner(data && data._sessionOwnerHash, sessionOwnerHash)
    const t = tokens || (own ? carriedTokens(data.tokens) : null)
    const e = effort || (own && HOOK_EFFORT_LEVELS.includes(data.effort) ? data.effort : null)
    return { ...(t ? { tokens: t } : {}), ...(e ? { effort: e } : {}) }
  }

  let role, task, status, label, hint = null
  let reasonCode = null  // AVO-110: language-neutral blocked-reason; stamped only on a trusted error
  let activeFile = null  // AVO-106: full path of the file this agent is co-EDITING (Edit/Write only); null otherwise
  let skill = null       // AVO-104: raw skill/subagent name, set ONLY on SubagentStart (transient activation event)
  let clearWorkflow = false
  let workflowOverride = null  // only SubagentStart sets this; PreToolUse/PostToolUse must not clobber workflow
  let capturedPromptId = null  // PreToolUse captures current _promptId for straggler detection
  let newPromptId = null       // UserPromptSubmit sets a fresh _promptId each turn
  let newUpstreamPromptHash = null
  let newSessionOwnerHash = null
  // Helper-huddle: 'add' or 'remove' or null; resolved after merge-read using existingHelpers.
  let helperAction = null  // { op: 'add'|'remove', role, agentId, agentType }
  let skillContextAction = null  // applied only after the locked session-owner check

  switch (hookEvent) {
    case 'UserPromptSubmit': {
      // New user message — PM enters planning mode.
      // Writes a fresh _promptId so PostToolUse straggler detection (re-check below) can
      // distinguish old-turn stragglers from legitimate new-turn tool calls.
      role = 'pm'
      task = 'thinking'
      status = 'working'
      clearWorkflow = true  // reset subagent workflow on each new turn
      newPromptId = nextSeq()  // unique turn token; advances when user submits a new prompt
      newUpstreamPromptHash = upstreamPromptHash
      newSessionOwnerHash = sessionOwnerHash
      label = pick(LANG === 'en'
        ? ['🤔 Thinking...', '📊 Got it, planning', '💡 Good question...', '🧠 Analyzing']
        : ['🤔 想一下...', '📊 收到，規劃中', '💡 好問題...', '🧠 分析中'])
      break
    }
    case 'PreToolUse': {
      // Suppress if Stop fired and no new UserPromptSubmit has fired yet.
      // Use a 30s window so a failed write can't permanently wedge the guard.
      // _stoppedAt is a dedicated timestamp written by Stop; fall back to _seq for
      // files written before this field was added. Future _seq (monotonic counter
      // overshoot) cannot wedge the guard because we use _stoppedAt preferentially.
      // Also capture _promptId at entry — PreToolUse writes it as _preToolPromptId so
      // a later PostToolUse straggler can detect if UserPromptSubmit fired between them.
      try {
        const cur = JSON.parse(fs.readFileSync(getStatusFile(), 'utf-8'))
        const stoppedAt = typeof cur._stoppedAt === 'number' ? cur._stoppedAt : parseInt(cur._seq, 10)
        if (cur._stopped && Number.isFinite(stoppedAt) && Date.now() - stoppedAt < 30_000) return
        capturedPromptId = cur._promptId || null
      } catch {}
      // Synthesize OUTSIDE the try so ENOENT (file absent on fresh install — no prior Stop
      // has run yet) does not kill the synthesis path. Without this, the catch swallows the
      // missing-file exception AND capturedPromptId stays null, leaving the PostToolUse
      // straggler gate structurally dead for the entire first turn.
      if (capturedPromptId === null) capturedPromptId = `__t:${nextSeq()}`
      const fullPath = extractFilePath(tool, toolInput)
      // AVO-106: only write-class touches publish activeFile (co-editing signal); Read excluded so
      // the pair overlay never over-claims co-reads. Read still routes role via fullPath below.
      activeFile = activeFileForTool(tool, fullPath)
      // If inside a subagent with skill context, prefer the skill's role
      const skillCtx = readSkillContext(agentId)
      role = skillCtx ? skillCtx.role : (fileToRole(fullPath) || toolToRole(tool))
      task = tool
      status = statusForPreToolUse(event.permission_mode)  // AVO-101: plan mode → 'planning'
      const ctx = extractContext(tool, toolInput)
      label = toolLabel(tool, ctx, false)
      break
    }
    case 'PostToolUse': {
      // Suppress straggler PostToolUse events that arrive after Stop.
      // Same _stoppedAt guard as PreToolUse — see comment above.
      try {
        const cur = JSON.parse(fs.readFileSync(getStatusFile(), 'utf-8'))
        const stoppedAt = typeof cur._stoppedAt === 'number' ? cur._stoppedAt : parseInt(cur._seq, 10)
        if (cur._stopped && Number.isFinite(stoppedAt) && Date.now() - stoppedAt < 30_000) return
      } catch {}
      const fullPath = extractFilePath(tool, toolInput)
      // AVO-106: only write-class touches publish activeFile (co-editing signal); Read excluded.
      activeFile = activeFileForTool(tool, fullPath)
      const skillCtx = readSkillContext(agentId)
      role = skillCtx ? skillCtx.role : (fileToRole(fullPath) || toolToRole(tool))
      task = tool
      // AVO-154: normalize result text across runtimes (tool_result vs tool_response).
      // toolResultText() handles both field names; see its doc comment for priority rules.
      const toolResult = toolResultText(event)
      // Trust event.is_error as primary source of truth.
      // Apply the heuristic ONLY when is_error is undefined (older hook payloads that omit the field).
      // Test only the FIRST line of output so "Error:" or "fatal:" appearing in body prose does not
      // fire a false positive (e.g. a successful grep result that mentions an error keyword).
      // Word-boundary anchors (\b) prevent substring matches like "ENOENT means…" in prose.
      const isError = event.is_error !== undefined
        ? Boolean(event.is_error)
        : /^(Error:|Exit code [1-9]|ENOENT\b|EPERM\b|EACCES\b|Command failed|fatal:)/.test(toolResult.split('\n')[0])
      status = isError ? 'blocked' : 'done'
      hint = isError ? 'error' : null
      const ctx = extractContext(tool, toolInput)
      label = isError ? (LANG === 'zh-TW' ? `❌ ${ctx || tool} 失敗` : `❌ ${ctx || tool} failed`) : toolLabel(tool, ctx, true)
      // AVO-110: on a block, derive the language-neutral reason from the SAME event. A blocked
      // agent always carries a reasonCode (at minimum 'blocked-unknown' — the honest floor);
      // a non-error (done) leaves it null. The trusted explicit boolean (event.is_error===true)
      // is what unlocks a SPECIFIC reason; the heuristic path resolves to blocked-unknown.
      if (isError) {
        // AVO-154: PowerShell shares the same tool_input.command field as Bash — treat identically.
        let shellCmd = null
        if (tool === 'Bash' || tool === 'PowerShell') {
          try {
            const ti = typeof toolInput === 'string' ? JSON.parse(toolInput) : toolInput
            shellCmd = (ti && (ti.command || ti.cmd)) || null
          } catch {}
        }
        reasonCode = deriveBlockedReason({
          isErrorExplicit: event.is_error === true,
          command: shellCmd,
          toolResultFirstLine: toolResult.split('\n')[0],
        })
      }
      break
    }
    case 'PostToolUseFailure':
    case 'PermissionRequest':
    case 'Notification': {
      // Use the PreToolUse routing contract so a failure or approval wait lands on
      // the same role that owns the tool, file, or saved skill context.
      try {
        const cur = JSON.parse(fs.readFileSync(getStatusFile(), 'utf-8'))
        const stoppedAt = typeof cur._stoppedAt === 'number' ? cur._stoppedAt : parseInt(cur._seq, 10)
        if (cur._stopped && Number.isFinite(stoppedAt) && Date.now() - stoppedAt < 30_000) return
      } catch {}
      const fullPath = extractFilePath(tool, toolInput)
      activeFile = activeFileForTool(tool, fullPath)
      const skillCtx = readSkillContext(agentId)
      role = skillCtx ? skillCtx.role : (fileToRole(fullPath) || toolToRole(tool))
      task = tool
      if (hookEvent === 'PermissionRequest' || hookEvent === 'Notification') {
        status = 'awaiting-approval'
        label = LANG === 'zh-TW' ? '⏳ 等待核准' : '⏳ Awaiting approval'
      } else if (event.is_interrupt === true) {
        status = 'idle'
        task = null
        activeFile = null
        label = LANG === 'zh-TW' ? '⏸️ 已中斷' : '⏸️ Interrupted'
      } else {
        status = 'blocked'
        reasonCode = 'blocked-unknown'
        hint = 'error'
        label = LANG === 'zh-TW' ? '❌ 工具失敗' : '❌ Tool failed'
      }
      break
    }
    case 'SubagentStart': {
      role = skillToRoleExtended(agentType)
      task = agentType
      status = 'working'
      label = skillLabel(agentType, false)
      skill = agentType  // AVO-104: announce this skill once as a transient bubble on the client
      workflowOverride = agentType  // set workflow to the subagent type on start
      if (agentId) skillContextAction = { op: 'save', agentId, role, agentType }
      helperAction = { op: 'add', role, agentId, agentType }
      break
    }
    case 'SubagentStop': {
      role = skillToRoleExtended(agentType)
      task = agentType
      status = 'done'
      label = skillLabel(agentType, true)
      clearWorkflow = true  // subagent workflow ends; reset so it doesn't stick forever
      if (agentId) skillContextAction = { op: 'clear', agentId }
      helperAction = { op: 'remove', role, agentId, agentType }
      break
    }
    case 'PermissionDenied': {
      // AVO-148: the permission system denied a tool call. Only fires on a genuine denial —
      // zero text parsing, zero inference. Stamp the responsible agent (by tool→role mapping)
      // as blocked with reason 'permission-denied'.
      // Honest-narrow doctrine (AVO-110): without a usable tool_name we cannot attribute the
      // denial to any specific role — spatial over-claim → NO-OP (no write, no stamp).
      try {
        const deniedTool = typeof event.tool_name === 'string' ? event.tool_name.trim() : ''
        if (!deniedTool) return  // no tool_name → cannot attribute to a role; honest-narrow NO-OP
        role = toolToRole(deniedTool)
        task = deniedTool
        status = 'blocked'
        reasonCode = 'permission-denied'
        label = LANG === 'zh-TW' ? '🚫 權限被拒' : '🚫 Permission denied'
        hint = 'error'
      } catch {
        // Defensive: malformed event → degrade gracefully, no write (role stays undefined)
        return
      }
      break
    }
    case 'StopFailure': {
      // AVO-148: the turn ended on a Claude-API error. The matcher field carries a structured
      // enum (rate_limit / authentication_failed / overloaded / …). We key ONLY on that enum —
      // zero text parsing. Apply to all session agents currently working or planning (they are
      // genuinely stalled — the turn died). Reuses the Stop handler's session-scoping pattern.
      //
      // StopFailure input shape (official docs): { hook_event_name, matcher, ... }
      // matcher is the string that identifies the failure class. Absent/unrecognized → blocked-unknown.
      const sfLock = acquireStatusLock()
      try {
        let sfReason = 'blocked-unknown'
        try {
          // `error` is the documented StopFailure enum. A present value, even an
          // unknown or malformed one, is authoritative and must not fall through.
          // `matcher` is retained only for older producers that omit `error`.
          const hasError = Object.prototype.hasOwnProperty.call(event, 'error')
          const source = hasError ? event.error : event.matcher
          if (source === 'rate_limit') sfReason = 'api-rate-limit'
          else if (source === 'authentication_failed') sfReason = 'api-auth-failed'
          // other matchers (overloaded, billing, …) → blocked-unknown (honest floor)
        } catch {}

        let sfData = null
        try { sfData = JSON.parse(fs.readFileSync(getStatusFile(), 'utf-8')) } catch {}
        if (sessionOwnerMismatch(sfData, sessionOwnerHash)) return

        // Mark all CURRENTLY working/planning session agents as blocked.
        // "Session agents" = agents whose role appears in VALID_HOOK_ROLES (the hook's
        // own agent space); helpers are separate and not touched here.
        const sfAgents = sfData && Array.isArray(sfData.agents)
          ? sfData.agents.filter(a => a && typeof a === 'object' && VALID_HOOK_ROLES.includes(a.role))
          : []
        const sfLabel = sfReason === 'api-rate-limit'
          ? (LANG === 'zh-TW' ? '⏳ API 限流中' : '⏳ API rate-limited')
          : sfReason === 'api-auth-failed'
            ? (LANG === 'zh-TW' ? '🔑 API 認證失敗' : '🔑 API auth failed')
            : (LANG === 'zh-TW' ? '❌ 卡住' : '❌ Blocked')  // floor = blocked-unknown; label must not narrow beyond the token

        const updatedAgents = sfAgents.map(a => {
          // Only stamp agents that are actively working or planning — a done/idle agent was
          // already finished before the turn died; stamping them would over-claim.
          if (a.status !== 'working' && a.status !== 'planning') {
            return {
              role: a.role,
              task: typeof a.task === 'string' ? a.task.slice(0, 200) : null,
              status: a.status,
              label: typeof a.label === 'string' ? a.label.slice(0, 200) : null,
              hint: typeof a.hint === 'string' ? a.hint.slice(0, 200) : null,
              reasonCode: pickReason(a.status, a.reasonCode),
              activeFile: typeof a.activeFile === 'string' ? a.activeFile.slice(0, 200) : null,
            }
          }
          return {
            role: a.role,
            task: typeof a.task === 'string' ? a.task.slice(0, 200) : null,
            status: 'blocked',
            label: sfLabel,
            hint: 'error',
            reasonCode: sfReason,
            activeFile: typeof a.activeFile === 'string' ? a.activeFile.slice(0, 200) : null,
          }
        })

        // Preserve all metadata from the existing file; only agents array is updated.
        const sfOutput = Object.assign(
          {},
          sfData || {},
          {
            _seq: nextSeq(),
            _cwd: sessionDir(),
            type: 'office-status',
            agents: updatedAgents,
            activeCount: countActive(updatedAgents),
            source: 'claude-cli',
            _hookVersion: HOOK_VERSION,
          },
        )
        // Meter: this event's values, else the same session's previous ones — never a
        // value inherited from a file another (or an unknown, legacy) session wrote.
        delete sfOutput.tokens
        delete sfOutput.effort
        Object.assign(sfOutput, stopMeter(sfData))
        const sfDir = path.dirname(getStatusFile())
        if (!fs.existsSync(sfDir)) fs.mkdirSync(sfDir, { recursive: true })
        const sfJson = JSON.stringify(sfOutput, null, 2)
        atomicWriteJson(getStatusFile(), sfJson)
      } catch {
        // Defensive: any unexpected error → silent no-op, never throws
      } finally {
        if (sfLock.ok) releaseStatusLock(sfLock.token)
      }
      return  // no further processing needed (wrote directly, like Stop handler)
    }
    case 'SessionEnd': {
      const endLock = acquireStatusLock()
      if (!endLock.ok) return
      try {
        if (!sessionOwnerHash) return
        let data = {}
        try { data = JSON.parse(fs.readFileSync(getStatusFile(), 'utf-8')) } catch {}
        if (typeof data._sessionOwnerHash !== 'string'
            || !/^[a-f0-9]{64}$/.test(data._sessionOwnerHash)
            || data._sessionOwnerHash !== sessionOwnerHash) return
        const agents = (Array.isArray(data.agents) ? data.agents : [])
          .filter(a => a && typeof a === 'object' && VALID_HOOK_ROLES.includes(a.role))
          .map(a => ({
            role: a.role,
            task: typeof a.task === 'string' ? a.task.slice(0, 200) : null,
            status: 'idle',
            label: LANG === 'zh-TW' ? '⏸️ 工作階段結束' : '⏸️ Session ended',
            hint: null,
            reasonCode: null,
            activeFile: null,
          }))
        const output = Object.assign({}, data, {
          _seq: nextSeq(),
          _cwd: sessionDir(),
          type: 'office-status',
          agents,
          activeCount: 0,
          workflow: null,
          _workflowAgentId: null,
          _workflowPromptId: null,
          _upstreamPromptHash: null,
          _sessionOwnerHash: data._sessionOwnerHash,
          _stopped: true,
          _stoppedAt: Date.now(),
          helpers: [],
          source: 'claude-cli',
          _hookVersion: HOOK_VERSION,
        })
        const dir = path.dirname(getStatusFile())
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
        atomicWriteJson(getStatusFile(), JSON.stringify(output, null, 2))
      } catch {
        // A malformed or unavailable prior status is safest to leave untouched.
      } finally {
        if (endLock.ok) releaseStatusLock(endLock.token)
      }
      return
    }
    case 'Stop': {
      // Claude's turn is over — mark all current agents as done.
      // _stopped: true prevents straggler PostToolUse events from overwriting this idle state.
      // RMW-SITE-A: acquire write-lock for the full read→modify→write span.
      const stopLock = acquireStatusLock()
      try {
        try {
          const data = JSON.parse(fs.readFileSync(getStatusFile(), 'utf-8'))
          if (sessionOwnerMismatch(data, sessionOwnerHash)) return
          // A Stop empties the helper list, so a role it kept waiting is remembered by a flag:
          // a later Stop (one helper reporting back) must not clear another helper's prompt.
          const helperRunning = (Array.isArray(data.helpers) && data.helpers.length > 0)
            || data._helperApprovalOpen === true
          const doneAgents = (Array.isArray(data.agents) ? data.agents : [])
            .filter(a => a && typeof a === 'object' && VALID_HOOK_ROLES.includes(a.role))
            .map(a => {
              // AVO-237: the main turn cannot end with its own permission prompt still open,
              // but a running helper's prompt can be, so then the role is kept. A blocked
              // role is kept: the turn ended on a failure nobody has answered yet.
              if (a.status === 'awaiting-approval' && !helperRunning) return clearedWaitingRole(a.role)
              const wasActive = a.status === 'working' || a.status === 'planning'
              const status = wasActive
                ? 'done'
                : ['blocked', 'awaiting-approval', 'idle', 'done'].includes(a.status) ? a.status : 'done'
              return {
                role: a.role,
                task: typeof a.task === 'string' ? a.task.slice(0, 200) : null,
                status,
                label: wasActive
                  ? pick(LANG === 'en'
                    ? ['✅ All done', '✅ Round complete', '✅ Over to you']
                    : ['✅ 搞定了', '✅ 這輪結束', '✅ 交給你了'])
                  : (typeof a.label === 'string' ? a.label.slice(0, 200) : null),
                hint: wasActive ? null : (typeof a.hint === 'string' ? a.hint.slice(0, 200) : null),
                reasonCode: pickReason(status, a.reasonCode),
                activeFile: null,
              }
            })
          const activeCount = countActive(doneAgents)
          const output = {
            _seq: nextSeq(),
            _stopped: true,
            _stoppedAt: Date.now(),
            _cwd: sessionDir(),
            type: 'office-status',
            agents: doneAgents,
            activeCount,
            // A workflow banner is ONLY ever set by SubagentStart, so any workflow still
            // present when the turn ends must be cleared — it can never legitimately outlive a
            // Stop. The previous `_workflowAgentId ? null : workflow` guard leaked a banner
            // FOREVER when a SubagentStart set a workflow without an agent_id (_workflowAgentId
            // stays null), then a SubagentStop with a different/absent agent_type failed to
            // match it (see shouldClearWorkflowOnSubagentStop). Unconditional null is the
            // correct terminal state; nothing downstream needs a workflow to survive Stop.
            workflow: null,
            // Preserve R45/R46 identity fields so a SubagentStop arriving after Stop still
            // uses the precise _workflowAgentId match rather than falling back to type-string.
            _workflowAgentId: typeof data._workflowAgentId === 'string' ? data._workflowAgentId : null,
            _workflowPromptId: typeof data._workflowPromptId === 'string' ? data._workflowPromptId : null,
            source: 'claude-cli',
            _hookVersion: HOOK_VERSION,
            _promptId: data._promptId || null,
            _preToolPromptId: data._preToolPromptId || null,
            _upstreamPromptHash: typeof data._upstreamPromptHash === 'string' && /^[a-f0-9]{64}$/.test(data._upstreamPromptHash)
              ? data._upstreamPromptHash : null,
            _sessionOwnerHash: typeof data._sessionOwnerHash === 'string' && /^[a-f0-9]{64}$/.test(data._sessionOwnerHash)
              ? data._sessionOwnerHash : null,
            helpers: [],  // turn over — clear all helpers
            ...(doneAgents.some(a => a.status === 'awaiting-approval') ? { _helperApprovalOpen: true } : {}),
            // Stop is when the turn's FINAL usage is in the transcript. Fall back to this
            // session's previous value (same owner only) so the file never drops the meter.
            ...stopMeter(data),
          }
          const dir = path.dirname(getStatusFile())
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
          const json = JSON.stringify(output, null, 2)
          atomicWriteJson(getStatusFile(), json)
        } catch {
          // File doesn't exist yet (first-ever Stop) or is invalid — write a clean "idle" state
          // so the office always receives a response rather than silently getting nothing.
          const output = {
            type: 'office-status',
            agents: [],
            activeCount: 0,
            workflow: null,
            source: 'claude-cli',
            _hookVersion: HOOK_VERSION,
            _cwd: sessionDir(),
            _seq: nextSeq(),
            _stopped: true,
            _stoppedAt: Date.now(),
            helpers: [],  // turn over — clear all helpers
            ...(tokens ? { tokens } : {}),
          }
          const dir = path.dirname(getStatusFile())
          try {
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
            const json = JSON.stringify(output, null, 2)
            atomicWriteJson(getStatusFile(), json)
          } catch {}
        }
      } finally {
        if (stopLock.ok) releaseStatusLock(stopLock.token)
      }
      return  // no further processing needed
    }
    default:
      return
  }

  // RMW-SITE-B: acquire write-lock for the full merge-read → build-output → write span.
  // The try/finally ensures release even when inner guards call `return`.
  const mainLock = acquireStatusLock()
  try {

  // Read existing status to merge (keep other agents' states + workflow)
  let existing = []
  let existingWorkflow = null
  let existingWorkflowAgentId = null
  let existingWorkflowPromptId = null
  let existingPromptId = null
  let existingPreToolPromptId = null
  let existingUpstreamPromptHash = null
  let existingSessionOwnerHash = null
  let existingStopped = false
  let existingStoppedAt = null
  let existingHelpers = []
  let existingHelperApprovalOpen = false
  let existingTokens = null
  let existingEffort = null
  try {
    const data = JSON.parse(fs.readFileSync(getStatusFile(), 'utf-8'))
    if (hookEvent !== 'UserPromptSubmit' && sessionOwnerMismatch(data, sessionOwnerHash)) return
    existing = Array.isArray(data.agents)
      ? data.agents
          .filter(a => a && typeof a === 'object' && VALID_HOOK_ROLES.includes(a.role))
          .map(a => ({
            role: a.role,
            status: typeof a.status === 'string' ? a.status : 'working',
            skill: null,  // AVO-104: transient activation event — never carried forward (see SITE 1)
            task: typeof a.task === 'string' ? a.task.slice(0, 200) : null,
            label: typeof a.label === 'string' ? a.label.slice(0, 200) : null,
            hint: typeof a.hint === 'string' ? a.hint.slice(0, 200) : null,
            // AVO-110: carry a still-blocked agent's reason forward (EPHEMERAL); non-blocked → none.
            reasonCode: pickReason(a.status, a.reasonCode),
            // AVO-106: carry OTHER agents' last-known file forward; recency enforced downstream.
            activeFile: typeof a.activeFile === 'string' ? a.activeFile.slice(0, 200) : null,
          }))
      : []
    existingWorkflow = typeof data.workflow === 'string' ? data.workflow.slice(0, 200) : null
    existingWorkflowAgentId = typeof data._workflowAgentId === 'string' ? data._workflowAgentId : null
    existingWorkflowPromptId = typeof data._workflowPromptId === 'string' ? data._workflowPromptId : null
    existingPromptId = data._promptId || null
    existingPreToolPromptId = data._preToolPromptId || null
    existingUpstreamPromptHash = typeof data._upstreamPromptHash === 'string'
      && /^[a-f0-9]{64}$/.test(data._upstreamPromptHash) ? data._upstreamPromptHash : null
    existingSessionOwnerHash = typeof data._sessionOwnerHash === 'string'
      && /^[a-f0-9]{64}$/.test(data._sessionOwnerHash) ? data._sessionOwnerHash : null
    existingStopped = Boolean(data._stopped)
    existingStoppedAt = typeof data._stoppedAt === 'number' ? data._stoppedAt : null
    existingHelpers = Array.isArray(data.helpers) ? data.helpers.filter(h => h && typeof h.id === 'string') : []
    existingHelperApprovalOpen = data._helperApprovalOpen === true
    existingTokens = carriedTokens(data.tokens)
    existingEffort = HOOK_EFFORT_LEVELS.includes(data.effort) ? data.effort : null
  } catch {}

  // A verified owner change means the shared checkout status file is now representing
  // a different Claude session. Keep the old roles only as neutral idle rows so the
  // incremental store can retire them; never carry their activity, workflow, or helpers
  // into the new owner's ambient status. Same-session prompts preserve existing context.
  const sessionOwnerChanged = hookEvent === 'UserPromptSubmit'
    && typeof existingSessionOwnerHash === 'string' && /^[a-f0-9]{64}$/.test(existingSessionOwnerHash)
    && typeof newSessionOwnerHash === 'string' && /^[a-f0-9]{64}$/.test(newSessionOwnerHash)
    && existingSessionOwnerHash !== newSessionOwnerHash
  if (sessionOwnerChanged) {
    existing = existing.map(a => ({
      ...a,
      task: null,
      status: 'idle',
      label: LANG === 'zh-TW' ? '⏸️ 工作階段變更' : '⏸️ Session changed',
      hint: null,
      reasonCode: null,
      activeFile: null,
      skill: null,
    }))
    existingWorkflow = null
    existingWorkflowAgentId = null
    existingWorkflowPromptId = null
    existingHelpers = []
    existingHelperApprovalOpen = false
  }

  // AVO-237: a new prompt is the user's answer to anything an earlier turn left waiting on
  // them. Within a turn these statuses still clear only on the role's own next event.
  if (hookEvent === 'UserPromptSubmit') {
    existing = existing.map(a => (a.status === 'blocked' || a.status === 'awaiting-approval'
      ? { ...a, ...clearedWaitingRole(a.role) }
      : a))
  }

  // Detect stale workflow from a previous turn. Two conditions that independently indicate
  // the workflow no longer belongs to the current turn:
  // 1. _workflowPromptId !== _promptId: the workflow was set in a different turn (the normal
  //    mismatch case — SubagentStop suppressed + UPS ran and advanced _promptId).
  // 2. existingStopped && existingWorkflowAgentId: the prior turn ended (_stopped=true is still
  //    set) but UPS never successfully landed to advance _promptId. _workflowPromptId equals
  //    _promptId (both stale) so the normal mismatch can't fire — but _stopped is unambiguous
  //    evidence that the workflow belongs to a completed turn.
  // SubagentStart is excluded from both: it sets workflowOverride and must always install
  // its own workflow regardless of existing state.
  const workflowTurnMismatch = hookEvent !== 'SubagentStart' && !!(
    (existingWorkflowAgentId && existingWorkflowPromptId && existingPromptId &&
     existingWorkflowPromptId !== existingPromptId) ||
    // Dropped-UPS case: workflow belongs to a completed turn. Gate on 30s window so a
    // stale _stopped from a prior session (>30s old) doesn't wipe the new session's
    // workflow on PreToolUse events that arrive before the new SubagentStart.
    (existingWorkflowAgentId && existingStopped &&
     (existingStoppedAt == null || Date.now() - existingStoppedAt < 30_000))
  )

  // Replace agent with same role, or add new
  const newAgents = [
    ...existing.filter(a => a.role !== role),
    {
      role,
      task: typeof task === 'string' ? task.slice(0, 200) : null,
      status,
      label: typeof label === 'string' ? label.slice(0, 200) : null,
      hint: typeof hint === 'string' ? hint.slice(0, 200) : null,
      // AVO-110: a blocked agent carries its reason; any other status clears it (EPHEMERAL).
      reasonCode: pickReason(status, reasonCode),
      // AVO-106: the file this agent is on (Edit/Write/Read); null for non-file tools / events.
      activeFile: typeof activeFile === 'string' ? activeFile.slice(0, 200) : null,
      // AVO-104: raw skill name, set only on SubagentStart (null on every other event) → the client
      // renders a one-shot localized skill bubble, which then expires on the existing bubble timer.
      skill: typeof skill === 'string' ? skill.slice(0, 200) : null,
    },
  ]

  const activeCount = countActive(newAgents)

  // Re-check _stopped: if Stop ran DURING our processing window (after the entry guard passed),
  // abort rather than overwriting the idle state with stale working/done data.
  // UserPromptSubmit is the ONLY exempt event: it is the event that legitimately clears
  // _stopped, and suppressing it would prevent the office from showing the PM re-entering
  // planning on rapid back-to-back prompts.
  // SubagentStart is NOT exempt: if _stopped is still true when SubagentStart fires, UPS
  // has not yet run for the new turn, meaning this SubagentStart is a straggler from the
  // old turn. Once UPS clears _stopped, any SubagentStart for the new turn passes normally.
  // recheckStopped/recheckStoppedAt: sourced from the re-check guard's fresh file read,
  // not the earlier merge read. The carry-through must use these values so a UPS that
  // fires between the merge read and the re-check guard clears _stopped before it reaches
  // the carry-through — using the stale merge-read value would re-assert _stopped:true
  // after UPS already cleared it, freezing subsequent events for up to 30s.
  let recheckStopped = existingStopped
  let recheckStoppedAt = existingStoppedAt

  if (hookEvent !== 'UserPromptSubmit') {
    try {
      const latest = JSON.parse(fs.readFileSync(getStatusFile(), 'utf-8'))
      if (hookEvent !== 'UserPromptSubmit' && sessionOwnerMismatch(latest, sessionOwnerHash)) return
      // Update recheck fields from the freshest read (single consistent snapshot for guard + carry-through).
      recheckStopped = Boolean(latest._stopped)
      recheckStoppedAt = typeof latest._stoppedAt === 'number' ? latest._stoppedAt : null
      const stoppedAt = recheckStoppedAt ?? parseInt(latest._seq, 10)
      if (latest._stopped && Number.isFinite(stoppedAt) && Date.now() - stoppedAt < 30_000) {
        if (hookEvent === 'SubagentStop' && agentId) clearSkillContext(agentId)
        return
      }
      // SubagentStart with _stopped is unconditionally a straggler — no time limit.
      // A legitimate new-turn SubagentStart is always preceded by a UPS that clears _stopped.
      // Without this, a straggler SubagentStart arriving >30s after Stop reinstalls a phantom
      // workflow banner AND drops _stopped, re-enabling further straggler PostToolUse events.
      if (latest._stopped && hookEvent === 'SubagentStart') return
      // PostToolUse straggler detection: PreToolUse captures _promptId as _preToolPromptId.
      // If UserPromptSubmit advanced _promptId after our PreToolUse, _promptId !== _preToolPromptId
      // → new turn started in our window → abort so we don't clobber the fresh PM state.
      if (['PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'Notification'].includes(hookEvent)
          && latest._promptId && latest._preToolPromptId
          && latest._promptId !== latest._preToolPromptId) return
      if (['PostToolUseFailure', 'PermissionRequest', 'Notification'].includes(hookEvent)
          && upstreamPromptHash && typeof latest._upstreamPromptHash === 'string'
          && /^[a-f0-9]{64}$/.test(latest._upstreamPromptHash)
          && latest._upstreamPromptHash !== upstreamPromptHash) return
      // Fresh-install guard: if both tokens are synthesized (__t: prefix) AND the session
      // is stopped, no UPS has ever run — there is no legitimate new turn, so any PostToolUse
      // arriving after the 30s window is unconditionally a straggler. The normal mismatch
      // gate above is structurally inert when tokens are equal (no UPS advanced _promptId).
      if (hookEvent === 'PostToolUse' && latest._stopped
          && typeof latest._promptId === 'string' && latest._promptId.startsWith('__t:')
          && typeof latest._preToolPromptId === 'string' && latest._preToolPromptId.startsWith('__t:')) return
    } catch (err) {
      // Only abort on rename-contention codes (EBUSY/EPERM = Stop's atomic rename in flight).
      // ENOENT = first-ever write; EACCES/EMFILE/other = persistent FS error — proceed
      // optimistically so we don't permanently drop events for unrelated FS problems.
      if (err.code === 'EBUSY' || err.code === 'EPERM') return
    }
  }

  // SubagentStop straggler guard: only clear workflow if it still belongs to this subagent.
  // Type-string comparison (R39) can't distinguish same-type subagents running back-to-back:
  // a straggler SubagentStop for a completed /review would clear the workflow of a new /review
  // that's currently running. Use _workflowAgentId (the agent_id that set the workflow) for
  // precise identity matching so same-type subagent overlap can't clobber each other.
  const effectiveClearWorkflow = workflowTurnMismatch || (
    (hookEvent === 'SubagentStop' && clearWorkflow)
      ? shouldClearWorkflowOnSubagentStop(existingWorkflowAgentId, agentId, existingWorkflow, agentType)
      : clearWorkflow
  )

  // Derive the workflow owner fields for the output.
  // workflowOverride (SubagentStart) sets all three; effectiveClearWorkflow (UPS/SubagentStop/
  // turn-mismatch) clears all three; otherwise preserve existing values unchanged.
  const outWorkflow = effectiveClearWorkflow ? null
    : (workflowOverride ? workflowOverride.slice(0, 200) : existingWorkflow)
  // Never inherit a prior agent's id when setting a new workflow: each SubagentStart owns
  // its own workflow independently, so if agentId is absent fall back to null rather than
  // the prior agent's id (which would make SubagentStop's identity check permanently fail).
  const outWorkflowAgentId = effectiveClearWorkflow ? null
    : (workflowOverride ? (agentId || null) : existingWorkflowAgentId)
  // _workflowPromptId records the _promptId current when the workflow was set so future
  // PreToolUse/PostToolUse can detect a stale workflow from a now-dead turn.
  const outWorkflowPromptId = effectiveClearWorkflow ? null
    : (workflowOverride ? existingPromptId : existingWorkflowPromptId)

  // Compute outHelpers: apply add/remove action on top of carried-over existingHelpers.
  // Helpers are NOT roster agents — never filtered through VALID_HOOK_ROLES.
  let outHelpers
  try {
    if (helperAction && helperAction.op === 'add') {
      outHelpers = helperAdd(existingHelpers, helperAction.role, helperAction.agentId, helperAction.agentType)
    } else if (helperAction && helperAction.op === 'remove') {
      outHelpers = helperRemove(existingHelpers, helperAction.role, helperAction.agentId)
    } else {
      outHelpers = existingHelpers
    }
  } catch { outHelpers = existingHelpers }

  const carryMeter = sameSessionOwner(existingSessionOwnerHash, sessionOwnerHash)
  const outTokens = tokens || (carryMeter ? existingTokens : null)
  const outEffort = effort || (carryMeter ? existingEffort : null)
  const output = {
    _seq: nextSeq(),
    _cwd: sessionDir(),
    type: 'office-status',
    agents: newAgents,
    activeCount,
    workflow: outWorkflow,
    _workflowAgentId: outWorkflowAgentId,
    _workflowPromptId: outWorkflowPromptId,
    source: 'claude-cli',
    _hookVersion: HOOK_VERSION,
    helpers: outHelpers,
    // AVO-237: Stop's "a helper's prompt may still be open" mark outlives later events of the
    // same turn for as long as a role is still waiting; the next prompt drops it.
    ...(existingHelperApprovalOpen && hookEvent !== 'UserPromptSubmit'
      && newAgents.some(a => a.status === 'awaiting-approval') ? { _helperApprovalOpen: true } : {}),
    // AVO-108: session token usage (context size + last output). When this event has none
    // (failed read, or no assistant reply yet) the file keeps THIS session's previous value;
    // omitted otherwise. Without the carry, the multi-session merge — which takes tokens from
    // the most recent active session that has them — showed another session's meter.
    ...(outTokens ? { tokens: outTokens } : {}),
    // AVO-102: effort level for the thinking aura. Same presence + same-session carry rule.
    ...(outEffort ? { effort: outEffort } : {}),
    // Carry _stopped/_stoppedAt forward when they are set: a non-UPS event has no
    // authority to clear Stop's idle signal. Without this, a PostToolUse that wins a
    // last-writer-wins race with Stop erases _stopped=true, re-opening the straggler
    // window for subsequent events. UserPromptSubmit is the only event that legitimately
    // clears _stopped — it does so by omitting these keys from its own output.
    // Use recheckStopped (from the re-check guard's fresh read) not existingStopped (stale
    // merge read) so a UPS that fires between the two reads is reflected here. Fall back to
    // Date.now() when _stoppedAt is absent: a missing timestamp causes _seq to be used as a
    // proxy, and a newly-written _seq ≈ now restarts the 30s window on every write.
    ...(shouldCarryStoppedSignal(recheckStopped, hookEvent, activeCount)
      ? { _stopped: true, _stoppedAt: recheckStoppedAt ?? Date.now() }
      : {}),
    // Turn-boundary fields for straggler detection:
    // _promptId advances on each UserPromptSubmit; _preToolPromptId is set by PreToolUse
    // to the _promptId at entry so PostToolUse can detect if a new turn started.
    // On fresh install (both existingPromptId and newPromptId are null), seed _promptId with
    // capturedPromptId so _promptId and _preToolPromptId form a matched pair. Without this,
    // _preToolPromptId = "__t:..." while _promptId = null — the PostToolUse gate requires
    // BOTH non-null, so with only _preToolPromptId set the gate is still structurally dead.
    _promptId: newPromptId || existingPromptId || (hookEvent === 'PreToolUse' ? capturedPromptId : null),
    _preToolPromptId: hookEvent === 'PreToolUse'
      ? (capturedPromptId !== null ? capturedPromptId : existingPromptId)
      : existingPreToolPromptId,
    _upstreamPromptHash: hookEvent === 'UserPromptSubmit'
      ? newUpstreamPromptHash
      : existingUpstreamPromptHash,
    _sessionOwnerHash: hookEvent === 'UserPromptSubmit'
      ? newSessionOwnerHash
      : existingSessionOwnerHash,
  }

  // Write with retry (Windows file locking can cause EBUSY on rename).
  // UserPromptSubmit AND PreToolUse retry harder (3 attempts): both write turn-boundary
  // tokens (_promptId / _preToolPromptId) that the PostToolUse straggler gate depends on.
  // A dropped PreToolUse write leaves _preToolPromptId stale, causing the next PostToolUse
  // to see a false mismatch and abort as a straggler even though it belongs to this turn.
  const dir = path.dirname(getStatusFile())
  const json = JSON.stringify(output, null, 2)
  const writeAttempts = (hookEvent === 'UserPromptSubmit' || hookEvent === 'PreToolUse') ? 3 : 1
  let writeOk = false
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    for (let i = 0; i < writeAttempts && !writeOk; i++) {
      // Re-check _stopped before each retry (not the first attempt — that's already covered
      // by the re-check guard above). If Stop fired during the first attempt's contention,
      // a successful second write would clobber Stop's idle state with stale working data.
      if (i > 0 && hookEvent !== 'UserPromptSubmit') {
        try {
          const latest = JSON.parse(fs.readFileSync(getStatusFile(), 'utf-8'))
          if (hookEvent !== 'UserPromptSubmit' && sessionOwnerMismatch(latest, sessionOwnerHash)) return
          const sAt = typeof latest._stoppedAt === 'number' ? latest._stoppedAt : parseInt(latest._seq, 10)
          if (latest._stopped && Number.isFinite(sAt) && Date.now() - sAt < 30_000) return
          // New turn started between our first write attempt and this retry — abort so we
          // don't overwrite UPS's fresh PM-planning state with old-turn working data.
          if (hookEvent === 'PreToolUse' && capturedPromptId && latest._promptId
              && latest._promptId !== capturedPromptId) return
          if (['PostToolUseFailure', 'PermissionRequest', 'Notification'].includes(hookEvent)
              && upstreamPromptHash && typeof latest._upstreamPromptHash === 'string'
              && /^[a-f0-9]{64}$/.test(latest._upstreamPromptHash)
              && latest._upstreamPromptHash !== upstreamPromptHash) return
        } catch (err) {
          if (err.code === 'EBUSY' || err.code === 'EPERM') return
        }
      }
      // atomicWriteJson (AC-2 fix) retries the tmp-write + rename internally before falling
      // back to a direct write — it owns its own tmp file naming/cleanup, so no outer `tmp`
      // variable is needed here any more.
      writeOk = atomicWriteJson(getStatusFile(), json)
    }
  } catch {}

  if (writeOk && skillContextAction?.op === 'save') {
    saveSkillContext(skillContextAction.agentId, skillContextAction.role, skillContextAction.agentType)
  } else if (writeOk && skillContextAction?.op === 'clear') {
    clearSkillContext(skillContextAction.agentId)
  }

  } finally {
    if (mainLock.ok) releaseStatusLock(mainLock.token)
  }
}

// Export helpers for testing (CommonJS — this file runs as a Node.js hook)
if (typeof module !== 'undefined') {
  module.exports = { HOOK_ID, HOOK_VERSION, VALID_HOOK_ROLES, toolToRole, fileToRole, skillToRole,
    shortFile, shortCommand, bashVibeLabel, deriveBlockedReason, pickReason, extractContext, sanitizeId,
    skillContextPath, saveSkillContext, readSkillContext, clearSkillContext,
    shouldClearWorkflowOnSubagentStop, shouldCarryStoppedSignal, statusForPreToolUse,
    readLatestTokenUsage, effortLevel, activeFileForTool,
    helperHash, helperAdd, helperRemove,
    // AC-1 / AC-4: write-lock helpers and configuration (exported for testability)
    acquireStatusLock, releaseStatusLock, STATUS_LOCK_CONFIG,
    // AVO-148: exported for unit testing of the new event handlers
    processEvent,
    // AVO-154: dual-read normalization helper
    toolResultText,
    // Branch-hop ghost cleanup (exported for unit testing)
    cleanupGhostAliases,
    // 2026-09-26 audit fixes: exported for unit testing
    atomicWriteJson, rotateCaptureFileIfNeeded, CAPTURE_MAX_BYTES,
    // AVO audit remediation (2026-09-26): exported for unit testing slug parity against
    // office-status-codex.js. Behavior unchanged — this is a test-visibility-only export.
    getSessionSlug,
    // Token-meter continuity (2026-12-16): exported for unit testing.
    carriedTokens, sameSessionOwner, TOKEN_TAIL_WINDOWS,
    // Launch identity (2026-12-16, ADR-002 amendment 2): exported for unit testing.
    resolveLaunchDir, sessionLaunchDir, launchRecordDir, readLaunchRecord, createLaunchRecord,
    pruneLaunchRecords, getStatusFile, LAUNCH_RECORD_MAX_AGE_MS,
  }
}

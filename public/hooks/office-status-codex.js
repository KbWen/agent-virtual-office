#!/usr/bin/env node
const fs = require('fs')
const os = require('os')
const path = require('path')

// ─── Transport contract MIRROR ───────────────────────────────────────────────
// This file is a standalone CommonJS script (it is copied out of the package and run by
// `node` with no bundler), so it CANNOT import src/utils/statusContract.mjs -- a .mjs is
// ESM and `require` cannot load it synchronously. The contract is therefore mirrored here
// and pinned against the canonical module by tests/codexHookContractParity.test.js, which
// fails the moment the two drift.
//
// The mirror had already drifted: 'planning' (AVO-101) and 'awaiting-approval' (AVO-167)
// were missing, so normalizeAgent() DROPPED every agent in either state, activeCount
// under-counted them, and the reasonCode/activeFile/skill carry fields were stripped --
// a Codex-driven blocked agent silently lost its blocked-reason badge.
const VALID_ROLES = ['pm', 'arch', 'dev', 'qa', 'ops', 'res', 'gate', 'designer']
const VALID_STATUSES = ['idle', 'working', 'blocked', 'done', 'planning', 'awaiting-approval']
const VALID_MOODS = ['normal', 'rushing', 'frustrated', 'stuck', 'smooth', 'intense', 'idle']
const BLOCKED_REASONS = [
  'test-run-failed', 'build-failed', 'deps-failed', 'blocked-unknown',
  'permission-denied', 'api-rate-limit', 'api-auth-failed',
]
const AGENT_CARRY_FIELDS = ['task', 'label', 'hint', 'reasonCode', 'activeFile', 'skill']
const FIELD_SANITIZERS = {
  task:       (v) => typeof v === 'string' ? v.slice(0, 200) : null,
  label:      (v) => typeof v === 'string' ? v.slice(0, 200) : null,
  hint:       (v) => typeof v === 'string' ? v.slice(0, 200) : null,
  reasonCode: (v) => BLOCKED_REASONS.includes(v) ? v : null,
  activeFile: (v) => typeof v === 'string' ? v.slice(0, 200) : null,
  skill:      (v) => typeof v === 'string' ? v.slice(0, 200) : null,
}

// An agent is "active" for activeCount in exactly the states statusContract.countActive()
// counts. 'planning' and 'awaiting-approval' are active work states, not resting ones.
function isActiveStatus(status) {
  return status === 'working' || status === 'blocked' || status === 'planning' || status === 'awaiting-approval'
}

// Monotonic _seq: plain integer string, matches office-status-hook.js / server.mjs.
// Two invocations in the same ms get distinct values, so scanSessions dedup/staleness
// keying stays correct.
//
// AVO audit remediation (2026-09-26, review round 2, finding #1): _seq is ALWAYS this
// process's own nextSeq() — a caller-supplied value is never honored, even when it looks
// like a valid plain-integer string. 'codex-cli' is a HOOK_ORIGIN source
// (src/inference/inferStatus.js:204) that the CLIENT trusts to share its own monotonic
// clock high-water mark (isHookOrigin()). A caller-supplied _seq up to 5 minutes in the
// future is accepted server-side (scanSessions.mjs FUTURE_MS) but then FREEZES the
// client's high-water mark for that same window — a live reviewer probe measured the next
// real write landing 239989 ms behind the poisoned mark. A caller-supplied _seq in the
// past is silently dropped as stale instead. statusContract.mjs's normalizePost
// (:137,:167) never honors a caller _seq either — this now matches that contract exactly.
let _seqLast = 0
function nextSeq() {
  const now = Date.now()
  _seqLast = now > _seqLast ? now : _seqLast + 1
  return String(_seqLast)
}

function getSessionSlug(cwd = process.cwd()) {
  const cwdHash = require('crypto').createHash('md5').update(cwd).digest('hex').slice(0, 4)
  try {
    // Read .git/HEAD directly instead of spawning `git rev-parse` — a child process
    // adds ~10-30ms latency to every status write. Mirrors office-status-hook.js,
    // which was already optimized this way; the codex hook had been left on execSync.
    const gitEntry = path.join(cwd, '.git')
    let headContent = null
    if (fs.existsSync(gitEntry)) {
      const stat = fs.statSync(gitEntry)
      if (stat.isFile()) {
        // Worktree: .git is a file "gitdir: <path>" — resolve HEAD relative to it.
        const ref = fs.readFileSync(gitEntry, 'utf-8').trim()
        const m = ref.match(/^gitdir:\s*(.+)$/)
        if (m) headContent = fs.readFileSync(path.resolve(path.dirname(gitEntry), m[1], 'HEAD'), 'utf-8').trim()
      } else {
        headContent = fs.readFileSync(path.join(gitEntry, 'HEAD'), 'utf-8').trim()
      }
    }
    if (headContent) {
      const refMatch = headContent.match(/^ref:\s+refs\/heads\/(.+)$/)
      const branch = refMatch ? refMatch[1] : null  // null = detached HEAD → fall through
      if (branch) {
        // AVO audit remediation (2026-09-26, finding #1): slice(0, 28) BEFORE stripping
        // leading/trailing dashes — matches office-status-hook.js's order exactly. The
        // reverse order (strip-then-slice, this file's PRE-FIX behavior) can leave a
        // trailing dash when the 28-char boundary lands on a separator, producing a
        // DIFFERENT slug than the Claude hook for the same branch name and defeating
        // "one checkout, one session" for exactly the long feature-branch names most
        // likely to hit the 28-char cap. Pinned by tests/codexHookIsolation.test.js.
        const slug = branch.replace(/[^a-zA-Z0-9]/g, '-').replace(/-+/g, '-').slice(0, 28).replace(/^-+|-+$/g, '') || 'default'
        return `${slug}-${cwdHash}`
      }
    }
  } catch {}

  const cwdSlug = path.basename(cwd).replace(/[^a-zA-Z0-9]/g, '-').replace(/-+/g, '-').slice(0, 28).replace(/^-+|-+$/g, '') || 'default'
  return `${cwdSlug}-${cwdHash}`
}

function normalizeAgent(agent) {
  if (!agent || !VALID_ROLES.includes(agent.role) || !VALID_STATUSES.includes(agent.status)) return null
  const carry = {}
  for (const f of AGENT_CARRY_FIELDS) carry[f] = FIELD_SANITIZERS[f](agent[f])
  return { role: agent.role, status: agent.status, ...carry }
}

function normalizeCodexStatusPayload(body, now = Date.now()) {
  if (!body || typeof body !== 'object') {
    throw new Error('Expected a JSON object payload')
  }
  // `now` is kept as a parameter for backward compatibility with existing callers/tests,
  // but is otherwise unused: _seq is always this process's own nextSeq() (see its doc
  // comment above for why a caller-supplied _seq is never honored), and `source` is always
  // pinned to 'codex-cli' below (never caller-overridable — see that field's comment).
  void now

  if (body.type === 'office-status') {
    const agents = Array.isArray(body.agents)
      ? body.agents.map(normalizeAgent).filter(Boolean)
      : []

    return {
      type: 'office-status',
      agents,
      activeCount: agents.filter((a) => isActiveStatus(a.status)).length,
      workflow: typeof body.workflow === 'string' ? body.workflow.slice(0, 200) : null,
      mood: VALID_MOODS.includes(body.mood) ? body.mood : null,
      // AVO audit remediation (2026-09-26, review round 2, finding #2): `source` is now a
      // PINNED constant, never caller-settable. A caller-set 'claude-cli' would re-enable
      // office-status-hook.js's cleanupGhostAliases deleting this very file (it gates on
      // source === 'claude-cli' — see that file); a caller-set 'multi-session' would escape
      // the client's per-source stale-drop handling for that reserved value
      // (src/inference/inferStatus.js). Neither is a legitimate Codex identity.
      source: 'codex-cli',
      _seq: nextSeq(),
    }
  }

  const agents = []
  for (const role of VALID_ROLES) {
    const value = body[role]
    if (value == null) continue
    const isStatus = VALID_STATUSES.includes(value)
    // Top-level carry fields apply to every shorthand role, EXCEPT activeFile: broadcasting
    // one file to several roles would fabricate a shared-file co-edit (AVO-183b), so it is
    // applied post-loop and only when the payload named a single role.
    const carry = {}
    for (const f of AGENT_CARRY_FIELDS) {
      if (f === 'task' || f === 'activeFile') continue
      carry[f] = FIELD_SANITIZERS[f](body[f])
    }
    agents.push({
      role,
      task: isStatus ? null : FIELD_SANITIZERS.task(value),
      status: isStatus ? value : 'working',
      ...carry,
    })
  }
  const singleActiveFile = agents.length === 1 ? FIELD_SANITIZERS.activeFile(body.activeFile) : null
  for (const a of agents) a.activeFile = singleActiveFile

  return {
    type: 'office-status',
    agents,
    activeCount: agents.filter((a) => isActiveStatus(a.status)).length,
    // AVO audit remediation (2026-09-26, finding #3): the shorthand branch was missing the
    // typeof+slice sanitizer the full-format branch above already applies — drift from
    // statusContract.mjs normalizePost, which sanitizes workflow identically on both paths.
    workflow: typeof body.workflow === 'string' ? body.workflow.slice(0, 200) : null,
    // Pinned constant — see the full-format branch's `source` comment above.
    source: 'codex-cli',
    _seq: nextSeq(),
  }
}

function writeCodexStatusFile(payload, cwd = process.cwd()) {
  const sessionSlug = getSessionSlug(cwd)
  // AVO audit remediation (2026-09-26, finding #1): Codex writes into its OWN filename
  // namespace (`office-status-codex-<slug>.json`) instead of sharing office-status-hook.js's
  // `office-status-<slug>.json` scheme. Before this fix, a Codex write with no lock and no
  // provenance tag could silently clobber the Claude hook's read-modify-write state
  // (_stopped/_stoppedAt/_promptId/helpers/other agents) whenever both wrote the same file
  // for the same checkout+branch. The `source: 'codex-cli'` field also now gates
  // office-status-hook.js's cleanupGhostAliases (belt + suspenders — see that file).
  const statusDir = path.resolve(process.env.OFFICE_STATUS_DIR || path.join(os.homedir(), '.claude'))
  const statusFile = path.join(statusDir, `office-status-codex-${sessionSlug}.json`)
  const normalized = normalizeCodexStatusPayload(payload)
  const output = {
    ...normalized,
    _cwd: cwd,
  }

  const dir = path.dirname(statusFile)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  // tmp name = pid + random suffix: a bare pid collides when two codex hook
  // invocations share a parent pid and run concurrently — one's writeFileSync
  // would clobber the other mid-write and the shared-path unlinkSync would
  // delete the sibling's tmp. Matches office-status-hook.js / vite.config.mjs.
  const tmpFile = `${statusFile}.tmp.${process.pid}.` +
    (Math.random().toString(36).slice(2) + '000000').slice(0, 6)
  const json = JSON.stringify(output, null, 2)
  try {
    fs.writeFileSync(tmpFile, json)
    fs.renameSync(tmpFile, statusFile)
  } catch {
    try { fs.writeFileSync(statusFile, json) } catch {}
    try { fs.unlinkSync(tmpFile) } catch {}
  }
  return { statusFile, payload: output }
}

// A status payload is a few KB; anything this large is a mistake, not a status.
const MAX_STDIN_BYTES = 1024 * 1024

function readPayloadFromInput(argv, stdin) {
  const arg = argv[2]
  const raw = arg && arg !== '--stdin' ? arg : stdin.trim()
  if (!raw) {
    throw new Error('Usage: node office-status-codex.js \'{\"dev\":\"working\"}\' or pipe JSON via stdin')
  }
  return JSON.parse(raw)
}

async function main() {
  // AVO audit remediation (2026-09-26, finding #2): the documented usage
  // `node office-status-codex.js '{"dev":"working"}'` used to block forever reading stdin
  // to EOF BEFORE ever looking at argv[2] — hanging on any interactive TTY or long-lived
  // open pipe. Only read stdin when the caller didn't pass JSON directly (or explicitly
  // asked for --stdin), and never block on a TTY that has nothing piped into it (a bare
  // TTY with no arg and no pipe has nothing to read either way — the usage error below
  // fires immediately instead of waiting for a Ctrl-D that will never come from a hook).
  const arg = process.argv[2]
  const needsStdin = !arg || arg === '--stdin'
  let stdin = ''
  if (needsStdin && !process.stdin.isTTY) {
    process.stdin.setEncoding('utf-8')
    let bytes = 0
    for await (const chunk of process.stdin) {
      bytes += Buffer.byteLength(chunk, 'utf8')
      if (bytes > MAX_STDIN_BYTES) throw new Error('status input too large')
      stdin += chunk
    }
  }

  const payload = readPayloadFromInput(process.argv, stdin)
  const result = writeCodexStatusFile(payload)
  process.stdout.write(`${result.statusFile}\n`)
}

if (require.main === module) {
  main().catch(() => {
    process.stderr.write('invalid status input\n')
    process.exit(0)
  })
}

module.exports = {
  getSessionSlug,
  normalizeCodexStatusPayload,
  writeCodexStatusFile,
  // Exported for tests/codexHookContractParity.test.js only: the drift guard compares these
  // mirrored constants against src/utils/statusContract.mjs, which this CJS script cannot import.
  VALID_ROLES,
  VALID_STATUSES,
  VALID_MOODS,
  BLOCKED_REASONS,
  AGENT_CARRY_FIELDS,
  isActiveStatus,
}

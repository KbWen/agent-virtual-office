/**
 * Stale-file sweep over the status dir, shared by server.mjs and vite.config.mjs.
 *
 * Only the tool's own file names, directly inside the dir, are ever removed. Age is decided by
 * mtime alone, except for the Google adapters' writer locks, which are read to find out whether
 * their writer is gone. `office-status.json` is never removed.
 */

import fs from 'node:fs'
import path from 'node:path'
import { forgetAbsentLocks, inspectLock, recoverOrphanLock } from './writerLock.mjs'

const PRUNE_AGE_MS = 3_600_000
const TMP_AGE_MS = 600_000
const CODEX_ORPHAN_AGE_MS = 7 * 24 * 3_600_000
export const SWEEP_INTERVAL_MS = 600_000

const RULES = [
  // Orphan temp files left behind by a failed atomic rename.
  [/^office-(?:status|skill|lang).*\.tmp\.\d+\.[a-z0-9]+$/, TMP_AGE_MS],
  [/^office-(?:status|skill)-[^.]+\.json$/, PRUNE_AGE_MS],
  // Per-session state and lock of public/hooks/office-status-codex-hook.js. A live turn can be
  // quiet for hours (open approval, long tool) and the hook drops its later events without
  // the state file, so only week-old orphans are removed.
  [/^\.office-status-codex-hook-[0-9a-f]{24}\.(?:state|lock)$/, CODEX_ORPHAN_AGE_MS],
  // Temp files of a Gemini or Antigravity writer that was killed between write and rename.
  [/^office-status-gemini-[0-9a-f]{24}\.json\.\d+\.[0-9a-f]{16}\.tmp$/, TMP_AGE_MS],
  [/^office-status-antigravity-[0-9a-f]{24}\.json\.tmp-[0-9a-f-]{36}$/, TMP_AGE_MS],
]
const WRITER_LOCK = /^office-status-(?:gemini-[0-9a-f]{24}\.json\.lock|antigravity-[0-9a-f]{24}\.json\.antigravity-lock)$/
const LOCK_CLAIM = /^(office-status-(?:gemini|antigravity)-[0-9a-f]{24}\.json\.(?:antigravity-)?lock)\.reclaim-([0-9a-f]{16})-\d+$/

const logged = new Set()
function warnOnce(action, err) {
  const kind = `${action} ${err?.code || err?.name}`
  if (logged.has(kind)) return
  logged.add(kind)
  console.warn(`  Status sweep: could not ${action} (${err?.code || err?.message}); further cases are not logged.`)
}

/** @returns {number} how many files were removed */
export function sweepStatusDir(dir, now = Date.now()) {
  let files
  try {
    files = fs.readdirSync(dir)
  } catch (err) {
    if (err.code !== 'ENOENT') warnOnce('list the status dir', err)
    return 0
  }
  forgetAbsentLocks(dir, files)
  let removed = 0
  for (const file of files) {
    if (WRITER_LOCK.test(file)) {
      const lock = path.join(dir, file)
      if (inspectLock(lock) && recoverOrphanLock(lock)) removed++
      continue
    }
    const claim = LOCK_CLAIM.exec(file)
    if (claim) {
      // Garbage once the lock instance it names is gone; until then recoverOrphanLock owns it.
      const lock = inspectLock(path.join(dir, claim[1]))
      if (lock === false || lock?.generation === claim[2]) continue
    }
    const rule = claim ? [LOCK_CLAIM, -Infinity] : RULES.find(([pattern]) => pattern.test(file))
    if (!rule) continue
    const full = path.join(dir, file)
    try {
      const st = fs.lstatSync(full)  // lstat: a symlink is not a file of ours
      if (!st.isFile() || now - st.mtimeMs <= rule[1]) continue
      fs.unlinkSync(full)
      removed++
    } catch (err) {
      if (err.code !== 'ENOENT') warnOnce('remove a stale file', err)  // ENOENT: already gone
    }
  }
  return removed
}

/** Sweep now and every SWEEP_INTERVAL_MS. Returns a stop function. */
export function startStatusSweep(dir) {
  sweepStatusDir(dir)
  const timer = setInterval(() => sweepStatusDir(dir), SWEEP_INTERVAL_MS)
  timer.unref?.()
  return () => clearInterval(timer)
}

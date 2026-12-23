/**
 * Orphan recovery for the Google adapters' writer locks.
 * ownerVerdict mirrors public/hooks/office-status-gemini.js, which must stay a standalone file.
 * Only this side may remove a lock whose owner cannot be checked, and only after this process has
 * watched that same lock instance for ten minutes of running time: file age and the wall clock
 * prove nothing about a suspended writer. A short-lived server therefore leaves it alone.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'

export const ORPHAN_LOCK_AGE_MS = 10 * 60_000
const MAX_RECLAIMS = 8
// A longer gap than one sweep interval means this process was not running (suspended).
const MAX_SIGHTING_GAP_MS = 11 * 60_000
const watched = new Map() // lock or claim path -> { generation, at, total }
// Locks this process could not delete on release: its own pid is alive, but nobody holds them.
const released = new Set()

export function markReleased(token) { released.add(token) }

/** Drops the bookkeeping for files of `dir` that are gone. */
export function forgetAbsentLocks(dir, names) {
  const present = new Set(names)
  for (const file of watched.keys()) {
    if (path.dirname(file) === dir && !present.has(path.basename(file))) watched.delete(file)
  }
}

function watchedLongEnough(file, generation) {
  const at = performance.now() // monotonic: a wall clock jump does not count
  const seen = watched.get(file)
  if (!seen || seen.generation !== generation || at - seen.at > MAX_SIGHTING_GAP_MS) {
    watched.set(file, { generation, at, total: 0 })
    return false
  }
  seen.total += at - seen.at
  seen.at = at
  return seen.total >= ORPHAN_LOCK_AGE_MS
}

function ownerAbandoned(file, { record, mtimeMs, generation }) {
  if (record && released.has(record.token)) return true
  return ownerVerdict(record, mtimeMs) ?? watchedLongEnough(file, generation)
}

function processStat(pid) {
  if (process.platform !== 'linux') return null
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8')
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
    return { state: fields[0], start: fields[19] }
  } catch { return null } // Hidden or gone: the caller treats the start time as unknown.
}

export function lockOwner() {
  let boot = null
  let ns = null
  if (process.platform === 'linux') {
    try {
      boot = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()
      ns = fs.readlinkSync('/proc/self/ns/pid')
    } catch { /* Without both, a process id proves nothing and only the age rule applies. */ }
  }
  return { pid: process.pid, start: processStat(process.pid)?.start ?? null, host: os.hostname(), platform: process.platform, boot, ns }
}

/** true: the owner is verifiably gone. false: it is alive. null: it cannot be checked. */
export function ownerVerdict(record, mtimeMs) {
  const owner = record && record.owner
  const me = lockOwner()
  const comparable = owner && Number.isSafeInteger(owner.pid) && owner.pid > 0 &&
    owner.host === me.host && owner.platform === me.platform && owner.boot === me.boot && owner.ns === me.ns &&
    (me.platform !== 'linux' || Boolean(me.boot && me.ns))
  // Old version, half-written, other host or pid namespace.
  if (!comparable) return null
  // Any error but "no such process" (EPERM: another user's) means the process exists.
  try { process.kill(owner.pid, 0) } catch (error) { if (error && error.code === 'ESRCH') return true }
  const stat = processStat(owner.pid)
  if (stat) return stat.state === 'Z' || (typeof owner.start === 'string' && stat.start !== owner.start)
  // Without start times only a reboot proves that the process id was reused.
  return me.platform !== 'linux' && Date.now() - mtimeMs > ORPHAN_LOCK_AGE_MS &&
    mtimeMs < Date.now() - os.uptime() * 1000 - 60_000
}

/** null: no file. false: unreadable or not a regular file. */
export function inspectLock(lockPath, io = fs) {
  try {
    const stat = io.lstatSync(lockPath)
    if (!stat.isFile()) return false
    const raw = io.readFileSync(lockPath, 'utf8')
    let record = null
    try { record = JSON.parse(raw) } catch { /* Old or half-written content has no owner. */ }
    const generation = createHash('sha256').update(`${raw}\0${stat.ino}\0${stat.mtimeMs}`).digest('hex').slice(0, 16)
    return { record, mtimeMs: stat.mtimeMs, generation }
  } catch (error) { return error && error.code === 'ENOENT' ? null : false } // Unreadable: left alone.
}

/**
 * Removes a lock whose writer is gone. One live recoverer at a time holds a claim file for this
 * exact lock instance and judges it again under that claim, so a newer lock is never deleted.
 * @returns {boolean} true when the lock path is free
 */
export function recoverOrphanLock(lockPath, io = fs) {
  const seen = inspectLock(lockPath, io)
  if (seen === null) return true
  if (!seen || !ownerAbandoned(lockPath, seen)) return false
  const claims = []
  for (let level = 0; level < MAX_RECLAIMS; level++) {
    const claim = `${lockPath}.reclaim-${seen.generation}-${level}`
    try {
      io.writeFileSync(claim, JSON.stringify({ owner: lockOwner() }), { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if (!error || error.code !== 'EEXIST') return false // The writer then reports the lock as busy.
      const other = inspectLock(claim, io)
      if (!other || !ownerAbandoned(claim, other)) return false
      claims.push(claim) // Its recoverer died too: claim the next level.
      continue
    }
    claims.push(claim)
    let free = false
    try {
      const again = inspectLock(lockPath, io)
      if (again === null) free = true
      else if (again && again.generation === seen.generation) { io.unlinkSync(lockPath); free = true }
    } catch { /* Busy or already gone: the next writer or sweep decides. */ }
    // Claims of dead recoverers may go only together with the lock they guarded.
    for (const file of free ? claims : [claim]) {
      try { io.unlinkSync(file) } catch { /* The sweep removes claims whose lock is gone. */ }
    }
    return free
  }
  return false
}

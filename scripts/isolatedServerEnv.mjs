/**
 * Environment for an office server spawned by a smoke, soak or capture script.
 *
 * The server reads status, language and Antigravity logs from the home folder, so a run on a
 * developer machine would otherwise measure (and write into) the operator's own office. Only the
 * spawned server gets this env: Playwright keeps the real HOME to find its browser cache.
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import os from 'node:os'
import path from 'node:path'

// Windows env names are case-insensitive, so match them that way before overriding.
const REPLACED = /^(HOME|USERPROFILE|OFFICE_.*)$/i

export function createIsolatedServerEnv(baseEnv = process.env) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'avo-isolated-home-'))
  const statusDir = path.join(home, '.claude')
  mkdirSync(statusDir)
  const env = Object.fromEntries(Object.entries(baseEnv).filter(([key]) => !REPLACED.test(key)))
  Object.assign(env, {
    HOME: home,
    USERPROFILE: home,
    OFFICE_STATUS_DIR: statusDir,
    OFFICE_ANTIGRAVITY_MODE: 'off',
    OFFICE_DISABLE_FILE_WATCHER: '1',
  })
  const cleanup = () => {
    // A leftover temp folder is harmless and must not turn a passing run red.
    try { rmSync(home, { recursive: true, force: true }) } catch {}
  }
  // Backstop for failure paths; only ever removes the folder created above.
  process.once('exit', cleanup)
  return { env, home, statusDir, cleanup }
}

/** Turn Ctrl+C / SIGTERM into a normal exit so 'exit' cleanup runs. For scripts with no handler. */
export function exitOnSignals() {
  process.once('SIGINT', () => process.exit(130))
  process.once('SIGTERM', () => process.exit(143))
}

/**
 * The requested port, or a free one. A requested port that is taken is an error: the script would
 * otherwise talk to whatever already listens there and report on that instead.
 */
export async function resolvePort(value, name = 'port') {
  const requested = value === undefined || value === '' ? 0 : Number(value)
  if (!Number.isInteger(requested) || requested < 0 || requested > 65535) {
    throw new Error(`${name} must be an integer port in 1..65535`)
  }
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', (err) => reject(new Error(`${name} ${requested} is not available (${err.code})`)))
    probe.listen(requested, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

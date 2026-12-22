/**
 * antigravityAbsentRoot.test.js — AVO-245: no Antigravity data root at the default location means
 * it is not installed, which is not a fault. Other root failures are still reported.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const roots = []
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) await fs.rm(root, { recursive: true, force: true })
})

// One watcher tick against a fresh module (diagnostics are reported once per process).
async function firstTickOutput({ env = {}, fsOverride, projectRoot } = {}) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'avo-antigravity-absent-'))
  roots.push(base)
  vi.stubEnv('HOME', base)
  vi.stubEnv('USERPROFILE', base)
  vi.stubEnv('OFFICE_ANTIGRAVITY_ROOT', undefined)
  vi.stubEnv('OFFICE_ANTIGRAVITY_MODE', 'auto')
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  vi.resetModules()
  const { startAntigravityWatcher } = await import('../src/server/antigravityWatcher.mjs')
  const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
  const callbacks = []
  let rescheduled
  const done = new Promise(resolve => { rescheduled = resolve })
  const watcher = startAntigravityWatcher({
    projectRoot: projectRoot ?? base,
    statusDir: base,
    ...(fsOverride ? { fs: fsOverride } : {}),
    setTimeout: callback => { callbacks.push(callback); if (callbacks.length > 1) rescheduled(); return callbacks.length },
    clearTimeout: () => {},
  })
  callbacks[0]()
  await done
  watcher.stop()
  return stderr.mock.calls.flat().join('\n')
}

describe('Antigravity watcher without a data root', () => {
  it('says nothing when the default location does not exist', async () => {
    expect(await firstTickOutput()).toBe('')
  })

  it('still reports a configured root that does not exist', async () => {
    const output = await firstTickOutput({ env: { OFFICE_ANTIGRAVITY_ROOT: path.join(os.tmpdir(), 'avo-no-such-root') } })
    expect(output).toContain('[AVO-ANTIGRAVITY] root-unavailable')
  })

  it('still reports a default root that cannot be read', async () => {
    const realpath = async () => { throw Object.assign(new Error('denied'), { code: 'EACCES' }) }
    expect(await firstTickOutput({ fsOverride: { ...fs, realpath } })).toContain('root-unavailable')
  })
})

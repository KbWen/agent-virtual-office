/**
 * The dev server's observers touch the status dir and Antigravity's logs, so they wait for a
 * real listen. Vitest runs configureServer without listening; a test run must leave no trace.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const stop = vi.fn()
const startAntigravityWatcher = vi.fn(() => ({ stop }))
vi.mock('../src/server/antigravityWatcher.mjs', () => ({ startAntigravityWatcher }))

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-vite-startup-'))
const statusDir = path.join(tmp, 'status')
vi.stubEnv('OFFICE_STATUS_DIR', statusDir)
vi.stubEnv('OFFICE_DISABLE_FILE_WATCHER', '')
const { default: config } = await import('../vite.config.mjs')
const plugins = config.plugins.flat().filter(p => p?.name?.startsWith('office-'))

afterAll(() => {
  vi.unstubAllEnvs()
  fs.rmSync(tmp, { recursive: true, force: true })
})

function configure(httpServer) {
  const server = { httpServer, middlewares: { use() {} }, watcher: new EventEmitter(), config: { root: tmp } }
  for (const plugin of plugins) plugin.configureServer(server)
  return server
}

beforeEach(() => vi.clearAllMocks())

describe('dev server start-up', () => {
  it('touches nothing before the server listens, and stops everything on close', () => {
    const httpServer = new EventEmitter()
    const server = configure(httpServer)
    expect(startAntigravityWatcher).not.toHaveBeenCalled()
    expect(fs.existsSync(statusDir)).toBe(false)
    expect(server.watcher.listenerCount('change')).toBe(0)

    httpServer.emit('listening')
    expect(startAntigravityWatcher).toHaveBeenCalledTimes(1)
    expect(fs.existsSync(statusDir)).toBe(true)
    expect(server.watcher.listenerCount('change')).toBe(1)

    httpServer.emit('close')
    expect(stop).toHaveBeenCalled()
    expect(server.watcher.listenerCount('change')).toBe(0)
  })

  it('accepts middleware mode, where there is no http server', () => {
    fs.rmSync(statusDir, { recursive: true, force: true })
    const server = configure(null)
    for (const plugin of plugins) plugin.closeBundle?.()
    expect(startAntigravityWatcher).not.toHaveBeenCalled()
    expect(server.watcher.listenerCount('change')).toBe(0)
    expect(fs.existsSync(statusDir)).toBe(false)
  })
})

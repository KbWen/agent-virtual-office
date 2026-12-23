/**
 * AVO-273: the default launch listens on this machine only; `--host` opens it to the network.
 * Real launchers, real sockets: a connection to this machine's own LAN address is the check.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

vi.setConfig({ testTimeout: 60_000 })

const ROOT = path.resolve(__dirname, '..')
const cli = path.join(ROOT, 'bin', 'cli.js')
const vite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
const lanIp = Object.values(os.networkInterfaces()).flat()
  .find(a => a && a.family === 'IPv4' && !a.internal)?.address

let child, home
afterEach(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    const exit = new Promise(resolve => child.once('exit', resolve))
    child.kill('SIGTERM')
    await exit
  }
  child = null
  if (home) fs.rmSync(home, { recursive: true, force: true })
})

const freePort = () => new Promise(resolve => {
  const server = net.createServer()
  server.listen(0, () => {
    const { port } = server.address()
    server.close(() => resolve(port))
  })
})

async function start(args, script = cli) {
  const port = await freePort()
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-local-only-'))
  let output = ''
  child = spawn(process.execPath, [script, ...args, `--port=${port}`], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, HOME: home, USERPROFILE: home, OFFICE_STATUS_DIR: path.join(home, '.claude'), OFFICE_API_TOKEN: '' },
  })
  child.stdout.on('data', d => { output += d })
  child.stderr.on('data', d => { output += d })
  await vi.waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`)
    await response.body?.cancel()
    expect(response.ok).toBe(true)
  }, { timeout: 30_000, interval: 200 })
  return { port, output: () => output }
}

// 'open', or the socket error code.
const connect = (host, port) => new Promise(resolve => {
  const socket = net.connect({ host, port })
  socket.setTimeout(5000, () => { socket.destroy(); resolve('timeout') })
  socket.once('connect', () => { socket.destroy(); resolve('open') })
  socket.once('error', err => resolve(err.code))
})

async function expectServes(port) {
  for (const host of ['localhost', '127.0.0.1']) {
    const status = await fetch(`http://${host}:${port}/api/status`)
    expect(status.status).toBe(200)
    await status.body?.cancel()
    const abort = new AbortController()
    const stream = await fetch(`http://${host}:${port}/api/status/stream`, { signal: abort.signal })
    expect(stream.headers.get('content-type')).toBe('text/event-stream')
    abort.abort()
  }
}

const HINT = /This computer only\. To open it from another device, add --host/

describe('local-only default', () => {
  it.each([
    ['no flag', ['--no-open']],
    ['--no-host', ['--no-open', '--no-host']],
    ['--host with --no-host', ['--no-open', '--host', '--no-host']],
  ])('dev launcher, %s: loopback only', async (_name, args) => {
    const { port, output } = await start(args)
    await expectServes(port)
    if (lanIp) expect(await connect(lanIp, port)).toBe('ECONNREFUSED')
    await vi.waitFor(() => expect(output()).toMatch(HINT))
    expect(output()).not.toMatch(/OFFICE_API_TOKEN is not/)
  })

  it('dev launcher, --host: reachable from the network, with the token warning', async () => {
    const { port, output } = await start(['--no-open', '--host'])
    await expectServes(port)
    if (lanIp) expect(await connect(lanIp, port)).toBe('open')
    await vi.waitFor(() => expect(output()).toMatch(/OFFICE_API_TOKEN is not/))
    expect(output()).not.toMatch(HINT)
  })

  it('the vite config names an IPv4 loopback address', async () => {
    const { default: config } = await import('../vite.config.mjs')
    const resolved = typeof config === 'function' ? await config({ command: 'serve', mode: 'development' }) : config
    expect(resolved.server.host).toBe('127.0.0.1')
  })

  it('a direct vite run listens on loopback only', async () => {
    const { port } = await start([], vite)
    await expectServes(port)
    if (lanIp) expect(await connect(lanIp, port)).toBe('ECONNREFUSED')
  })

  it.skipIf(!fs.existsSync(path.join(ROOT, 'dist', 'index.html')))('server.mjs: --no-host beats --host', async () => {
    const { port } = await start(['--no-open', '--host', '--no-host'], path.join(ROOT, 'server.mjs'))
    if (lanIp) expect(await connect(lanIp, port)).toBe('ECONNREFUSED')
  })
})

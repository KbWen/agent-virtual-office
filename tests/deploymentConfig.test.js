// @vitest-environment node
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getSessionStats } from '../src/server/scanSessions.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf-8')

describe('docker-compose.yml', () => {
  it('forwards OFFICE_PROJECT_ROOT with an empty default', () => {
    // Empty, never a catch-all: an unset variable must leave project isolation on.
    expect(read('docker-compose.yml')).toMatch(/^\s+OFFICE_PROJECT_ROOT: \$\{OFFICE_PROJECT_ROOT:-\}\s*$/m)
  })
})

describe('/api/health `watching` for a host path the server cannot see (container)', () => {
  const watching = (projectRoot) => getSessionStats(path.join(os.tmpdir(), 'avo-no-such-dir'), projectRoot).watching

  it('shows only the folder name of a Windows host path', () => {
    expect(watching('C:\\Users\\alice\\work\\repo')).toBe('repo')
  })

  it('does the same once resolveProjectRoot has joined it onto the container cwd', () => {
    expect(watching('/app/C:\\Users\\alice\\work\\repo')).toBe('repo')
    expect(watching('/app/C:\\Users\\alice')).toBeNull()
  })

  it.each(['/home/alice', '/Users/alice/', 'C:\\Users\\alice', 'C:\\Users', '/root'])(
    'shows no name for the host home folder %s', (home) => {
      expect(watching(home)).toBeNull()
    })

  it('still names an ordinary POSIX project', () => {
    expect(watching('/home/alice/repo')).toBe('repo')
  })
})

describe('nginx sample: status stream', () => {
  const conf = read('docs/deployment/nginx.conf')
  const block = conf.match(/location = \/api\/status\/stream \{([\s\S]*?)\n {4}\}/)?.[1] ?? ''
  const directives = block.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean)

  it('has an exact location with HTTP/1.1, no buffering and a long read timeout', () => {
    expect(directives).toContain('proxy_http_version 1.1;')
    expect(directives).toContain("proxy_set_header Connection '';")
    expect(directives).toContain('proxy_buffering off;')
    expect(directives).toContain('proxy_read_timeout 1h;')
    expect(directives).toContain('proxy_set_header Host              $host;')
    expect(directives).toContain('limit_req zone=office_api burst=20 nodelay;')
  })

  it('declares no add_header, so it inherits every server-level security header', () => {
    expect(directives.length).toBeGreaterThan(0)
    expect(directives.filter((d) => d.startsWith('add_header'))).toEqual([])
  })
})

describe('environment variable docs', () => {
  const sources = ['server.mjs', 'vite.config.mjs', 'bin/cli.js']
  for (const dir of ['src/server', 'public/hooks']) {
    for (const f of fs.readdirSync(path.join(root, dir))) sources.push(`${dir}/${f}`)
  }
  const names = new Set()
  for (const file of sources) {
    for (const m of read(file).matchAll(/\benv(?:\.|\[['"])(OFFICE_[A-Z_]+)/g)) names.add(m[1])
  }

  it('DEPLOYMENT.md has a table row for every OFFICE_* variable the code reads', () => {
    const doc = read('docs/deployment/DEPLOYMENT.md')
    expect(names.size).toBeGreaterThan(5)
    expect([...names].filter((n) => !doc.includes(`\n| \`${n}\` |`))).toEqual([])
  })
})

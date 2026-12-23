import { describe, it, expect } from 'vitest'
import { publicStatus, publicStatusJson, redactPaths } from '../src/server/publicStatus.mjs'
import { findSharedFilePair } from '../src/systems/pairHuddle.js'
import { normalizeStatusMessage } from '../src/inference/inferStatus.js'
import { useOfficeStore } from '../src/systems/store.js'

describe('publicStatus allowlist (AVO-255)', () => {
  it('drops unknown and private fields at every depth, including objects in scalar slots', () => {
    const out = publicStatus({
      type: 'office-status', _cwd: '/home/a', secret: 1, workflow: { path: '/home/a' },
      agents: [null, 'x', { role: 'dev', status: 'working', label: { _p: 1 }, extra: 1 }],
      helpers: 'nope', tokens: null, observedActivity: { state: 'all-idle', expiresAt: 2, _x: 1 },
    })
    expect(out).toEqual({
      type: 'office-status', agents: [{ role: 'dev', status: 'working' }], tokens: null,
      observedActivity: { state: 'all-idle', expiresAt: 2 },
    })
  })
  it('keeps absent fields absent and an empty helpers list present', () => {
    expect(publicStatus({ agents: [], helpers: [] })).toEqual({ agents: [], helpers: [] })
  })
  it('mints a stable key from the normalised path and no key for a missing or home-folder path', () => {
    const agents = (f) => publicStatus({ agents: [{ activeFile: f }] }).agents[0]
    expect(agents('C:\\P\\A.js').activeFileKey).toBe(agents('c:/p/a.js').activeFileKey)
    expect(publicStatusJson({ agents: [{ activeFile: '/r/a.js' }] })).toBe(publicStatusJson({ agents: [{ activeFile: '/r/a.js' }] }))
    for (const f of [null, '', 7, '/home/alice', 'C:\\Users\\alice\\']) {
      expect(agents(f)).toEqual({ activeFile: null })
    }
  })
})

describe('redactPaths', () => {
  it.each([
    'Edit src/app.js', 'and/or', '12/24', '24/7 on-call', 'see https://example.com/home/x/y',
    'https://host:80/Users/list', 'GET /api/status', './home/x.js', '../tmp/x', 'src/home/page.tsx',
    'input/output', 'a ~ b', 'C# / .NET', 'feat/login-page', '/root cause', '📝 編輯 store.js',
  ])('leaves %j alone', (text) => expect(redactPaths(text)).toBe(text))

  it.each([
    ['Edit /home/alice/p/src/app.js now', 'Edit app.js now'],
    ['cd /home/alice', 'cd ~'],
    ['/Users/alice/', '~'],
    ['/Users/John Smith', '~'],
    ['/Users/John Smith/Library/Application Support/x.json', 'x.json'],
    ['/home/alice and /home/bob/x.js', '~ and x.js'],
    ['編輯：/home/alice/a.md', '編輯：a.md'],
    ['📝 C:\\Users\\John Smith\\proj\\a.js', '📝 a.js'],
    ['C:/Program Files/app/a.exe', 'a.exe'],
    ['\\\\server\\share\\dir\\a.txt', 'a.txt'],
    ['open file:///home/alice/a.html', 'open file://a.html'],
    ['(~/work/secret/a.js)', '(a.js)'],
    ['--out=/var/tmp/build/o.bin', '--out=o.bin'],
    ['gcc -I/home/alice/inc/x.h', 'gcc -Ix.h'],
    ['/workspace/client-x/src/a.ts', 'a.ts'],
  ])('%j → %j', (text, expected) => expect(redactPaths(text)).toBe(expected))

  it('stays fast on a long hostile label', () => {
    const start = Date.now()
    redactPaths(`/home/${'a '.repeat(20000)}`)
    redactPaths(`/tmp/${'a b c d '.repeat(5000)}/`)
    expect(Date.now() - start).toBeLessThan(1000)
  })
})

describe('pairing on the public key', () => {
  const entry = (extra) => ({ status: 'working', activeFile: 'index.js', activeFileAt: 1000, ...extra })
  it('never links two keys that share a base name, nor a key with a bare base name', () => {
    expect(findSharedFilePair({ dev: entry({ activeFileKey: 'aaaaaaaaaaaaaaaa' }), qa: entry({ activeFileKey: 'bbbbbbbbbbbbbbbb' }) }, 1000, 10)).toBeNull()
    expect(findSharedFilePair({ dev: entry({ activeFileKey: 'aaaaaaaaaaaaaaaa' }), qa: entry() }, 1000, 10)).toBeNull()
    expect(findSharedFilePair({ dev: entry({ activeFileKey: 'aaaaaaaaaaaaaaaa' }), qa: entry({ activeFileKey: 'aaaaaaaaaaaaaaaa' }) }, 1000, 10)).toHaveLength(2)
  })
  it('ignores a key supplied by a browser-origin message', () => {
    const msg = normalizeStatusMessage({ type: 'office-status', agents: [{ role: 'dev', status: 'working', activeFile: '/r/a.js', activeFileKey: '0123456789abcdef' }] })
    expect(msg.agents[0].activeFileKey).toBeUndefined()
  })
  it('re-stamps activeFileAt when only the key changes', () => {
    useOfficeStore.setState({ externalStatus: {}, statusSource: 'organic', activeWorkflow: null })
    const apply = (activeFileKey, now) => useOfficeStore.getState().applyExternalStatus(
      [{ agentId: 'dev', status: 'working', task: 'Edit', activeFile: 'index.js', activeFileKey }], { now, source: 'claude-cli' })
    apply('aaaaaaaaaaaaaaaa', 1000)
    apply('aaaaaaaaaaaaaaaa', 2000)
    expect(useOfficeStore.getState().externalStatus.dev.activeFileAt).toBe(1000)
    apply('bbbbbbbbbbbbbbbb', 3000)
    expect(useOfficeStore.getState().externalStatus.dev.activeFileAt).toBe(3000)
  })
})

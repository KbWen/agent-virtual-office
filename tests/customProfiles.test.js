/**
 * Custom agent profiles: ?agents=Name:role and window.__office_config__.agents.
 * store.js reads both once at import, so every case re-imports it with fresh window stubs.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

async function load({ search = '', config } = {}) {
  vi.resetModules()
  const win = {
    location: { href: '', search, hash: '' },
    addEventListener() {}, removeEventListener() {},
    ...(config !== undefined ? { __office_config__: config } : {}),
  }
  win.parent = win
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', { querySelector: () => null, getElementById: () => null, documentElement: {}, addEventListener() {} })
  vi.stubGlobal('navigator', { userAgent: '', language: 'en' })
  const { useOfficeStore } = await import('../src/systems/store.js')
  const i18n = await import('../src/i18n.js')
  return { agents: useOfficeStore.getState().agents, charName: i18n.charName }
}

describe('custom agent profiles', () => {
  it('?agents= keeps its name when the embedded config only recolors the role', async () => {
    const { agents, charName } = await load({ search: '?agents=Alice:dev', config: { agents: { dev: { color: '#111111' } } } })
    expect(agents.dev).toMatchObject({ name: 'Alice', color: '#111111' })
    expect(charName('dev')).toBe('Alice')
  })

  it('the per-page URL name wins over the embedded config name', async () => {
    const { agents } = await load({ search: '?agents=Alice:dev', config: { agents: { dev: { name: 'Bob', color: '#222222' } } } })
    expect(agents.dev).toMatchObject({ name: 'Alice', color: '#222222' })
  })

  it('config alone still names and recolors; a worktree key still names its agent', async () => {
    const { agents, charName } = await load({
      search: '?agents=Wen:feat-x~qa',
      config: { agents: { dev: { name: 'Bob', color: '#333333' } } },
    })
    expect(agents.dev).toMatchObject({ name: 'Bob', color: '#333333' })
    expect(charName('feat-x~qa')).toBe('Wen')
  })

  it('a lightweight-roster id is still a valid key', async () => {
    const { charName } = await load({ search: '?agents=Pia:planner' })
    expect(charName('planner')).toBe('Pia')
  })

  it.each([null, 'Alice', 7])('a config entry of %j does not crash the office', async (entry) => {
    const { agents } = await load({ config: { agents: { dev: entry } } })
    expect(typeof agents.dev.name).toBe('string')
  })

  it('a non-string name or color falls back to the role default', async () => {
    const plain = (await load()).agents.dev
    const { agents } = await load({ config: { agents: { dev: { name: { first: 'A' }, color: 42 } } } })
    expect(agents.dev.name).toBe(plain.name)
    expect(agents.dev.color).toBe(plain.color)
  })

  it('keys that are not roles (prototype keys included) are ignored', async () => {
    const { charName } = await load({
      search: '?agents=a:__proto__,b:constructor,c:toString,d:nobody',
      config: { agents: JSON.parse('{"__proto__":{"name":"e"},"hasOwnProperty":{"name":"f"}}') },
    })
    for (const [key, name] of [['constructor', 'b'], ['toString', 'c'], ['nobody', 'd'], ['hasOwnProperty', 'f']]) {
      expect(charName(key)).not.toBe(name)
    }
  })

  it('a long name is cut to 40 code points without splitting a surrogate pair', async () => {
    const long = '𠮷'.repeat(60)
    const fromUrl = (await load({ search: `?agents=${encodeURIComponent(long)}:dev` })).agents.dev.name
    const fromConfig = (await load({ config: { agents: { qa: { name: long } } } })).agents.qa.name
    for (const name of [fromUrl, fromConfig]) expect(name).toBe(`${'𠮷'.repeat(39)}…`)
  })

  it('a name of exactly 40 code points is untouched', async () => {
    const name = '𠮷'.repeat(40)
    const { agents } = await load({ config: { agents: { dev: { name } } } })
    expect(agents.dev.name).toBe(name)
  })
})

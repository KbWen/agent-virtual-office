/**
 * public/bridge.js and public/bridge-ui.js are plain <script> files, so they are evaluated in a
 * vm sandbox with the smallest browser surface they touch (the project has no jsdom).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { describe, it, expect } from 'vitest'

const read = (f) => readFileSync(path.join(process.cwd(), 'public', f), 'utf-8')

function element() {
  const el = {
    children: [], dataset: {}, style: {}, listeners: {}, className: '', value: '', textContent: '', disabled: false,
    classList: { add: (c) => { el.className = `${el.className} ${c}`.trim() } },
    appendChild(c) { c.parentElement = el; el.children.push(c); return c },
    append(...cs) { cs.forEach(c => el.appendChild(c)) },
    prepend(c) { el.children.unshift(c) },
    addEventListener(t, cb) { el.listeners[t] = cb },
    querySelectorAll() { return el.children },
  }
  return el
}

function page({ search = '', origin = 'http://localhost:5174', parent, ui = false, userAgent = 'test' } = {}) {
  const posted = []
  const broadcast = []
  class Channel {
    constructor() { this.closed = false }
    postMessage(m) { if (this.closed) throw new Error('closed'); broadcast.push(m) }
    close() { this.closed = true }
  }
  const ids = {}
  const buttons = () => ids.agentsGrid.children.flatMap(card => card.children[1].children)
  const document = {
    createElement: element,
    createTextNode: (text) => ({ textContent: text }),
    getElementById: (id) => (ids[id] ||= element()),
    querySelectorAll: (sel) => {
      if (sel === '.agent-btns button') return buttons()
      if (sel === 'button') return [...buttons(), ids.sendBtn, ids.clearBtn]
      return []
    },
    querySelector: (sel) => {
      const [, agent, status] = sel.match(/data-agent="(.+?)"\]\[data-status="(.+?)"/)
      return buttons().find(b => b.dataset.agent === agent && b.dataset.status === status) || null
    },
  }
  const window = { location: { search, origin, reload: () => { window.reloaded = true } } }
  window.window = window
  window.parent = parent ? parent(window, posted) : window
  window.top = window.parent
  const sandbox = vm.createContext({
    window, document, navigator: { userAgent }, URLSearchParams, BroadcastChannel: Channel, setTimeout,
  })
  vm.runInContext(read('bridge.js'), sandbox)
  if (ui) vm.runInContext(read('bridge-ui.js'), sandbox)
  return { window, posted, broadcast, ids, buttons, click: (id) => ids[id].listeners.click() }
}

const sameOriginParent = (window, posted) => ({
  location: { origin: window.location.origin },
  postMessage: (msg, origin) => posted.push({ msg, origin }),
})

describe('bridge.js', () => {
  it('sends nothing just because the URL has a query', () => {
    const p = page({ search: '?dev=blocked&workflow=x', parent: sameOriginParent })
    expect(p.broadcast).toHaveLength(0)
    expect(p.posted).toHaveLength(0)
  })

  it('can send again after stop()', () => {
    const p = page()
    p.window.officeBridge.send({ dev: 'working' })
    p.window.officeBridge.stop()
    p.window.officeBridge.send({ qa: 'blocked' })
    p.window.officeBridge.stop()
    p.window.officeBridge.send({ pm: 'done' })
    expect(p.broadcast.map(m => m.agents[0]?.role ?? 'clear')).toEqual(['dev', 'clear', 'qa', 'clear', 'pm'])
  })

  it('posts to the parent only with its own origin', () => {
    const p = page({ parent: sameOriginParent })
    p.window.officeBridge.send({ dev: 'working' })
    expect(p.posted.map(x => x.origin)).toEqual(['http://localhost:5174'])
  })

  it('does not post to the parent from an opaque ("null") origin', () => {
    const p = page({ origin: 'null', parent: sameOriginParent })
    p.window.officeBridge.send({ dev: 'working' })
    expect(p.posted).toHaveLength(0)
    expect(p.broadcast).toHaveLength(1)
  })

  it('does not forward gemini-cli or antigravity, even as its own default', () => {
    const p = page({ userAgent: 'Antigravity/1.0' })
    for (const source of ['gemini-cli', 'antigravity', undefined]) {
      p.window.officeBridge.send({ dev: 'working', source })
    }
    expect(p.broadcast.map(m => m.source)).toEqual(['antigravity-app', 'antigravity-app', 'antigravity-app'])
  })
})

describe('bridge.html controls', () => {
  it('fills the form from the URL and sends valid statuses only on Send', () => {
    const p = page({ search: '?dev=implement-auth&qa=blocked&pm=idle&workflow=Sprint&label=Note', ui: true })
    expect(p.broadcast).toHaveLength(0)
    expect(p.ids.workflowInput.value).toBe('Sprint')

    p.click('sendBtn')
    expect(p.broadcast).toHaveLength(1)
    expect(p.broadcast[0].workflow).toBe('Sprint')
    expect(JSON.parse(JSON.stringify(p.broadcast[0].agents))).toEqual([
      { role: 'pm', task: null, status: 'idle', label: 'Note' },
      { role: 'dev', task: 'implement-auth', status: 'working', label: 'Note' },
      { role: 'qa', task: null, status: 'blocked', label: 'Note' },
    ])
    expect(p.broadcast[0].activeCount).toBe(3)
  })

  it('drops the URL task once a status button is pressed', () => {
    const p = page({ search: '?dev=implement-auth', ui: true })
    p.buttons().find(b => b.dataset.agent === 'dev' && b.dataset.status === 'done').listeners.click()
    expect(p.broadcast[0].agents[0]).toMatchObject({ status: 'done', task: null })
  })

  it('Clear keeps the page usable without a reload', async () => {
    const p = page({ search: '?dev=working', ui: true })
    p.click('clearBtn')
    await new Promise(r => setTimeout(r, 150))
    expect(p.window.reloaded).toBeUndefined()
    p.click('sendBtn')
    expect(p.broadcast.at(-1).agents).toHaveLength(0)
  })

  it('is disabled inside a frame from another origin', () => {
    const foreign = () => ({ get location() { throw new Error('cross-origin') }, postMessage() {} })
    const p = page({ search: '?dev=blocked', ui: true, parent: foreign })
    expect([p.ids.sendBtn, p.ids.clearBtn, ...p.buttons()].every(b => b.disabled)).toBe(true)
    expect(p.ids.statusText.textContent).toMatch(/another site/)
  })
})

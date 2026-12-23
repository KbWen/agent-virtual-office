/**
 * @vitest-environment node
 * VIS-3 / VIS-4 / VIS-6. Design: docs/design/labels-and-connectors.md
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('../src/systems/store', async (importOriginal) => {
  const real = await importOriginal()
  let fakeState = null
  const useOfficeStore = (selector) => selector(fakeState || real.useOfficeStore.getState())
  useOfficeStore.getState = () => fakeState || real.useOfficeStore.getState()
  useOfficeStore.subscribe = () => () => {}
  return { ...real, useOfficeStore, __setFakeState: (s) => { fakeState = s } }
})
// The Help popover (where the bar's token meter lives) starts open only for a first-time browser.
let openHelp = false
vi.mock('react', async (importOriginal) => {
  const real = await importOriginal()
  const useState = (init) => real.useState(
    openHelp && typeof init === 'function' && String(init).includes('office-onboarded') ? true : init)
  return { ...real, default: { ...(real.default || real), useState }, useState }
})

const storeModule = await import('../src/systems/store')
const i18n = await import('../src/i18n.js')
const model = await import('../src/components/agentInspectorModel.js')
const character = await import('../src/components/AgentCharacter.jsx')
const AgentCharacter = character.default
const { default: AgentInspector } = await import('../src/components/AgentInspector.jsx')
const { default: NarrowRoster } = await import('../src/components/NarrowRoster.jsx')
const { default: ControlPanel } = await import('../src/components/ControlPanel.jsx')
const { PairLink } = await import('../src/components/PairLink.jsx')

const A = 'feature/checkout-payment-retry-flow~dev'
const B = 'feature/checkout-payment-retry-form~dev'
const CJK = '修改結帳付款重試流程的中文很長的工作說明並且確認不會超出卡片邊界'
// Same per-character model as the no-canvas fallback: wide scripts 1 em, the rest 0.62 em.
const width = (s, size) => [...s].reduce((w, ch) => w + (ch.codePointAt(0) > 0x2e7f ? 1 : 0.62) * size, 0)

const agent = (id, status) => ({ id, status, behavior: 'typing', color: '#1D9E75', session: id.includes('~') ? id.split('~')[0] : null, position: { x: 400, y: 300 } })
const use = (over = {}) => storeModule.__setFakeState({
  ...storeModule.useOfficeStore.getState(),
  externalStatus: {}, eventFeed: [], helpers: [], dailyDoneLedger: { counts: {} }, dailyBlockedLedger: { counts: {} },
  selectedAgent: null, sceneScale: 1, sceneBounds: { minX: 0, minY: 0, w: 800, h: 560 }, reducedMotion: true,
  integrationHealth: {}, officeCalm: {}, experienceFlags: {}, ...over,
})
const render = (el) => renderToStaticMarkup(el)
const actor = (id, status) => {
  const a = agent(id, status)
  use({ agents: { [id]: a } })
  return render(<svg><AgentCharacter agent={a} /></svg>)
}
const svgTexts = (html) => [...html.matchAll(/<text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map((m) => m[1])

afterEach(() => { storeModule.__setFakeState(null); openHelp = false; i18n.setNameResolver(null); i18n.setLocale('en') })

describe('inspector connector (VIS-3)', () => {
  const card = { x: 200, y: 100, w: 200, h: 150 }
  // anchor = the agent's feet; it stands 40 units tall and 28 wide.
  it.each([
    ['below', { x: 300, y: 350 }, [300, 250, 300, 310]],
    ['above', { x: 300, y: 60 }, [300, 100, 300, 60]],
    ['left', { x: 100, y: 200 }, [200, 180, 114, 180]],
    ['right', { x: 500, y: 200 }, [400, 180, 486, 180]],
    ['below, past the corner', { x: 450, y: 330 }, [392, 250, 436, 290]],
    ['above, past the corner', { x: 150, y: 60 }, [208, 100, 164, 60]],
    ['left, past the corner', { x: 80, y: 290 }, [200, 242, 94, 250]],
    ['right, past the corner', { x: 540, y: 120 }, [400, 108, 526, 108]],
  ])('%s', (_name, anchor, [x1, y1, x2, y2]) => {
    expect(model.inspectorConnector({ anchor, card })).toEqual({ x1, y1, x2, y2 })
  })
  it.each([
    ['agent inside the card', { x: 300, y: 200 }],
    ['card bottom over the head', { x: 300, y: 270 }],
    ['card side over one arm', { x: 410, y: 200 }],
    ['card over a corner', { x: 190, y: 120 }],
  ])('has no line when the %s', (_name, anchor) => {
    expect(model.inspectorConnector({ anchor, card })).toBeNull()
  })
  it('never crosses the card, for every agent spot around it', () => {
    for (let x = 0; x <= 800; x += 10) {
      for (let y = 40; y <= 560; y += 10) {
        const l = model.inspectorConnector({ anchor: { x, y }, card })
        if (!l) continue
        for (let k = 1; k < 20; k++) {
          const px = l.x1 + (l.x2 - l.x1) * k / 20, py = l.y1 + (l.y2 - l.y1) * k / 20
          const inside = px > card.x + 0.01 && px < card.x + card.w - 0.01 && py > card.y + 0.01 && py < card.y + card.h - 0.01
          expect(inside, `agent at ${x},${y}`).toBe(false)
        }
      }
    }
  })
  it('the card draws no line over an agent it covers (top wall)', () => {
    const gate = { ...agent('gate', 'blocked'), position: { x: 110, y: 75 } }
    use({ agents: { gate }, selectedAgent: 'gate' })
    expect(render(<svg><AgentInspector /></svg>)).not.toContain('stroke-dasharray="3,3"')
  })
})

describe('branch badge and seat clip (VIS-4)', () => {
  it('cuts the badge in the middle, so two branches differing at the end read differently', () => {
    const a = svgTexts(actor(A, 'working')), b = svgTexts(actor(B, 'working'))
    expect(a).toContain('feature/c…y-flow')
    expect(b).toContain('feature/c…y-form')
  })
  it('the list chip shows the same short branch, with the whole branch in the tooltip', () => {
    use({ agents: { [A]: agent(A, 'working') } })
    const html = render(<NarrowRoster />)
    expect(html).toContain('title="feature/checkout-payment-retry-flow">feature/c…y-flow</span>')
  })
  it('at rest the badge takes the place of the hidden name; with a name it sits above', () => {
    expect(actor(A, 'idle')).toMatch(/<g data-branch-badge="true" transform="translate\(0, 0\)">/)
    expect(actor(A, 'working')).toMatch(/<g data-branch-badge="true" transform="translate\(0, -16\)">/)
  })
  it('the badge is at least as wide as its own text', () => {
    const html = actor(`${'結帳付款重試'.repeat(3)}~qa`, 'working')
    const [, w, label] = html.match(/data-branch-badge[^>]*><rect[^>]*?width="([\d.]+)"[^>]*><\/rect><text[^>]*>([^<]*)</)
    expect(Number(w)).toBeGreaterThanOrEqual(width(label, 8))
  })
  it('a long custom name is cut inside its name tag', () => {
    const long = '超級無敵長的自訂角色名稱研發工程師阿明'
    i18n.setNameResolver((id) => (id === 'dev' ? long : null))
    const [, w, label] = actor('dev', 'working').match(/<rect[^>]*?width="([\d.]+)" height="20"[^>]*><\/rect><text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)</)
    expect(label.endsWith('…')).toBe(true)
    expect(width(label, 12)).toBeLessThanOrEqual(Number(w))
    expect(Number(w)).toBeLessThanOrEqual(140)
  })
  it('gives any agent id a clip id that is safe inside url(#…) and unique', () => {
    const ids = ['a~dev', 'a_7e_dev', 'a.b~dev', 'a/b~dev', 'a"b\'~dev', 'a b)~dev', '結帳~dev', '付款~dev', 'a%20~dev']
    const clips = ids.map((id) => {
      const html = actor(id, 'idle')
      const [, ref] = html.match(/clip-path="url\(#([^"]*)\)"/) || []
      const clip = ref ?? character.seatClipId?.(id)
      expect(clip, id).toMatch(/^seat-clip-[A-Za-z0-9_-]+$/)
      return character.seatClipId(id)
    })
    expect(new Set(clips).size).toBe(ids.length)
  })
})

describe('inspector and pair-link text stays inside (AVO-225)', () => {
  const inspect = () => {
    use({
      agents: { dev: agent('dev', 'working') }, selectedAgent: 'dev', activeWorkflow: CJK,
      externalStatus: { dev: { status: 'working', label: CJK } },
      eventFeed: [{ id: 'e1', agentId: 'dev', type: 'status', message: CJK, timestamp: Date.now() }],
    })
    return render(<svg><AgentInspector /></svg>)
  }
  it('task line and history row are cut by width', () => {
    const cut = [...inspect().matchAll(/<text x="(10|50)"[^>]*font-size="([\d.]+)"[^>]*>(?:<title>[^<]*<\/title>)?([^<]*…)<\/text>/g)]
    expect(cut.map((m) => m[1]).sort()).toEqual(['10', '50'])
    for (const [, x, size, label] of cut) expect(Number(x) + width(label, Number(size))).toBeLessThanOrEqual(190)
  })
  it('a detail value never runs into its label', () => {
    const [, size, value] = inspect().match(/<text x="190"[^>]*font-size="([\d.]+)"[^>]*text-anchor="end">(?:<title>[^<]*<\/title>)?(修改[^<]*)</)
    expect(190 - width(value, Number(size))).toBeGreaterThanOrEqual(10 + width('Workflow', Number(size)) + 4)
  })
  it('a long file name on the pair link is cut by width', () => {
    const file = `${'very-long-component-name-'.repeat(6)}.jsx`
    const html = render(<svg><PairLink fromPos={{ x: 60, y: 90 }} toPos={{ x: 100, y: 90 }} file={file} ariaLabel={file} /></svg>)
    const [label] = svgTexts(html)
    expect(label.endsWith('…')).toBe(true)
    expect(width(label, 7)).toBeLessThanOrEqual(140)
    expect(html).toContain(`aria-label="${file}"`)
  })
})

describe('token meters say what they count (VIS-6)', () => {
  const tokens = { ctx: 169070, out: 163, model: null }
  it.each([
    ['en', 'Last output 163 tokens', 'Latest session context 169k tokens'],
    ['zh-TW', '最近輸出 163 tokens', '最新工作階段上下文 169k tokens'],
  ])('%s', (locale, out, ctx) => {
    i18n.setLocale(locale)
    use({ agents: { dev: agent('dev', 'working') }, tokens })
    const list = render(<NarrowRoster />)
    expect(list).toContain(out)
    expect(list).toContain(`title="${i18n.t('ui.tokensOutTooltip').replace('{0}', '163')}"`)
    expect(list).not.toContain(' tok<')
    openHelp = true
    expect(render(<ControlPanel />)).toContain(ctx)
  })
  it('both languages say which session and that output is not the context', () => {
    expect(i18n.t('ui.tokensOutTooltip')).toMatch(/most recently active session.*not the context size/i)
    expect(i18n.t('ui.tokensTooltip')).toMatch(/context size.*most recently active session/i)
    i18n.setLocale('zh-TW')
    expect(i18n.t('ui.tokensOutTooltip')).toMatch(/最近有動作的工作階段.*不是上下文/)
  })
})

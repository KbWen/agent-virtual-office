import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import fs from 'node:fs'
import path from 'node:path'
import { useOfficeStore } from '../src/systems/store.js'
import NarrowRoster from '../src/components/NarrowRoster.jsx'
import { gateTrayLine, gateTrayLines, GATE_LINE_WIDTH } from '../src/components/PixelOffice.jsx'

// AC-4 follow-ups: the list view's team strip and the gate tray use the shared agent name.
describe('list view team strip', () => {
  it('cuts a long branch with an ellipsis, like every other site', () => {
    const id = 'feat-a-very-long-branch-name~dev'
    useOfficeStore.setState((s) => ({
      rosterMode: true,
      agents: { ...s.agents, [id]: { ...s.agents.dev, id, session: 'feat-a-very-long-branch-name', status: 'blocked' } },
      externalStatus: { [id]: { status: 'blocked' } },
    }))
    const html = renderToStaticMarkup(<NarrowRoster />)
    expect(html).toContain('(feat-a-ve…h-name)')
  })

  it('names blocked agents before agents waiting for approval, like the strip', () => {
    const a = 'feat-login~dev', b = 'fix-cart~dev'
    useOfficeStore.setState((s) => ({
      rosterMode: true,
      agents: {
        ...s.agents,
        [a]: { ...s.agents.dev, id: a, session: 'feat-login', status: 'awaiting-approval' },
        [b]: { ...s.agents.dev, id: b, session: 'fix-cart', status: 'blocked' },
      },
      externalStatus: { [a]: { status: 'awaiting-approval' }, [b]: { status: 'blocked' } },
    }))
    const html = renderToStaticMarkup(<NarrowRoster />)
    const team = html.slice(html.indexOf('(fix-cart), '))
    expect(html).toContain('(fix-cart), ')
    expect(team).toContain('(feat-login)')
  })
})

describe('gate tray line', () => {
  const measure = (s) => [...s].length * 2
  // The "inferred" marker is in the tray header once, so a name has the whole line.
  it('keeps a name that fits as it is', () => {
    expect(gateTrayLine('Developer', measure)).toBe('Developer')
    expect(gateTrayLine('Developer (fix/api-timeout)', measure)).toBe('Developer (fix/api-timeout)')
  })
  it('fits Latin branch pairs whole, so they stay different', () => {
    const pairs = [
      ['Developer (fix/api-timeout)', 'Developer (fix/db-timeout)'],
      ['Developer (feat/alph…age-v2)', 'Developer (feat/beta…age-v2)'],
      ['Developer (feature/c…ign-v2)', 'Developer (feature/c…ign-v3)'],
    ]
    for (const [a, b] of pairs) {
      expect(gateTrayLine(a, measure)).toBe(a)
      expect(gateTrayLine(b, measure)).toBe(b)
    }
  })
  // A CJK branch is twice as wide. The role stays whole and the branch keeps both its ends.
  it('cuts a wide branch in the middle, keeping the role, both ends and the bracket', () => {
    const wide = (s) => [...s].reduce((w, ch) => w + (/[\u2E80-\u9FFF]/.test(ch) ? 4 : 2), 0)
    const v1 = gateTrayLine('Developer (修復使用者登…訊息第一版)', wide)
    const v2 = gateTrayLine('Developer (修復使用者登…訊息第二版)', wide)
    const qa = gateTrayLine('QA (修復使用者登…訊息第一版)', wide)
    expect(v1).not.toBe(v2)
    expect(v1).not.toBe(qa)
    for (const line of [v1, v2, qa]) {
      expect(line).toMatch(/^(Developer|QA) \(修.*…[^…]*版\)$/)
      expect(line.match(/…/g)).toHaveLength(1)
      expect(wide(line)).toBeLessThanOrEqual(GATE_LINE_WIDTH)
    }
    expect(v1.endsWith('第一版)')).toBe(true)
    expect(v2.endsWith('第二版)')).toBe(true)
  })
  it('cuts an uncut wide branch in the middle too', () => {
    const wide = (s) => [...s].length * 4
    const line = gateTrayLine('Dev (abcdefghijklmnop)', wide)
    expect(line).toMatch(/^Dev \(a.*….*p\)$/)
    expect(wide(line)).toBeLessThanOrEqual(GATE_LINE_WIDTH)
  })
  it('cuts a long name without a branch at its end', () => {
    const line = gateTrayLine('A very long custom agent name that cannot fit', measure)
    expect(line.endsWith('…')).toBe(true)
    expect(measure(line)).toBeLessThanOrEqual(GATE_LINE_WIDTH)
  })
  // Any cut can make two names read the same, so a name that is too wide wraps instead:
  // the role on one line and the whole branch on the next.
  it('wraps a too-wide name onto two lines instead of cutting it', () => {
    const wide = (s) => [...s].reduce((w, ch) => w + (/[\u2E80-\u9FFF]/.test(ch) ? 3.4 : 2), 0)
    const a = gateTrayLines('Developer (功能/使用者訂單頁面修復版本)', wide)
    const b = gateTrayLines('Developer (功能/使用者帳號頁面修復版本)', wide)
    expect(a).toEqual(['Developer', '(功能/使用者訂單頁面修復版本)'])
    expect(b).toEqual(['Developer', '(功能/使用者帳號頁面修復版本)'])
    expect(gateTrayLines('Developer (fix/api-timeout)', wide)).toEqual(['Developer (fix/api-timeout)'])
    expect(gateTrayLines('PM', wide)).toEqual(['PM'])
    for (const line of [...a, ...b]) expect(wide(line)).toBeLessThanOrEqual(GATE_LINE_WIDTH)
  })
  it('a name with no branch stays on one line, cut at its end', () => {
    const lines = gateTrayLines('A very long custom agent name that cannot fit', measure)
    expect(lines).toHaveLength(1)
    expect(lines[0].endsWith('…')).toBe(true)
  })
  it('the tray header carries the inferred marker once', () => {
    const src = fs.readFileSync(path.resolve('src/components/PixelOffice.jsx'), 'utf8')
    expect(src).toMatch(/\{label\} · \{t\('ui\.gateInferred', 'inferred'\)\}/)
    expect(src).toMatch(/gateTrayLines\(agentDisplayName\(id\)\)/)
  })
})

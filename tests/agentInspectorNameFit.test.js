import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  fitInspectorName,
  INSPECTOR_CARD_W,
  INSPECTOR_NAME_FONT,
  INSPECTOR_NAME_MAX_WIDTH,
  INSPECTOR_NAME_WEIGHT,
  INSPECTOR_NAME_X,
} from '../src/components/agentInspectorModel.js'
import { CARD } from '../src/systems/officePalette.js'

// AVO-215: an 80-character custom name (?agents=) ran under the inspector's close target and out of
// the 200-unit card (measured in Chromium: 382 units of Latin, 400 of CJK, 773 of "W"). The header
// name is now cut by WIDTH in its own font, the same way speech bubbles are.

// Stand-in for canvas measureText: advance widths (em) of semibold 10px 'Segoe UI', measured with
// getComputedTextLength in Chromium on 2026-12-22. Unlisted characters count as one em.
const EM = {
  0: 0.555, 1: 0.402, 2: 0.555, 3: 0.555, 4: 0.576, 5: 0.555, 6: 0.558, 7: 0.536, 8: 0.555, 9: 0.558,
  '(': 0.332, ')': 0.332, '-': 0.402, '.': 0.241, ' ': 0.275, '…': 0.814, 'é': 0.531,
  A: 0.671, B: 0.604, C: 0.594, D: 0.717, E: 0.518, F: 0.503, G: 0.697, H: 0.735, I: 0.292, J: 0.369,
  K: 0.611, L: 0.489, M: 0.924, N: 0.767, O: 0.756, P: 0.585, Q: 0.756, R: 0.623, S: 0.544, T: 0.57,
  U: 0.703, V: 0.642, W: 0.966, X: 0.619, Y: 0.577, Z: 0.587,
  a: 0.522, b: 0.603, c: 0.47, d: 0.603, e: 0.531, f: 0.345, g: 0.603, h: 0.582, i: 0.261, j: 0.276,
  k: 0.525, l: 0.261, m: 0.886, n: 0.584, o: 0.597, p: 0.603, q: 0.603, r: 0.37, s: 0.431, t: 0.361,
  u: 0.584, v: 0.507, w: 0.756, x: 0.501, y: 0.508, z: 0.464,
}
const measure = (s) => {
  let w = 0
  for (const ch of s) {
    const cp = ch.codePointAt(0)
    if ((cp >= 0x300 && cp <= 0x36f) || cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f)) continue
    w += (EM[ch] ?? (cp >= 0x1f000 ? 1.373 : 1)) * CARD.type.name
  }
  return w
}
const fit = (name) => fitInspectorName(name, INSPECTOR_NAME_MAX_WIDTH, measure)

describe('fitInspectorName (AVO-215)', () => {
  it('the budget ends 4 units before the close hit rect', () => {
    const closeRectX = INSPECTOR_CARD_W - 9.5 - CARD.closeHitSize / 2
    expect(INSPECTOR_NAME_X + INSPECTOR_NAME_MAX_WIDTH).toBe(closeRectX - 4)
  })

  it('a name that fits is returned unchanged, character for character', () => {
    for (const name of ['Planner', '小明', 'Developer feature branch x', 'QA Engineer (feat-login)', 'José']) {
      expect(fit(name)).toBe(name)
    }
  })

  it('cuts an 80-character Latin name with an ellipsis inside the budget', () => {
    const name = 'abcdefghij'.repeat(8)
    const out = fit(name)
    expect(out.endsWith('…')).toBe(true)
    expect(name.startsWith(out.slice(0, -1))).toBe(true)
    expect(measure(out)).toBeLessThanOrEqual(INSPECTOR_NAME_MAX_WIDTH)
    // The cut is by width, not a conservative character cap: one more character would not fit.
    expect(measure(name.slice(0, out.length) + '…')).toBeGreaterThan(INSPECTOR_NAME_MAX_WIDTH)
  })

  it('cuts by width: CJK and all-W names keep fewer characters than a narrow Latin one', () => {
    const latin = fit('a'.repeat(80))
    const cjk = fit('字'.repeat(80))
    const wide = fit('W'.repeat(80))
    const narrow = fit('il'.repeat(40))
    for (const out of [latin, cjk, wide, narrow]) {
      expect(out.endsWith('…')).toBe(true)
      expect(measure(out)).toBeLessThanOrEqual(INSPECTOR_NAME_MAX_WIDTH)
    }
    expect(cjk.length).toBeLessThan(latin.length)
    expect(wide.length).toBeLessThan(latin.length)
    expect(narrow.length).toBeGreaterThan(latin.length)
  })

  it('never splits an emoji sequence or a combining mark', () => {
    const family = '👩‍💻'
    const out = fit(family.repeat(30))
    expect(out.endsWith('…')).toBe(true)
    expect(out.slice(0, -1).split(family).join('')).toBe('')
    const accented = fit('e\u0301'.repeat(80))
    expect(accented.slice(0, -1).replace(/e\u0301/g, '')).toBe('')
  })

  it('exact-fit boundary: a name exactly as wide as the budget stays whole, one more character is cut', () => {
    const n = Math.floor(INSPECTOR_NAME_MAX_WIDTH / CARD.type.name)
    const pad = (INSPECTOR_NAME_MAX_WIDTH - n * CARD.type.name) / CARD.type.name
    const exact = (s) => measure(s) + pad * CARD.type.name   // shift so n CJK characters fill the budget exactly
    expect(fitInspectorName('字'.repeat(n), INSPECTOR_NAME_MAX_WIDTH, exact)).toBe('字'.repeat(n))
    expect(fitInspectorName('字'.repeat(n + 1), INSPECTOR_NAME_MAX_WIDTH, exact).endsWith('…')).toBe(true)
  })

  it('empty, null and non-string input never throw', () => {
    expect(fit('')).toBe('')
    expect(fit(undefined)).toBe('')
    expect(fit(null)).toBe('')
    expect(fit(12345)).toBe('12345')
  })

  it('without a canvas (SSR, tests) the built-in fallback still cuts a long name', () => {
    const out = fitInspectorName('字'.repeat(80))
    expect(out.endsWith('…')).toBe(true)
    expect(out.length).toBeLessThan(20)
  })
})

describe('AVO-215 header wiring', () => {
  const src = readFileSync(new URL('../src/components/AgentInspector.jsx', import.meta.url), 'utf8')

  it('measures in the font the header <text> renders', () => {
    expect(INSPECTOR_NAME_FONT).toBe(`${INSPECTOR_NAME_WEIGHT} ${CARD.type.name}px ${CARD.font}`)
    expect(src).toMatch(/<text x=\{INSPECTOR_NAME_X\} y=\{18\} fontSize=\{CARD\.type\.name\} fontFamily=\{CARD\.font\} fontWeight=\{INSPECTOR_NAME_WEIGHT\}/)
  })

  it('draws the fitted name, keeps the full name as tooltip and dialog label, and clips at the budget edge', () => {
    expect(src).toContain('<title>{displayName}</title>')
    expect(src).toContain('{fitInspectorName(name)}')
    expect(src).toContain('role="dialog" aria-label={displayName}')
    expect(src).toMatch(/<rect x=\{0\} y=\{0\} width=\{INSPECTOR_NAME_X \+ INSPECTOR_NAME_MAX_WIDTH\}/)
    expect(src).toContain('clipPath="url(#inspector-name-clip)"')
  })
})

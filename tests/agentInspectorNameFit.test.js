import { describe, expect, it } from 'vitest'
import {
  fitInspectorName,
  estimateNameWidth,
  INSPECTOR_NAME_MAX_WIDTH,
  INSPECTOR_CARD_W,
} from '../src/components/agentInspectorModel.js'
import { CARD } from '../src/systems/officePalette.js'

describe('fitInspectorName (AVO-215)', () => {
  it('budget ends 4 units before the close hit rect', () => {
    const closeRectX = INSPECTOR_CARD_W - 9.5 - CARD.closeHitSize / 2
    expect(10 + INSPECTOR_NAME_MAX_WIDTH).toBe(closeRectX - 4)
  })

  it('returns a short name unchanged', () => {
    expect(fitInspectorName('Planner')).toBe('Planner')
    expect(fitInspectorName('小明')).toBe('小明')
  })

  it('cuts an 80-char Latin name with an ellipsis, within budget', () => {
    const name = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor ince'.slice(0, 80)
    const out = fitInspectorName(name)
    expect(out.endsWith('…')).toBe(true)
    expect(out.length).toBeLessThan(name.length)
    expect(name.startsWith(out.slice(0, -1))).toBe(true)
    expect(estimateNameWidth(out)).toBeLessThanOrEqual(INSPECTOR_NAME_MAX_WIDTH)
  })

  it('cuts an 80-char CJK name earlier than the Latin one', () => {
    const latin = fitInspectorName('a'.repeat(80))
    const cjk = fitInspectorName('字'.repeat(80))
    expect(cjk.endsWith('…')).toBe(true)
    expect(cjk.length).toBeLessThan(latin.length)
    expect(estimateNameWidth(cjk)).toBeLessThanOrEqual(INSPECTOR_NAME_MAX_WIDTH)
  })

  it('all-W worst case fits the budget', () => {
    const out = fitInspectorName('W'.repeat(80))
    expect(out.endsWith('…')).toBe(true)
    expect(estimateNameWidth(out)).toBeLessThanOrEqual(INSPECTOR_NAME_MAX_WIDTH)
  })

  it('never splits surrogate pairs or combining sequences', () => {
    const out = fitInspectorName('😀'.repeat(40))
    expect(out.endsWith('…')).toBe(true)
    const body = out.slice(0, -1)
    expect([...body].every((c) => c === '😀')).toBe(true)
    const comb = fitInspectorName('e\u0301'.repeat(60))
    const cbody = comb.slice(0, -1)
    expect(cbody.length % 2).toBe(0)
    expect(cbody.replace(/e\u0301/g, '')).toBe('')
    expect(estimateNameWidth(out)).toBeLessThanOrEqual(INSPECTOR_NAME_MAX_WIDTH)
  })

  it('exact-fit boundary: fits unchanged, one more char is cut', () => {
    // CJK is 1em = fontSize units; fill the budget exactly.
    const n = Math.floor(INSPECTOR_NAME_MAX_WIDTH / CARD.type.name)
    const fits = '字'.repeat(n)
    expect(estimateNameWidth(fits)).toBeLessThanOrEqual(INSPECTOR_NAME_MAX_WIDTH)
    expect(fitInspectorName(fits)).toBe(fits)
    const over = fitInspectorName('字'.repeat(n + 1))
    expect(over.endsWith('…')).toBe(true)
    expect(estimateNameWidth(over)).toBeLessThanOrEqual(INSPECTOR_NAME_MAX_WIDTH)
  })

  it('empty / undefined input returns empty string', () => {
    expect(fitInspectorName('')).toBe('')
    expect(fitInspectorName(undefined)).toBe('')
    expect(fitInspectorName(null)).toBe('')
  })
})

// Advance widths in em of semibold 10px 'Segoe UI', measured with getComputedTextLength in
// Chromium 2026-12-22. The estimate has to stay at or above these so the ellipsis lands before the
// close target on the reference font; it must not be so generous that names which fit get cut.
const MEASURED_EM = {
  0: 0.555, 1: 0.402, 2: 0.555, 3: 0.555, 4: 0.576, 5: 0.555, 6: 0.558, 7: 0.536, 8: 0.555, 9: 0.558,
  '!': 0.304, '"': 0.438, '#': 0.591, $: 0.555, '%': 0.84, '&': 0.715, "'": 0.258, '(': 0.332, ')': 0.332,
  '*': 0.434, '+': 0.694, ',': 0.241, '-': 0.402, '.': 0.241, '/': 0.414, ':': 0.241, ';': 0.241, '<': 0.694,
  '=': 0.694, '>': 0.694, '?': 0.444, '@': 0.955, A: 0.671, B: 0.604, C: 0.594, D: 0.717, E: 0.518, F: 0.503,
  G: 0.697, H: 0.735, I: 0.292, J: 0.369, K: 0.611, L: 0.489, M: 0.924, N: 0.767, O: 0.756, P: 0.585, Q: 0.756,
  R: 0.623, S: 0.544, T: 0.57, U: 0.703, V: 0.642, W: 0.966, X: 0.619, Y: 0.577, Z: 0.587, '[': 0.332,
  '\\': 0.405, ']': 0.332, '^': 0.694, _: 0.415, '`': 0.289, a: 0.522, b: 0.603, c: 0.47, d: 0.603, e: 0.531,
  f: 0.345, g: 0.603, h: 0.582, i: 0.261, j: 0.276, k: 0.525, l: 0.261, m: 0.886, n: 0.584, o: 0.597, p: 0.603,
  q: 0.603, r: 0.37, s: 0.431, t: 0.361, u: 0.584, v: 0.507, w: 0.756, x: 0.501, y: 0.508, z: 0.464, '{': 0.332,
  '|': 0.278, '}': 0.332, '~': 0.694, ' ': 0.275, '…': 0.814, 'é': 0.531, 'ñ': 0.584, 'ж': 0.823, 'Ж': 0.966,
  '中': 1, 'あ': 1, '한': 1, '👩': 1.373, 'Ω': 0.76, 'ß': 0.582, 'Æ': 0.894, 'Œ': 0.935, 'Ｗ': 1,
}

describe('AVO-215 name width estimate vs the measured reference font', () => {
  it('never estimates a character narrower than it renders', () => {
    for (const [ch, em] of Object.entries(MEASURED_EM)) {
      expect(estimateNameWidth(ch, 10), `"${ch}"`).toBeGreaterThanOrEqual(em * 10 - 1e-9)
    }
  })

  it('stays within a quarter of the real width on ordinary names, so names that fit are not cut', () => {
    const real = (s) => [...s].reduce((sum, ch) => sum + MEASURED_EM[ch] * 10, 0)
    for (const name of ['Developer feature branch x', 'Researcher', 'QA Engineer (feat-login)', 'release-captain-2026']) {
      expect(estimateNameWidth(name, 10) / real(name), name).toBeLessThan(1.25)
      expect(fitInspectorName(name), name).toBe(name)
    }
  })
})

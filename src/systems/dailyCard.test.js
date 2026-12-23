import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  buildCardModel,
  drawCard,
  captionKeyFor,
  resolveCardStrings,
  shareOrDownloadCard,
  todayKey,
} from './dailyCard.js'

// These tests cover the PURE model + the feature-detected share fallback. The actual
// canvas→PNG render (renderDailyCard) needs a DOM and is verified live/Playwright, not here
// (vitest runs in a node env with no canvas — see Work Log Known Risk).

describe('captionKeyFor — derived purely from done + mood (no event counting)', () => {
  it('returns the quiet empty-day variant when nothing was done', () => {
    expect(captionKeyFor(0, 'smooth')).toBe('empty')
    expect(captionKeyFor(0, 'stuck')).toBe('empty')
  })
  it('maps mood to a cozy phrase when there is real done activity', () => {
    expect(captionKeyFor(5, 'smooth')).toBe('smooth')
    expect(captionKeyFor(5, 'rushing')).toBe('busy')
    expect(captionKeyFor(5, 'frustrated')).toBe('rainy')
    expect(captionKeyFor(5, 'stuck')).toBe('stormy')
    expect(captionKeyFor(5, 'intense')).toBe('headsdown')
    expect(captionKeyFor(5, 'whatever-unknown')).toBe('smooth')
  })
})

describe('buildCardModel — AC-3 honest empty day / AC-6 cozy not stats / AC-4 metadata', () => {
  it('AC-3: empty day renders quietly with NO fabricated number', () => {
    const m = buildCardModel({ dayKey: '2026-06-14', doneTotal: 0, blockedTotal: 0, mood: 'idle', weather: 'clear', locale: 'en' })
    expect(m.isEmptyDay).toBe(true)
    expect(/\d/.test(m.caption)).toBe(false)       // no count in the quiet caption
    expect(m.numericTokenCount).toBe(0)
    expect(m.blockedTail).toBeNull()
  })

  it('AC-6: a busy day weaves in exactly ONE number, never a stats grid', () => {
    const m = buildCardModel({ dayKey: '2026-06-14', doneTotal: 7, blockedTotal: 0, mood: 'smooth', weather: 'clear', locale: 'en' })
    expect(m.caption).toContain('7')
    expect(m.numericTokenCount).toBe(1)
    expect(m.numericTokenCount).toBeLessThanOrEqual(2)
  })

  it('AC-6: blocked is a qualitative tail with NO number (count stays 1 = done only)', () => {
    const few = buildCardModel({ doneTotal: 3, blockedTotal: 1, mood: 'frustrated', weather: 'rain', locale: 'en' })
    expect(few.blockedTail).toBeTruthy()
    expect(/\d/.test(few.blockedTail)).toBe(false)
    expect(few.numericTokenCount).toBe(1)
    const many = buildCardModel({ doneTotal: 3, blockedTotal: 9, mood: 'stuck', weather: 'thunderstorm', locale: 'en' })
    expect(many.blockedTail).not.toBe(few.blockedTail) // few vs many wording differs
  })

  it('AC-4: footer carries the date + source so a shared image is unambiguous', () => {
    const m = buildCardModel({ dayKey: '2026-06-14', doneTotal: 2, mood: 'normal', weather: 'clear', locale: 'en' })
    expect(m.footer).toContain('2026-06-14')
    expect(m.footer).toContain('Agent Virtual Office')
  })

  it('defaults an unknown weather to the clear hero (defensive)', () => {
    expect(buildCardModel({ weather: 'volcano' }).hero).toBe('clear')
    expect(buildCardModel({ weather: 'thunderstorm', doneTotal: 1, mood: 'stuck' }).hero).toBe('thunderstorm')
  })

  it('AC-6 live guard: fractional / huge / garbage done never breaks the ≤2-number rule', () => {
    // The owner's non-negotiable: a stats-card number explosion must be impossible.
    for (const done of [3.75, 7.0001, 1e6, '12', Infinity, -4, NaN, null, undefined]) {
      const m = buildCardModel({ dayKey: '2026-06-14', doneTotal: done, mood: 'smooth', weather: 'clear', locale: 'en' })
      expect(m.numericTokenCount).toBeLessThanOrEqual(2)
      expect(m.caption).not.toMatch(/\d\.\d/)   // never a fractional number (sentence period is fine)
      expect(m.caption).not.toContain('NaN')
      expect(m.caption).not.toContain('Infinity')
    }
  })

  it('renders zh-TW copy when locale is zh-TW (no English leakage)', () => {
    const m = buildCardModel({ dayKey: '2026-06-14', doneTotal: 4, mood: 'smooth', weather: 'clear', locale: 'zh-TW' })
    expect(m.caption).toContain('件')
    expect(m.caption).toContain('4')
  })
})

describe('resolveCardStrings — locale with en fallback', () => {
  it('falls back to en for an unknown locale', () => {
    const s = resolveCardStrings('xx-YY')
    expect(s.source).toBe('Agent Virtual Office')
    expect(s.caption.empty).toBe('A quiet day at the office.')
  })
})

describe('shareOrDownloadCard — AC-7 feature-detected with download fallback', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('falls back to download when Web Share is unavailable (no throw)', async () => {
    // node's default navigator has no canShare/share, and there is no document →
    // downloadBlob is a guarded no-op. The path taken is still reported.
    const blob = new Blob(['x'], { type: 'image/png' })
    const result = await shareOrDownloadCard(blob, 'card.png', {})
    expect(result).toBe('downloaded')
  })

  it('uses Web Share when canShare reports file support', async () => {
    let shared = null
    vi.stubGlobal('navigator', {
      canShare: () => true,
      share: async (data) => { shared = data },
    })
    const blob = new Blob(['x'], { type: 'image/png' })
    const result = await shareOrDownloadCard(blob, 'card.png', { title: 'T', text: 'X' })
    expect(result).toBe('shared')
    expect(shared.title).toBe('T')
    expect(Array.isArray(shared.files)).toBe(true)
  })
})

describe('todayKey — local YYYY-MM-DD', () => {
  it('formats a fixed timestamp consistently', () => {
    const key = todayKey(new Date(2026, 5, 14, 10, 0, 0).getTime()) // month is 0-based → June
    expect(key).toBe('2026-06-14')
  })
})

// ─── VIS-5: contrast and layout on a recording context (no canvas in vitest) ──

// Advance widths close enough to a real font: CJK and full-width glyphs are one em.
function recordingContext() {
  const texts = []
  const skyStops = []
  const state = { font: '10px sans-serif', fillStyle: '#000000' }
  const api = {
    measureText: (t) => {
      const px = Number(/(\d+)px/.exec(state.font)[1])
      return { width: [...t].reduce((w, ch) => w + (/[\u2014\u2026\u3000-\u9fff\uff00-\uffef]/.test(ch) ? px : px * 0.55), 0) }
    },
    fillText: (t, x, y) => texts.push({ t, x, y, font: state.font, fill: state.fillStyle, width: api.measureText(t).width }),
    createLinearGradient: () => ({ addColorStop: (at, color) => skyStops.push(color) }),
  }
  const ctx = new Proxy(api, {
    get: (target, key) => target[key] ?? (key in state ? state[key] : () => {}),
    set: (_, key, value) => { state[key] = value; return true },
  })
  return { ctx, texts, skyStops }
}

function rgba(color) {
  if (color.startsWith('#')) return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)).concat(1)
  return color.match(/[\d.]+/g).map(Number)
}
const luminance = (rgb) => rgb.slice(0, 3).reduce((sum, v, i) => {
  const c = v / 255
  return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
}, 0)
const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] * (1 - t) + b[i] * t)
function contrast(fill, background) {
  const fg = rgba(fill)
  const hi = luminance(mix(background, fg, fg[3]))
  const lo = luminance(background)
  return (Math.max(hi, lo) + 0.05) / (Math.min(hi, lo) + 0.05)
}

const MOODS = { clear: 'smooth', cloudy: 'rushing', rain: 'frustrated', thunderstorm: 'stuck' }
const CARD_BASE = rgba('#FDF6EC')
const model = (over = {}) => buildCardModel({
  dayKey: '2026-12-23', doneTotal: 1234567, blockedTotal: 9, mood: 'stuck', weather: 'thunderstorm', ...over,
})
const draw = (m) => {
  const rec = recordingContext()
  drawCard(rec.ctx, m)
  return rec
}
const px = (text) => Number(/(\d+)px/.exec(text.font)[1])

describe('drawCard — text contrast (WCAG)', () => {
  it.each(Object.keys(MOODS))('every text on the %s card meets its minimum', (hero) => {
    for (const locale of ['en', 'zh-TW']) {
      const { texts, skyStops } = draw(model({ weather: hero, mood: MOODS[hero], locale }))
      const [top, bottom] = skyStops.map(rgba)
      texts.forEach((text, i) => {
        // The first string is the mood word on the sky gradient (y 44..344); the rest sit on cream.
        const backgrounds = i === 0
          ? [text.y - px(text), text.y + px(text) / 4].map((y) => mix(top, bottom, (y - 44) / 300))
          : [CARD_BASE]
        const large = px(text) >= 24 || (px(text) >= 18.7 && parseInt(text.font, 10) >= 700)
        for (const background of backgrounds) {
          expect(contrast(text.fill, background), `${locale} "${text.t}"`).toBeGreaterThanOrEqual(large ? 3 : 4.5)
        }
      })
    }
  })
})

describe('drawCard — text stays inside its box', () => {
  const MAX = 760 - 2 * 44 - 24
  const DIVIDER_Y = 820 - 44 - 30
  const captionLines = (texts) => texts.filter((t) => px(t) === 36)
  const tailOf = (texts) => texts.find((t) => px(t) === 23)

  it('wraps CJK by character around spaced numbers, keeping digits and Latin words whole', () => {
    const caption = '今天一起完成了許多很長很長很長的任務 1234567 件與 orchestrator 收尾。'
    const lines = captionLines(draw({ ...model(), caption }).texts)
    expect(lines).toHaveLength(2)
    for (const line of lines) expect(line.width).toBeLessThanOrEqual(MAX)
    expect(lines.map((l) => l.t).join('')).toContain('1234567')
    expect(lines.some((l) => l.t.includes('1234567'))).toBe(true)
    expect(lines.some((l) => l.t.includes('orchestrator'))).toBe(true)
  })

  it('never starts a line with closing punctuation', () => {
    const lines = captionLines(draw({ ...model(), caption: `${'字'.repeat(18)}。${'字'.repeat(3)}` }).texts)
    expect(lines.map((l) => l.t)).toEqual(['字'.repeat(17), `字。字字字`])
  })

  it.each([
    ['a truncated caption', { caption: '很長的句子'.repeat(30) }],
    ['one word wider than the card', { caption: '9'.repeat(90) }],
  ])('keeps %s within two lines and the width', (_, over) => {
    const lines = captionLines(draw({ ...model(), ...over }).texts)
    expect(lines.length).toBeLessThanOrEqual(2)
    for (const line of lines) expect(line.width).toBeLessThanOrEqual(MAX)
  })

  it.each([
    ['……也扛過了' + '很長的卡關'.repeat(20)],
    ['…and weathered ' + 'another snag '.repeat(20)],
  ])('shortens a long blocked tail to one line with an ellipsis', (blockedTail) => {
    const tail = tailOf(draw({ ...model(), blockedTail }).texts)
    expect(tail.width).toBeLessThanOrEqual(MAX)
    expect(tail.t.endsWith('…')).toBe(true)
  })

  it('keeps the blocked tail clear of the footer divider and of a two-line caption', () => {
    const { texts } = draw(model({ locale: 'en' }))
    const lines = captionLines(texts)
    expect(lines).toHaveLength(2)
    const tail = tailOf(texts)
    expect(tail.y + px(tail) / 4).toBeLessThan(DIVIDER_Y - 1)
    expect(tail.y - px(tail) * 0.8).toBeGreaterThan(lines[1].y + 36 / 4)
  })
})

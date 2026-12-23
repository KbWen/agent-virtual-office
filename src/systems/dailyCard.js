// AVO-115 — Shareable end-of-day office card (cozy postcard).
//
// A still pixel-art PNG that summarizes today's office as a warm postcard — NOT a
// stats/power-level/sports card. Weather/mood is the hero; at most ONE gentle number
// (today's done count) is woven into a derived caption. No event counting, no bars,
// no rankings (see docs/specs/shareable-daily-card.md). Rendering is 100% client-side.
//
// Split design:
//   buildCardModel(input)  — PURE, no canvas. Selects copy + the single number +
//                            empty-day variant. Unit-testable in vitest (no jsdom).
//   renderDailyCard(input) — draws the model to a canvas and resolves a PNG Blob.
//   shareOrDownloadCard()  — feature-detected Web Share → download fallback.

import en from '../locales/en.json'
import zhTW from '../locales/zh-TW.json'

const LOCALES = { en, 'zh-TW': zhTW }
export const CARD_STICKERS = Object.freeze(['none', 'plant', 'cat'])

// Optional ink in a reserved sky corner; never changes the card's source model.
export function drawCardSticker(ctx, sticker) {
  if (sticker !== 'plant' && sticker !== 'cat') return
  ctx.save()
  const pixel = (x, y, w, h, color) => {
    ctx.fillStyle = color
    ctx.fillRect(654 + x, 64 + y, w, h)
  }
  if (sticker === 'plant') {
    pixel(13, 30, 22, 14, '#C4724B')
    pixel(10, 27, 28, 6, '#DF9B6F')
    pixel(22, 11, 4, 17, '#5C8051')
    pixel(8, 9, 14, 10, '#83A76D')
    pixel(26, 4, 14, 12, '#6B945B')
    pixel(13, 2, 12, 10, '#A1BD82')
  } else {
    pixel(9, 8, 10, 14, '#D7A56A')
    pixel(29, 8, 10, 14, '#D7A56A')
    pixel(7, 18, 34, 24, '#E5BC86')
    pixel(12, 11, 4, 8, '#E6A999')
    pixel(32, 11, 4, 8, '#E6A999')
    pixel(14, 26, 4, 4, '#654D3D')
    pixel(30, 26, 4, 4, '#654D3D')
    pixel(22, 32, 4, 3, '#B77B70')
  }
  ctx.restore()
}

// Resolve the dailyCard string sub-tree for a locale, falling back to en per-key.
export function resolveCardStrings(locale = 'en') {
  const base = (en.dailyCard) || {}
  const loc = (LOCALES[locale]?.dailyCard) || {}
  return deepMerge(base, loc)
}

function deepMerge(base, over) {
  const out = Array.isArray(base) ? [...base] : { ...base }
  for (const [k, v] of Object.entries(over || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
      out[k] = deepMerge(base[k], v)
    } else {
      out[k] = v
    }
  }
  return out
}

function interpolate(tpl, vars) {
  return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
}

// Local-day key (YYYY-MM-DD). Mirrors the store's getLocalDayKey formatting so the card
// footer matches the ledgers, without coupling to / modifying the store module.
export function todayKey(now = Date.now()) {
  const d = new Date(now)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Map a weather family to one of the four hero skins (defensive default = clear).
const HERO_KEYS = new Set(['clear', 'cloudy', 'rain', 'thunderstorm'])
function heroFor(weather) {
  return HERO_KEYS.has(weather) ? weather : 'clear'
}

// Pick the caption key from the HONEST signals we own: done count + mood.
// Empty day (no done) → quiet variant with NO number. Otherwise derive a cozy phrase.
export function captionKeyFor(doneTotal, mood) {
  if (!doneTotal || doneTotal <= 0) return 'empty'
  switch (mood) {
    case 'rushing':    return 'busy'
    case 'frustrated': return 'rainy'
    case 'stuck':      return 'stormy'
    case 'intense':    return 'headsdown'
    case 'smooth':
    case 'normal':
    case 'idle':
    default:           return 'smooth'
  }
}

// Honest qualitative blocked tail (NO number — keeps the card off the "stats" path
// and avoids implying a precise blocked tally on a celebratory postcard).
function blockedTailKey(blockedTotal) {
  if (!blockedTotal || blockedTotal <= 0) return null
  return blockedTotal <= 2 ? 'snagsFew' : 'snagsMany'
}

// Non-negative integer or 0. Rejects fractional, negative, NaN, and Infinity so the card
// can never render a fractional/garbage number (the "cozy postcard, not a stats card" guard).
function safeCount(v) {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n > 0 ? n : 0
}

// PURE: build the renderable model. No canvas, no globals.
export function buildCardModel(input = {}) {
  const {
    dayKey = '',
    mood = 'normal',
    weather = 'clear',
    locale = 'en',
  } = input
  // Coerce counts to non-negative integers up front. The ledgers always sum to ints, but
  // this is the live guard for the owner's non-negotiable "cozy postcard, NOT a stats card"
  // rule: a fractional/garbage count (e.g. 3.75) would otherwise render "3.75" and inflate
  // the body number count past the ≤2 invariant. NaN/negative/undefined → 0 → empty variant.
  const doneTotal = safeCount(input.doneTotal)
  const blockedTotal = safeCount(input.blockedTotal)
  const s = resolveCardStrings(locale)
  const hero = heroFor(weather)
  const captionKey = captionKeyFor(doneTotal, mood)
  const captionTpl = (s.caption && s.caption[captionKey]) || (s.caption && s.caption.empty) || ''
  const caption = interpolate(captionTpl, { done: doneTotal })

  const tailKey = blockedTailKey(blockedTotal)
  const blockedTail = tailKey ? ((s.blocked && s.blocked[tailKey]) || '') : null

  const moodWord = (s.moodWord && s.moodWord[hero]) || hero

  // Count numeric runs in the BODY copy only (caption + blocked tail). The footer
  // date is metadata, not a stat, and is excluded by design (AC-6). The card must
  // never read as a stats grid: body numbers must be ≤ 2 (in practice 0 or 1).
  const body = `${caption} ${blockedTail || ''}`
  const numericTokenCount = (body.match(/\d+/g) || []).length

  return {
    hero,
    moodWord,
    captionKey,
    caption,
    blockedTail,
    footer: `${dayKey} · ${s.source || 'Agent Virtual Office'}`,
    isEmptyDay: captionKey === 'empty',
    numericTokenCount,
  }
}

// ─── Canvas rendering ───────────────────────────────────────────────────────

const W = 760
const H = 820
const MARGIN = 44
// Layout zones (named so the aspect ratio is tunable from one place, not diff-grepped).
const CARD_SKY_H = 300      // weather hero height
const CARD_ZONE_GAP = 22    // gap between sky and office room
const CARD_ROOM_H = 232     // office-room band height

// Warm cream postcard base + per-weather sky palette.
const PALETTE = {
  base: '#FDF6EC',
  ink: '#4A4036',
  border: '#E6D8C3',
  sky: {
    clear:        ['#FCE7C4', '#FBD79C'],
    cloudy:       ['#CBD6E0', '#E9EEF3'],
    rain:         ['#93A6BA', '#BCC8D6'],
    thunderstorm: ['#474B66', '#6C7090'],
  },
  wall: '#DDC7A6',
  floor: '#E7D6BC',
  windowSky: '#ABD2E6',
  windowFrame: '#C2A781',
  deskTop: '#C99A6A',
  deskLeg: '#A87C4E',
  monitor: '#3B4252',
  monitorGlow: '#9DB7C9',
  skin: '#F2D2B6',
  plantPot: '#C77E54',
  plant: '#7FAE6B',
}

// Mood word ink per sky: the soft default is under 3:1 on the two darker skies.
const MOOD_INK = { rain: PALETTE.ink, thunderstorm: PALETTE.base }
const MOOD_INK_SOFT = 'rgba(74,64,54,0.66)'

// Representative agent colors (cozy, not role-accurate — ambient art).
const AGENT_COLORS = ['#E8927C', '#7CA7E8', '#8FCB9B', '#E8C97C', '#C79BE0', '#E8B07C']

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawHeroSky(ctx, hero, x, y, w, h) {
  const [top, bottom] = PALETTE.sky[hero] || PALETTE.sky.clear
  ctx.save()
  roundRect(ctx, x, y, w, h, 18)
  ctx.clip()
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  g.addColorStop(0, top)
  g.addColorStop(1, bottom)
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)

  const cx = x + w * 0.78
  const cy = y + h * 0.40
  if (hero === 'clear') {
    ctx.fillStyle = 'rgba(255,243,214,0.5)'
    ctx.beginPath(); ctx.arc(cx, cy, 66, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#FFF6DD'
    ctx.beginPath(); ctx.arc(cx, cy, 44, 0, Math.PI * 2); ctx.fill()
    drawCloud(ctx, x + w * 0.18, y + h * 0.34, 'rgba(255,255,255,0.85)', 1.1)
    drawCloud(ctx, x + w * 0.46, y + h * 0.62, 'rgba(255,255,255,0.7)', 0.8)
  } else if (hero === 'cloudy') {
    drawCloud(ctx, cx - 30, cy, '#F4F7FB', 1.3)
    drawCloud(ctx, x + w * 0.2, y + h * 0.6, 'rgba(255,255,255,0.8)', 1)
  } else if (hero === 'rain') {
    drawCloud(ctx, cx - 30, cy - 8, '#E4EAF1', 1.3)
    drawCloud(ctx, x + w * 0.22, y + h * 0.55, '#EEF2F7', 0.95)
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 3
    for (let i = 0; i < 7; i++) {
      const rx = cx - 50 + i * 16
      ctx.beginPath(); ctx.moveTo(rx, cy + 30); ctx.lineTo(rx - 7, cy + 54); ctx.stroke()
    }
  } else if (hero === 'thunderstorm') {
    drawCloud(ctx, cx - 30, cy - 6, '#9AA0C0', 1.4)
    drawCloud(ctx, x + w * 0.22, y + h * 0.55, '#8086A6', 1)
    ctx.fillStyle = '#FBE7A0'
    ctx.beginPath()
    ctx.moveTo(cx, cy + 22); ctx.lineTo(cx - 14, cy + 52); ctx.lineTo(cx - 2, cy + 52)
    ctx.lineTo(cx - 14, cy + 78); ctx.lineTo(cx + 18, cy + 42); ctx.lineTo(cx + 4, cy + 42)
    ctx.closePath(); ctx.fill()
  }
  ctx.restore()
}

function drawCloud(ctx, x, y, color, scale = 1) {
  const s = scale
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, 22 * s, 0, Math.PI * 2)
  ctx.arc(x + 24 * s, y - 8 * s, 26 * s, 0, Math.PI * 2)
  ctx.arc(x + 50 * s, y, 22 * s, 0, Math.PI * 2)
  ctx.rect(x - 2 * s, y, 54 * s, 22 * s)
  ctx.fill()
}

// A small but populated office slice: back wall + windows, a floor, a row of desks with
// agents, and a plant. Fills the band so the card reads as a real little office, not 3 blobs.
function drawOfficeRoom(ctx, x, y, w, h, hero) {
  ctx.save()
  roundRect(ctx, x, y, w, h, 14)
  ctx.clip()
  const wallH = h * 0.46
  // wall
  ctx.fillStyle = PALETTE.wall
  ctx.fillRect(x, y, w, wallH)
  // floor
  ctx.fillStyle = PALETTE.floor
  ctx.fillRect(x, y + wallH, w, h - wallH)
  // windows on the wall (sky color tints with the day's weather)
  const skyTint = (PALETTE.sky[hero] || PALETTE.sky.clear)[0]
  const winCount = 4
  const winW = 78, winH = 56
  const winGap = (w - winCount * winW) / (winCount + 1)
  const wy = y + wallH * 0.28
  for (let i = 0; i < winCount; i++) {
    const wx = x + winGap * (i + 1) + winW * i
    ctx.fillStyle = PALETTE.windowFrame
    roundRect(ctx, wx - 3, wy - 3, winW + 6, winH + 6, 6); ctx.fill()
    ctx.fillStyle = skyTint
    ctx.fillRect(wx, wy, winW, winH)
    ctx.strokeStyle = PALETTE.windowFrame; ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(wx + winW / 2, wy); ctx.lineTo(wx + winW / 2, wy + winH)
    ctx.moveTo(wx, wy + winH / 2); ctx.lineTo(wx + winW, wy + winH / 2); ctx.stroke()
  }
  // a row of desks + agents along the floor
  const slots = 5
  const gap = w / slots
  const dy = y + wallH + (h - wallH) * 0.52
  for (let i = 0; i < slots; i++) {
    const dx = x + gap * i + gap * 0.5
    // chair shadow
    ctx.fillStyle = 'rgba(0,0,0,0.06)'
    ctx.beginPath(); ctx.ellipse(dx, dy + 30, 30, 7, 0, 0, Math.PI * 2); ctx.fill()
    // agent (head + body) behind desk
    const ac = AGENT_COLORS[i % AGENT_COLORS.length]
    ctx.fillStyle = PALETTE.skin
    ctx.beginPath(); ctx.arc(dx, dy - 30, 9, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = ac
    roundRect(ctx, dx - 11, dy - 24, 22, 22, 6); ctx.fill()
    // desk
    ctx.fillStyle = PALETTE.deskTop
    roundRect(ctx, dx - 34, dy, 68, 11, 3); ctx.fill()
    ctx.fillStyle = PALETTE.deskLeg
    ctx.fillRect(dx - 30, dy + 11, 7, 20); ctx.fillRect(dx + 23, dy + 11, 7, 20)
    // monitor on desk
    ctx.fillStyle = PALETTE.monitor
    ctx.fillRect(dx - 14, dy - 20, 28, 19)
    ctx.fillStyle = PALETTE.monitorGlow
    ctx.fillRect(dx - 10, dy - 16, 20, 12)
  }
  // a plant in the corner
  const px = x + w - 28, py = y + h - 18
  ctx.fillStyle = PALETTE.plantPot
  roundRect(ctx, px - 10, py - 10, 20, 18, 3); ctx.fill()
  ctx.fillStyle = PALETTE.plant
  ctx.beginPath(); ctx.arc(px - 4, py - 16, 9, 0, Math.PI * 2)
  ctx.arc(px + 5, py - 14, 8, 0, Math.PI * 2); ctx.arc(px, py - 24, 9, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}

// Break units: a number or Latin word stays whole, CJK breaks between characters, and closing
// punctuation stays with what precedes it. Whitespace comes out as its own unit.
const CJK = '\\u2E80-\\u9FFF\\uF900-\\uFAFF\\uFF00-\\uFFEF'
const CLOSING = '、。，！？：；）」』…—'
const WRAP_UNIT = new RegExp(`\\s+|(?:[${CJK}]|[^\\s${CJK}]+)[${CLOSING}]*`, 'g')

// Clamp to at most `max` lines, ellipsizing the last — so a long (e.g. zh-TW) caption can never
// grow a 3rd line that collides with the footer divider, and the ellipsis itself still fits.
function clampLines(ctx, lines, maxWidth, max) {
  if (lines.length <= max) return lines
  const kept = lines.slice(0, max)
  let last = kept[max - 1].replace(/…+$/, '')
  while (last && ctx.measureText(`${last}…`).width > maxWidth) {
    const units = last.match(WRAP_UNIT)
    last = (units.length > 1 ? units.slice(0, -1).join('') : [...last].slice(0, -1).join('')).trimEnd()
  }
  kept[max - 1] = `${last}…`
  return kept
}

function wrapText(ctx, text, maxWidth, maxLines = 2) {
  const fits = (s) => ctx.measureText(s).width <= maxWidth
  const lines = []
  let line = ''
  let space = ''
  for (const unit of String(text).match(WRAP_UNIT) || []) {
    if (!unit.trim()) { space = line ? ' ' : ''; continue }
    const test = line + space + unit
    space = ''
    if (fits(test)) { line = test; continue }
    if (line) lines.push(line)
    line = ''
    // A unit wider than a whole line (a runaway number or token) is split by character.
    for (const ch of unit) {
      if (line && !fits(line + ch)) { lines.push(line); line = ch }
      else line += ch
    }
  }
  if (line) lines.push(line)
  return clampLines(ctx, lines, maxWidth, maxLines)
}

// Draw the model to a 2D context. Exported for the live/Playwright check.
export function drawCard(ctx, model) {
  // Postcard base + border
  ctx.fillStyle = PALETTE.base
  roundRect(ctx, 4, 4, W - 8, H - 8, 28)
  ctx.fill()
  ctx.strokeStyle = PALETTE.border
  ctx.lineWidth = 4
  roundRect(ctx, 4, 4, W - 8, H - 8, 28)
  ctx.stroke()

  const innerW = W - MARGIN * 2

  // ZONE 1 — weather hero, with the mood word centered along its lower edge
  drawHeroSky(ctx, model.hero, MARGIN, MARGIN, innerW, CARD_SKY_H)
  ctx.fillStyle = MOOD_INK[model.hero] || MOOD_INK_SOFT
  ctx.font = '600 30px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(model.moodWord, W / 2, MARGIN + CARD_SKY_H - 26)

  // ZONE 2 — a populated little office (ambient art, not a chart)
  const roomY = MARGIN + CARD_SKY_H + CARD_ZONE_GAP
  drawOfficeRoom(ctx, MARGIN, roomY, innerW, CARD_ROOM_H, model.hero)

  // ZONE 3 — one warm derived caption (the single gentle number lives here)
  ctx.fillStyle = PALETTE.ink
  ctx.font = '600 36px system-ui, sans-serif'
  ctx.textAlign = 'center'
  const lines = wrapText(ctx, model.caption, innerW - 24)
  let ty = roomY + CARD_ROOM_H + 58
  for (const line of lines) {
    ctx.fillText(line, W / 2, ty)
    ty += 46
  }
  if (model.blockedTail) {
    ctx.fillStyle = PALETTE.ink
    ctx.font = '400 23px system-ui, sans-serif'
    const [tail] = wrapText(ctx, model.blockedTail, innerW - 24, 1)
    // Under a two-line caption the tail moves up to stay above the footer divider.
    ctx.fillText(tail, W / 2, Math.min(ty + 6, H - MARGIN - 40))
  }

  // Footer — a hairline divider + date · source (metadata)
  ctx.strokeStyle = PALETTE.border
  ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(W / 2 - 120, H - MARGIN - 30); ctx.lineTo(W / 2 + 120, H - MARGIN - 30); ctx.stroke()
  ctx.fillStyle = PALETTE.ink
  ctx.font = '500 20px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(model.footer, W / 2, H - MARGIN)
}

// Render the card to a PNG Blob (client-side only). Throws in non-DOM envs.
export function renderDailyCard(input = {}) {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('renderDailyCard requires a DOM (client-side only)'))
  }
  const model = buildCardModel(input)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  drawCard(ctx, model)
  drawCardSticker(ctx, input.sticker)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('canvas.toBlob returned null'))
    }, 'image/png')
  })
}

// Feature-detected share: Web Share (with file) → download fallback. Never throws on
// an unsupported environment; always resolves to the path taken for testability.
export async function shareOrDownloadCard(blob, filename, shareMeta = {}) {
  const file = (typeof File !== 'undefined') ? new File([blob], filename, { type: 'image/png' }) : null
  if (file && typeof navigator !== 'undefined' && navigator.canShare && navigator.share
      && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: shareMeta.title, text: shareMeta.text })
      return 'shared'
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled'
      // A non-abort share failure (network, permission, browser bug) falls through to
      // download — but log it so the real reason is observable, not silently swallowed.
      console.warn('[Office] Web Share failed, falling back to download:', err)
    }
  }
  downloadBlob(blob, filename)
  return 'downloaded'
}

function downloadBlob(blob, filename) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

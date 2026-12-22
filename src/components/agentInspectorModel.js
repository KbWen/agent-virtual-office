import { classifyTask } from '../systems/classify.js'
import { CARD } from '../systems/officePalette.js'
import { formatTimeAgo } from '../utils/formatTime'
import { BLOCKED_FAMILY } from '../systems/constants.js'  // AVO-181: single source for the blocked family

// AVO-215: header name fit. SVG <text> has no text-overflow, so the name is cut by an estimate.
export const INSPECTOR_CARD_W = 200
export const INSPECTOR_NAME_X = 10
const CLOSE_RIGHT_INSET = 9.5      // close hit rect: x = W - 9.5 - closeHitSize / 2
const NAME_CLOSE_GAP = 4
export const INSPECTOR_NAME_MAX_WIDTH =
  INSPECTOR_CARD_W - CLOSE_RIGHT_INSET - CARD.closeHitSize / 2 - NAME_CLOSE_GAP - INSPECTOR_NAME_X

// Per-character widths in em, calibrated on semibold Segoe UI at this size (measured in Chromium:
// lowercase <= 0.60, capitals <= 0.77 except M/W, digits <= 0.58, CJK 1.0, emoji 1.37) with a few
// percent of margin. Other platforms' system fonts differ, so the header text is also clipped at the
// same edge: the estimate decides where the ellipsis goes, the clip guarantees nothing reaches the ✕.
const NARROW = new Set("iIjl.,:;'!| ")
const SEMI_NARROW = new Set('ftr1()[]{}-/\\"*?_`')
const WIDE = new Set('mMW@%')
const ELLIPSIS = '…'
const ELLIPSIS_EM = 0.85
const isCombining = (cp) =>
  (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x1ab0 && cp <= 0x1aff) || (cp >= 0x1dc0 && cp <= 0x1dff) ||
  (cp >= 0x20d0 && cp <= 0x20ff) || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xfe20 && cp <= 0xfe2f) ||
  cp === 0x200d || cp === 0x200b
const isEmoji = (cp) => cp >= 0x1f000 || (cp >= 0x2600 && cp <= 0x27bf)
function charEm(cp, ch) {
  if (isCombining(cp)) return 0
  if (isEmoji(cp)) return 1.4
  if (cp >= 0x1100) return 1                        // CJK, Hangul, full-width and other wide scripts
  if (cp > 0x24f) return 1                          // Greek, Cyrillic, ...: capitals reach ~0.97
  const upper = ch !== ch.toLowerCase()
  if (cp > 0x7f) return upper ? 0.95 : 0.62         // accented Latin; Æ/Œ are the wide capitals
  if (WIDE.has(ch)) return 1
  if (NARROW.has(ch)) return 0.32
  if (SEMI_NARROW.has(ch)) return 0.46
  if (upper || ch === 'w' || ch === '&') return 0.78
  if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) return 0.62
  return 0.72                                       // remaining ASCII symbols (+ < = > ~ ^ # $)
}
// Split into user-visible units (code point + trailing combining marks / ZWJ sequences), each with its em width.
function nameUnits(str) {
  const units = []
  let joinNext = false
  for (const ch of str) {
    const cp = ch.codePointAt(0)
    const w = charEm(cp, ch)
    if (units.length && (isCombining(cp) || joinNext)) {
      units[units.length - 1].text += ch
      joinNext = cp === 0x200d
    } else {
      units.push({ text: ch, em: w })
      joinNext = false
    }
  }
  return units
}
export function estimateNameWidth(name, fontSize = CARD.type.name) {
  if (!name) return 0
  return nameUnits(String(name)).reduce((sum, u) => sum + u.em, 0) * fontSize
}
export function fitInspectorName(name, maxWidth = INSPECTOR_NAME_MAX_WIDTH, fontSize = CARD.type.name) {
  if (!name) return ''
  const str = String(name)
  const units = nameUnits(str)
  const budgetEm = maxWidth / fontSize
  const total = units.reduce((sum, u) => sum + u.em, 0)
  if (total <= budgetEm) return str
  let used = 0
  let out = ''
  for (const u of units) {
    if (used + u.em + ELLIPSIS_EM > budgetEm) break
    used += u.em
    out += u.text
  }
  return out + ELLIPSIS
}

// The single line of "what is this agent doing" the inspector shows. The hook's
// human `label` ("✏️ 改 App.jsx", "❌ npm test failed") is richest, so it wins.
// When a channel supplies only a raw task with no label (e.g. the URL-hash
// bridge: `#dev=mcp__notion__create_page`), collapse it through the classifier
// so the inspector never shows the ugly `mcp__Server__tool` wire form — matching
// the character TaskLabel (AVO-103) and the control-panel chip (Round 2).
export function inspectorTaskLabel(ext) {
  if (!ext) return null
  if (ext.label) return ext.label
  if (ext.task) return classifyTask(ext.task).visualLabel
  return null
}

// AVO-169: how long the agent has been in an ACTIONABLE waiting state, shown inline in the inspector.
// Honest by construction — driven only by the real `changedAt` (stamped on a real status/task change),
// returns null below 30s or when `changedAt` is missing (NEVER a fabricated "0m" freshly-entered
// reading). Compact form (e.g. "3m"). Restricted to the two states where "how long" is actionable.
const STATE_DURATION_MIN_MS = 30000

export function stateDurationLabel(status, changedAt, now = Date.now()) {
  if (!BLOCKED_FAMILY.has(status)) return null
  if (!Number.isFinite(changedAt)) return null
  if (now - changedAt < STATE_DURATION_MIN_MS) return null
  return formatTimeAgo(changedAt, { compact: true, now })
}

export function countAgentDoneToday(activityLog, agentId, now = Date.now()) {
  if (!agentId) return 0

  if (activityLog && !Array.isArray(activityLog) && typeof activityLog === 'object') {
    const today = new Date(now)
    const dayKey = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, '0'),
      String(today.getDate()).padStart(2, '0'),
    ].join('-')

    if (activityLog.dayKey !== dayKey || !activityLog.counts) return 0
    return Number(activityLog.counts[agentId] || 0)
  }

  if (!Array.isArray(activityLog) || activityLog.length === 0) return 0

  const today = new Date(now)
  const startOfDay = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  ).getTime()

  return activityLog.filter((entry) =>
    entry?.agentId === agentId
    && entry?.type === 'status'
    && entry?.status === 'done'
    && typeof entry?.timestamp === 'number'
    && entry.timestamp >= startOfDay
    && entry.timestamp <= now
  ).length
}

export function buildAgentInspectorMeta(activityLog, agentId, mood, activeWorkflow, now = Date.now()) {
  return {
    doneToday: countAgentDoneToday(activityLog, agentId, now),
    mood: mood || 'normal',
    activeWorkflow: activeWorkflow || null,
  }
}

// 2026-09-19 review, REV-01: where the inspector card goes, in scene units. It sits above the agent
// and is clamped inside the LIVE viewBox (`bounds` = store.sceneBounds) minus `pad`, NOT a literal
// 800×560 — panel mode crops the scene (e.g. `40 135 580 300`), and a literal clamp put the card's
// header and close button above the crop. `scale` is the readable counter-scale the component asks
// for; it is lowered only when the scaled card would not fit the bounds at all, because a card that
// clips its close button is worse than smaller text. For the full office this equals the previous
// inline clamp (10 / 790 / 10 / 550) whenever the card fits. Bounds too small to hold any card
// (unreachable from PixelOffice's crops) keep a small positive scale instead of mirroring the card.
const FULL_SCENE = { minX: 0, minY: 0, w: 800, h: 560 }
const MIN_CARD_SCALE = 0.25

export function placeInspector({ anchor, W, H, scale, bounds = FULL_SCENE, pad = 10 }) {
  const left = bounds.minX + pad
  const right = bounds.minX + bounds.w - pad
  const top = bounds.minY + pad
  const bottom = bounds.minY + bounds.h - pad
  const s = Math.max(MIN_CARD_SCALE, Math.min(scale, (right - left) / W, (bottom - top) / H))
  const Ws = W * s, Hs = H * s
  const px = Math.max(left, Math.min(anchor.x - Ws / 2, right - Ws))
  const py = Math.max(top, Math.min(anchor.y - Hs - 56 * s, bottom - Hs))
  return { px, py, s }
}

// Time-of-day color-grade for the office (AVO-111).
//
// A smooth, continuous day cycle — deep night, a warm purple-to-amber dawn, a
// clear neutral midday, a golden hour, an orange sunset, and a blue dusk back
// into night. Replaces the original 9-step discrete `getLightingOverlay`, whose
// hard jumps between bands read as the lighting "snapping" rather than the room
// living through the day.
//
// Sampled at HOUR resolution on purpose: PixelOffice subscribes to the store's
// `hour` (never `minute`, for render-cost reasons — see the Clock widget note in
// PixelOffice.jsx), so this MUST stay a pure function of the integer hour. The
// curve is defined by keyframes and linearly interpolated between them, so every
// adjacent hour differs by only a small amount (no visible snap).

// Each keyframe: hour anchor, fill as [r,g,b], and tint opacity (0 = fully clear).
// Palette tuned by a 5-lens design panel (AVO-111 polish). Hard rules baked in:
//   • Opacity ceiling 0.38 — night ambiance must never bury status legibility
//     (the product's #1 law); deep night is a DESATURATED indigo, never near-black.
//   • Sunset is desaturated terracotta, off the orange working-ring hue band, so a
//     status ring never blends into the floor and white bubbles aren't recolored.
//   • Half-hour anchors (6.5 dawn rose-blush, 16.5 warm shoulder) only SHAPE the
//     interpolation between integer hours — PixelOffice samples integer `hour` only.
const KEYFRAMES = [
  { h: 0,    rgb: [12, 14, 38],   op: 0.38 }, // deep night — desaturated indigo
  { h: 5,    rgb: [22, 24, 60],   op: 0.36 }, // last of night, periwinkle
  { h: 6,    rgb: [88, 66, 112],  op: 0.30 }, // pre-dawn violet
  { h: 6.5,  rgb: [212, 132, 140], op: 0.24 }, // dawn rose-blush (transit only)
  { h: 7,    rgb: [255, 208, 152], op: 0.17 }, // warm dawn — sun cresting
  { h: 8,    rgb: [255, 236, 206], op: 0.06 }, // soft morning shoulder
  { h: 9,    rgb: [255, 255, 255], op: 0.0 },  // clear — day begins (legibility anchor)
  { h: 16,   rgb: [255, 255, 255], op: 0.0 },  // clear — day ends (legibility anchor)
  { h: 16.5, rgb: [255, 244, 222], op: 0.05 }, // warm shoulder into golden hour
  { h: 17,   rgb: [255, 188, 116], op: 0.08 }, // golden hour
  { h: 18,   rgb: [236, 126, 92],  op: 0.13 }, // sunset — desaturated terracotta
  { h: 19,   rgb: [108, 68, 120],  op: 0.26 }, // dusk — magenta-leaning purple
  { h: 20,   rgb: [46, 44, 96],    op: 0.32 }, // blue evening
  { h: 21,   rgb: [26, 28, 70],    op: 0.36 }, // night falling
  { h: 23,   rgb: [12, 14, 38],    op: 0.38 }, // deep night — wraps to h0
]

// Opacity ceiling shared by the curve and the non-finite fallback (status-legibility law).
export const MAX_OPACITY = 0.38
const NIGHT = { fill: 'rgb(12, 14, 38)', opacity: MAX_OPACITY }

function lerp(a, b, t) {
  return a + (b - a) * t
}

/**
 * Lighting tint for a given wall-clock hour.
 * @param {number} hour integer 0–23 (other values wrap / fall back to night).
 * @returns {{ fill: string, opacity: number }} an SVG-ready rgb() fill + opacity.
 */
export function getLightingOverlay(hour) {
  const n = Number(hour)
  if (!Number.isFinite(n)) return { ...NIGHT }
  const h = ((n % 24) + 24) % 24

  // Find the keyframe pair bracketing this hour.
  let lo = KEYFRAMES[0]
  let hi = KEYFRAMES[KEYFRAMES.length - 1]
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (h >= KEYFRAMES[i].h && h <= KEYFRAMES[i + 1].h) {
      lo = KEYFRAMES[i]
      hi = KEYFRAMES[i + 1]
      break
    }
  }

  const span = hi.h - lo.h
  const t = span === 0 ? 0 : (h - lo.h) / span
  const r = Math.round(lerp(lo.rgb[0], hi.rgb[0], t))
  const g = Math.round(lerp(lo.rgb[1], hi.rgb[1], t))
  const b = Math.round(lerp(lo.rgb[2], hi.rgb[2], t))
  // Round opacity to 3dp so equality/snapshot comparisons stay stable.
  const opacity = Math.round(lerp(lo.op, hi.op, t) * 1000) / 1000
  return { fill: `rgb(${r}, ${g}, ${b})`, opacity }
}

// ── AVO-201: real-clock quiet night / weekend scene ─────────────────────────
// Pure, additive scene descriptor. It never touches getLightingOverlay / MAX_OPACITY: it only
// says how much of an EXISTING window to close and how much to scale the EXISTING halo/glow
// alphas. Anything not explicitly valid → neutral (no blind, scale 1 = baseline).
export const OFF_HOURS_NEUTRAL = Object.freeze({ active: false, blindFraction: 0, glowScale: 1 })
export const OFF_HOURS_BLIND_NIGHT = 0.22
export const OFF_HOURS_BLIND_WEEKEND = 0.10
export const OFF_HOURS_GLOW_NIGHT = 0.70
export const OFF_HOURS_GLOW_WEEKEND = 0.85

/**
 * @param {{hour:number, weekday:number, calmMode:string, lightingEnabled:boolean,
 *   reducedMotion:boolean, contrastMore:boolean, offHoursEnabled:boolean}} input
 *   hour 0–23, weekday 0–6 (Date.getDay, 0 = Sunday), calmMode from officeCalm (never re-derived).
 * @returns {{active:boolean, blindFraction:number, glowScale:number}}
 */
export function getOffHoursScene(input) {
  const { hour, weekday, calmMode, lightingEnabled, reducedMotion, contrastMore, offHoursEnabled } = input || {}
  if (offHoursEnabled !== true || lightingEnabled !== true || calmMode !== 'quiet') return OFF_HOURS_NEUTRAL
  if (reducedMotion || contrastMore) return OFF_HOURS_NEUTRAL
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return OFF_HOURS_NEUTRAL
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return OFF_HOURS_NEUTRAL
  // Deep night wins over weekend: one blind layer at most.
  if (hour >= 22 || hour < 6) {
    return { active: true, blindFraction: OFF_HOURS_BLIND_NIGHT, glowScale: OFF_HOURS_GLOW_NIGHT }
  }
  if (weekday === 0 || weekday === 6) {
    return { active: true, blindFraction: OFF_HOURS_BLIND_WEEKEND, glowScale: OFF_HOURS_GLOW_WEEKEND }
  }
  return OFF_HOURS_NEUTRAL
}

/**
 * True when at least one session is explicitly working/planning and unexpired — the same
 * expiresAt-vs-now freshness officeCalm uses. Time alone never counts as work (AC-6).
 */
export function hasFreshExplicitWork(externalStatus, now = Date.now()) {
  if (!externalStatus || typeof externalStatus !== 'object') return false
  for (const entry of Object.values(externalStatus)) {
    if (!entry || typeof entry !== 'object') continue
    if ((entry.status === 'working' || entry.status === 'planning')
      && Number.isFinite(entry.expiresAt) && entry.expiresAt > now) return true
  }
  return false
}

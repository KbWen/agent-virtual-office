// Lightweight i18n — no dependencies, ~30 lines
// S1: randomBubble + eventBubble route through rng() for seedable tests (AC-C1 / AC-S1a).
// Usage: import { t, locale, setLocale } from './i18n'
//   t('behaviorLabels.typing')  → "Typing" or "打字中"
//   t('bubbles.typing')         → ["hmm...", ...] (array)
//   locale()                    → "en" | "zh-TW"

import { useState, useEffect } from 'react'
import en from './locales/en.json'
import zhTW from './locales/zh-TW.json'
import { rng } from './systems/rng.js'
import { safeGet, safeSet } from './utils/safeStorage.js'

const LOCALES = { en, 'zh-TW': zhTW }

// Detect language: ?lang= > localStorage > navigator > 'en'
function detectLang() {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search)
    const param = params.get('lang')
    if (param && LOCALES[param]) return param
    const saved = safeGet('office-lang')
    if (saved && LOCALES[saved]) return saved
    // Check browser language — only map Traditional Chinese variants
    const nav = navigator.language
    if (nav === 'zh-TW' || nav === 'zh-HK' || nav === 'zh-Hant' || nav?.startsWith('zh-Hant')) return 'zh-TW'
  }
  return 'en'
}

let currentLang = detectLang()
let currentLocale = LOCALES[currentLang] || en
let listeners = []

export function locale() { return currentLang }
export function availableLocales() { return Object.keys(LOCALES) }

export function setLocale(lang) {
  if (!LOCALES[lang]) return
  currentLang = lang
  currentLocale = LOCALES[lang]
  if (typeof window !== 'undefined') {
    safeSet('office-lang', lang)
    document.documentElement.lang = lang
    // Persist to ~/.claude/office-lang so hooks can read it
    fetch('/api/lang', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: lang }).catch((err) => console.warn('[Office] Failed to persist language preference:', err))
  }
  listeners.forEach(fn => fn(lang))
}

export function onLocaleChange(fn) {
  listeners.push(fn)
  return () => { listeners = listeners.filter(f => f !== fn) }
}

// React hook: re-renders component when locale changes
export function useLocale() {
  const [lang, setLang] = useState(currentLang)
  useEffect(() => onLocaleChange(setLang), [])
  return lang
}

// Get a nested value by dot path: t('bubbles.typing') → array
export function t(path, fallback) {
  const keys = path.split('.')
  let val = currentLocale
  for (const k of keys) {
    if (val == null) break
    val = val[k]
  }
  if (val != null) return val
  // Fallback to English
  val = en
  for (const k of keys) {
    if (val == null) break
    val = val[k]
  }
  return val ?? fallback ?? path
}

// Convenience: get behavior label for the status bar
export function behaviorLabel(behaviorId) {
  return t(`behaviorLabels.${behaviorId}`, behaviorId)
}

// ─── Custom name resolver (set by store to avoid circular dep) ───
let _nameResolver = null
export function setNameResolver(fn) { _nameResolver = fn }

// Convenience: get character name (custom profile overrides i18n)
export function charName(charId) {
  if (typeof charId !== 'string' || !charId) return String(charId ?? '?')  // AVO-182: guard null/non-string (charId.includes below would throw)
  if (_nameResolver) {
    const custom = _nameResolver(charId)
    if (custom) return custom
  }
  // Strip session prefix: "feat-x~dev" → look up "dev", return "開發者"
  const baseRole = charId.includes('~') ? charId.split('~').pop() : charId
  return t(`characters.${baseRole}.name`, baseRole)
}

// Name for lists and labels: a worktree agent ("<branch>~<role>") reads "Name (branch)", so two
// sessions of one role can be told apart. A custom name already identifies its agent: no suffix.
const BRANCH_NAME_CAP = 16
const BRANCH_TAIL = 6
// Cut in the middle: long branches often differ only at the end. Counts code points.
export function shortBranch(branch) {
  const chars = Array.from(branch)
  if (chars.length <= BRANCH_NAME_CAP) return branch
  return `${chars.slice(0, BRANCH_NAME_CAP - 1 - BRANCH_TAIL).join('')}…${chars.slice(-BRANCH_TAIL).join('')}`
}
export function agentDisplayName(charId) {
  const name = charName(charId)
  if (typeof charId !== 'string' || _nameResolver?.(charId)) return name
  const sep = charId.lastIndexOf('~')
  if (sep <= 0) return name
  return `${name} (${shortBranch(charId.slice(0, sep))})`
}

// Convenience: get event display name
export function eventName(eventId) {
  return t(`events.${eventId}.name`, eventId)
}

// Convenience: get a random bubble from a pool
// S1: uses rng() so tests can seed this path (AC-C1).
export function randomBubble(poolKey) {
  const pool = t(`bubbles.${poolKey}`)
  if (Array.isArray(pool) && pool.length > 0) {
    return pool[Math.floor(rng() * pool.length)]
  }
  return null
}

// Convenience: get event-specific bubble
// S1: uses rng() so tests can seed this path.
export function eventBubble(key) {
  const val = t(`eventBubbles.${key}`)
  if (Array.isArray(val)) {
    return val[Math.floor(rng() * val.length)]
  }
  return typeof val === 'string' ? val : null
}

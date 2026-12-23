// Lightweight i18n — no dependencies, ~30 lines
// S1: randomBubble + eventBubble route through rng() for seedable tests (AC-C1 / AC-S1a).
// Usage: import { t, locale, setLocale } from './i18n'
//   t('behaviorLabels.typing')  → "Typing" or "打字中"
//   t('bubbles.typing')         → ["hmm...", ...] (array)
//   locale()                    → "en" | "zh-TW"

import { useState, useEffect, useSyncExternalStore } from 'react'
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

// The hooks read the language from the server, so a choice it did not store is told apart (R6).
const SAVE_TIMEOUT_MS = 10_000
const NO_LANG_API = [404, 405, 501] // a static host: there is nothing to save to
let queuedLang = null
let sending = false
let saveFailed = false
let saveListeners = []

export function langSaveFailed() { return saveFailed }
export function onLangSaveChange(fn) {
  saveListeners.push(fn)
  return () => { saveListeners = saveListeners.filter(f => f !== fn) }
}
function setSaveFailed(failed) {
  if (failed === saveFailed) return
  saveFailed = failed
  saveListeners.forEach(fn => fn(failed))
}

function postLang(lang, signal) {
  // keepalive: a reload or close right after the switch must not cancel the save.
  return fetch('/api/lang', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: lang, keepalive: true, signal })
}

// One request at a time, and only the newest choice next: the server ends on the last switch,
// and an answer to an older choice never touches the notice.
async function sendQueuedLang() {
  sending = true
  while (queuedLang) {
    const lang = queuedLang
    queuedLang = null
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), SAVE_TIMEOUT_MS) // a hung request must not block the queue
    let failed
    try {
      const res = await postLang(lang, abort.signal)
      if (NO_LANG_API.includes(res.status)) continue
      failed = !res.ok
      if (failed) console.warn('[Office] Language not saved for hooks: HTTP', res.status)
    } catch (err) {
      failed = true
      console.warn('[Office] Failed to persist language preference:', err)
    } finally {
      clearTimeout(timer)
    }
    if (!queuedLang) setSaveFailed(failed)
  }
  sending = false
}

// ~/.claude/office-lang, via the server. A file:// page has no server.
function persistLang(lang) {
  if (window.location?.protocol === 'file:') return
  queuedLang = lang
  if (!sending) sendQueuedLang()
}

// A page closed while a choice still waits its turn sends it on the way out.
if (typeof window !== 'undefined') {
  window.addEventListener?.('pagehide', () => {
    if (!queuedLang) return
    postLang(queuedLang).catch((err) => console.warn('[Office] Failed to persist language preference:', err))
  })
}

export function locale() { return currentLang }
export function availableLocales() { return Object.keys(LOCALES) }

export function setLocale(lang) {
  if (!LOCALES[lang]) return
  currentLang = lang
  currentLocale = LOCALES[lang]
  if (typeof window !== 'undefined') {
    safeSet('office-lang', lang)
    document.documentElement.lang = lang
    persistLang(lang)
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

// React hook: true while the last language choice is not stored for the hooks
export function useLangSaveFailed() {
  return useSyncExternalStore(onLangSaveChange, langSaveFailed, langSaveFailed)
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

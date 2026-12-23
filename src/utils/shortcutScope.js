// A11Y-2: decides whether a keydown is one of the office-wide shortcuts, by where focus is.

// Focus on or inside any of these: the control or overlay owns the keyboard.
const OWNS_KEYS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), '
  + '[role="dialog"], [role="alertdialog"], [role="menu"], [role="radiogroup"], [role="radio"], '
  + '[role="switch"], [role="slider"]'
// Space activates these natively; L still works on them (focus returns here when an overlay closes).
const OWNS_SPACE = 'button, a[href], [role="button"]'
// These keep the keyboard even when focus has dropped to <body> (a click on their padding, a button
// that removed itself). Non-modal cards like the first-run Help do not.
const HOLDS_KEYBOARD = '[aria-modal="true"], [role="menu"]'

/** Returns 'pause', 'language' or null. */
export function officeShortcut(e, doc) {
  // A control that already handled the key (e.g. squeeze/pet) owns it.
  if (e.defaultPrevented) return null
  // IME composition: the key belongs to the text being composed.
  if (e.isComposing || e.keyCode === 229) return null
  // Ctrl/Cmd/Alt chords belong to the browser or shell (Ctrl+L focuses the address bar).
  if (e.ctrlKey || e.metaKey || e.altKey) return null
  const action = e.key === ' ' ? 'pause' : (e.key === 'l' || e.key === 'L') ? 'language' : null
  if (!action) return null
  const target = e.target
  const tag = target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return null
  if (target?.closest?.(OWNS_KEYS)) return null
  if (action === 'pause' && (tag === 'BUTTON' || target?.closest?.(OWNS_SPACE))) return null
  if (doc && (target === doc.body || target === doc.documentElement) && doc.querySelector(HOLDS_KEYBOARD)) return null
  return action
}

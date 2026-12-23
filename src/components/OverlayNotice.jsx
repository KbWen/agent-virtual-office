import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { t, useLocale } from '../i18n'
import { focusElement, restoreInspectorFocus } from './inspectorFocus'

const buttonStyle = {
  padding: '6px 16px', borderRadius: '4px', border: '1px solid #555',
  background: '#333', color: '#ccc', cursor: 'pointer', fontSize: '12px',
}

// ErrorBoundary's look, sized as a small notice so the office, status and attention bar stay usable.
// `userOpened`: the user asked for this overlay, so the notice takes its focus and Escape closes it.
export function OverlayNotice({ titleKey, title, onRetry, onClose, opener, userOpened = false }) {
  useLocale()
  const [dismissed, setDismissed] = useState(false)
  const retryRef = useRef(null)
  const close = () => (onClose ? onClose() : setDismissed(true))
  const closeRef = useRef(close)
  closeRef.current = close

  useEffect(() => {
    const active = document.activeElement
    const stranded = !active || active === document.body
    const trigger = stranded ? null : active
    if (userOpened || stranded) focusElement(retryRef.current)
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current() }
    if (userOpened) window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      // Looked up on the way out: after a successful Retry the overlay's control is new.
      restoreInspectorFocus(document, opener?.() || trigger)
    }
  }, [])

  if (dismissed) return null
  return (
    <div role="alert" data-overlay-error="true"
      onKeyDown={(e) => { if (!userOpened && e.key === 'Escape') close() }}
      style={{
        position: 'fixed', top: '12px', left: '50%', transform: 'translateX(-50%)', zIndex: 90,
        width: 'min(360px, calc(100vw - 24px))', padding: '12px', borderRadius: '8px',
        background: '#1a1814', fontFamily: 'monospace', textAlign: 'center',
      }}>
      <div style={{ fontSize: '14px', color: '#E24B4A', marginBottom: '10px' }}>{t(titleKey, title)}</div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: '8px' }}>
        <button type="button" ref={retryRef} onClick={onRetry} style={buttonStyle}>{t('errors.retry', 'Retry')}</button>
        <button type="button" onClick={close} style={buttonStyle}>{t('cozy.close', 'Close')}</button>
      </div>
    </div>
  )
}

// ErrorBoundary `fallback`. Portalled to the body: the inspector sits inside the SVG, where HTML
// would not paint.
export function overlayFallback(props) {
  return ({ retry }) => createPortal(<OverlayNotice {...props} onRetry={retry} />, document.body)
}

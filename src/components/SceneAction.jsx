import React from 'react'
import { t, useLocale } from '../i18n'

// A clickable office object that the keyboard can use too. Same handler for both, so the
// click's no-op rules (paused, running event, honesty gate) apply unchanged.
export default function SceneAction({ name, labelKey, fallback, onActivate, children }) {
  useLocale()
  return (
    <g role="button" tabIndex={0} aria-label={t(labelKey, fallback)} data-scene-action={name}
      style={{ cursor: 'pointer' }}
      // A mouse press must not take focus: Space would then repeat the object instead of pausing.
      onMouseDown={event => event.preventDefault()}
      onClick={onActivate}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        if (event.ctrlKey || event.metaKey || event.altKey) return
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) onActivate(event)
      }}>
      <g aria-hidden="true">{children}</g>
    </g>
  )
}

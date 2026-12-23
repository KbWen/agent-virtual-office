import React, { useMemo, useEffect } from 'react'
import PixelOffice from './components/PixelOffice'
import ControlPanel from './components/ControlPanel'
import ActivityFeed from './components/ActivityFeed'
import ErrorBoundary from './components/ErrorBoundary'
import { overlayFallback } from './components/OverlayNotice'
import { detectPlatform, getPlatformConfig } from './systems/platformDetect'
import { useOfficeStore } from './systems/store'
import { startTabTitle } from './systems/tabTitle'
import { setLocale, locale, availableLocales } from './i18n'

function getDisplayMode() {
  if (typeof window === 'undefined') return 'full'
  const params = new URLSearchParams(window.location.search)
  return params.get('mode') || 'full'
}

export default function App() {
  const platform = useMemo(() => detectPlatform(), [])
  const config = useMemo(() => getPlatformConfig(platform), [platform])
  const mode = useMemo(() => getDisplayMode(), [])

  // Global keyboard shortcuts: Space = pause, L = switch language
  useEffect(() => {
    const handler = (e) => {
      // An interactive control owns keys it has already handled (e.g. squeeze/pet).
      if (e.defaultPrevented) return
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      // Ctrl/Cmd/Alt chords belong to the browser or shell (Ctrl+L focuses the address bar).
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === ' ') {
        // Leave native activation to focused controls; Space pauses the background.
        if (e.target.tagName === 'BUTTON' || e.target.tagName === 'SELECT' ||
            e.target.closest?.('button, [role="button"], [role="switch"], a[href], [contenteditable="true"]')) return
        e.preventDefault()
        if (!e.repeat) useOfficeStore.getState().togglePause()
      } else if (e.key === 'l' || e.key === 'L') {
        if (e.repeat) return
        const locales = availableLocales()
        const idx = locales.indexOf(locale())
        setLocale(locales[(idx + 1) % locales.length])
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // Tab title: how many agents are waiting on the user.
  useEffect(() => startTabTitle(useOfficeStore), [])

  // Respect prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    const handler = (e) => useOfficeStore.setState({ reducedMotion: e.matches })
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  if (mode === 'panel') {
    return (
      <ErrorBoundary>
        <div className="w-full h-full bg-[#F5F2EB] dark:bg-[#1a1814] flex flex-col overflow-hidden">
          <PixelOffice animationQuality={config.animationQuality} mode="panel" />
          <ControlPanel platform={platform} mode="panel" />
        </div>
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary>
      <div className="w-screen h-screen bg-[#F5F2EB] dark:bg-[#1a1814] flex flex-col items-center justify-center overflow-hidden">
        <PixelOffice animationQuality={config.animationQuality} />
        {config.showControlPanel && <ControlPanel platform={platform} />}
        <ErrorBoundary fallback={overlayFallback({
          titleKey: 'errors.feedFailed', title: 'The activity feed could not be shown',
          opener: () => document.querySelector('[data-activity-toggle]'),
        })}>
          <ActivityFeed mode={mode} />
        </ErrorBoundary>
      </div>
    </ErrorBoundary>
  )
}


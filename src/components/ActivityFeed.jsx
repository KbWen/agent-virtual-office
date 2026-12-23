import React, { useState, useMemo, useEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useOfficeStore } from '../systems/store'
import { agentDisplayName, eventName, useLocale, t } from '../i18n'
import { formatTimeAgo } from '../utils/formatTime'
import { useNowTick, NOW_TICK_MS } from '../utils/useNowTick'
import { isOutsideSettings, handleSettingsKey } from './settingsPopover'
import { activityFeedMessage } from '../utils/activityFeedLabel'

const typeIcons = {
  event: '🎪',
  status: '⚡',
  behavior: '📝',
}

// AVO-216: the list scrolls inside the space left above the bottom control bar. Offsets above/below it:
// top-3 0.75rem + toggle 2.5rem + gap (mt-2) 0.5rem + feed header 2.3rem (py-2.5 1.25rem + text-xs line
// 1rem + 1px border) + control bar 4.25rem + 0.25rem breathing room = 10.55rem, rounded up to 11rem.
// The bar is 39px on its own and 68px (4.25rem, measured) with its "Waiting on you" strip, shown while
// an agent is blocked; the offset is sized for the taller one. Cap stays today's 16rem; floor 4rem is
// about 1.5 rows. Inline style (not a Tailwind arbitrary value), same approach as
// SETTINGS_POPOVER_STYLE; the max-h-64 class stays as the fallback for a browser that rejects the dvh
// expression.
const FEED_LIST_STYLE = { maxHeight: 'max(4rem, min(16rem, calc(100dvh - 11rem)))' }

export default function ActivityFeed({ mode = 'full' }) {
  useLocale()
  const [collapsed, setCollapsed] = useState(true)
  // AVO-141: source the REAL-events eventFeed (FEED_ORIGINS = hook/event/inferred), NOT the all-origins
  // activityLog. The old source surfaced organic officeLife theater (the 8-50/min behavior ticks) PLUS an
  // unshift'd decorative activeEvent banner (lunch/tea/meeting set-pieces) as if they were real activity —
  // fabricated liveliness (ADR-008). The roster already fixed this internally via eventFeed; this floating
  // feed was never migrated. eventFeed is the same write-time, FEED_ORIGINS-filtered buffer the roster reads.
  // Subscribe to eventFeed + rosterMode so the widget re-renders when either changes, but READ the
  // values via getState() below so render reflects CURRENT store state. A bare reactive selector returns
  // the INITIAL snapshot under react-dom/server (this project's render-test tool), so getState() is the
  // SSR-correct read — the same dual-read idiom NarrowRoster uses (a sig subscription + getState()).
  const eventFeedSig = useOfficeStore(useShallow((s) => s.eventFeed))
  const rosterMode = useOfficeStore((s) => s.rosterMode)

  const entries = useMemo(() => useOfficeStore.getState().eventFeed.slice(0, 20), [eventFeedSig])
  // `rosterMode` (reactive) re-renders on toggle; getState() is the authoritative current value (SSR-safe).
  const hidden = mode === 'panel' || rosterMode || useOfficeStore.getState().rosterMode
  // REV-08: re-render every 10s while the widget shows, so the "ago" labels keep counting and the
  // <30s unread badge clears when an event ages out, even if no new event arrives. Called before the
  // early returns below (rules of hooks) and switched off whenever the widget is hidden.
  const now = useNowTick(NOW_TICK_MS, !hidden)

  // Dismissed like the Settings popover: Escape (focus returns to the button) and a click outside.
  const rootRef = useRef(null)
  const toggleRef = useRef(null)
  useEffect(() => {
    if (collapsed || hidden) return
    const close = () => setCollapsed(true)
    const onKey = (e) => {
      // Focus in another panel: that Escape is not ours.
      const focused = document.activeElement
      if (focused && focused !== document.body && !rootRef.current?.contains(focused)) return
      handleSettingsKey(e, close, toggleRef.current)
    }
    const onDown = (e) => { if (isOutsideSettings(e.target, rootRef.current, toggleRef.current)) close() }
    // Capture: with focus in the feed, its Escape comes before an open Help popover's.
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDown) }
  }, [collapsed, hidden])

  if (mode === 'panel') return null  // too compact for panel mode
  // AVO-141 dedup: in roster mode the inline presence-rail feed already shows these real events, so the
  // floating widget is redundant — self-hide (mirrors the mode==='panel' guard). Office mode keeps it.
  if (hidden) return null

  const hasEntries = entries.length > 0
  const unreadCount = entries.filter(e => now - e.timestamp < 30000).length

  return (
    <div ref={rootRef} className={`fixed top-3 right-3 z-50 select-none transition-all duration-200 motion-reduce:transition-none ${collapsed ? 'w-10' : 'w-72 max-w-[calc(100vw-1.5rem)]'}`}>
      {/* Toggle button */}
      <button
        data-activity-toggle
        ref={toggleRef}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed(!collapsed)}
        className="w-10 h-10 rounded-full bg-white/90 dark:bg-gray-800/90 backdrop-blur border border-gray-200 dark:border-gray-700 shadow-lg flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors relative"
        title={collapsed ? t('activityFeed.expand', 'Activity Feed') : t('activityFeed.collapse', 'Collapse')}
        aria-label={collapsed ? t('activityFeed.expand', 'Activity Feed') : t('activityFeed.collapse', 'Collapse')}
      >
        <span className="text-sm">📋</span>
        {collapsed && unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-500 text-white text-[9px] flex items-center justify-center font-bold">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Feed panel */}
      {!collapsed && (
        <div className="mt-2 bg-white/95 dark:bg-gray-900/95 backdrop-blur rounded-lg border border-gray-200 dark:border-gray-700 shadow-xl overflow-hidden">
          <div className="px-3 py-2.5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
              {t('activityFeed.title', 'Activity')}
            </span>
            {hasEntries && (
              <span className="text-[10px] text-gray-400 dark:text-gray-500">
                {entries.length} {t('activityFeed.items', 'items')}
              </span>
            )}
          </div>
          <div className="max-h-64 overflow-y-auto" style={FEED_LIST_STYLE}>
            {!hasEntries ? (
              <div className="px-3 py-5 text-center text-xs text-gray-400 dark:text-gray-500">
                {t('activityFeed.empty', 'No activity yet')}
              </div>
            ) : (
              entries.map((entry) => (
                <ActivityEntry key={entry.id} entry={entry} now={now} />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function ActivityEntry({ entry, now }) {
  // Use hook selectors instead of getState() to stay reactive
  const agentColor = useOfficeStore((s) => entry.agentId ? s.agents[entry.agentId]?.color : null)
  const isRecent = now - entry.timestamp < 30000
  const icon = typeIcons[entry.type] || '📝'
  const name = entry.agentId ? agentDisplayName(entry.agentId) : null
  const ago = formatTimeAgo(entry.timestamp, { now })
  const message = activityFeedMessage(entry, { t, eventName })

  return (
    <div className={`px-3 py-2 border-b border-gray-50 dark:border-gray-800 last:border-0 flex items-start gap-2.5 ${isRecent ? 'bg-blue-50/50 dark:bg-blue-900/10' : ''}`}>
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-gray-100 text-[10px] dark:bg-gray-800">{icon}</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1">
          {name && (
            <>
              <span className="inline-block w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: agentColor }} />
              <span className="text-[10px] font-bold text-gray-600 dark:text-gray-300 shrink-0">{name}</span>
            </>
          )}
          <span className="text-[10px] text-gray-400 dark:text-gray-500 ml-auto shrink-0">{ago}</span>
        </div>
        <div className="text-[11px] leading-snug text-gray-500 dark:text-gray-400 truncate" title={message.title || undefined}>
          {message.text}
        </div>
      </div>
    </div>
  )
}

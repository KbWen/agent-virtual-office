import React, { useEffect, useState } from 'react'
import { useOfficeStore } from '../systems/store'
import { blockedReasonGlyph, labelToneForStatus, waitingCardLine } from './controlPanelLabels.js'
import { nextWaitingId, openWaiting, shownWaiting } from './waitingRowModel.js'
import { t } from '../i18n'

// AVO-256: a narrow bar cuts a list of names, so it shows one waiting agent at a time.
export function WaitingRow({ items, externalStatus }) {
  const [pickedId, setPickedId] = useState(null)
  const [announced, setAnnounced] = useState('')
  // A picked agent that stopped waiting is forgotten, so it does not jump back later.
  useEffect(() => {
    if (pickedId && !items.some((item) => item.id === pickedId)) setPickedId(null)
  }, [items, pickedId])

  const shown = shownWaiting(items, pickedId)
  if (!shown) return null
  const lineFor = ({ id, status }) => waitingCardLine(status, externalStatus[id], t)
  const positionFor = (index) => t('chat.waitingPosition', '{0} of {1}').replace('{0}', String(index + 1)).replace('{1}', String(items.length))
  const { item, index } = shown
  const glyph = blockedReasonGlyph(externalStatus[item.id])
  const only = items.length < 2

  const showNext = () => {
    if (only) return
    const id = nextWaitingId(items, item.id)
    const at = items.findIndex((other) => other.id === id)
    setPickedId(id)
    setAnnounced(`${items[at].name}: ${lineFor(items[at])}, ${positionFor(at)}`)
  }

  return (
    <div className="md:hidden mb-1 flex items-stretch rounded border border-red-200/70 bg-red-50/90 text-[12px] leading-4 dark:border-red-800/70 dark:bg-red-900/25" data-waiting-row="1">
      <button type="button" data-agent-id={item.id} onClick={() => openWaiting(useOfficeStore, item.id)}
        className="min-w-0 flex-1 cursor-pointer px-2 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500">
        <span className="flex items-baseline gap-1.5 text-red-800 dark:text-red-200">
          <span aria-hidden="true">⚠</span>
          <span className="min-w-0 truncate font-semibold">{item.name}</span>
          <span className="ml-auto shrink-0">{positionFor(index)}</span>
        </span>
        <span className={`block truncate font-medium ${labelToneForStatus(item.status)}`}>
          {glyph && <span aria-hidden="true">{glyph} </span>}{lineFor(item)}
        </span>
      </button>
      {/* Stays when one is left, so keyboard focus on it is not thrown away. */}
      <button type="button" onClick={showNext} aria-disabled={only}
        aria-label={t('chat.waitingNext', 'Next waiting agent')} title={t('chat.waitingNext', 'Next waiting agent')}
        className={`w-11 shrink-0 border-l border-red-200/70 text-lg text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500 dark:border-red-800/70 dark:text-red-300 ${only ? 'cursor-default opacity-30' : 'cursor-pointer'}`}>
        ›
      </button>
      <ul className="sr-only" aria-live="polite" aria-label={t('chat.teamBlocked', 'Needs your attention')}>
        {items.map((entry) => <li key={entry.id}>{`${entry.name}: ${lineFor(entry)}`}</li>)}
      </ul>
      <span className="sr-only" role="status">{announced}</span>
    </div>
  )
}

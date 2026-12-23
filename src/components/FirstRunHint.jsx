import React, { useLayoutEffect, useRef, useState } from 'react'
import { copyCommand, firstRunContent } from './firstRunModel.js'
import { t } from '../i18n'

// AVO-257: page text in the flow above the office, so it keeps its size in a small window, covers
// nothing, and cannot meet the event banner drawn inside the scene.
export function FirstRunHint({ health, offline = false }) {
  const { title, detail, command } = firstRunContent(offline ? null : health)
  const rootRef = useRef(null)
  const codeRef = useRef(null)
  const [copyState, setCopyState] = useState(null)

  useLayoutEffect(() => {
    const el = rootRef.current
    const root = el.ownerDocument.documentElement
    // Help and Settings read this height and stop below the message.
    const publish = () => root.style.setProperty('--avo-message-h', `${el.offsetHeight}px`)
    publish()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish)
    observer?.observe(el)
    return () => {
      observer?.disconnect()
      root.style.removeProperty('--avo-message-h')
      // The first signal removes this block: hand keyboard focus to the office below, not to <body>.
      if (el.contains(el.ownerDocument.activeElement)) el.nextElementSibling?.focus({ preventScroll: true })
    }
  }, [])

  const select = () => {
    const range = document.createRange()
    range.selectNodeContents(codeRef.current)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }
  const copy = async () => setCopyState(await copyCommand(command, { clipboard: navigator.clipboard, select }))

  return (
    <div ref={rootRef} className="w-full shrink-0 px-2 pt-2 [@media(max-height:480px)]:pt-1 max-sm:pr-14" data-connection-hint="1">
      {/* The narrow right padding keeps the card clear of the floating feed button. */}
      <div className="mx-auto max-w-[520px] rounded-lg bg-[#241d15] px-3 py-2 [@media(max-height:480px)]:py-1 text-[#fff6dc] shadow-sm">
        {/* A short window puts title and detail on one line, to leave the office its height. */}
        <div className="[@media(max-height:480px)]:flex [@media(max-height:480px)]:flex-wrap [@media(max-height:480px)]:gap-x-2">
          <p className="m-0 text-[14px] font-bold leading-5" data-hint-line="title">{title}</p>
          <p className="m-0 text-[14px] leading-5 text-[#ead9a6] break-words" data-hint-line="detail">{detail}</p>
        </div>
        {command && (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code ref={codeRef} className="select-all min-w-0 flex-[1_1_300px] rounded bg-black/35 px-2 py-1 font-mono text-[12px] leading-4 break-words">{command}</code>
            <button type="button" onClick={copy}
              className="shrink-0 cursor-pointer rounded border border-[#f3ead0]/50 px-2.5 py-1 text-[12px] font-medium hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
              {copyState === 'copied' ? t('hint.copied', 'Copied') : t('hint.copy', 'Copy command')}
            </button>
          </div>
        )}
        {command && (
          <p role="status" className={copyState === 'selected' ? 'm-0 mt-1 text-[12px] leading-4 text-amber-300' : 'sr-only'}>
            {copyState === 'selected' ? t('hint.copyFailed', 'Could not copy. The command is selected: copy it by hand.') : copyState === 'copied' ? t('hint.copied', 'Copied') : ''}
          </p>
        )}
      </div>
    </div>
  )
}

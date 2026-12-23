/**
 * AC-24 / AC-25 (proposed): one waiting agent at a time on narrow bars; blocked rows say so in words.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { WaitingRow } from '../src/components/WaitingRow.jsx'
import { shownWaiting, nextWaitingId, openWaiting } from '../src/components/waitingRowModel.js'
import { attentionStripState, waitingCardLine } from '../src/components/controlPanelLabels.js'
import { useOfficeStore } from '../src/systems/store.js'
import { setLocale, t } from '../src/i18n'

const agents = [{ id: 'dev' }, { id: 'qa' }]
const externalStatus = {
  dev: { status: 'awaiting-approval', task: 'Bash' },
  qa: { status: 'blocked', reasonCode: 'build-failed' },
}
const items = attentionStripState({ agents, externalStatus }).items

beforeEach(() => setLocale('en'))

describe('which agent is shown', () => {
  it('starts with the blocked one', () => {
    expect(shownWaiting(items, null)).toMatchObject({ index: 0, item: { id: 'qa' } })
  })
  it('steps to the next and wraps', () => {
    expect(nextWaitingId(items, 'qa')).toBe('dev')
    expect(nextWaitingId(items, 'dev')).toBe('qa')
  })
  it('stays on the picked agent when the order changes, and returns to the first when it leaves', () => {
    expect(shownWaiting(items, 'dev').index).toBe(1)
    expect(shownWaiting([{ id: 'new' }, ...items], 'dev').item.id).toBe('dev')
    expect(shownWaiting(items.slice(0, 1), 'dev').item.id).toBe('qa')
    expect(shownWaiting([], 'dev')).toBeNull()
  })
  it('opens the inspector and never closes it', () => {
    useOfficeStore.setState({ selectedAgent: null })
    openWaiting(useOfficeStore, 'qa')
    openWaiting(useOfficeStore, 'qa')
    expect(useOfficeStore.getState().selectedAgent).toBe('qa')
  })
})

describe('row', () => {
  const html = () => renderToStaticMarkup(<WaitingRow items={items} externalStatus={externalStatus} />)

  it('says status in words with the position, and lists every name for screen readers', () => {
    const out = html()
    expect(out).toContain('Blocked · Build')
    expect(out).toContain('1 of 2')
    expect(out).toContain('aria-label="Next waiting agent"')
    const list = out.match(/<ul class="sr-only"[\s\S]*?<\/ul>/)[0]
    expect(list).toContain('qa: Blocked · Build')
    expect(list).toContain('dev: Waiting for approval')
    expect(out).toContain('md:hidden')
  })

  it('reads in Traditional Chinese', () => {
    setLocale('zh-TW')
    expect(html()).toContain('卡住了 · 建置')
    expect(html()).toContain('第 1／2 位')
  })

  it('does not repeat the word for an unknown cause', () => {
    expect(waitingCardLine('blocked', { status: 'blocked' }, t)).toBe('Blocked')
  })
})

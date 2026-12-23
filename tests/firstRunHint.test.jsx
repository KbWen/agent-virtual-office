/**
 * AC-22 / AC-23 (proposed): the first-run message is page text with a copy action, and the Help that
 * opened by itself folds on the first verified activity.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FirstRunHint } from '../src/components/FirstRunHint.jsx'
import { SETUP_COMMAND, copyCommand, shouldFoldHelp } from '../src/components/firstRunModel.js'
import { setLocale } from '../src/i18n'

beforeEach(() => setLocale('en'))

describe('copy', () => {
  it('writes the command to the clipboard', async () => {
    const writeText = vi.fn(async () => {})
    const select = vi.fn()
    expect(await copyCommand(SETUP_COMMAND, { clipboard: { writeText }, select })).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('npx github:KbWen/agent-virtual-office setup')
    expect(select).not.toHaveBeenCalled()
  })

  it.each([
    ['there is no clipboard (plain http on the LAN)', undefined],
    ['the clipboard refuses', { writeText: async () => { throw new Error('denied') } }],
  ])('selects the text when %s', async (_, clipboard) => {
    const select = vi.fn()
    expect(await copyCommand(SETUP_COMMAND, { clipboard, select })).toBe('selected')
    expect(select).toHaveBeenCalledOnce()
  })
})

describe('folding the Help that opened by itself', () => {
  const base = { hasStatus: true, open: true, auto: true, focusInside: false }
  it('folds on the first verified activity', () => expect(shouldFoldHelp(base)).toBe(true))
  it.each([
    ['before any verified activity', { hasStatus: false }],
    ['a Help the user opened', { auto: false }],
    ['a Help that holds keyboard focus', { focusInside: true }],
    ['a closed Help', { open: false }],
  ])('leaves %s', (_, over) => expect(shouldFoldHelp({ ...base, ...over })).toBe(false))
})

describe('message', () => {
  const html = (props) => renderToStaticMarkup(<FirstRunHint {...props} />)

  it('is page text with a selectable command and a button', () => {
    const out = html({ health: null })
    expect(out).not.toContain('<svg')
    expect(out).toContain('data-connection-hint="1"')
    expect(out).toMatch(/<code[^>]*class="[^"]*select-all[^"]*"[^>]*>npx github:KbWen\/agent-virtual-office setup<\/code>/)
    expect(out).toMatch(/<button type="button"[^>]*>Copy command<\/button>/)
    expect(out).toContain('text-[14px]')
    expect(out).toContain('text-[12px]')
    expect(out).toContain('role="status"')
  })

  it('shows the other-folder reason whole, and no command', () => {
    const watching = 'a'.repeat(60)
    const out = html({ health: { watching, skipped: { otherProject: 1 } } })
    expect(out).toContain('Agent signals are coming from another folder')
    expect(out).toContain(`This office watches: ${watching}`)
    expect(out).not.toContain('<code')
  })
})

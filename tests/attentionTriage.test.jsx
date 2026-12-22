import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import en from '../src/locales/en.json'
import zhTW from '../src/locales/zh-TW.json'
import { agentLineLabel, controlPanelPresenceRows, labelToneForStatus } from '../src/components/controlPanelLabels.js'

// AVO-238 (who-is-waiting wave, AC-5): the bottom bar lists who needs you first, in a colour and
// words that differ from a working row.
let fakeState = null
vi.mock('../src/systems/store', async (importOriginal) => {
  const real = await importOriginal()
  const useOfficeStore = (selector) => selector(fakeState)
  useOfficeStore.getState = () => fakeState
  return { ...real, useOfficeStore }
})
const { default: ControlPanel } = await import('../src/components/ControlPanel.jsx')
const { setLocale } = await import('../src/i18n.js')

const agent = (id, status = 'idle') => ({ id, status, behavior: 'typing', color: '#1D9E75' })
const agents = [agent('pm', 'working'), agent('arch', 'awaiting-approval'), agent('dev', 'working'), agent('ops', 'blocked'), agent('qa', 'blocked'), agent('res', 'awaiting-approval')]
const externalStatus = {
  pm: { status: 'working', task: '/plan' },
  arch: { status: 'awaiting-approval', task: 'Bash' },
  dev: { status: 'working', task: 'Edit' },
  ops: { status: 'blocked', reasonCode: 'build-failed' },
  qa: { status: 'blocked' },
  res: { status: 'awaiting-approval', task: 'Write' },
}

describe('bar row order', () => {
  it('puts blocked first, then awaiting-approval, keeping today\'s order inside each group', () => {
    const { rows } = controlPanelPresenceRows({ agents, externalStatus })
    expect(rows.map((r) => r.agent.id)).toEqual(['ops', 'qa', 'arch', 'res', 'pm', 'dev'])
  })
})

describe('bar label colour and words', () => {
  it('gives blocked red, awaiting-approval blue and everything else emerald', () => {
    expect(labelToneForStatus('blocked')).toBe('text-red-600 dark:text-red-400')
    expect(labelToneForStatus('awaiting-approval')).toBe('text-blue-600 dark:text-blue-400')
    for (const status of ['working', 'done', 'planning', 'idle']) {
      expect(labelToneForStatus(status)).toBe('text-emerald-600 dark:text-emerald-400')
    }
  })

  it('shows the status words, not the tool chip, for awaiting-approval', () => {
    const t = (path, fallback) => path.split('.').reduce((v, k) => v?.[k], en) ?? fallback
    expect(agentLineLabel({ status: 'awaiting-approval', task: 'Bash' }, t)).toBe('Waiting for approval')
    expect(zhTW.statusLabels['awaiting-approval']).toBe('等你核准')
  })

  it('renders each row in its tone, with the tool name still in the awaiting row tooltip', () => {
    fakeState = {
      agents: Object.fromEntries(agents.map((a) => [a.id, a])), externalStatus,
      officeCalm: {}, experienceFlags: {}, integrationHealth: {}, dailyDoneLedger: { counts: {} },
      dailyBlockedLedger: { counts: {} }, statusSource: 'external', hour: 9, minute: 5, reducedMotion: true,
    }
    const html = renderToStaticMarkup(<ControlPanel />)
    expect(html).toContain('<span class="text-red-600 dark:text-red-400 font-medium">Blocked</span>')
    expect(html).toContain('<span class="text-blue-600 dark:text-blue-400 font-medium">Waiting for approval</span>')
    expect(html).toContain('<span class="text-emerald-600 dark:text-emerald-400 font-medium">/plan</span>')
    expect(html).toMatch(/title="Architect: Bash"/)
    // The state is still never colour alone: sr-only status text stays.
    expect(html).toContain('<span class="sr-only">Waiting for approval</span>')
    expect(html).toContain('<span class="sr-only">Blocked</span>')
  })

  it('reads the status words in the screen language', () => {
    setLocale('zh-TW')
    const html = renderToStaticMarkup(<ControlPanel />)
    setLocale('en')
    expect(html).toContain('<span class="sr-only">等你核准</span>')
    expect(html).toContain('<span class="sr-only">卡住了</span>')
    expect(html).not.toMatch(/<span class="sr-only">(blocked|awaiting-approval)<\/span>/)
  })
})

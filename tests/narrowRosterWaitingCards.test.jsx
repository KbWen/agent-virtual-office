import { describe, it, expect, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useOfficeStore } from '../src/systems/store.js'
import { charName, setLocale } from '../src/i18n.js'
import NarrowRoster from '../src/components/NarrowRoster.jsx'
import { comparePresence } from '../src/systems/rosterModel.js'
import en from '../src/locales/en.json'
import zhTW from '../src/locales/zh-TW.json'

// Found by an end-to-end run on 2026-12-22 (installed hook -> server -> browser, list view on):
// a waiting agent's card showed the agent's speech line where its status belongs, leaving the
// colour dot as the only sign of "blocked" or "waiting for approval", and an approval request was
// listed above a block although the line over the cards names the block first.

function setAgents(map) {
  useOfficeStore.setState((s) => {
    const agents = {}
    for (const [id, a] of Object.entries(s.agents)) agents[id] = { ...a, status: 'idle', bubble: null }
    const externalStatus = {}
    for (const [id, v] of Object.entries(map)) {
      agents[id] = { ...agents[id], status: v.status, bubble: v.bubble ?? null }
      externalStatus[id] = { status: v.status, task: v.task ?? null, reasonCode: v.reasonCode ?? null, expiresAt: Date.now() + 300000 }
    }
    return { agents, externalStatus, rosterMode: true }
  })
}
const cards = () => {
  const html = renderToStaticMarkup(React.createElement(NarrowRoster))
  return html.split('data-roster-status="').slice(1).map((chunk) => ({
    status: chunk.slice(0, chunk.indexOf('"')),
    name: (chunk.match(/font-semibold[^>]*>([^<]+)</) || [])[1],
    text: chunk.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '),
  }))
}

describe('list view cards for agents that wait on the user', () => {
  beforeEach(() => { setLocale('en') })

  it('says "Waiting for approval" in words while the agent is speaking', () => {
    setAgents({ dev: { status: 'awaiting-approval', bubble: 'paused — your call' } })
    const card = cards().find((c) => c.name === charName('dev'))
    expect(card.status).toBe('awaiting-approval')
    expect(card.text).toContain(en.statusLabels['awaiting-approval'])
  })

  it('says "Blocked" and the reason in words while the agent is speaking', () => {
    setAgents({ ops: { status: 'blocked', reasonCode: 'test-run-failed', bubble: 'rollback! now.' } })
    const card = cards().find((c) => c.name === charName('ops'))
    expect(card.status).toBe('blocked')
    expect(card.text).toContain(`${en.statusLabels.blocked} · ${en.blockedReason['test-run-failed'].label}`)
    expect(card.text).not.toContain('rollback! now.')
  })

  it('says "Blocked" once when the cause is unknown', () => {
    setAgents({ ops: { status: 'blocked', bubble: 'hmm' } })
    const card = cards().find((c) => c.name === charName('ops'))
    expect(card.text).toContain(en.statusLabels.blocked)
    expect(card.text).not.toContain(`${en.statusLabels.blocked} · ${en.statusLabels.blocked}`)
  })

  it('says the status word once in Traditional Chinese when the cause is unknown', () => {
    setLocale('zh-TW')
    for (const reasonCode of [undefined, 'not-a-known-code']) {
      setAgents({ ops: { status: 'blocked', reasonCode, bubble: '嗯' } })
      const card = cards().find((c) => c.name === charName('ops'))
      expect(card.text).toContain(zhTW.statusLabels.blocked)
      expect(card.text).not.toContain(`${zhTW.statusLabels.blocked} · `)
    }
    setAgents({ ops: { status: 'blocked', reasonCode: 'test-run-failed' } })
    expect(cards().find((c) => c.name === charName('ops')).text)
      .toContain(`${zhTW.statusLabels.blocked} · ${zhTW.blockedReason['test-run-failed'].label}`)
  })

  it('keeps the speech line for agents that are not waiting on the user', () => {
    setAgents({ pm: { status: 'done', bubble: 'we are on track~' } })
    const card = cards().find((c) => c.name === charName('pm'))
    expect(card.text).toContain('we are on track~')
  })

  it('lists a blocked agent above one that waits for approval, whatever their ids', () => {
    setAgents({ arch: { status: 'awaiting-approval' }, qa: { status: 'blocked' }, dev: { status: 'working' } })
    const order = cards().map((c) => c.status)
    expect(order.slice(0, 2)).toEqual(['blocked', 'awaiting-approval'])
  })
})

describe('comparePresence', () => {
  it('puts blocked before awaiting-approval, and both before everyone else', () => {
    const rows = [
      { id: 'a', status: 'working' }, { id: 'b', status: 'awaiting-approval' },
      { id: 'c', status: 'blocked' }, { id: 'd', status: 'idle' }, { id: 'e', status: 'blocked' },
    ]
    expect([...rows].sort(comparePresence).map((r) => r.id)).toEqual(['c', 'e', 'b', 'a', 'd'])
  })

  it('still keeps working and idle agents in one stable id order', () => {
    const rows = [{ id: 'z', status: 'working' }, { id: 'm', status: 'idle' }, { id: 'a', status: 'done' }]
    expect([...rows].sort(comparePresence).map((r) => r.id)).toEqual(['a', 'm', 'z'])
  })
})

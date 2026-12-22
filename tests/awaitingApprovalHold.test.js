/**
 * A waiting agent stays waiting on screen.
 *
 * `decideBehavior` already gives an agent that asks for approval the hourglass behaviour. The
 * organic scheduler then ran a few seconds later and, having no entry for this status, treated
 * the agent as ambient: it walked off to pass a document and came back "typing". Found by an
 * end-to-end run (installed hook -> server -> browser) on 2026-12-22.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { getNextBehavior } from '../src/systems/behaviorEngine.js'
import { needsLocationChange, SOCIAL_BEHAVIORS } from '../src/systems/movementSystem.js'

const WAITING = 'await-approval'
const ROLES = ['pm', 'arch', 'dev', 'qa', 'ops', 'res', 'gate', 'designer', 'feat-x~dev']
const MOODS = ['normal', 'rushing', 'frustrated', 'stuck', 'smooth', 'intense', 'idle']
const HOURS = [0, 9, 12, 14, 20, 23]

describe('the organic scheduler does not take over an agent that waits for approval', () => {
  it('always answers with the waiting behaviour, whatever the role, hour, mood or team pulse', () => {
    for (const role of ROLES) for (const mood of MOODS) for (const hour of HOURS) {
      for (let i = 0; i < 20; i++) {
        const next = getNextBehavior(role, 'awaiting-approval', hour, mood, i % 2, i % 4)
        expect(next.behaviorId, `${role}/${mood}/${hour}`).toBe(WAITING)
      }
    }
  })

  it('never sends the agent anywhere and never makes it speak', () => {
    const next = getNextBehavior('dev', 'awaiting-approval', 12, 'frustrated', 1, 0)
    expect(needsLocationChange(next.behaviorId)).toBe(false)
    expect(SOCIAL_BEHAVIORS.has(next.behaviorId)).toBe(false)
    expect(next.bubble).toBeNull()
    expect(next.expression).toBe('normal')
  })

  it('asks to be called again soon, so an answered prompt is picked up quickly', () => {
    const { duration } = getNextBehavior('dev', 'awaiting-approval')
    expect(Number.isFinite(duration)).toBe(true)
    expect(duration).toBeGreaterThan(0)
    expect(duration).toBeLessThanOrEqual(10000)
  })

  it('leaves every other status on its organic path', () => {
    for (const status of ['idle', 'working', 'done', 'blocked', 'planning']) {
      const seen = new Set()
      for (let i = 0; i < 200; i++) seen.add(getNextBehavior('dev', status, 9, 'normal').behaviorId)
      expect(seen.has(WAITING), status).toBe(false)
      expect(seen.size, status).toBeGreaterThan(1)
    }
  })
})

describe('a walk that ends after the agent started waiting', () => {
  const source = fs.readFileSync(path.resolve('src/components/AgentCharacter.jsx'), 'utf8')

  it('does not apply the behaviour queued before the wait', () => {
    // The arrival handler applies `pendingBehaviorRef` only through this guard.
    const arrival = source.slice(source.indexOf('// Apply deferred behavior now that character has arrived'))
    const guard = arrival.slice(0, arrival.indexOf('store.setAgentBehavior(id, pending.behaviorId'))
    expect(guard).toContain('keepsOwnBehavior(store.agents[id])')
    expect(source).toMatch(/function keepsOwnBehavior\(agent\) \{\s*return !!agent && \(agent\.inGroupEvent \|\| agent\.status === 'awaiting-approval'\)/)
  })
})

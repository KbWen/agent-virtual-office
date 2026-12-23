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
import { keepsOwnBehavior } from '../src/systems/constants.js'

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
    // planning has its own hold since AC-R1a (tests/dialogueHonesty.test.jsx)
    for (const status of ['idle', 'working', 'done', 'blocked']) {
      const seen = new Set()
      for (let i = 0; i < 200; i++) seen.add(getNextBehavior('dev', status, 9, 'normal').behaviorId)
      expect(seen.has(WAITING), status).toBe(false)
      expect(seen.size, status).toBeGreaterThan(1)
    }
  })
})

describe('keepsOwnBehavior', () => {
  it('is true for an agent that waits for approval or is in a group event', () => {
    expect(keepsOwnBehavior({ status: 'awaiting-approval' })).toBe(true)
    expect(keepsOwnBehavior({ status: 'idle', inGroupEvent: true })).toBe(true)
  })

  it('is false for every other status, and for a missing agent', () => {
    for (const status of ['idle', 'working', 'done', 'blocked', 'planning', 'thinking', undefined]) {
      expect(keepsOwnBehavior({ status }), String(status)).toBe(false)
    }
    expect(keepsOwnBehavior(undefined)).toBe(false)
    expect(keepsOwnBehavior(null)).toBe(false)
  })
})

// The component cannot be mounted here (no DOM in this suite), so each of the scheduler's side
// writes is checked at its call site: it must pass through `keepsOwnBehavior`.
describe("the scheduler's side writes leave a waiting agent alone", () => {
  const source = fs.readFileSync(path.resolve('src/components/AgentCharacter.jsx'), 'utf8')
  const before = (marker, call) => {
    const from = source.indexOf(marker)
    expect(from, marker).toBeGreaterThan(-1)
    const to = source.indexOf(call, from)
    expect(to, call).toBeGreaterThan(from)
    return source.slice(from, to)
  }

  it('a walk that ends after the request does not apply the behaviour queued before it', () => {
    expect(before('// Apply deferred behavior now that character has arrived', 'store.setAgentBehavior(id, pending.behaviorId'))
      .toContain('if (!keepsOwnBehavior(store.agents[id]))')
  })

  it("another agent's pass-document does not turn the waiting agent into a reader", () => {
    expect(before('// Trigger handoff animation for pass-document', "s.setAgentBehavior(targetId, 'reading-screen'"))
      .toContain('if (!keepsOwnBehavior(s.agents[targetId]))')
  })

  it('has no other write of a behaviour to another agent', () => {
    // First argument of every call, whatever the spacing or quoting; `id` is the agent itself.
    const firstArgs = [...source.matchAll(/setAgentBehavior\(\s*([^,)\s]+)/g)].map((m) => m[1])
    expect(firstArgs.length).toBeGreaterThan(1)
    expect(firstArgs.filter((arg) => arg !== 'id')).toEqual(['targetId'])
  })
})

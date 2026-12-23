// spec: dialogue-interaction-layer AC-R1b (blocked stays put), who-is-waiting-wave AC-27 (approval row)
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { getNextBehavior } from '../src/systems/behaviorEngine.js'
import { __setRng, resetRng, makeMulberry32 } from '../src/systems/rng.js'
import { useOfficeStore } from '../src/systems/store.js'
import { activityFeedMessage } from '../src/utils/activityFeedLabel.js'
import { shouldDropQueuedWalk } from '../src/components/AgentCharacter.jsx'
import en from '../src/locales/en.json'
import zh from '../src/locales/zh-TW.json'

const ROLES = ['pm', 'arch', 'dev', 'qa', 'ops', 'res', 'gate', 'designer']
const MOODS = ['normal', 'rushing', 'frustrated', 'stuck', 'smooth', 'intense', 'idle']

function draws(status, n = 10000) {
  const out = []
  for (let i = 0; i < n; i++) {
    out.push(getNextBehavior(ROLES[i % ROLES.length], status, i % 24, MOODS[i % MOODS.length], (i % 3) / 2, i % 3))
  }
  return out
}

describe('a blocked or planning agent does not wander or chat', () => {
  beforeEach(() => __setRng(makeMulberry32(289)))
  afterEach(() => resetRng())

  it('blocked: 0 disallowed picks in 10,000, and every pick stays where the agent is', () => {
    const poses = new Set(['scratch-head', 'sigh', 'desk-slam'])
    const picks = draws('blocked')
    expect(picks.filter((p) => !poses.has(p.behaviorId)).length).toBe(0)
    expect(picks.filter((p) => !p.stay).length).toBe(0)
    const cheerful = new Set([...en.bubbles['mood-smooth'], ...en.bubbles['mood-rushing'], ...en.bubbles['mood-intense'], ...en.bubbles['mood-idle']])
    expect(picks.filter((p) => cheerful.has(p.bubble)).length).toBe(0)
  })

  it('planning: 0 disallowed picks in 10,000', () => {
    const poses = new Set(['gantt-chart'])
    expect(draws('planning').filter((p) => !poses.has(p.behaviorId)).length).toBe(0)
  })

  it('a walk the schedule queued but has not started is dropped on becoming blocked or planning', () => {
    expect(shouldDropQueuedWalk({ kind: 'behavior' }, 'blocked')).toBe(true)
    expect(shouldDropQueuedWalk({ kind: 'behavior' }, 'planning')).toBe(true)
    expect(shouldDropQueuedWalk({ kind: 'group' }, 'blocked')).toBe(false)
    expect(shouldDropQueuedWalk({ kind: 'behavior' }, 'working')).toBe(false)
    expect(shouldDropQueuedWalk(null, 'blocked')).toBe(false)
  })
})

describe('one activity row per direct approval request', () => {
  const initial = useOfficeStore.getState()
  beforeEach(() => useOfficeStore.setState(initial, true))

  const apply = (status, task = 'Bash', meta = {}, agentId = 'ops') =>
    useOfficeStore.getState().applyExternalStatus([{ agentId, status, task }], { source: 'claude-cli', ...meta })
  const rows = () => useOfficeStore.getState().eventFeed.filter((e) => e.status === 'awaiting-approval')

  it('adds one row, with the tool name, and leaves the daily numbers alone', () => {
    apply('awaiting-approval')
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ agentId: 'ops', origin: 'hook', message: 'Bash' })
    const s = useOfficeStore.getState()
    expect(s.dailyDoneLedger.counts.ops || 0).toBe(0)
    expect(s.dailyBlockedLedger.counts.ops || 0).toBe(0)
  })

  it('the same request seen again adds no row (re-apply, lost tool name, cleared and re-read)', () => {
    apply('awaiting-approval')
    apply('awaiting-approval', 'Bash', { seq: '2' })
    apply('awaiting-approval', null)
    useOfficeStore.getState().clearExternalStatus('ops') // stale sweep, not an answer
    apply('awaiting-approval')
    expect(rows()).toHaveLength(1)
  })

  // What the server sends: one session with bare names and its slug, several as slug~role.
  const one = (slug, status, role = 'dev') => {
    const s = useOfficeStore.getState()
    Object.keys(s.externalStatus).filter((k) => k !== role).forEach((k) => s.clearExternalStatus(k))
    apply(status, 'Bash', { sessionSlug: slug }, role)
  }
  const several = (sessions) => {
    const s = useOfficeStore.getState()
    Object.keys(s.externalStatus).filter((k) => !k.includes('~')).forEach((k) => s.clearExternalStatus(k))
    const updates = Object.entries(sessions).sort(([a], [b]) => (a < b ? -1 : 1)).map(([slug, v]) => {
      const [status, role = 'dev'] = v.split(' ')
      return { agentId: `${slug}~${role}`, session: slug, status, task: 'Bash' }
    })
    s.applyExternalStatus(updates, { source: 'multi-session' })
  }
  const names = () => rows().map((e) => e.agentId).sort()

  // The second session may sort before or after the first.
  it.each(['aaa', 'zzz'])('a second session (%s) neither repeats nor takes the first one\'s request', (other) => {
    one('main', 'awaiting-approval')
    several({ main: 'awaiting-approval', [other]: 'working' })
    expect(names()).toEqual(['dev'])
    several({ main: 'awaiting-approval', [other]: 'awaiting-approval' })
    several({ main: 'awaiting-approval', [other]: 'awaiting-approval' })
    expect(names()).toEqual(['dev', `${other}~dev`].sort())
    one('main', 'awaiting-approval')
    expect(rows()).toHaveLength(2)
  })

  it.each(['aaa', 'zzz'])('two sessions (%s) that wait at the same time are two requests', (other) => {
    one('main', 'awaiting-approval')
    several({ main: 'awaiting-approval', [other]: 'awaiting-approval' })
    expect(names()).toEqual(['dev', `${other}~dev`].sort())
  })

  it('a request answered while its session was hidden or gone can be asked again', () => {
    one('main', 'awaiting-approval')
    several({ aaa: 'working', zzz: 'working' })
    one('main', 'awaiting-approval')
    expect(rows()).toHaveLength(2)
    several({ main: 'working ops', zzz: 'working' })
    one('main', 'awaiting-approval')
    expect(rows()).toHaveLength(3)
  })

  it('a request hidden behind a more urgent agent of its session is not listed again', () => {
    one('main', 'awaiting-approval', 'ops')
    several({ main: 'blocked dev', zzz: 'working' })
    several({ main: 'awaiting-approval arch', zzz: 'working' })
    several({ main: 'awaiting-approval ops', zzz: 'working' })
    expect(names()).toEqual(['main~arch', 'ops'])
  })

  it('a new request after an answer adds a row', () => {
    apply('awaiting-approval')
    apply('working')
    apply('awaiting-approval')
    apply('idle', null)
    apply('awaiting-approval')
    expect(rows()).toHaveLength(3)
  })

  it('a different tool while still waiting is a new request', () => {
    apply('awaiting-approval')
    apply('awaiting-approval', 'Edit')
    expect(rows()).toHaveLength(2)
  })

  it('an inferred status never adds one', () => {
    apply('awaiting-approval', 'Bash', { source: 'idle-gap-infer' })
    expect(rows()).toHaveLength(0)
  })

  it('is worded in both languages, with and without the tool', () => {
    const tFor = (dict) => (key, fallback) => key.split('.').reduce((o, k) => o?.[k], dict) ?? fallback
    const entry = { type: 'status', status: 'awaiting-approval', message: 'Bash' }
    expect(activityFeedMessage(entry, { t: tFor(en) }).text).toBe('Asked for your approval: Bash')
    expect(activityFeedMessage({ ...entry, message: '' }, { t: tFor(en) }).text).toBe('Asked for your approval')
    expect(activityFeedMessage(entry, { t: tFor(zh) }).text).toBe('請你核准：Bash')
    expect(activityFeedMessage({ ...entry, message: '' }, { t: tFor(zh) }).text).toBe('請你核准')
  })
})

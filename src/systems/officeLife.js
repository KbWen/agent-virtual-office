import eventsData from '../config/officeEvents.json'
import { WAYPOINTS, MEETING_CHAIRS, HOME_POSITIONS } from './movementSystem.js'
import { eventBubble } from '../i18n'
import { DAILY_EVENT_INTERVAL, RARE_EVENT_INTERVAL, TIME_CHECK_INTERVAL, WORK_CLAIM_SIGNAL_WINDOW, LIVE_FLOOR_FIRE_CHANCE, SEED_COOLDOWN_MS, PAIR_HUDDLE_WINDOW } from './constants.js'
import { findSharedFilePair, fileBasename } from './pairHuddle.js'

let dailyTimer = null
let rareTimer = null
let timeInterval = null
let timeEventInterval = null
let seedUnsub = null   // living-office P4: store subscription for real-seeded event triggers
// Module-level cancellation flag so a double-init can fully cancel the PRIOR instance.
// startOfficeLife's closures all read activeCancelled by reference, so reassigning it
// here both starts a fresh flag and lets the double-init guard flip the old one true.
let activeCancelled = null
// Cancellation flags for in-flight interactive events (coffee machine, whiteboard,
// deploy button). Tracked so teardown cancels their deferred callbacks too — otherwise
// a click followed by unmount/HMR leaves multi-stage setTimeout callbacks firing
// against a stale store.
const interactiveCancellers = new Set()
// Handles of the per-event deregistration timers (the setTimeout that removes a
// canceller from interactiveCancellers once the event lifetime elapsed). Tracked so
// teardown can clearTimeout them — otherwise each leaks as a pending handle until it
// fires a now-useless Set.delete on an already-cleared Set.
const interactiveDeregTimers = new Set()

// id → event lookup, built once at module load. triggerInteractiveEvent previously
// rebuilt `[...daily, ...rare]` and ran an O(catalog) .find() on every user click of
// the coffee machine / whiteboard / deploy button. The catalog is static, so resolve
// it to an O(1) map once instead of allocating + scanning per click.
const EVENT_BY_ID = (() => {
  const map = {}
  for (const e of eventsData.daily || []) map[e.id] = e
  for (const e of eventsData.rare || []) map[e.id] = e
  return map
})()

function randomInterval(range) {
  return range[0] + Math.random() * (range[1] - range[0])
}

// ─── living-office-events Phase 2: honesty gating ───────────────────────────────
// Event Decision Framework (spec docs/specs/living-office-events.md):
//   WORK-CLAIM events assert a specific REAL work outcome → may fire ONLY when a matching real
//   signal fired within WORK_CLAIM_SIGNAL_WINDOW (R2). No signal → ineligible (a SOCIAL/WORLD
//   event is drawn instead). SOCIAL/WORLD events make no work-claim → always eligible (honest for
//   the untracked agents pickParticipants already selects). To classify a FUTURE event: if it
//   asserts/implies a real outcome, add it here with its gate; otherwise leave it out.
const recentSignal = (es, now) => !!(es && es.changedAt && (now - es.changedAt) < WORK_CLAIM_SIGNAL_WINDOW)
const WORK_CLAIM_GATES = {
  // deploy claims → Ops had a real recent signal (working→done on a ship)
  'deploy-success':       (s, now) => recentSignal(s.externalStatus?.ops, now),
  'ops-dev-deploy-check': (s, now) => recentSignal(s.externalStatus?.ops, now),
  // design friction → a real block-streak (moodEngine distils this from real signals)
  'dev-arch-disagree':    (s)      => s.mood === 'frustrated' || s.mood === 'stuck',
  // breakthrough → a real done-streak / smooth momentum
  'eureka':               (s)      => s.mood === 'smooth',
  // review friction → QA/Gatekeeper had a real recent signal (no distinct "review subagent" on wire)
  'review-debate':        (s, now) => recentSignal(s.externalStatus?.qa, now) || recentSignal(s.externalStatus?.gate, now),
}

// Exported for tests. true if the event may HONESTLY fire given the current real-signal state.
export function eventEligible(event, state, now = Date.now()) {
  if (!event) return false
  const gate = WORK_CLAIM_GATES[event.id]
  return gate ? !!gate(state, now) : true
}

// Pick a random event from `pool` that is currently eligible (work-claims gated). null if none.
function pickEligibleEvent(pool, state) {
  const now = Date.now()
  const eligible = (pool || []).filter((e) => eventEligible(e, state, now))
  if (eligible.length === 0) return null
  return eligible[Math.floor(Math.random() * eligible.length)]
}

// When a real session is live, scale the ambient floor DOWN (not mute) so working never feels
// quieter than idle/demo (AC-7). Returns true if this tick should be allowed to fire.
export function floorTickAllowed(state) {
  // 'fallback' = a count-only live session (#count=N, no role keys) — still real activity that
  // pushes teamPulse, so it must scale the floor too (AC-7), not just 'external'.
  const live = (state.statusSource === 'external' || state.statusSource === 'fallback') && (state.teamPulse || 0) > 0.2
  return !live || Math.random() < LIVE_FLOOR_FIRE_CHANCE
}

// Release EVERY agent currently locked in a group event back to organic scheduling.
// Group-event cleanup normally happens in executeEvent's per-event setTimeout, but that
// timer early-returns when `cancelled` is flipped (teardown / HMR / StrictMode remount /
// double-init). The store's `inGroupEvent` flag is NOT persisted and NOT reset by the
// module-level zustand store across an HMR boundary, so a cancelled event leaves its
// participants stuck `inGroupEvent: true` forever: doSchedule skips them and the watchdog
// explicitly ignores in-group agents — the agent freezes permanently. Teardown MUST
// release them directly rather than trusting a cancelled cleanup timer.
function releaseAllGroupEvents(store) {
  try {
    const s = store.getState()
    if (!s || !s.agents) return
    for (const id of Object.keys(s.agents)) {
      if (s.agents[id]?.inGroupEvent) {
        s.clearAgentGroupEvent(id)
        s.clearBubble(id)
      }
    }
    if (s.clearReluctant) s.clearReluctant()  // P3: don't strand reluctant tells on teardown/HMR
    s.clearActiveEvent()
  } catch { /* store may be torn down — best effort */ }
}

function jitter(pos, amount = 20) {
  return {
    x: pos.x + (Math.random() - 0.5) * amount,
    y: pos.y + (Math.random() - 0.5) * amount,
  }
}

// AVO-194: the honesty predicate, hoisted to module scope so every caller shares ONE definition.
// It was a closure inside pickParticipants, which is why the time-linked events below never
// consulted externalStatus at all — the same "it was four sites, not two" shape as AVO-191.
// Exclude agents that are externally busy (working/blocked) OR already in a group event.
// Without the inGroupEvent guard a second concurrent event re-locks an already-locked
// agent: pickParticipants only inspected externalStatus, so an agent locked by the first
// event was still "available" to the second event's picker.
export function isAgentAvailable(id, agents, externalStatus) {
  const es = (externalStatus || {})[id]
  return (!es || es.status === 'done' || es.status === 'idle') && !agents[id]?.inGroupEvent
}

function pickParticipants(event, agents, externalStatus) {
  const ext = externalStatus || {}
  const isAvailable = (id) => isAgentAvailable(id, agents, ext)
  const agentIds = Object.keys(agents)
  const available = agentIds.filter(isAvailable)

  // AVO-191: when too few agents are available the cast is EMPTY — never the full roster.
  // Each branch used to fall back to `agentIds`, so on a busy office an event picked
  // working/blocked agents and relocated them, while store.js documented the opposite
  // ("R1-safe: pickParticipants never selects tracked working/blocked agents").
  //
  // Removing the fallback is safe precisely because of how `isAvailable` reads: an agent with
  // NO externalStatus entry is already available, so a fresh or demo office keeps a full cast.
  // The fallback only ever fired when agents were genuinely tracked-busy — the one case where
  // it must not. An empty cast means the event does not happen; callers MUST skip rather than
  // set a phantom activeEvent, which is the global event mutex.
  if (event.participants === 'all') {
    return available.length >= 2 ? available : []
  }
  if (event.participants === 'random-2-3') {
    if (available.length < 2) return []
    const count = 2 + Math.floor(Math.random() * 2)
    return [...available].sort(() => Math.random() - 0.5).slice(0, count)
  }
  if (event.participants === 'random-1-neighbor') {
    // A spill needs one person; the neighbour is optional. One available agent is a real cast.
    if (available.length === 0) return []
    const idx = Math.floor(Math.random() * available.length)
    const result = [available[idx]]
    if (idx + 1 < available.length) result.push(available[idx + 1])
    return result
  }
  if (Array.isArray(event.participants)) {
    return event.participants.filter((p) => agents[p] && isAvailable(p))
  }
  return available.slice(0, 3)
}

// rem-honest-office-events finding #1: some handlers assert behavior for a SPECIFIC named actor
// (e.g. deploy-success needs 'ops' to press the button). pickParticipants can return a non-empty
// cast that is still missing that actor — an "all"/array cast partially filtered by availability —
// and the handler's own `if (!participants.includes(...)) return` bails only AFTER fireWithCast
// already called setActiveEvent. That is a real activeEvent + banner/confetti/eventFeed entry with
// nobody performing it for the whole event duration. Refuse to fire in that case too, symmetrically
// with the empty-cast refusal below.
const REQUIRED_ACTORS = {
  'deploy-success': ['ops'],
  'ops-dev-deploy-check': ['ops', 'dev'],
  'review-debate': ['dev', 'qa'],
  'dev-arch-disagree': ['dev', 'arch'],
  'eureka': ['arch'],
  'pm-all-meeting': ['pm'],
}

function hasRequiredActors(event, participants) {
  const required = REQUIRED_ACTORS[event.id]
  if (!required) return true
  const pset = new Set(participants)
  return required.every((id) => pset.has(id))
}

// rem-honest-office-events review round 3, findings N1/N2: every FIRED event gets a unique
// epoch. `EVENT_BY_ID`'s catalog objects are SHARED — two 'tea-break' fires reuse the SAME
// object — so `activeEvent` identity alone cannot tell an OLD, already-superseded fire's stale
// timers apart from a NEW one. Without this:
//   N1 — event A's own duration-cleanup timer fires unconditionally at A's full duration and
//        calls clearActiveEvent() + releases A's (stale) cast, even after A was already cleared
//        early and a LATER event B is now live — B's banner/cast gets clobbered mid-run.
//   N2 — a staggered handler (dog-visit/group-stretch) whose first lock gets released early
//        (so the scene empties and finding #2's auto-clear fires) keeps locking its REMAINING
//        staggered participants anyway, under a null activeEvent (no mutex, no banner).
// Every deferred handler step AND executeEvent's own cleanup timer now capture the epoch they
// were fired under and check it is STILL the live one before touching anything. A stale epoch
// is a full no-op — it must never release/relock agents that may since belong to a newer event.
let nextEventEpoch = 1
let liveEventEpoch = 0                 // 0 = no event currently considered live
let liveEventHadParticipant = false    // has the CURRENT liveEventEpoch ever locked >=1 participant

function beginEventEpoch() {
  const epoch = nextEventEpoch++
  liveEventEpoch = epoch
  liveEventHadParticipant = false
  return epoch
}

function isStaleEpoch(epoch) {
  return epoch !== liveEventEpoch
}

// Ends an event's epoch — releasing its participants + clearing the global mutex — ONLY if the
// epoch is still the live one. A stale caller no-ops entirely (does not touch `participants`,
// which may have been reassigned to a newer, still-running event).
function endEventEpochIfLive(store, epoch, participants) {
  if (isStaleEpoch(epoch)) return false
  const s = store.getState()
  participants.forEach((id) => {
    if (s.agents[id]?.inGroupEvent) {
      s.clearAgentGroupEvent(id)
      s.clearBubble(id)
    }
  })
  if (s.clearReluctant) s.clearReluctant()
  s.clearActiveEvent()
  liveEventEpoch = 0
  liveEventHadParticipant = false
  return true
}

// Pick a cast and fire, or do nothing. Returns whether the event actually fired.
// An empty cast must NOT reach setActiveEvent: activeEvent is the global event mutex, so a
// phantom one blocks every subsequent event for its whole duration. Same for a cast missing a
// required actor (finding #1 above).
// Exported for tests (review round 5, G1): every CURRENT call site already re-checks a fresh
// `!state.activeEvent` immediately before calling this, so this function's own mutex line is no
// longer reachable via any natural same-tick collision in the source (G2 restructured the one
// remaining shared-snapshot call site — Friday 15:00 — to be mutually exclusive with tea-break's
// slot instead). It stays as defense-in-depth for a future caller that doesn't own that guarantee
// itself (see the spec's round-4 Domain Decision) and is exported so that guarantee is still
// directly, deterministically testable rather than only provable by a call-site audit.
export function fireWithCast(store, event, state, cancelled) {
  // F1 (review round 4, HIGH): fireWithCast never checked whether an event was ALREADY active.
  // Every call SITE individually gated on `!state.activeEvent` before calling fireWithCast, but
  // two sites could run in the SAME synchronous tick off the SAME stale `state` snapshot — the
  // Friday-15:00 time-linked block used to fire 'tea-break' then 'group-meeting' unconditionally
  // (fixed separately by G2, which made that slot mutually exclusive — see below). The second
  // fireWithCast call would silently supersede the first's epoch (beginEventEpoch), and the first
  // event's cast then had NO cleanup path left (its own cleanup timer correctly no-ops as stale
  // per the round-3 fix, and it was never a participant of the second event) — it stayed
  // `inGroupEvent: true` forever with `activeEvent: null`, frozen (doSchedule/watchdog skip
  // in-group agents), and it also permanently disabled finding #2's abandonment auto-clear (that
  // check requires SOME agent in-group to ever have been true for a LOWER epoch, but the stranded
  // agents keep `anyInGroup` true for every later epoch that never claimed them). A single
  // re-check of the CURRENT (not stale) store state here is the actual event mutex the module's
  // comments always assumed existed — it also covers any FUTURE same-tick double fire, not just
  // the one G2 already closed off structurally.
  if (store.getState().activeEvent) return false
  const participants = pickParticipants(event, state.agents, state.externalStatus)
  if (participants.length === 0) return false
  if (!hasRequiredActors(event, participants)) return false
  const epoch = beginEventEpoch()
  store.getState().setActiveEvent(event)
  executeEvent(store, event, participants, cancelled, epoch)
  return true
}

// F3 follow-up (review round 5, LOW): the food-delivery/deploy-success crew reaction bubbles are
// cleared by comparing the CURRENT store bubble against the exact text this reaction painted —
// but bubble text comes from a pool (`eventBubble`), and pools are not guaranteed disjoint (a
// phrase can legitimately appear in more than one pool, or the same pool can hand two different
// paints on the same agent the identical line). Text equality alone is therefore not a true
// per-instance identity: if a LATER, unrelated reaction repaints the same agent with a
// coincidentally identical string, an EARLIER reaction's stale clear-timer would wrongly treat it
// as still its own and clear it early. A per-paint monotonic token (module-level, keyed by
// agentId, updated on every paint) disambiguates same-text repaints without needing any store
// schema change or a hidden marker embedded in the rendered text.
let nextReactionToken = 1
const lastReactionToken = new Map() // agentId -> token of the most recent crew-reaction paint

// ─── Event handlers: each sets visual states for participants ────────

const EVENT_HANDLERS = {
  'tea-break': (store, participants) => {
    // 2-3 people walk to coffee area and chat
    const coffeeSpots = [
      { x: 80, y: 475 }, { x: 110, y: 485 }, { x: 140, y: 470 },
    ]
    store.getState().setMultipleAgentGroupEvents(
      participants.map((id, i) => ({
        id,
        behavior: i === 0 ? 'drink-coffee' : 'chat',
        expression: 'happy',
        bubble: eventBubble('tea-break'),
        groupTarget: jitter(coffeeSpots[i % coffeeSpots.length], 12),
      }))
    )
  },

  'standup': (store, participants, cancelled, epoch) => {
    // Everyone gathers in front of the whiteboard — 8 SPACED spots (was a 40×30 pile that made the
    // whole team visually overlap; spread ~90×55 in two rows so each agent reads as distinct).
    // 8 spots IN FRONT OF the whiteboard, all verified on the mainOffice floor (x15-593, y168-394)
    // and clear of the whiteboard (x525-590,y278-342) + desks (y≤360): row1 right of opsDesk just
    // below the board, row2 below the desk row. (Earlier spread put 4 spots in walls/furniture.)
    const whiteboardSpots = [
      { x: 500, y: 350 }, { x: 525, y: 348 }, { x: 550, y: 350 }, { x: 578, y: 354 },
      { x: 445, y: 382 }, { x: 490, y: 384 }, { x: 535, y: 382 }, { x: 578, y: 380 },
    ]
    store.getState().setMultipleAgentGroupEvents(
      participants.map((id, i) => ({
        id,
        behavior: i === 0 ? 'whiteboard' : 'meeting',
        expression: 'normal',
        bubble: i < 2 ? eventBubble('standup') : null,
        groupTarget: jitter(whiteboardSpots[i % whiteboardSpots.length], 7),
      }))
    )
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      const ids = participants.filter(id => s.agents[id]?.inGroupEvent)
      if (ids.length >= 2) {
        s.setAgentBehavior(ids[1], 'meeting', 'normal', eventBubble('standup-done'))
      }
    }, 8000)
  },

  'food-delivery': (store, participants, cancelled, epoch) => {
    const bringer = participants[0]
    store.getState().setAgentGroupEvent(bringer, {
      behavior: 'pass-document',
      expression: 'happy',
      bubble: eventBubble('food-delivery'),
      groupTarget: { x: 300, y: 290 },
    })
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      participants.slice(1).forEach((id) => {
        const s = store.getState()
        // Finding #3: this crew member was never locked inGroupEvent (only the bringer is) —
        // re-check availability before painting a reaction 2s later, otherwise a genuinely-
        // working agent gets an honesty-violating "happy snack" bubble on top of its real work.
        if (s.agents[id] && isAgentAvailable(id, s.agents, s.externalStatus)) {
          // F3: clear per-agent (bubble identity), not epoch — else an abandoned event strands
          // this. F3 follow-up (round 5): a token disambiguates two coincidentally-identical
          // pool draws on the same agent (text alone is not a true per-instance identity).
          const reactionBubble = eventBubble('food-react')
          const reactionToken = nextReactionToken++
          lastReactionToken.set(id, reactionToken)
          s.setAgentBehavior(id, 'eat-snack', 'happy', reactionBubble)
          setTimeout(() => {
            if (cancelled?.value) return
            const s2 = store.getState()
            if (s2.agents[id]?.bubble === reactionBubble && lastReactionToken.get(id) === reactionToken) {
              s2.clearBubble(id)
            }
          }, 4000)
        }
      })
    }, 2000)
  },

  'coffee-spill': (store, participants, cancelled, epoch) => {
    const spiller = participants[0]
    // Guard empty pool: pickParticipants returns [] when no agents are available,
    // so participants[0] may be undefined. Without this guard, setAgentGroupEvent
    // receives undefined as the id — producing a phantom group-event slot and
    // a stuck activeEvent that blocks all subsequent events.
    if (!spiller) return
    store.getState().setAgentGroupEvent(spiller, {
      behavior: 'scratch-head',
      expression: 'confused',
      bubble: eventBubble('coffee-spill'),
      groupTarget: null,
    })
    if (participants[1]) {
      setTimeout(() => {
        if (cancelled?.value || isStaleEpoch(epoch)) return
        const s = store.getState()
        const spillerPos = s.agents[spiller]?.position
        // Finding #3: the neighbour was never locked at t0 either — re-check availability
        // 1.5s later before locking it into a "helping" pose.
        if (spillerPos && isAgentAvailable(participants[1], s.agents, s.externalStatus)) {
          s.setAgentGroupEvent(participants[1], {
            behavior: 'pass-document',
            expression: 'normal',
            bubble: eventBubble('coffee-help'),
            groupTarget: jitter(spillerPos, 30),
          })
        }
      }, 1500)
    }
  },

  'eureka': (store, participants) => {
    if (!participants.includes('arch')) return
    const s = store.getState()
    if (!s.agents['arch']) return
    s.setAgentGroupEvent('arch', {
      behavior: 'whiteboard',
      expression: 'surprised',
      bubble: eventBubble('eureka'),
      groupTarget: jitter(WAYPOINTS.whiteboard, 10),
    })
  },

  'review-debate': (store, participants, cancelled, epoch) => {
    if (!participants.includes('dev') || !participants.includes('qa')) return
    const s = store.getState()
    if (!s.agents['dev'] || !s.agents['qa']) return
    const devPos = HOME_POSITIONS.dev || { x: 340, y: 364 }
    const qaPos = HOME_POSITIONS.qa || { x: 400, y: 244 }
    const meetPoint = { x: (devPos.x + qaPos.x) / 2, y: (devPos.y + qaPos.y) / 2 }

    s.setAgentGroupEvent('dev', {
      behavior: 'chat',
      expression: 'focused',
      bubble: eventBubble('review-dev-1'),
      groupTarget: jitter({ x: meetPoint.x - 20, y: meetPoint.y }, 8),
    })
    s.setAgentGroupEvent('qa', {
      behavior: 'chat',
      expression: 'confused',
      bubble: eventBubble('review-qa-1'),
      groupTarget: jitter({ x: meetPoint.x + 20, y: meetPoint.y }, 8),
    })
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      if (s.agents.dev?.inGroupEvent) s.setAgentBehavior('dev', 'chat', 'confused', eventBubble('review-dev-2'))
      if (s.agents.qa?.inGroupEvent) s.setAgentBehavior('qa', 'magnifier', 'focused', eventBubble('review-qa-2'))
    }, 6000)
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      if (s.agents.dev?.inGroupEvent) s.setAgentBehavior('dev', 'typing', 'normal', eventBubble('review-dev-3'))
      if (s.agents.qa?.inGroupEvent) s.setAgentBehavior('qa', 'thumbs-up', 'happy', eventBubble('review-qa-3'))
    }, 12000)
  },

  'deploy-success': (store, participants, cancelled, epoch) => {
    if (!participants.includes('ops')) return
    const s = store.getState()
    if (!s.agents['ops']) return
    s.setAgentGroupEvent('ops', {
      behavior: 'deploy-button',
      expression: 'happy',
      bubble: eventBubble('deploy-success'),
      groupTarget: null,
    })
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      participants.filter(id => id !== 'ops').forEach((id) => {
        const s = store.getState()
        // Finding #3: the celebrate crew was never locked inGroupEvent (only ops is) —
        // re-check availability before painting the celebration 2s later.
        if (s.agents[id] && isAgentAvailable(id, s.agents, s.externalStatus)) {
          // F3 (review round 4): gate the clear per-agent (bubble identity), not on epoch
          // staleness — otherwise an abandoned event strands this bubble indefinitely. Follow-up
          // (round 5): add a per-paint token — text alone is not a true per-instance identity.
          const celebrateBubble = eventBubble('deploy-celebrate')
          const celebrateToken = nextReactionToken++
          lastReactionToken.set(id, celebrateToken)
          s.setAgentBehavior(id, 'thumbs-up', 'happy', celebrateBubble)
          setTimeout(() => {
            if (cancelled?.value) return
            const s2 = store.getState()
            if (s2.agents[id]?.bubble === celebrateBubble && lastReactionToken.get(id) === celebrateToken) {
              s2.clearBubble(id)
            }
          }, 5000)
        }
      })
    }, 2000)
  },

  'group-meeting': (store, participants, cancelled, epoch) => {
    const chairs = [...MEETING_CHAIRS].sort(() => Math.random() - 0.5)
    store.getState().setMultipleAgentGroupEvents(
      participants.map((id, i) => ({
        id,
        behavior: 'meeting',
        expression: 'normal',
        bubble: eventBubble('meeting-start'),
        groupTarget: jitter(chairs[i % chairs.length], 6),
      }))
    )
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      const active = participants.filter(id => s.agents[id]?.inGroupEvent)
      if (active.length > 0) s.setAgentBehavior(active[0], 'meeting', 'focused', eventBubble('meeting-lead'))
      if (active.length > 1) s.setAgentBehavior(active[1], 'meeting', 'normal', eventBubble('meeting-agree'))
    }, 8000)
  },

  'dev-arch-disagree': (store, participants, cancelled, epoch) => {
    if (!participants.includes('dev') || !participants.includes('arch')) return
    const s = store.getState()
    if (!s.agents['dev'] || !s.agents['arch']) return
    const meetPoint = { x: 300, y: 305 }
    s.setAgentGroupEvent('dev', {
      behavior: 'chat', expression: 'confused',
      bubble: eventBubble('dev-arch-dis-1'),
      groupTarget: jitter({ x: meetPoint.x - 20, y: meetPoint.y }, 8),
    })
    s.setAgentGroupEvent('arch', {
      behavior: 'whiteboard', expression: 'focused',
      bubble: eventBubble('arch-dis-1'),
      groupTarget: jitter({ x: meetPoint.x + 20, y: meetPoint.y }, 8),
    })
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      if (s.agents.dev?.inGroupEvent) s.setAgentBehavior('dev', 'chat', 'focused', eventBubble('dev-arch-dis-2'))
      if (s.agents.arch?.inGroupEvent) s.setAgentBehavior('arch', 'chat', 'normal', eventBubble('arch-dis-2'))
    }, 6000)
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      if (s.agents.dev?.inGroupEvent) s.setAgentBehavior('dev', 'typing', 'normal', eventBubble('dev-arch-dis-3'))
      if (s.agents.arch?.inGroupEvent) s.setAgentBehavior('arch', 'chat', 'happy', eventBubble('arch-dis-3'))
    }, 13000)
  },

  'ops-dev-deploy-check': (store, participants, cancelled, epoch) => {
    if (!participants.includes('ops') || !participants.includes('dev')) return
    const s = store.getState()
    if (!s.agents['ops'] || !s.agents['dev']) return
    const devPos = HOME_POSITIONS.dev || { x: 340, y: 364 }
    // Lock dev in place so doSchedule doesn't move them away while ops walks over
    s.setAgentGroupEvent('dev', {
      behavior: 'typing', expression: 'normal',
      bubble: null, groupTarget: null,
    })
    s.setAgentGroupEvent('ops', {
      behavior: 'chat', expression: 'normal',
      bubble: eventBubble('ops-dev-check-1'),
      groupTarget: jitter({ x: devPos.x + 35, y: devPos.y }, 10),
    })
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      if (s.agents.dev?.inGroupEvent) s.setAgentBehavior('dev', 'scratch-head', 'confused', eventBubble('dev-ops-check-1'))
      if (s.agents.ops?.inGroupEvent) s.setAgentBehavior('ops', 'chat', 'normal', eventBubble('ops-dev-check-2'))
    }, 4000)
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      if (s.agents.dev?.inGroupEvent) s.setAgentBehavior('dev', 'thumbs-up', 'happy', eventBubble('dev-ops-check-2'))
      if (s.agents.ops?.inGroupEvent) s.setAgentBehavior('ops', 'deploy-button', 'happy', eventBubble('ops-dev-check-3'))
    }, 10000)
  },

  'pm-all-meeting': (store, participants, cancelled, epoch) => {
    if (!participants.includes('pm')) return
    const s = store.getState()
    if (!s.agents['pm']) return
    s.setAgentGroupEvent('pm', {
      behavior: 'chat', expression: 'happy',
      bubble: eventBubble('pm-meeting-call'),
      groupTarget: null,
    })
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s2 = store.getState()
      // Finding #3: pm may have been released by a real tracked status in the last 2.5s.
      if (!s2.agents.pm?.inGroupEvent) return
      const chairs = [...MEETING_CHAIRS].sort(() => Math.random() - 0.5)
      // otherIds were never locked at t0 either — re-check availability before locking them in.
      const otherIds = participants.filter(id => id !== 'pm' && isAgentAvailable(id, s2.agents, s2.externalStatus))
      store.getState().setMultipleAgentGroupEvents(
        otherIds.map((id, i) => ({
          id, behavior: 'meeting', expression: 'confused',
          bubble: eventBubble('pm-meeting-react'),
          groupTarget: jitter(chairs[(i + 1) % chairs.length], 6),
        }))
      )
      store.getState().setAgentGroupEvent('pm', {
        behavior: 'meeting', expression: 'happy',
        bubble: eventBubble('pm-meeting-lead'),
        groupTarget: jitter(chairs[0], 6),
      })
    }, 2500)
  },

  // ─── Rare events ─────────────────────────────────────────────────

  'boss-visit': (store, participants, cancelled, epoch) => {
    // Everyone rushes back to their desk and pretends to be busy
    store.getState().setMultipleAgentGroupEvents(
      participants
        .filter((id) => HOME_POSITIONS[id])
        .map((id) => ({
          id,
          behavior: 'typing',
          expression: 'focused',
          bubble: eventBubble('boss-visit'),
          groupTarget: jitter(HOME_POSITIONS[id], 6),
        }))
    )
    // After a beat, everyone relaxes
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      participants.forEach((id) => {
        if (s.agents[id]?.inGroupEvent) {
          s.setAgentBehavior(id, 'typing', 'normal', null)
        }
      })
    }, 7000)
  },

  'dog-visit': (store, participants, cancelled, epoch) => {
    // Everyone reacts to a dog, then some gather in lounge
    participants.forEach((id, i) => {
      setTimeout(() => {
        if (cancelled?.value || isStaleEpoch(epoch)) return
        const s = store.getState()
        // Finding #3: staggered first-time lock (up to ~3s for a full cast) — re-check
        // availability right before locking, not just at cast-selection time. N2 (round 3):
        // isStaleEpoch also catches "the event was abandoned/cleared before my turn came up" —
        // otherwise this lock would run under a null activeEvent (no mutex, no banner).
        if (!isAgentAvailable(id, s.agents, s.externalStatus)) return
        s.setAgentGroupEvent(id, {
          behavior: i === 0 ? 'stretch' : 'chat',
          expression: 'happy',
          bubble: eventBubble('dog-visit'),
          groupTarget: null,
        })
      }, i * 800)
    })
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      participants.slice(0, 3).forEach((id) => {
        if (s.agents[id]?.inGroupEvent) {
          s.setAgentGroupEvent(id, {
            behavior: 'chat',
            expression: 'happy',
            bubble: eventBubble('dog-woof'),
            groupTarget: jitter({ x: 175, y: 490 }, 30),
          })
        }
      })
    }, 5000)
  },

  'ac-broken': (store, participants, cancelled, epoch) => {
    // Everyone fans themselves and complains
    store.getState().setMultipleAgentGroupEvents(
      participants.map((id) => ({
        id,
        behavior: 'stretch',
        expression: 'confused',
        bubble: eventBubble('ac-broken'),
        groupTarget: null,
      }))
    )
    setTimeout(() => {
      if (cancelled?.value || isStaleEpoch(epoch)) return
      const s = store.getState()
      participants.forEach((id) => {
        if (s.agents[id]?.inGroupEvent) {
          s.setAgentBehavior(id, 'stretch', 'confused', eventBubble('ac-fan'))
        }
      })
    }, 6000)
  },

  'group-stretch': (store, participants, cancelled, epoch) => {
    // Everyone stretches at the same time
    participants.forEach((id, i) => {
      setTimeout(() => {
        if (cancelled?.value || isStaleEpoch(epoch)) return
        const s = store.getState()
        // Finding #3: staggered first-time lock — re-check availability right before locking.
        // N2 (round 3): isStaleEpoch also catches an abandoned/cleared event.
        if (!isAgentAvailable(id, s.agents, s.externalStatus)) return
        s.setAgentGroupEvent(id, {
          behavior: 'stretch',
          expression: 'happy',
          bubble: eventBubble('group-stretch'),
          groupTarget: null,
        })
      }, i * 300)
    })
  },
}

function executeEvent(store, event, participants, cancelled, epoch) {
  const handler = EVENT_HANDLERS[event.id]
  if (handler) {
    handler(store, participants, cancelled, epoch)

    // living-office P3 (reluctant participants): TRACKED (working/blocked) agents NOT in the scene
    // get a brief, sub-dominant "torn" tell — the team's life happens AROUND them while they stay
    // heads-down. PURE OVERLAY (setReluctant never touches status/behavior/position; it self-guards
    // to only working/blocked non-group agents), so it cannot freeze or falsify a real desk (R1).
    const s0 = store.getState()
    const pset = new Set(participants)
    const reluctantIds = Object.keys(s0.agents).filter((id) => {
      const es = s0.externalStatus[id]
      return !pset.has(id) && es && (es.status === 'working' || es.status === 'blocked')
    })
    if (reluctantIds.length && s0.setReluctant) {
      s0.setReluctant(reluctantIds, Date.now() + Math.min(event.duration || 8000, 6000))
    }

    // Clean up after event duration — release all participants + clear reluctant tells.
    // N1 (round 3): this timer is captured once, at event.duration, but the event may have
    // ALREADY been cleared early (finding #2's abandonment auto-clear) and superseded by a
    // LATER event by the time this fires. endEventEpochIfLive no-ops entirely unless `epoch`
    // is still the live one — otherwise this stale timer would clobber a newer event's
    // activeEvent/cast (exactly what the round-3 P1 probe caught).
    setTimeout(() => {
      if (cancelled.value) return
      endEventEpochIfLive(store, epoch, participants)
    }, event.duration)
  }
}

// Honest neutral reaction when a clicked work-claim object is gated out (no real signal).
// Mirrors the Poke micro-interaction (AVO-158): an in-place, NON-conclusive INTENT bubble on the
// responsible agent — never a work-outcome claim, never activeEvent/confetti/pet-celebrate. Keeps
// the click tactile while the office stays honest. SOCIAL clicks (tea-break) are never gated.
const INTERACTION_REACTOR = { 'deploy-success': 'ops', 'eureka': 'arch' }
const INTERACTION_BUBBLE_KEY = { 'deploy-success': 'deploy-idle', 'eureka': 'eureka-idle' }
function fireInteractionReaction(store, eventId) {
  const reactorId = INTERACTION_REACTOR[eventId]
  if (!reactorId) return
  const s = store.getState()
  const agent = s.agents?.[reactorId]
  // R1-safe: never override an agent genuinely locked in a real group event OR genuinely tracked
  // busy (working/blocked/etc). rem-honest-office-events review round 2, finding #5: the prior
  // `agent.inGroupEvent` check alone let a click-reaction quip (e.g. "nothing to ship right now")
  // land on a genuinely-working ops that simply hadn't been locked into any group event yet —
  // overwriting a real hook-driven bubble with a fabricated one. Decision (recorded in the spec):
  // prefer silence over a dedicated machine-side "BUSY" badge here — AVO-193's coffee-BUSY visual
  // is its own UI feature addition (Design Gate territory), out of this state-honesty fix's scope.
  if (!agent || agent.inGroupEvent || !isAgentAvailable(reactorId, s.agents, s.externalStatus)) return
  const line = eventBubble(INTERACTION_BUBBLE_KEY[eventId])
  if (!line) return
  s.setAgentBehavior(reactorId, agent.behavior, agent.expression, line)
  const painted = store.getState().agents[reactorId].bubbleId
  let t
  t = setTimeout(() => { store.getState().clearBubble(reactorId, painted); interactiveDeregTimers.delete(t) }, 2600)
  interactiveDeregTimers.add(t)
}

export function triggerInteractiveEvent(store, eventId) {
  const state = store.getState()
  if (state.isPaused || state.activeEvent) return false

  const event = EVENT_BY_ID[eventId]
  if (!event) return false

  // Honesty gate (panel-decided): a user click on a work-claim object (deploy button → deploy-success,
  // whiteboard → eureka) must NOT manufacture a work outcome with no real signal — the same eventEligible
  // gate the autonomous (pickEligibleEvent) and seed (fireSeed) paths enforce. Gated out → fire a neutral
  // non-conclusive reaction instead of the claim set-piece. SOCIAL/WORLD clicks (tea-break) carry no gate.
  if (!eventEligible(event, state)) {
    fireInteractionReaction(store, eventId)
    return false
  }

  // AVO-191: no honest cast (everyone is genuinely working/blocked) — treat the click exactly
  // like a gated-out one: a neutral in-place reaction, never a set-piece that drags a working
  // agent to the coffee machine, and never a phantom activeEvent. Finding #1: a cast that is
  // non-empty but missing its required actor is the same phantom-event class — refuse it too.
  const participants = pickParticipants(event, state.agents, state.externalStatus)
  if (participants.length === 0 || !hasRequiredActors(event, participants)) {
    fireInteractionReaction(store, eventId)
    return false
  }

  const cancelled = { value: false }
  // Register so startOfficeLife teardown can cancel this event's deferred callbacks.
  interactiveCancellers.add(cancelled)

  const epoch = beginEventEpoch()
  state.setActiveEvent(event)
  executeEvent(store, event, participants, cancelled, epoch)

  // Deregister once the event's lifetime (plus a margin past the longest deferred
  // handler step) has elapsed — keeps the Set from growing unbounded. The handle is
  // tracked so startOfficeLife teardown can clear it instead of leaving it pending.
  const deregTimer = setTimeout(() => {
    interactiveCancellers.delete(cancelled)
    interactiveDeregTimers.delete(deregTimer)
  }, event.duration + 15000)
  interactiveDeregTimers.add(deregTimer)

  return true
}

export function startOfficeLife(store) {
  // Guard against double-init (React StrictMode, HMR, missed cleanup).
  // Fully tear down ANY prior instance — including its timeInterval/timeEventInterval
  // and its cancellation flag. Previously only dailyTimer/rareTimer were module-level,
  // so a re-init without cleanup leaked the two setInterval loops and left the prior
  // instance's stale event callbacks firing (its `cancelled` flag never flipped).
  if (dailyTimer || rareTimer || timeInterval || timeEventInterval || seedUnsub) {
    if (activeCancelled) activeCancelled.value = true
    clearTimeout(dailyTimer)
    clearTimeout(rareTimer)
    clearInterval(timeInterval)
    clearInterval(timeEventInterval)
    if (seedUnsub) { seedUnsub(); seedUnsub = null }
    dailyTimer = rareTimer = timeInterval = timeEventInterval = null
    // Cancel any in-flight interactive events from the prior instance.
    for (const c of interactiveCancellers) c.value = true
    interactiveCancellers.clear()
    for (const t of interactiveDeregTimers) clearTimeout(t)
    interactiveDeregTimers.clear()
    // Cancelling the prior instance flips its `cancelled` flag, which makes every
    // pending executeEvent cleanup early-return WITHOUT releasing its participants.
    // Release them here so no agent is stranded `inGroupEvent: true` (frozen forever).
    releaseAllGroupEvents(store)
    // Hygiene reset (round 3): a new instance starts with no "live" event epoch. Not strictly
    // required for correctness (epochs only ever increase, so a stale prior-instance epoch can
    // never accidentally match a future one) but keeps the module state legible across restarts.
    liveEventEpoch = 0
    liveEventHadParticipant = false
  }

  // Shared cancellation flag — prevents stale event callbacks from firing after stop().
  // Tracked at module level so the next startOfficeLife() can cancel this instance.
  const cancelled = { value: false }
  activeCancelled = cancelled

  // Guard the setTimeout creation itself on `cancelled`. The reschedule call sits at the
  // BOTTOM of each callback (after the event work), so teardown can run between a
  // callback's top-of-body `cancelled` check and its reschedule — clearTimeout(dailyTimer)
  // then clears the OLD (already-fired) handle while the still-running callback proceeds
  // to setTimeout a NEW timer that teardown's clearTimeout never saw. That orphan would
  // fire 1-3 min later (harmless — its own cancelled check stops it — but it is a leaked
  // handle and reassigns the module-level dailyTimer). Checking `cancelled` here makes a
  // post-teardown reschedule a no-op, so no orphan timer is ever created.
  const scheduleDaily = () => {
    if (cancelled.value) return
    dailyTimer = setTimeout(() => {
      if (cancelled.value) return
      const state = store.getState()
      if (!state.isPaused && !state.activeEvent && floorTickAllowed(state)) {
        // Honesty gate: skip ungated work-claim events; draw an eligible SOCIAL/WORLD one instead.
        const event = pickEligibleEvent(eventsData.daily, state)
        if (event) fireWithCast(store, event, state, cancelled)
      }
      scheduleDaily()
    }, randomInterval(DAILY_EVENT_INTERVAL))
  }

  const scheduleRare = () => {
    if (cancelled.value) return
    rareTimer = setTimeout(() => {
      if (cancelled.value) return
      const state = store.getState()
      if (!state.isPaused && !state.activeEvent && floorTickAllowed(state)) {
        const event = pickEligibleEvent(eventsData.rare, state)
        if (event) fireWithCast(store, event, state, cancelled)
      }
      scheduleRare()
    }, randomInterval(RARE_EVENT_INTERVAL))
  }

  scheduleDaily()
  scheduleRare()

  // ─── Real-seeded triggers (living-office Phase 4) ───────────────────────────────
  // The causal real→event link the owner asked for ("沒有驅動任何一件事情"): a REAL signal
  // EDGE fires the matching coordinated event IMMEDIATELY (instead of only making it eligible for
  // the next random tick). Honesty-gated (same eventEligible), mutex'd (skip if activeEvent),
  // per-event cooldown'd (SEED_COOLDOWN_MS — a flapping signal can't spam, R4). Edge-detected on
  // the cheap tracked fields only; high-frequency position churn early-returns.
  const seedCooldown = {}
  let lastSeedAt = 0   // GLOBAL real-seed cooldown — keeps the causal layer RARE (calm-tech). A busy
                       // session fires many signal edges; without a global gate the office would be in
                       // perpetual event-mode (agents stuck gathering). At most one real-seed / window.
  const fireSeed = (state, eventId) => {
    if (state.isPaused || state.activeEvent) return
    const ev = EVENT_BY_ID[eventId]
    if (!ev || !eventEligible(ev, state)) return // signal must really be present (honesty double-check)
    const now = Date.now()
    if (now - lastSeedAt < SEED_COOLDOWN_MS) return                       // GLOBAL gate (anti event-spam)
    if (seedCooldown[eventId] && now - seedCooldown[eventId] < SEED_COOLDOWN_MS * 3) return // per-event
    // AVO-191: cast first, and bail BEFORE the cooldowns are stamped. An event that never fired
    // must not consume the anti-spam budget — otherwise a busy office silently suppresses the
    // next real signal edge for minutes on account of one that produced nothing.
    if (!fireWithCast(store, ev, state, cancelled)) return
    seedCooldown[eventId] = now
    lastSeedAt = now
  }
  seedUnsub = typeof store.subscribe === 'function' ? store.subscribe((state, prev) => {
    if (cancelled.value || !prev) return
    // AVO-106: co-editing pair overlay. PURE derived "show-while-true" state — computed BEFORE the
    // pause/activeEvent guard below (it is NOT a fired event: no mutex, no cooldown, no relocation).
    // Gated only on externalStatus IDENTITY change so it never runs on 60fps position ticks.
    if (state.externalStatus !== prev.externalStatus) {
      const pair = findSharedFilePair(state.externalStatus, Date.now(), PAIR_HUDDLE_WINDOW)
      if (pair) {
        const ext = state.externalStatus
        const file = fileBasename(ext[pair[0]]?.activeFile || ext[pair[1]]?.activeFile || '')
        state.setPairLink({ a: pair[0], b: pair[1], file })
      } else {
        state.setPairLink(null)
      }
    }
    // rem-honest-office-events review round 2, finding #2: a released participant (finding #3's
    // store.js release-on-real-status fix) or a deferred stage that abandons before locking anyone
    // (e.g. pm-all-meeting stage 2 when pm was already released) can leave `activeEvent` live over
    // an EMPTY scene — the same phantom-event class as finding #1, just reached mid-event instead
    // of at cast time. Only clear once the CURRENT epoch has ACTUALLY had a participant
    // (liveEventHadParticipant, maintained by beginEventEpoch/this block) — so a not-yet-locked
    // event (dog-visit/group-stretch's staggered first lock) is never mistaken for an abandoned
    // one. Round 3: reusing the same epoch counter as N1/N2 (rather than an `activeEvent` identity
    // check) means this auto-clear and the deferred-step/cleanup-timer guards always agree on
    // which fire is "live" — clearing here already invalidates every later step's epoch check.
    if (liveEventEpoch !== 0) {
      const anyInGroup = Object.values(state.agents || {}).some((a) => a?.inGroupEvent)
      if (anyInGroup) {
        liveEventHadParticipant = true
      } else if (liveEventHadParticipant) {
        liveEventEpoch = 0
        liveEventHadParticipant = false
        state.clearActiveEvent()
        if (state.clearReluctant) state.clearReluctant()
      }
    }
    // ── Seeded EVENTS below remain pause/mutex gated (they fire coordinated set-pieces). ──
    if (state.isPaused || state.activeEvent) return
    // mood edge → real block-streak / done-streak coordinated moment (cadence source #2). Mood is a
    // slow-moving distillation of real signals, so these are naturally infrequent.
    if (state.mood !== prev.mood) {
      if (state.mood === 'frustrated' || state.mood === 'stuck') fireSeed(state, 'dev-arch-disagree')
      else if (state.mood === 'smooth') fireSeed(state, 'eureka')
    }
    // real deploy: Ops just transitioned to done (cadence source #1)
    if (state.externalStatus?.ops?.status === 'done' && prev.externalStatus?.ops?.status !== 'done') {
      fireSeed(state, 'deploy-success')
    }
    // NOTE: the former `helpers-rise → standup` real-seed was REMOVED — SubagentStart fires often, and
    // `standup` gathers ALL agents, so it made the office perpetually clustered/frozen in a busy
    // session (regression). SubagentStart liveliness already shows via the helper-huddle sprites.
  }) : null

  // Update time every minute
  timeInterval = setInterval(() => {
    store.getState().updateTime()
  }, TIME_CHECK_INTERVAL)

  // ─── Time-linked events ──────────────────────────────────────────────
  // Check every minute for time-specific behaviors
  let lastTriggeredHour = -1
  timeEventInterval = setInterval(() => {
    if (cancelled.value) return
    const state = store.getState()
    if (state.isPaused || state.activeEvent) return
    const hour = state.hour
    if (hour === lastTriggeredHour) return
    lastTriggeredHour = hour

    const agentIds = Object.keys(state.agents)

    // 12:00-13:00 — Lunch nap: half the agents nap at desk.
    // Participates in the event mutex via setActiveEvent so a concurrent scheduled
    // event cannot re-lock the same agents while the nap is active. Without this,
    // the daily/rare schedulers could fire between the nap's setMultipleAgentGroupEvents
    // and its 45 s release, re-picking the already-locked nappers.
    if (hour === 12) {
      // AVO-194: nappers are drawn from AVAILABLE agents only. This filter used to be
      // `!inGroupEvent && Math.random() < 0.5` — externalStatus was never read, so at 12:00 an
      // agent that was really `working` or `blocked` was given behavior 'nap', a sleepy face and
      // a "lunch nap" bubble. That states something false about real work, which is the ADR-008
      // line and the same R1 hole AVO-191 closed for scheduled events.
      const nappers = agentIds.filter(
        (id) => isAgentAvailable(id, state.agents, state.externalStatus) && Math.random() < 0.5
      )
      // An empty cast means the nap does not happen — a NESTED guard, deliberately not an early
      // `return`. A return would be correct only while the hour blocks below stay mutually
      // exclusive with `hour === 12`; nesting does not depend on that invariant holding for the
      // next person who adds an unconditional tail to this tick.
      // One free agent IS a real cast — unlike `all` / `random-2-3`, a nap needs no group.
      if (nappers.length > 0) {
        // setActiveEvent sits BELOW the cast for the AVO-191 reason: activeEvent is the global
        // event mutex, so setting it for a nap with no nappers would block every later event for
        // the full 45s while nothing is shown.
        const lunchNapEvent = { id: 'lunch-nap', duration: 45000 }
        // Round 3 (N1/N2 class): lunch-nap has the SAME setActiveEvent-then-later-clearActiveEvent
        // shape as a catalog event, so it gets the same epoch protection — otherwise an early
        // finding-#2 abandonment-clear (all nappers released by a real status) followed by a
        // DIFFERENT event firing would let this stale 45s timer clobber that later event.
        const napEpoch = beginEventEpoch()
        store.getState().setActiveEvent(lunchNapEvent)
        store.getState().setMultipleAgentGroupEvents(
          nappers.map((id) => ({
            id,
            behavior: 'nap',
            expression: 'sleepy',
            bubble: eventBubble('lunch-nap'),
            groupTarget: null,
          }))
        )
        setTimeout(() => {
          if (cancelled.value) return
          // endEventEpochIfLive releases each still-in-group napper (clearAgentGroupEvent +
          // clearBubble pair — same as the hand-rolled loop this replaced) and clears
          // activeEvent/reluctant ONLY if this nap's epoch is still the live one.
          endEventEpochIfLive(store, napEpoch, nappers)
        }, 45000)
      }
    }

    // 14:00-14:30 — Post-lunch drowsiness: everyone gets sleepy expression.
    // Skip agents currently locked in a group event: officeLife owns behavior/
    // expression/bubble during a group event, and setAgentBehavior does NOT honour
    // inGroupEvent — applying 'tired' here would corrupt an in-progress meeting/
    // standup animation that straddles the 14:00 minute boundary (every other
    // behavior-touching path — applyExternalStatus, clearExternalStatus,
    // onWaypointReached, doSchedule, watchdog — guards on inGroupEvent for exactly
    // this reason). Snapshot the precise set made drowsy so the 30s release reverts
    // ONLY those agents — never an agent that organically picked a 'tired'
    // expression via getNextBehavior, and never one that has since joined a group
    // event.
    if (hour === 14) {
      const drowsyIds = []
      agentIds.forEach((id) => {
        const s = store.getState()
        // AVO-194 (third site, not recorded on the backlog row): this only guarded inGroupEvent,
        // so a genuinely working/blocked agent was painted 'tired'. Two harms, not one — a
        // fabricated emotional state (ADR-008), and the `null` bubble argument CLEARS whatever
        // that agent was saying, so a blocked agent loses its voice for the 30s window. The
        // status ring and name-pill are unaffected, which is what bounds the second harm.
        if (!isAgentAvailable(id, s.agents, s.externalStatus)) return
        s.setAgentBehavior(id, s.agents[id]?.behavior || 'typing', 'tired', null)
        drowsyIds.push(id)
      })
      setTimeout(() => {
        if (cancelled.value) return
        drowsyIds.forEach((id) => {
          const s = store.getState()
          const a = s.agents[id]
          // Only revert agents this handler made drowsy that are still drowsy and
          // not now in a group event — never clobber a group event or an organic 'tired'.
          if (a && !a.inGroupEvent && a.expression === 'tired') {
            s.setAgentBehavior(id, a.behavior, 'normal', null, { keepBubble: true })
          }
        })
      }, 30000)
    }

    // G2 (review round 4): tea-break and group-meeting both use the 'random-2-3' cast rule, and
    // with the round-4 fireWithCast mutex, whichever is checked FIRST always wins a same-tick
    // race — tea-break (checked first) permanently starved Friday's group-meeting social boost,
    // which never fired again after the mutex landed (`c238a30`/pre-mutex fired both; that
    // double-fire was itself the F1/N1 bug this branch closes, so firing both is not an option).
    // Decided by the orchestrator: Friday 15:00 hands its slot to group-meeting instead of
    // tea-break, rather than dropping either event. Tea-break keeps 10:00 every day and 15:00 on
    // every OTHER day.
    const day = new Date().getDay()
    const isFriday3pm = day === 5 && hour === 15
    if (hour === 10 || (hour === 15 && !isFriday3pm)) {
      const teaEvent = EVENT_BY_ID['tea-break']
      if (teaEvent) fireWithCast(store, teaEvent, state, cancelled)
    }

    // Friday 15:00 — Social boost group-meeting owns this slot (see above), replacing tea-break.
    if (isFriday3pm) {
      const meetEvent = EVENT_BY_ID['group-meeting']
      if (meetEvent) fireWithCast(store, meetEvent, state, cancelled)
    }
  }, TIME_CHECK_INTERVAL)

  return () => {
    cancelled.value = true
    clearTimeout(dailyTimer)
    clearTimeout(rareTimer)
    clearInterval(timeInterval)
    clearInterval(timeEventInterval)
    if (seedUnsub) { seedUnsub(); seedUnsub = null }
    dailyTimer = rareTimer = timeInterval = timeEventInterval = null
    // Cancel any in-flight interactive events so their deferred callbacks don't
    // fire against a torn-down store.
    for (const c of interactiveCancellers) c.value = true
    interactiveCancellers.clear()
    for (const t of interactiveDeregTimers) clearTimeout(t)
    interactiveDeregTimers.clear()
    // Flipping `cancelled` makes every pending executeEvent cleanup early-return
    // without releasing its participants. Release them directly so an unmount mid-event
    // never strands an agent `inGroupEvent: true` (doSchedule + watchdog both skip
    // in-group agents — the agent would freeze permanently).
    releaseAllGroupEvents(store)
    liveEventEpoch = 0
    liveEventHadParticipant = false
    // Only release the module-level flag if it still points at THIS instance —
    // a newer startOfficeLife() may have already replaced it.
    if (activeCancelled === cancelled) activeCancelled = null
  }
}

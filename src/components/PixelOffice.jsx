import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useOfficeStore } from '../systems/store'
import { getLightingOverlay, getOffHoursScene, hasFreshExplicitWork } from '../systems/lighting'
import { startAmbientSound } from '../systems/ambientSound'
import { startOfficeCalm } from '../systems/officeCalm.js'
import { startOfficeLife, triggerInteractiveEvent } from '../systems/officeLife'
import { startStatusIntegration } from '../inference/inferStatus'
import { startDesktopNotifier } from '../inference/desktopNotifier'
import { startIdleGapInference } from '../inference/idleGapInfer'
import { startWorkflowHandoffs } from '../inference/workflowHandoff'
import { juiceForEvent } from '../systems/eventJuice'
import { gateWaiting, GATE_SHEET_CAP } from '../systems/reviewGate'
import { themeOverlay, cappedThemeOpacity } from '../systems/theme'
import { SCENE, SIGNS } from '../systems/officePalette'
import { eventName, agentDisplayName, t, useLocale } from '../i18n'
import { fitBubbleText } from './BehaviorBubble.jsx'
import AgentCharacter from './AgentCharacter'
import PairLinkOverlay from './PairLink'
import HelperHuddles from './HelperHuddle'
import OfficePet from './OfficePet'
import NarrowRoster from './NarrowRoster'
import AgentInspector from './AgentInspector'
import OneShotSmil from './OneShotSmil.jsx'
import SceneAction from './SceneAction.jsx'
import ScenePaperStar from './ScenePaperStar.jsx'
import ScenePostcard from './ScenePostcard.jsx'
import CozyCardPreview from './CozyCardPreview.jsx'
import ErrorBoundary from './ErrorBoundary'
import { overlayFallback } from './OverlayNotice.jsx'
import { findInspectorOpener } from './inspectorFocus'
import { captureSceneCardInput } from '../systems/sceneCozy.js'
import { VISITOR_FEET_OFFSET, VISITOR_STOPS, buildVisitorRoute, measureRoute, sampleRoute, visitorDepthIndex } from '../systems/visitorRoutes.js'
import {
  Bookshelf, Plant, Couch, RoundTable, MeetingTable,
  CoffeeMachine, WaterCooler, GateBooth, WallWindow, Whiteboard,
  ServerRack, Clock, Printer, Rug, CoffeeCup, DeskLamp,
  moodToWeather,
} from './TopDownFurniture'

// Weather animation keyframes (#14) live in src/index.css and get bundled by
// Vite into the regular <link rel="stylesheet"> chain — moved out of the
// previous inline <style> tag so strict-CSP environments (corporate intranets
// with `style-src 'self'` and no `'unsafe-inline'`) can serve the office
// without dropping the animations on the floor (#27).

// ─── Sprint Kanban Board ─────────────────────────────────────────────────
// React.memo: PixelOffice re-renders on every minute/hour tick and every
// agentOrderSignature change. SprintKanban's props (x, y, doneCount) are
// unchanged on a clock tick, so memo skips re-building its ~25 SVG elements.
const SprintKanban = React.memo(function SprintKanban({ x, y, doneCount = 0 }) {
  const W = 78, H = 52
  const MAX_CELLS = 6  // 3 rows × 2 per row, leaves row 4 for overflow text
  const filled = Math.min(doneCount, MAX_CELLS)
  const overflow = doneCount > MAX_CELLS ? doneCount - MAX_CELLS : 0
  const todoCards = ['#F5A623', '#7F77DD', '#4A90D9']
  const doingCards = ['#1D9E75', '#E24B4A']
  return (
    <g>
      <rect x={x} y={y} width={W} height={H} rx={2} fill="#F8F4E8" stroke="#C8C0A8" strokeWidth="0.8" />
      {/* Header bar */}
      <rect x={x} y={y} width={W} height={10} rx={2} fill="#7070A0" opacity="0.9" />
      <text x={x + 28} y={y + 7.5} textAnchor="middle" fontSize="6" fill="white" fontFamily="monospace" fontWeight="bold">SPRINT</text>
      <text x={x + W - 4} y={y + 7.5} textAnchor="end" fontSize="6" fill="#FFE08A" fontFamily="monospace" fontWeight="bold">{doneCount}</text>
      {/* Column dividers */}
      <line x1={x + 26} y1={y + 10} x2={x + 26} y2={y + H} stroke="#D8D0C0" strokeWidth="0.6" />
      <line x1={x + 52} y1={y + 10} x2={x + 52} y2={y + H} stroke="#D8D0C0" strokeWidth="0.6" />
      {/* Column headers */}
      <text x={x + 13} y={y + 17} textAnchor="middle" fontSize="5.5" fill="#888" fontFamily="monospace">TODO</text>
      <text x={x + 39} y={y + 17} textAnchor="middle" fontSize="5.5" fill="#888" fontFamily="monospace">DOING</text>
      <text x={x + 65} y={y + 17} textAnchor="middle" fontSize="5.5" fill={filled > 0 ? '#2E7D32' : '#888'} fontFamily="monospace" fontWeight={filled > 0 ? 'bold' : 'normal'}>DONE</text>
      {/* TODO column: static colored task cards */}
      {todoCards.map((color, i) => (
        <rect key={i} x={x + 3} y={y + 20 + i * 8} width={20} height={6} rx={1} fill={color} opacity="0.25" />
      ))}
      {/* DOING column: static cards */}
      {doingCards.map((color, i) => (
        <rect key={i} x={x + 29} y={y + 20 + i * 8} width={20} height={6} rx={1} fill={color} opacity="0.35" />
      ))}
      {/* DONE column: fills dynamically — max 6 cells (3 rows × 2) */}
      {Array.from({ length: filled }).map((_, i) => (
        <rect key={i}
          x={x + 55 + (i % 2) * 9} y={y + 20 + Math.floor(i / 2) * 8}
          width={7} height={6} rx={1} fill="#4CAF50" opacity="0.75"
        />
      ))}
      {/* Row 4: overflow indicator when done count exceeds 6 */}
      {overflow > 0 && (
        <text x={x + 65} y={y + 47} textAnchor="middle" fontSize="4" fill="#2E7D32" fontFamily="monospace" fontWeight="bold">+{overflow}</text>
      )}
    </g>
  )
})

// ─── Flying Document Animation ──────────────────────────────────────────
function FlyingDocument({ fromPos, toPos, onComplete, subtle = false }) {
  const [progress, setProgress] = React.useState(0)
  const rafRef = React.useRef(null)
  const startRef = React.useRef(null)
  const onCompleteRef = React.useRef(onComplete)
  onCompleteRef.current = onComplete
  const DURATION = 800 // ms

  React.useEffect(() => {
    const animate = (timestamp) => {
      if (!startRef.current) startRef.current = timestamp
      const elapsed = timestamp - startRef.current
      const t = Math.min(1, elapsed / DURATION)
      setProgress(t)
      if (t < 1) {
        rafRef.current = requestAnimationFrame(animate)
      } else {
        onCompleteRef.current?.()
      }
    }
    rafRef.current = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(rafRef.current)
  }, []) // stable — onComplete stored in ref

  // Parabolic arc: x linear, y with arc
  const x = fromPos.x + (toPos.x - fromPos.x) * progress
  const arcHeight = -60 * Math.sin(progress * Math.PI)  // arc up
  const y = fromPos.y + (toPos.y - fromPos.y) * progress + arcHeight

  // Rotation + scale: subtle workflow handoffs use a calm 60° tilt with no scale
  // pulse (per AVO-105 design "畫面要清楚好懂、不過分花俏"). Organic handoffs from
  // officeLife keep the original 360° spin + 1→1.3→1 scale to read as celebratory.
  const rotation = subtle ? progress * 60 : progress * 360
  const scale = subtle ? 1 : (1 + Math.sin(progress * Math.PI) * 0.3)

  return (
    <g transform={`translate(${x}, ${y - 20})`} opacity={1 - progress * 0.3}>
      {/* Paper document */}
      <g transform={`rotate(${rotation * 0.3}, 0, 0) scale(${scale})`}>
        <rect x={-5} y={-6} width={10} height={12} rx={1} fill="white" stroke="#CCC" strokeWidth="0.5" />
        <line x1={-3} y1={-3} x2={3} y2={-3} stroke="#AAA" strokeWidth="0.5" />
        <line x1={-3} y1={-1} x2={3} y2={-1} stroke="#AAA" strokeWidth="0.5" />
        <line x1={-3} y1={1} x2={2} y2={1} stroke="#AAA" strokeWidth="0.5" />
        <line x1={-3} y1={3} x2={3} y2={3} stroke="#DDD" strokeWidth="0.5" />
      </g>
      {/* Sparkle trail — organic mode only; workflow handoffs stay clean */}
      {!subtle && progress > 0.1 && progress < 0.9 && (
        <>
          <circle cx={-8} cy={3} r={1.5} fill="#FFD700" opacity={0.6 * (1 - progress)} />
          <circle cx={-12} cy={6} r={1} fill="#FFD700" opacity={0.4 * (1 - progress)} />
        </>
      )}
    </g>
  )
}

function FlyingDocuments() {
  const handoffs = useOfficeStore(useShallow((s) => s.handoffs))
  const reducedMotion = useOfficeStore((s) => s.reducedMotion)

  if (reducedMotion) return null
  // Read agent positions via getState() rather than subscribing to s.agents.
  // A FlyingDocument animates a fixed arc between its from/to coords captured at
  // mount — it never needs live position updates. Subscribing to s.agents made
  // FlyingDocuments re-render on EVERY agent RAF position tick (~30fps per walking
  // agent) even when handoffs was empty. Now it re-renders only when handoffs
  // itself changes (a handful of times per minute).
  const agents = useOfficeStore.getState().agents
  return handoffs.map((h) => {
    const fromAgent = agents[h.from]
    const toAgent = agents[h.to]
    if (!fromAgent || !toAgent) return null
    const fromPos = fromAgent.targetPosition || fromAgent.position
    const toPos = toAgent.targetPosition || toAgent.position
    return (
      <FlyingDocument
        key={h.id}
        fromPos={fromPos}
        toPos={toPos}
        subtle={h.subtle}
        onComplete={() => useOfficeStore.getState().removeHandoff(h.id)}
      />
    )
  })
}

// The wall whiteboard's bounds: the board and everything drawn on it derive from these.
export const WHITEBOARD = Object.freeze({ x: 535, y: 300, w: 55, h: 40 })

export function EurekaStrokes({ progress }) {
  const bx = WHITEBOARD.x + 2, by = WHITEBOARD.y
  const line1Len = 40
  const line2Len = 35
  const line3Len = 25
  const circleLen = 50

  const line1Dash = line1Len * Math.min(1, progress * 4)
  const line2Dash = line2Len * Math.max(0, Math.min(1, (progress - 0.25) * 4))
  const line3Dash = line3Len * Math.max(0, Math.min(1, (progress - 0.5) * 4))
  const circleDash = circleLen * Math.max(0, Math.min(1, (progress - 0.7) * 3.33))

  return (
    <g pointerEvents="none" opacity={Math.min(1, progress * 3)}>
      <line x1={bx + 3} y1={by + 8} x2={bx + 43} y2={by + 15}
        stroke="#378ADD" strokeWidth="1.2" strokeLinecap="round"
        strokeDasharray={line1Len}
        strokeDashoffset={line1Len - line1Dash}
      />
      <line x1={bx + 5} y1={by + 20} x2={bx + 40} y2={by + 22}
        stroke="#E24B4A" strokeWidth="0.8" strokeLinecap="round"
        strokeDasharray={line2Len}
        strokeDashoffset={line2Len - line2Dash}
      />
      <line x1={bx + 8} y1={by + 28} x2={bx + 33} y2={by + 30}
        stroke="#1D9E75" strokeWidth="0.8" strokeLinecap="round"
        strokeDasharray={line3Len}
        strokeDashoffset={line3Len - line3Dash}
      />
      <circle cx={bx + 35} cy={by + 14} r={8}
        fill="none" stroke="#F5C842" strokeWidth="1" strokeLinecap="round"
        strokeDasharray={circleLen}
        strokeDashoffset={circleLen - circleDash}
      />
      {progress > 0.85 && (
        <text x={bx + 45} y={by + 10} fontSize="10" fill="#F5C842" fontWeight="bold"
          opacity={Math.min(1, (progress - 0.85) * 6.67)}>
          !
        </text>
      )}
    </g>
  )
}

export function WhiteboardAnimation() {
  const activeEvent = useOfficeStore(useShallow((s) => s.activeEvent))
  const [progress, setProgress] = React.useState(0)
  const rafRef = React.useRef(null)
  const startRef = React.useRef(null)

  // Reduced motion: no drawing at all, like the rest of the event juice; the bubbles carry the beat.
  const reducedMotion = useOfficeStore((s) => s.reducedMotion)
  const isEureka = activeEvent?.id === 'eureka' && !reducedMotion

  React.useEffect(() => {
    if (!isEureka) {
      setProgress(0)
      return
    }
    startRef.current = null
    const animate = (timestamp) => {
      if (!startRef.current) startRef.current = timestamp
      const t = Math.min(1, (timestamp - startRef.current) / 3000)
      setProgress(t)
      if (t < 1) rafRef.current = requestAnimationFrame(animate)
    }
    rafRef.current = requestAnimationFrame(animate)
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }
  }, [isEureka])

  if (!isEureka || progress === 0) return null

  return <EurekaStrokes progress={progress} />
}

// AVO-136 — event juice overlay. One-shot, capped particle bursts for RARE meaningful events only,
// rendered BENEATH no status element (it's a pointer-events-none cosmetic layer above the floor but
// it never occludes a ring/badge — particles are tiny ✦ that fade). `juiceForEvent` returns null
// under reduced-motion (motion fully disabled — the event's bubbles/behaviors still convey it) and
// for any non-juiced event, so this renders nothing at rest. Particles are keyed by event id so a
// NEW event remounts them (CSS animation replays once); within one event they don't re-fire.
export function EventJuice() {
  const activeEvent = useOfficeStore(useShallow((s) => s.activeEvent))
  const reducedMotion = useOfficeStore((s) => s.reducedMotion)
  const juice = juiceForEvent(activeEvent?.id, { reducedMotion })
  if (!juice) return null
  const ek = activeEvent.id
  if (juice.kind === 'confetti') {
    // deploy-success: a brief office-wide ✦ burst in the upper-centre, drifting up + fading.
    const cx = 360, cy = 130
    const hues = ['#F5C842', '#E24B4A', '#378ADD', '#1D9E75', '#9B59B6']
    return (
      <g pointerEvents="none" aria-hidden="true">
        {Array.from({ length: juice.count }).map((_, i) => (
          <text key={`${ek}-${i}`} x={cx + (i - juice.count / 2) * 9 + (i % 3 - 1) * 3} y={cy}
            fontSize="9" fill={hues[i % hues.length]} textAnchor="middle"
            style={{ animation: `office-confetti ${juice.durationMs}ms ease-out ${i * 40}ms both` }}>✦</text>
        ))}
      </g>
    )
  }
  // eureka: a small ✦ sparkle ring on the whiteboard.
  const cx = WHITEBOARD.x + WHITEBOARD.w / 2, cy = WHITEBOARD.y + WHITEBOARD.h / 2 + 3
  return (
    <g pointerEvents="none" aria-hidden="true">
      {Array.from({ length: juice.count }).map((_, i) => {
        const ang = (i / juice.count) * Math.PI * 2
        return (
          <text key={`${ek}-${i}`} x={cx + Math.cos(ang) * 15} y={cy + Math.sin(ang) * 12}
            fontSize="8" fill="#F5C842" textAnchor="middle"
            // fill-box: without it SVG scales around the scene origin and the mark flies off the board.
            style={{ animation: `office-sparkle ${juice.durationMs}ms ease-out ${i * 70}ms both`, transformBox: 'fill-box', transformOrigin: 'center' }}>✦</text>
        )
      })}
    </g>
  )
}

// Gate tray names: the box is GATE_LINE_WIDTH + 5 units wide and the text starts at x=3; SVG text does not wrap.
export const GATE_LINE_WIDTH = 63
let gateMeasureCtx = null
function measureGateLine(s) {
  if (typeof document === 'undefined') return [...s].length * 3.6
  if (gateMeasureCtx === null) {
    gateMeasureCtx = document.createElement('canvas').getContext('2d') || false
    // Measured at 10x the 3.6 font size (tiny canvas fonts round badly), in the page's own font.
    if (gateMeasureCtx) gateMeasureCtx.font = `36px ${getComputedStyle(document.body).fontFamily}`
  }
  return gateMeasureCtx ? gateMeasureCtx.measureText(s).width / 10 : [...s].length * 3.6
}
// The "inferred" marker is in the tray header once, so a name has the whole line. If it still
// does not fit (a CJK branch is twice as wide), the branch is cut in its middle: the role stays
// whole and the branch keeps both ends, which is what tells two agents apart.
export function gateTrayLine(name, measure = measureGateLine) {
  if (measure(name) <= GATE_LINE_WIDTH) return name
  const open = name.endsWith(')') ? name.lastIndexOf('(') : -1
  if (open >= 0) {
    const head = name.slice(0, open + 1)
    const branch = Array.from(name.slice(open + 1, -1))
    const cut = branch.indexOf('…')
    const mid = cut >= 0 ? cut : Math.ceil(branch.length / 2)
    const left = branch.slice(0, mid)
    const right = branch.slice(cut >= 0 ? mid + 1 : mid)
    const line = () => `${head}${left.join('')}…${right.join('')})`
    while (measure(line()) > GATE_LINE_WIDTH && left.length + right.length > 2) {
      if (left.length >= right.length) left.pop(); else right.shift()
    }
    if (measure(line()) <= GATE_LINE_WIDTH) return line()
  }
  return fitBubbleText(name, GATE_LINE_WIDTH, measure)
}

// Any cut can make two names read the same, so a name that is too wide wraps: the role on one
// line and the branch on the next. Only a line that is still too wide alone is cut.
export function gateTrayLines(name, measure = measureGateLine) {
  if (measure(name) <= GATE_LINE_WIDTH) return [name]
  const open = name.endsWith(')') ? name.lastIndexOf(' (') : -1
  if (open <= 0) return [gateTrayLine(name, measure)]
  return [fitBubbleText(name.slice(0, open), GATE_LINE_WIDTH, measure), gateTrayLine(name.slice(open + 1), measure)]
}

// AVO-107 — gate "waiting" in-tray. HONEST: driven SOLELY by per-agent `awaiting-approval` (an
// inferred "waiting on a human" signal — NOT a confirmed review queue), so copy = "waiting on you",
// styling is soft/inferred, and there is NO per-agent type glyph (only one optional global phase
// glyph from activeWorkflow). Pure overlay anchored at the gate desk — never relocates an agent
// (R1). Renders nothing when 0 wait; clears the SAME frame a waiter resolves (no phantom queue).
function GateWaitingTray() {
  const reducedMotion = useOfficeStore((s) => s.reducedMotion)
  const [open, setOpen] = React.useState(false)
  // AVO-159: subscribe to a cheap PRIMITIVE signature of only the gate-relevant state
  // (awaiting-approval agent ids + the active workflow — all `gateWaiting` reads). The tray then
  // re-renders only when that changes, not on every agent position tick. Behavior-identical.
  const gateSig = useOfficeStore((s) => {
    let ids = ''
    for (const id of Object.keys(s.agents)) if (s.agents[id]?.status === 'awaiting-approval') ids += id + ','
    return ids + '|' + (s.activeWorkflow || '')
  })
  const { count, names, phaseGlyph } = React.useMemo(() => {
    const s = useOfficeStore.getState()
    return gateWaiting(s.agents, s.activeWorkflow)
  }, [gateSig])
  React.useEffect(() => { if (count === 0 && open) setOpen(false) }, [count, open])
  const sceneScale = useOfficeStore((s) => s.sceneScale)
  if (count === 0) return null
  const ax = 116, ay = 70   // near WAYPOINTS.gate {100,80}, offset clear of the Gatekeeper sprite
  const sheets = Math.min(count, GATE_SHEET_CAP)
  const PHASE_GLYPH = { review: '🔍', ship: '🚀' }
  const label = t('chat.teamBlocked', 'Waiting on you')
  // One row per name, or two when the name wraps; a wrapped branch sits closer to its role.
  const trayRows = []
  let trayY = 12
  if (open) {
    for (const id of names) {
      gateTrayLines(agentDisplayName(id)).forEach((line, j) => {
        if (j > 0) trayY -= 2.5
        trayRows.push({ key: `${id}:${j}`, y: trayY, line })
        trayY += 7
      })
    }
  }
  const trayHeight = trayY - 5
  // Invisible hit square, 24 CSS px down to a 0.6 scale. It grows right and up, away from the Gatekeeper.
  const hit = Math.max(24, Math.min(40, 24 / (sceneScale > 0 ? sceneScale : 1)))
  return (
    <g>
      <g style={{ cursor: 'pointer', ...(reducedMotion ? {} : { animation: 'pet-pop 0.15s ease-out' }) }}
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}
        role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen((v) => !v) } }}
        aria-label={t('aria.gateWaiting', '{0} waiting on you — click for details').replace('{0}', String(count))}>
        <rect data-gate-hit="1" x={ax - 1} y={ay + 14 - hit} width={hit} height={hit} fill="transparent" />
        <rect x={ax} y={ay + 8} width={16} height={3} rx={1} fill="#8a6d4a" opacity={0.85} />
        {Array.from({ length: sheets }).map((_, i) => (
          <rect key={i} x={ax + 2 + i * 0.7} y={ay + 6 - i * 2} width={11} height={5} rx={0.5}
            fill="#fdfcf7" stroke="#cdbf9e" strokeWidth={0.4} opacity={0.9}
            transform={`rotate(${(i - 1) * 3} ${ax + 7} ${ay + 6})`} />
        ))}
        {phaseGlyph && <text x={ax + 8} y={ay + 4} fontSize="4" textAnchor="middle" aria-hidden="true">{PHASE_GLYPH[phaseGlyph]}</text>}
        {count > 1 && <text x={ax + 18} y={ay + 11} fontSize="5" fill="#6b5a3a" fontWeight="bold">{count}</text>}
      </g>
      {open && (
        <g transform={`translate(${ax - 2}, ${ay + 14})`}>
          <rect x={0} y={0} width={GATE_LINE_WIDTH + 5} height={trayHeight} rx={2} fill="#fffdf5" stroke="#cdbf9e" strokeWidth={0.5} />
          <text x={3} y={5.5} fontSize="4" fill="#6b5a3a" fontWeight="bold">{label} · {t('ui.gateInferred', 'inferred')}</text>
          {trayRows.map((row) => (
            <text key={row.key} x={3} y={row.y} fontSize="3.6" fill="#555">{row.line}</text>
          ))}
        </g>
      )}
    </g>
  )
}

// ─── Clock widget — isolates the per-minute subscription ──────────────────
// PixelOffice's full SVG tree (~1000 elements) is reconciled on every store change
// that hits one of its subscriptions. `minute` advances every 60s, `hour` only once
// per hour — so 59 of every 60 PixelOffice re-renders per hour were driven SOLELY by
// the minute hand. Isolating the `minute` (and `hour`) subscription into this tiny
// wrapper means PixelOffice no longer subscribes to `minute` at all: the minute tick
// now re-renders only this 1-element <Clock>, not the whole office. PixelOffice still
// subscribes to `hour` independently (NightSky / lighting / WallWindow need it).
// AVO-201: scales the alpha of the EXISTING halos/glows without adding a rect. scale === 1 (flag off,
// not quiet, weekday day) renders the children bare, so the markup is byte-identical to baseline.
function GlowScale({ scale, children }) {
  return scale === 1 ? <>{children}</> : <g opacity={scale} data-off-hours-glow={scale}>{children}</g>
}

function ClockWidget({ x, y, r }) {
  const hour = useOfficeStore((s) => s.hour)
  const minute = useOfficeStore((s) => s.minute)
  return <Clock x={x} y={y} r={r} hour={hour} minute={minute} />
}

// ─── Event visitors: shared-navigation routes (src/systems/visitorRoutes.js) ─────────
// Route built once per visit through the employees' navigation model (doors, corridors,
// furniture colliders) and walked at constant speed. `pos` is the FEET point; the sprite is
// drawn VISITOR_FEET_OFFSET above it so its shadow sits on the route. `onFeetY` lets the
// parent depth-sort the visitor among employees.
// Reduced motion: the visitor stands at one stop of its route (mid aisle / lounge table).
const VISITOR_REST = { boss: VISITOR_STOPS.boss[1], dog: VISITOR_STOPS.dog[4] }

function useVisitorWalk(role, durationMs, onFeetY) {
  const reducedMotion = useOfficeStore((s) => s.reducedMotion)
  const measured = React.useMemo(() => measureRoute(buildVisitorRoute(VISITOR_STOPS[role])), [role])
  const rest = React.useMemo(() => ({ ...VISITOR_REST[role], dx: 1 }), [role])
  const [pos, setPos] = React.useState(() => sampleRoute(measured, 0))
  // Start time lives in a ref: when the parent re-orders this keyed visitor for depth, React 19
  // dev StrictMode re-runs effects on the move (same trap AgentCharacter documents); a local
  // `start` would restart the walk from the entrance every time.
  const startRef = React.useRef(null)
  // Report the spawn point once, before first paint, so the first frame is already depth-sorted.
  // Once only: a StrictMode move re-run must not snap the depth back to the spawn point.
  const spawnReportedRef = React.useRef(false)
  React.useLayoutEffect(() => {
    if (spawnReportedRef.current) return
    spawnReportedRef.current = true
    onFeetY?.(reducedMotion ? rest.y : sampleRoute(measured, 0).y)
  }, [measured, onFeetY, reducedMotion, rest])
  React.useEffect(() => {
    if (reducedMotion) { onFeetY?.(rest.y); return undefined }
    let raf = null
    const animate = (timestamp) => {
      if (startRef.current === null) startRef.current = timestamp
      const t = Math.min(1, (timestamp - startRef.current) / durationMs)
      const p = sampleRoute(measured, t)
      setPos(p)
      onFeetY?.(p.y)
      if (t < 1) raf = requestAnimationFrame(animate)
    }
    raf = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(raf)
  }, [measured, durationMs, onFeetY, reducedMotion, rest])
  return reducedMotion ? rest : pos
}

// ─── Boss character that walks through during boss-visit event ─────────
function WalkingBoss({ onFeetY }) {
  const pos = useVisitorWalk('boss', 9000, onFeetY)
  const flip = pos.dx < 0 ? ' scale(-1, 1)' : ''

  return (
    <g transform={`translate(${pos.x}, ${pos.y - VISITOR_FEET_OFFSET.boss}) scale(1.35)${flip}`} data-visitor="boss" pointerEvents="none">
      {/* Boss shadow */}
      <ellipse cx={0} cy={12} rx={8} ry={3} fill="rgba(0,0,0,0.15)" />
      {/* Boss body — suit */}
      <rect x={-6} y={-4} width={12} height={14} rx={2} fill="#2C3E50" />
      {/* Tie */}
      <line x1={0} y1={-2} x2={0} y2={6} stroke="#C0392B" strokeWidth="1.5" />
      {/* Head */}
      <circle cx={0} cy={-10} r={6} fill="#F5D0A9" />
      {/* Hair (slicked back) */}
      <path d="M-6,-12 Q0,-18 6,-12" fill="#333" />
      {/* Glasses */}
      <line x1={-5} y1={-11} x2={5} y2={-11} stroke="#333" strokeWidth="0.8" />
      <circle cx={-3} cy={-11} r={2.5} fill="none" stroke="#333" strokeWidth="0.8" />
      <circle cx={3} cy={-11} r={2.5} fill="none" stroke="#333" strokeWidth="0.8" />
      {/* Serious expression */}
      <line x1={-2} y1={-8} x2={2} y2={-8} stroke="#8B6548" strokeWidth="0.8" />
      {/* Clipboard */}
      <rect x={6} y={-2} width={6} height={8} rx={1} fill="#C8A060" stroke="#A08040" strokeWidth="0.5" />
      <line x1={7} y1={1} x2={11} y2={1} stroke="#666" strokeWidth="0.5" />
      <line x1={7} y1={3} x2={10} y2={3} stroke="#666" strokeWidth="0.5" />
    </g>
  )
}

// ─── Dog that runs around during dog-visit event ──────────────────────
function OfficeDog({ onFeetY }) {
  const still = useOfficeStore((s) => s.reducedMotion)
  const pos = useVisitorWalk('dog', 18000, onFeetY)
  const flip = pos.dx < 0 ? ' scale(-1, 1)' : ''

  return (
    <g transform={`translate(${pos.x}, ${pos.y - VISITOR_FEET_OFFSET.dog}) scale(1.35)${flip}`} data-visitor="dog" pointerEvents="none">
      <ellipse cx={0} cy={6} rx={5} ry={2} fill="rgba(0,0,0,0.1)" />
      {/* Body */}
      <ellipse cx={0} cy={0} rx={8} ry={5} fill="#C8964E" />
      {/* Head */}
      <circle cx={8} cy={-3} r={4.5} fill="#D4A860" />
      {/* Ear */}
      <ellipse cx={10} cy={-7} rx={2.5} ry={3} fill="#A07838" />
      {/* Eye */}
      <circle cx={10} cy={-4} r={1} fill="#333" />
      {/* Nose */}
      <circle cx={12} cy={-2} r={1} fill="#333" />
      {/* Tail (wagging) */}
      <line x1={-7} y1={-2} x2={-12} y2={-6} stroke="#C8964E" strokeWidth="2" strokeLinecap="round">
        {!still && <animateTransform attributeName="transform" type="rotate"
          values="-10 -7 -2;10 -7 -2;-10 -7 -2" dur="0.4s" repeatCount="indefinite" />}
      </line>
      {/* Legs (bouncing) */}
      <line x1={-4} y1={4} x2={-5} y2={8} stroke="#A07838" strokeWidth="1.5" strokeLinecap="round">
        {!still && <animate attributeName="y2" values="8;6;8" dur="0.3s" repeatCount="indefinite" />}
      </line>
      <line x1={4} y1={4} x2={5} y2={8} stroke="#A07838" strokeWidth="1.5" strokeLinecap="round">
        {!still && <animate attributeName="y2" values="6;8;6" dur="0.3s" repeatCount="indefinite" />}
      </line>
    </g>
  )
}

// Sorts IN PLACE — the sole caller passes a freshly-allocated Object.values()
// array it does not retain, so the previous defensive `[...agents]` copy spread
// that throwaway array a second time for nothing. Sorting the input directly is
// safe given the single known call site (the agentList useMemo below).
function sortByY(agents) {
  return agents.sort((a, b) => {
    // AVO-159: key on current position.y (matches getAgentOrderSignature) so the re-sort trigger
    // and the actual paint order use the same value.
    const ay = (a.position || a.targetPosition || {}).y || 0
    const by = (b.position || b.targetPosition || {}).y || 0
    return ay - by
  })
}

// ─── Growth system helpers ────────────────────────────────────────────────
const GROWTH_LEVELS = [0, 1, 3, 6] // min daily done count for level 0..3

function growthLevel(count) {
  let lvl = 0
  for (let i = 0; i < GROWTH_LEVELS.length; i++) if (count >= GROWTH_LEVELS[i]) lvl = i
  return lvl
}

// ─── Personalized desk with character-specific items ─────────────────────
// React.memo: each PersonalDesk renders ~80 SVG elements. PixelOffice re-renders
// on every minute/hour tick and every agentOrderSignature change (an agent
// walking), none of which alter a desk's props. Without memo all 7 desks
// re-execute on every such render. The ops desk's onDeployClick is stabilized
// with useCallback in PixelOffice so its identity stays constant across renders.
const PersonalDesk = React.memo(function PersonalDesk({ x, y, label, color, variant, coffeeCount = 0, stickyCount = 0, booksCount = 0, onDeployClick, labelScale = 1 }) {
  const W = 60, H = 38
  return (
    <g>
      {/* Desk label (character name) — POINT 2: counter-scaled so "whose desk" stays legible
          when shrunk (esp. at idle, when the floating name tag is hidden). */}
      <ScaledText x={x} y={y - H / 2 - 4} scale={labelScale} textAnchor="middle" fontSize="6" fill={color} fontFamily="monospace" fontWeight="bold" opacity="0.7">{label}</ScaledText>

      {/* Chair */}
      <rect x={x - 10} y={y + H / 2 + 2} width={20} height={14} rx={7} fill="#444" opacity="0.6" />

      {/* Desk surface */}
      <rect x={x - W / 2} y={y - H / 2} width={W} height={H} rx={2} fill="#B8864E" />
      <rect x={x - W / 2 + 2} y={y - H / 2 + 2} width={W - 4} height={H - 4} rx={1} fill="#C89860" />
      {/* Front edge */}
      <rect x={x - W / 2} y={y + H / 2 - 3} width={W} height={3} rx={1} fill="#A07040" />

      {/* Monitor */}
      <rect x={x - 13} y={y - H / 2 + 2} width={26} height={16} rx={2} fill="#1a2a3a" />
      <rect x={x - 11} y={y - H / 2 + 4} width={22} height={12} rx={1} fill="#2d5a7e" />
      {/* Screen content lines */}
      <line x1={x - 9} y1={y - H / 2 + 7} x2={x + 5} y2={y - H / 2 + 7} stroke="#4af" strokeWidth="0.8" opacity="0.5" />
      <line x1={x - 9} y1={y - H / 2 + 10} x2={x + 8} y2={y - H / 2 + 10} stroke="#4fa" strokeWidth="0.8" opacity="0.4" />
      <line x1={x - 9} y1={y - H / 2 + 13} x2={x + 2} y2={y - H / 2 + 13} stroke="#fa4" strokeWidth="0.8" opacity="0.5" />

      {/* ─── Character-specific desk items ─── */}
      {variant === 'pm' && (
        <g>
          {/* Sticky notes */}
          <rect x={x + 14} y={y - 6} width={8} height={8} fill="#FFE066" opacity="0.9" />
          <rect x={x + 16} y={y - 8} width={8} height={8} fill="#FF9E9E" opacity="0.8" />
          <rect x={x + 12} y={y + 4} width={8} height={8} fill="#A8E6CF" opacity="0.8" />
          {/* Pen holder */}
          <rect x={x - 24} y={y - 4} width={6} height={8} rx={1} fill="#666" />
        </g>
      )}
      {variant === 'arch' && (
        <g>
          {/* Blueprint roll */}
          <rect x={x + 14} y={y - 2} width={14} height={4} rx={2} fill="#8888CC" opacity="0.7" />
          <circle cx={x + 14} cy={y} r={2} fill="#9999DD" />
          {/* Compass / protractor */}
          <circle cx={x - 22} cy={y + 2} r={5} fill="none" stroke="#888" strokeWidth="0.8" opacity="0.6" />
        </g>
      )}
      {variant === 'dev' && (
        <g>
          {/* Extra monitors! */}
          <rect x={x + 14} y={y - H / 2 + 4} width={14} height={10} rx={1} fill="#1a2a3a" />
          <rect x={x + 15} y={y - H / 2 + 5} width={12} height={8} rx={0.5} fill="#1a3a2a" />
          {/* Coffee cups everywhere */}
          <CoffeeCup x={x - 26} y={y - 2} />
          <CoffeeCup x={x - 26} y={y + 8} steaming={false} />
          {growthLevel(coffeeCount) >= 1 && <CoffeeCup x={x + 20} y={y + 8} />}
        </g>
      )}
      {variant === 'qa' && (
        <g>
          {/* Magnifying glass */}
          <circle cx={x + 20} cy={y + 2} r={6} fill="rgba(255,200,100,0.1)" stroke="#BA7517" strokeWidth="1.2" />
          <line x1={x + 24} y1={y + 6} x2={x + 28} y2={y + 10} stroke="#BA7517" strokeWidth="1.8" strokeLinecap="round" />
          {/* Checklist */}
          <rect x={x - 28} y={y - 4} width={12} height={14} rx={1} fill="#F5F0E0" stroke="#CCC" strokeWidth="0.5" />
          <line x1={x - 26} y1={y - 1} x2={x - 19} y2={y - 1} stroke="#5CB88A" strokeWidth="0.8" />
          <line x1={x - 26} y1={y + 2} x2={x - 19} y2={y + 2} stroke="#5CB88A" strokeWidth="0.8" />
          <line x1={x - 26} y1={y + 5} x2={x - 22} y2={y + 5} stroke="#E24B4A" strokeWidth="0.8" />
        </g>
      )}
      {variant === 'ops' && (
        <g>
          {/* Big red deploy button */}
          <SceneAction name="deploy" labelKey="aria.deployAria" fallback="Press the office deploy button (animation only, deploys nothing)"
            onActivate={(e) => { e.stopPropagation(); onDeployClick?.() }}>
            <circle cx={x + 20} cy={y + 4} r={11} fill="transparent" />
            <circle cx={x + 20} cy={y + 4} r={7} fill="#CC3333" stroke="#AA2222" strokeWidth="1" />
            <circle cx={x + 20} cy={y + 3} r={5} fill="#E24B4A" />
            <text x={x + 20} y={y + 5} textAnchor="middle" fontSize="3.5" fill="white" fontFamily="monospace" fontWeight="bold">GO</text>
          </SceneAction>
          {/* Terminal */}
          <rect x={x - 28} y={y - 2} width={12} height={8} rx={1} fill="#1a1a1a" />
          <line x1={x - 26} y1={y + 1} x2={x - 20} y2={y + 1} stroke="#0f0" strokeWidth="0.6" opacity="0.8" />
          <line x1={x - 26} y1={y + 3} x2={x - 22} y2={y + 3} stroke="#0f0" strokeWidth="0.6" opacity="0.5" />
        </g>
      )}
      {variant === 'res' && (
        <g>
          {/* Stack of books */}
          <rect x={x + 14} y={y - 2} width={12} height={3} rx={0.5} fill="#E24B4A" opacity="0.8" />
          <rect x={x + 13} y={y + 1} width={14} height={3} rx={0.5} fill="#378ADD" opacity="0.8" />
          <rect x={x + 15} y={y + 4} width={10} height={3} rx={0.5} fill="#1D9E75" opacity="0.8" />
          <rect x={x + 12} y={y + 7} width={15} height={3} rx={0.5} fill="#7F77DD" opacity="0.8" />
          {/* Open notebook */}
          <rect x={x - 28} y={y - 2} width={14} height={10} rx={1} fill="#F5F0E0" stroke="#DDD" strokeWidth="0.5" />
          <line x1={x - 21} y1={y - 2} x2={x - 21} y2={y + 8} stroke="#DDD" strokeWidth="0.5" />
        </g>
      )}
      {variant === 'designer' && (
        <g>
          {/* iPad with color palette on screen */}
          <rect x={x + 13} y={y - H / 2 + 2} width={14} height={20} rx={2} fill="#1a1a2a" stroke="#E8688A" strokeWidth="0.8" />
          <rect x={x + 14} y={y - H / 2 + 4} width={12} height={15} rx={1} fill="#2a1a2a" />
          {/* Color swatches on iPad */}
          <circle cx={x + 17} cy={y - H / 2 + 8}  r={2.5} fill="#E8688A" opacity="0.9" />
          <circle cx={x + 22} cy={y - H / 2 + 8}  r={2.5} fill="#F5C6D6" opacity="0.9" />
          <circle cx={x + 17} cy={y - H / 2 + 14} r={2.5} fill="#C850A0" opacity="0.9" />
          <circle cx={x + 22} cy={y - H / 2 + 14} r={2.5} fill="#FFE4F0" opacity="0.9" />
          {/* Color swatch fan on desk */}
          <rect x={x - 28} y={y + 2} width={8} height={2} rx={0.5} fill="#E8688A" opacity="0.8" />
          <rect x={x - 28} y={y + 5} width={8} height={2} rx={0.5} fill="#C850A0" opacity="0.8" />
          <rect x={x - 28} y={y + 8} width={8} height={2} rx={0.5} fill="#F5C6D6" opacity="0.8" />
          <rect x={x - 27} y={y}     width={10} height={2} rx={0.5} fill="#FFE4F0" opacity="0.8" />
          {/* Thin design ruler */}
          <rect x={x - 28} y={y - 6} width={14} height={2} rx={0.5} fill="#bbb" opacity="0.6" />
        </g>
      )}

      {/* Extra coffee cups from behavior */}
      {variant !== 'dev' && growthLevel(coffeeCount) >= 1 && <CoffeeCup x={x + 20} y={y + 6} />}
      {growthLevel(coffeeCount) >= 2 && <CoffeeCup x={x + 24} y={y - 2} steaming={false} />}

      {/* Growth system: sticky notes accumulate near monitor (max 3) */}
      {growthLevel(stickyCount) >= 1 && (
        <rect x={x + 10} y={y - 18 + 2} width={6} height={6} fill="#FFE066" opacity="0.7" transform={`rotate(-4, ${x + 13}, ${y - 13})`} />
      )}
      {growthLevel(stickyCount) >= 2 && (
        <rect x={x + 3} y={y - 18 + 2} width={6} height={6} fill="#FF9E9E" opacity="0.65" transform={`rotate(6, ${x + 6}, ${y - 13})`} />
      )}
      {growthLevel(stickyCount) >= 3 && (
        <rect x={x - 5} y={y - 18 + 2} width={6} height={6} fill="#A8E6CF" opacity="0.6" transform={`rotate(-3, ${x - 2}, ${y - 13})`} />
      )}

      {/* Growth system: book stack below monitor (max 3) */}
      {growthLevel(booksCount) >= 1 && (
        <rect x={x - 12} y={y + 12} width={9} height={2.5} rx={0.5} fill="#E24B4A" opacity="0.6" />
      )}
      {growthLevel(booksCount) >= 2 && (
        <rect x={x - 13} y={y + 9.5} width={10} height={2.5} rx={0.5} fill="#378ADD" opacity="0.6" />
      )}
      {growthLevel(booksCount) >= 3 && (
        <rect x={x - 11} y={y + 7} width={8} height={2.5} rx={0.5} fill="#1D9E75" opacity="0.6" />
      )}
    </g>
  )
})

// ─── Night sky visible through windows ───────────────────────────────────────
// React.memo: PixelOffice re-renders every minute (the `minute` clock tick). NightSky's
// only prop is `hour` — its ~20-element SVG tree changes solely when `hour` crosses the
// 6/19 day-night boundary. Memo skips the rebuild on the 59 of 60 minute-ticks per hour
// where `hour` is unchanged.
const NightSky = React.memo(function NightSky({ hour, still = false }) {
  if (hour >= 6 && hour < 19) return null

  return (
    <g pointerEvents="none">
      {/* (Removed: the moon + star fields that were clipped to the former NORTH-WALL windows at
          y143 — those windows were on an interior partition and have been removed. The exterior
          windows keep their own built-in WallWindow night stars.) */}

      {/* Entrance windows stars */}
      <clipPath id="window-clip-entrance">
        <rect x={20} y={16} width={40} height={24} rx={1} />
        <rect x={74} y={16} width={40} height={24} rx={1} />
      </clipPath>
      <g clipPath="url(#window-clip-entrance)">
        <circle cx={35} cy={22} r={0.7} fill="#FFF" opacity={still ? 0.35 : 0.5}>
          {!still && <animate attributeName="opacity" values="0.5;0.2;0.5" dur="2.3s" repeatCount="indefinite" />}
        </circle>
        <circle cx={50} cy={28} r={0.5} fill="#FFF" opacity={still ? 0.25 : 0.4}>
          {!still && <animate attributeName="opacity" values="0.4;0.1;0.4" dur="2.8s" repeatCount="indefinite" />}
        </circle>
        <circle cx={88} cy={24} r={0.8} fill="#FFF" opacity={still ? 0.4 : 0.6}>
          {!still && <animate attributeName="opacity" values="0.6;0.2;0.6" dur="1.9s" repeatCount="indefinite" />}
        </circle>
      </g>
    </g>
  )
})

// Static desk positions matching WAYPOINTS — defined outside component to avoid re-creation
const DESK_DATA = [
  { id: 'pm',   x: 140, y: 240, label: 'PM',     color: '#378ADD', variant: 'pm' },
  { id: 'arch', x: 260, y: 240, label: 'Arch',    color: '#7F77DD', variant: 'arch' },
  { id: 'qa',   x: 400, y: 220, label: 'QA',      color: '#BA7517', variant: 'qa' },
  { id: 'res',  x: 520, y: 220, label: 'Research', color: '#5DCAA5', variant: 'res' },
  { id: 'dev',      x: 340, y: 340, label: 'Dev',      color: '#1D9E75', variant: 'dev' },
  { id: 'ops',      x: 460, y: 340, label: 'Ops',      color: '#D85A30', variant: 'ops' },
  { id: 'designer', x: 140, y: 360, label: 'Design',   color: '#E8688A', variant: 'designer' },
]
const DESK_IDS = DESK_DATA.map(({ id }) => id)

// AVO-159: paint-order signature keys on the agent's CURRENT position.y (snaps at waypoint
// arrival), not targetPosition.y (set at waypoint start). Both are O(handful)/walk, but keying on
// position.y matches sortByY below (same key) so the rendered z-order and the re-sort trigger stay
// consistent. position is always present; targetPosition is the early/fallback.
function getAgentOrderSignature(agents) {
  return Object.keys(agents).map((id) => {
    const y = agents[id]?.position?.y ?? agents[id]?.targetPosition?.y ?? 0
    return `${id}|${Math.round(y)}`
  })
}

// Static SVG grid lines — pre-built once to avoid re-creating 103 elements per render
const GRID_LINES = (() => {
  const lines = []
  for (let i = 0; i < 29; i++) {
    lines.push(<line key={`h${i}`} x1="10" y1={163 + i * 8} x2="598" y2={163 + i * 8} stroke="#000" strokeWidth="0.5" />)
  }
  for (let i = 0; i < 74; i++) {
    lines.push(<line key={`v${i}`} x1={10 + i * 8} y1="163" x2={10 + i * 8} y2="399" stroke="#000" strokeWidth="0.5" />)
  }
  return lines
})()

// The office scene is authored at a FIXED 800×560 (every desk/home/waypoint is a hardcoded
// movementSystem coordinate, so it can't be reflowed to portrait). The office is the PRIMARY view
// at EVERY size — scaled to fit via SVG `meet`. The roster is an OPTIONAL manual toggle
// (store.rosterMode), never an automatic size-based switch, so the office always leads and the
// list is just an extra glanceable lens the user can opt into.
export const SCENE_W = 800
export const SCENE_H = 560

// POINT 2: the office renders with preserveAspectRatio="xMidYMid meet", so its on-screen scale
// is the SMALLER of the width/height fit ratios — that is what shrinks every in-scene label when
// the office is docked small. AgentCharacter counter-scales labels by 1/this. Pure for unit test.
// A zero/NaN box (pre-layout) returns 1 → no counter-scaling until a real measurement lands.
export function computeSceneScale(rectW, rectH) {
  if (!(rectW > 0) || !(rectH > 0)) return 1
  return Math.min(rectW / SCENE_W, rectH / SCENE_H)
}

// POINT 2: render a <text> counter-scaled around its OWN anchor (x,y), so secondary in-scene
// labels (zone names, desk nameplates) stay legible as the office shrinks. Scaling around the
// text's own anchor keeps it positioned exactly where the plain <text> sat. At scale 1 it is
// byte-identical to a plain <text x y>. Pure presentation; never intercepts pointer events.
function ScaledText({ x, y, scale, children, ...rest }) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale}) translate(${-x}, ${-y})`} pointerEvents="none">
      <text x={x} y={y} {...rest}>{children}</text>
    </g>
  )
}

// How long the machine's BUSY reply stays up. Covers the longest steam wisp (1.6s + 0.3s delay).
const COFFEE_BUSY_MS = 2000

// AVO-193: a tea-break click that cannot be served used to do nothing at all — `pickParticipants`
// finds no honest cast (AVO-191), and unlike the deploy button and the whiteboard, `tea-break` has
// no INTERACTION_REACTOR entry, so not even a bubble fired. The machine now answers for itself.
// This does NOT alter the refusal: the feedback hangs off the falsy return, so no agent is moved,
// no status is written and no activeEvent is invented — the machine just says it cannot serve you.
function CoffeeCorner() {
  const reducedMotion = useOfficeStore((s) => s.reducedMotion)
  // One counter does both jobs: >0 means "showing", and the change remounts the steam so a second
  // click restarts the animation instead of watching the first one finish.
  const [busyKey, setBusyKey] = useState(0)

  useEffect(() => {
    if (!busyKey) return undefined
    const timer = setTimeout(() => setBusyKey(0), COFFEE_BUSY_MS)
    return () => clearTimeout(timer)
  }, [busyKey])

  const onClick = useCallback(() => {
    if (triggerInteractiveEvent(useOfficeStore, 'tea-break')) {
      setBusyKey(0) // a real break started — the set-piece is the feedback
      return
    }
    setBusyKey((k) => k + 1)
  }, [])

  return (
    <SceneAction name="coffee" labelKey="aria.coffeeAria" fallback="Call a coffee break at the coffee machine" onActivate={onClick}>
      <rect x={16} y={442} width={26} height={32} fill="transparent" />
      <CoffeeMachine x={20} y={445} busy={busyKey > 0} busyKey={busyKey} reducedMotion={reducedMotion} />
    </SceneAction>
  )
}

// Small wall-mounted framed picture — pure decor (Slice 2 hallway gallery). Zero status signal.
function FramedArt({ x, y, w = 24, h = 16, hue = '#8888AA', o = 1 }) {
  return (
    <g pointerEvents="none" opacity={o}>
      <rect x={x} y={y} width={w} height={h} rx={1} fill="#6B5335" />
      <rect x={x + 2} y={y + 2} width={w - 4} height={h - 4} rx={0.5} fill={hue} opacity="0.75" />
      <rect x={x + 2} y={y + 2} width={w - 4} height={3} fill="#fff" opacity="0.14" />
    </g>
  )
}

// First-run hint (AVO-243): the same box, with lines that say why the office is empty.
const HINT_LINE_MAX = 304  // the 318-unit inner box less a 7-unit margin on each side

let hintMeasureCtx = null
function measureHintLine(s) {
  if (typeof document !== 'undefined' && hintMeasureCtx === null) {
    hintMeasureCtx = document.createElement('canvas').getContext('2d') || false
    if (hintMeasureCtx) hintMeasureCtx.font = '8px monospace'  // the second line's own font
  }
  if (hintMeasureCtx) return hintMeasureCtx.measureText(s).width
  let w = 0
  for (const ch of s) w += ch.codePointAt(0) > 0x2e7f ? 8 : 4.8
  return w
}

function connectionHintLines(health, measure) {
  if (health?.skipped?.otherProject > 0) {
    // The count is of recent status files, which may be from a session that has since ended,
    // so the line speaks of signals, not of activity.
    const title = t('hint.otherFolder', 'Agent signals are coming from another folder')
    if (!health.watching) return [title, t('hint.otherFolderUnnamed', 'This office watches a different folder')]
    const line = t('hint.otherFolderWatching', 'This office watches: {0}')
    const name = fitBubbleText(health.watching, HINT_LINE_MAX - measure(line.replace('{0}', '')), measure)
    return [title, line.replace('{0}', () => name)]
  }
  if (health?.skipped?.futureClock > 0) {
    return [
      t('hint.clockAhead', "A session's clock is ahead of this computer"),
      t('hint.clockAheadDetail', 'Its status is hidden until the clocks agree'),
    ]
  }
  return [t('hint.noConnection'), t('hint.noConnectionCommand', 'npx github:KbWen/agent-virtual-office setup')]
}

export function ConnectionHint({ health, offline = false, reducedMotion, measure = measureHintLine }) {
  const [title, detail] = connectionHintLines(offline ? null : health, measure)
  return (
    <g className={reducedMotion ? '' : 'animate-pulse'} pointerEvents="none" data-connection-hint="1">
      <rect x="240" y="14" width="320" height="40" rx="9" fill="#241d15" opacity="0.68" />
      <rect x="241" y="15" width="318" height="38" rx="8" fill="none" stroke="#f3ead0" strokeOpacity="0.28" />
      <text x="400" y="30" textAnchor="middle" fontSize="9.5" fill="#fff6dc" fontFamily="monospace" fontWeight="bold">
        {title}
      </text>
      <text x="400" y="43" textAnchor="middle" fontSize="8" fill="#ead9a6" fontFamily="monospace">
        {detail}
      </text>
    </g>
  )
}

// Optional overlays fail on their own; the office, status and attention bar stay up.
function ContainedPet() {
  const officePet = useOfficeStore((s) => s.officePet)
  return <ErrorBoundary fallback={null} resetKey={officePet}><OfficePet /></ErrorBoundary>
}

function ContainedInspector() {
  const selectedAgent = useOfficeStore((s) => s.selectedAgent)
  const clearSelectedAgent = useOfficeStore((s) => s.clearSelectedAgent)
  const fallback = selectedAgent ? overlayFallback({
    titleKey: 'errors.inspectorFailed', title: 'The agent inspector could not be shown',
    onClose: clearSelectedAgent, opener: () => findInspectorOpener(document, selectedAgent), userOpened: true,
  }) : null
  return <ErrorBoundary fallback={fallback} resetKey={selectedAgent}><AgentInspector /></ErrorBoundary>
}

export default function PixelOffice({ animationQuality = 'full', mode = 'full' }) {
  // Only re-render PixelOffice when agent IDs change, not on every property update.
  // AgentCharacter subscribes to its own agent state independently.
  const agentOrderSignature = useOfficeStore(useShallow((s) => getAgentOrderSignature(s.agents)))
  // Targeted selector — only re-renders when desk-item counts change, not on every
  // agent tick. The three growth items (coffee/sticky/books) are read in ONE flat
  // selector instead of three: a separate useShallow per item ran the selector and
  // allocated a 7-element array three times per store setState. One selector → one
  // allocation. Layout: [coffee×7, sticky×7, books×7].
  const deskItemCounts = useOfficeStore(useShallow((s) => {
    const out = []
    for (const id of DESK_IDS) out.push(s.agents[id]?.deskItemCount?.coffee || 0)
    for (const id of DESK_IDS) out.push(s.agents[id]?.deskItemCount?.sticky || 0)
    for (const id of DESK_IDS) out.push(s.agents[id]?.deskItemCount?.books || 0)
    return out
  }))
  // Subscribe to the ledger reference (changes only on a done event or day rollover),
  // then sum in a memo. The previous inline `Object.values().reduce()` selector re-ran
  // the reduction on EVERY store mutation — every RAF position tick, every behavior
  // change — even though the done-count only changes a few times per minute.
  const dailyDoneCounts = useOfficeStore(useShallow((s) => s.dailyDoneLedger?.counts))
  const totalDoneToday = useMemo(
    () => Object.values(dailyDoneCounts || {}).reduce((sum, c) => sum + c, 0),
    [dailyDoneCounts]
  )
  const hour = useOfficeStore((s) => s.hour)
  // `minute` is intentionally NOT subscribed here — ClockWidget owns that subscription
  // so the per-minute tick re-renders only the clock, not PixelOffice's whole SVG tree.
  const activeEvent = useOfficeStore(useShallow((s) => s.activeEvent))
  const activeWorkflow = useOfficeStore((s) => s.activeWorkflow)
  const hasEverReceivedStatus = useOfficeStore((s) => s.hasEverReceivedStatus)
  const officeHealth = useOfficeStore((s) => s.officeHealth)
  const apiOffline = useOfficeStore((s) => s.integrationHealth?.state === 'offline')
  // Weather follows team mood. `mood` is a string enum so primitive equality is
  // fine — no useShallow needed. `reducedMotion` toggles only on user-pref change
  // or pause/resume, so the cost of a wide PixelOffice re-render on those is OK.
  const mood = useOfficeStore((s) => s.mood)
  const reducedMotion = useOfficeStore((s) => s.reducedMotion)
  const weatherEffects = useOfficeStore((s) => s.weatherEffects)
  const lightingEnabled = useOfficeStore((s) => s.lightingEnabled)
  const weather = moodToWeather(mood)
  // #45: WallWindow's reducedMotion prop ONLY governs the WeatherOverlay animation. Feed it the
  // OR of the accessibility pref and the user weather toggle so disabling either renders weather
  // as static decoration (no per-frame rain/cloud/lightning) — the documented CPU-spike fix.
  const weatherReduced = reducedMotion || !weatherEffects
  const lang = useLocale() // re-render on language switch so hint text updates
  const [cardInput, setCardInput] = useState(null)
  const openSceneCard = useCallback(() => {
    setCardInput(captureSceneCardInput(useOfficeStore.getState(), lang))
  }, [lang])
  const closeSceneCard = useCallback(() => setCardInput(null), [])

  useEffect(() => {
    const cleanup = startOfficeLife(useOfficeStore)
    return cleanup
  }, [])

  useEffect(() => {
    const cleanup = startStatusIntegration(useOfficeStore)
    return cleanup
  }, [])

  useEffect(() => startOfficeCalm(useOfficeStore), [])

  // AVO-122: ambient soundscape engine. Subscribes to the store but creates NO audio until the
  // user opts in via the ⚙ toggle (autoplay-safe; off by default). cleanup tears down the ctx.
  useEffect(() => {
    const cleanup = startAmbientSound(useOfficeStore)
    return cleanup
  }, [])

  useEffect(() => {
    // Desktop notifications (#8): blocked >30s + tab hidden + permission granted → notify.
    // Permission is requested via the ControlPanel 🔔 button — this just starts the
    // poll loop which is a no-op until permission lands.
    const cleanup = startDesktopNotifier(useOfficeStore)
    return cleanup
  }, [])

  useEffect(() => {
    // Idle-gap inference (#C): working+45s gap → thinking; blocked+90s gap → awaiting-approval.
    // Closes Pixel Agents' admitted heuristic gap; the inferred statuses are pre-registered
    // in classify.js STATUS_TABLE and flow through decideBehavior normally.
    const cleanup = startIdleGapInference(useOfficeStore)
    return cleanup
  }, [])

  useEffect(() => {
    // Workflow handoff arrows (AVO-105): when activeWorkflow flips between phases
    // (e.g. /plan → /implement), fire a subtle paper-document arc between the
    // role pair that semantically owns that handoff (arch → dev for plan→implement).
    // Subtle variant (no sparkle, calm rotation) per "clear and not flashy" brief.
    const cleanup = startWorkflowHandoffs(useOfficeStore)
    return cleanup
  }, [])

  // Memoize agent list — re-sort only when the order signature changes (an agent's
  // id set or rounded-y changes), NOT on every property update. `agentOrderSignature`
  // is derived from Object.keys(s.agents), so the agent id set it represents is exactly
  // Object.keys(getState().agents) — sort those values directly. The previous code
  // round-tripped each signature entry through `.split('|', 1)[0]` to recover the id it
  // had just joined in; that split allocated a throwaway array per agent every time the
  // signature changed. `agentOrderSignature` stays in the dep array (it is the precise
  // change trigger); the body just no longer parses it.
  const agentList = useMemo(
    () => sortByY(Object.values(useOfficeStore.getState().agents)),
    [agentOrderSignature]
  )
  // Event-visitor depth: index into agentList where the visitor is painted. Updated only when
  // the visitor's feet cross an employee's feet line, so it re-renders a handful of times.
  // Paint order of agentList is the source of truth; y values are read LIVE (agentList is memoised
  // on order, so its objects' positions can be stale).
  const agentIdsRef = React.useRef([])
  agentIdsRef.current = agentList.map((a) => a.id)
  const [visitorDepth, setVisitorDepth] = useState(0)
  const reportVisitorFeet = useCallback((feetY) => {
    const live = useOfficeStore.getState().agents
    const ys = agentIdsRef.current.map((id) => (live[id]?.position || live[id]?.targetPosition || {}).y || 0)
    const band = visitorDepthIndex(ys, feetY)
    setVisitorDepth((prev) => (prev === band ? prev : band))
  }, [])
  // Single memo derives all three id→count maps from the flat selector array.
  // The flat layout is [coffee×N, sticky×N, books×N] where N = DESK_IDS.length.
  const { coffeeCountMap, stickyCountMap, booksCountMap } = useMemo(() => {
    const n = DESK_IDS.length
    const coffee = {}, sticky = {}, books = {}
    for (let i = 0; i < n; i++) {
      const id = DESK_IDS[i]
      coffee[id] = deskItemCounts[i] || 0
      sticky[id] = deskItemCounts[n + i] || 0
      books[id] = deskItemCounts[2 * n + i] || 0
    }
    return { coffeeCountMap: coffee, stickyCountMap: sticky, booksCountMap: books }
  }, [deskItemCounts])
  const lightOverlay = getLightingOverlay(hour)
  // AVO-201: real-clock quiet night/weekend. Quiet truth comes only from AVO-199 (officeCalm.mode);
  // all inputs are primitives so this adds no per-frame work. Flag off → neutral scene = baseline.
  const weekday = useOfficeStore((s) => s.weekday)
  const calmMode = useOfficeStore((s) => s.officeCalm?.mode)
  const offHoursEnabled = useOfficeStore((s) => s.experienceFlags?.offHoursEnabled === true)
  const freshWork = useOfficeStore((s) => offHoursEnabled && hasFreshExplicitWork(s.externalStatus))
  // High contrast removes the treatment as soon as the preference changes, not at the next render.
  const [contrastMore, setContrastMore] = useState(() => typeof window !== 'undefined'
    && !!window.matchMedia?.('(prefers-contrast: more)')?.matches)
  useEffect(() => {
    const mq = offHoursEnabled && window.matchMedia?.('(prefers-contrast: more)')
    if (!mq?.addEventListener) return
    const sync = () => setContrastMore(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [offHoursEnabled])
  const { blindFraction, glowScale } = getOffHoursScene({
    hour, weekday, calmMode, lightingEnabled, reducedMotion, contrastMore, offHoursEnabled,
  })
  // Flag off keeps today's hour-only chip; flag on additionally needs fresh explicit work.
  const showOvertime = hour >= 22 && (!offHoursEnabled || freshWork)
  // AVO-123: theme tint grade. Composes ON TOP of the lighting tint, beneath the agent/status layer.
  // cappedThemeOpacity enforces the per-theme cap + the summed (theme+lighting) budget so the scene
  // is never washed out. Default theme → opacity 0 → no rect.
  const themeId = useOfficeStore((s) => s.theme)
  const themeGrade = themeOverlay(themeId)
  const themeTintOpacity = cappedThemeOpacity(themeGrade.opacity, lightingEnabled ? lightOverlay.opacity : 0)

  // Stable handler for the ops desk's deploy button — a fresh inline arrow on
  // every render would defeat PersonalDesk's React.memo for the ops desk.
  const handleDeployClick = useCallback(
    () => triggerInteractiveEvent(useOfficeStore, 'deploy-success'),
    []
  )

  // Panel mode: auto-adapt viewBox to container shape
  const isPanel = mode === 'panel'
  const containerRef = useRef(null)
  const svgRef = useRef(null)
  const [panelViewBox, setPanelViewBox] = useState('60 155 540 260')
  // Office is the primary view at every size; the roster is an opt-in MANUAL toggle (not size-based).
  const rosterMode = useOfficeStore((s) => s.rosterMode)
  useEffect(() => {
    if (rosterMode || isPanel) setCardInput(null)
  }, [rosterMode, isPanel])
  // POINT 2: publish the office's live `meet` scale so AgentCharacter can counter-scale labels.
  const setSceneScale = useOfficeStore((s) => s.setSceneScale)
  // POINT 2: read it back too, to counter-scale the top event/workflow banner (its text is tiny).
  const sceneScale = useOfficeStore((s) => s.sceneScale)
  // Keep the top event/workflow banner (a single fontSize-9 pill) at a constant readable on-screen
  // size (~1.4× native) as the office shrinks. No overlap concern (one banner at the top edge), so
  // a simple target/clamp; it scales around its top-centre so it grows downward.
  const bannerScale = Math.min(2, Math.max(1, 1.4 / (sceneScale > 0 ? sceneScale : 1)))
  // Secondary labels (zone names, desk nameplates) — keep legible at a constant ~1.6× native on
  // screen as the office shrinks (capped so a tiny office doesn't blow them up). At desktop the
  // scale is ~1, so the wide view is essentially unchanged.
  const labelTextScale = Math.min(2.4, Math.max(1, 1.6 / (sceneScale > 0 ? sceneScale : 1)))

  const updateViewBox = useCallback(() => {
    if (!isPanel) return
    const el = containerRef.current
    if (!el) return
    const { clientWidth: w, clientHeight: h } = el
    if (w === 0 || h === 0) return
    const ratio = w / h
    // Panel (compact embed): its own intentional crops per container shape.
    const M = 20  // margin to prevent edge clipping of agents
    if (ratio < 1) setPanelViewBox(`${100 - M} ${130 - M} ${400 + M * 2} ${400 + M * 2}`)
    else if (ratio < 1.6) setPanelViewBox(`${60 - M} ${140 - M} ${540 + M * 2} ${340 + M * 2}`)
    else setPanelViewBox(`${60 - M} ${155 - M} ${540 + M * 2} ${260 + M * 2}`)
  }, [isPanel])

  // Only PANEL mode adapts its viewBox to the embed shape. The default office does NOT measure or
  // auto-switch — its view is a manual toggle (rosterMode) — which also means there is no resize-
  // driven state that could get stuck when the embedded preview throttles rAF/ResizeObserver.
  useEffect(() => {
    if (!isPanel) return
    const el = containerRef.current
    if (!el) return
    updateViewBox()
    const ro = new ResizeObserver(() => updateViewBox())
    ro.observe(el)
    const onWinResize = () => updateViewBox()
    window.addEventListener('resize', onWinResize)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', onWinResize)
    }
  }, [updateViewBox, isPanel])

  // POINT 2: measure the default office's live on-screen scale (rendered svg box vs native
  // 800×560) and publish it so agent labels can counter-scale and stay readable as the office
  // shrinks. Direct measure (NO rAF wrapper) — the responsive saga showed rAF-driven measuring
  // sticks under the embedded webview's throttle. Panel mode keeps its own crops, so it does not
  // measure (labels there render native, unchanged). Depends on rosterMode because the svg is
  // unmounted while the roster widget shows — re-running re-attaches the observer on toggle-back.
  useEffect(() => {
    if (isPanel || rosterMode) return
    const el = svgRef.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      setSceneScale(computeSceneScale(r.width, r.height))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    // Self-heal poll: this embedded webview (Antigravity preview) throttles ResizeObserver and
    // the window 'resize' event on a LIVE pane drag — the initial observe fires, but a later
    // resize can leave sceneScale stale, so labels render at the wrong (often tiny) size. A
    // setInterval is clamped but never suspended like rAF/RO, so it re-measures and the scale
    // can't stay wrong for more than ~0.6s. setSceneScale no-ops when the value is unchanged,
    // so this poll is free except on an actual size change.
    const poll = setInterval(measure, 600)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
      clearInterval(poll)
      // NOTE: deliberately do NOT reset sceneScale to 1 here. On a roster↔office toggle the
      // fresh effect's measure() overwrites it on remount, and the roster view ignores it — a
      // reset would only flash labels to native size for one frame before re-measuring.
    }
  }, [isPanel, rosterMode, setSceneScale])

  const viewBox = isPanel ? panelViewBox : '0 0 800 560'
  // #47: publish the active viewBox (minX, minY, width, height) so overlays stay inside the VISIBLE
  // scene in BOTH default (0 0 800 560) and panel (cropped) modes — a hardcoded 800×560 clamp would
  // target the wrong edges in panel mode: bubbles clip the crop's sides, and the inspector card and
  // the bubble flip use the crop's top (2026-09-19 review, REV-01/02).
  const setSceneBounds = useOfficeStore((s) => s.setSceneBounds)
  useEffect(() => {
    const parts = viewBox.split(/\s+/).map(Number)
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      setSceneBounds(parts[0], parts[1], parts[2], parts[3])
    }
  }, [viewBox, setSceneBounds])
  // Full-office mode must fit the whole authored 800x560 scene inside the available pane.
  // Let the SVG viewport take the container box and rely on `meet` so wide panes letterbox
  // horizontally instead of cropping the entrance/lounge edges.
  const svgClassName = isPanel ? 'w-full h-full' : 'w-full h-full'

  const svgElement = (
    <svg
      role="region"
      aria-label={t('aria.office', 'Virtual office')}
      ref={svgRef}
      viewBox={viewBox}
      xmlns="http://www.w3.org/2000/svg"
      className={svgClassName}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <filter id="bubble-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#000" floodOpacity="0.12" />
        </filter>
        {/* Night-time gradients (defined once, referenced by id) */}
        {DESK_DATA.map((d) => (
          <radialGradient key={`scr-${d.id}`} id={`scr-${d.id}`} cx="50%" cy="30%" r="60%">
            <stop offset="0%" stopColor="#4af" stopOpacity="0.10" />
            <stop offset="60%" stopColor="#4af" stopOpacity="0.03" />
            <stop offset="100%" stopColor="#4af" stopOpacity="0" />
          </radialGradient>
        ))}
        <radialGradient id="mtg-light" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFE8B0" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#FFE8B0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lounge-light" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFD090" stopOpacity="0.07" />
          <stop offset="100%" stopColor="#FFD090" stopOpacity="0" />
        </radialGradient>
        {/* AVO-125: warm desk-lamp ground pool — ONE shared gradient reused by all 7 desks.
            #FFE0A0 is a lamp-warmth hue OUTSIDE STATUS_COLORS (paler / lower-chroma than the
            working ring #EF9F27), so a floor pool can never be misread as a status ring. */}
        <radialGradient id="lamp-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFE0A0" stopOpacity="0.14" />
          <stop offset="55%" stopColor="#FFD890" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#FFD890" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ═══ BACKGROUND ═══ */}
      <rect width="800" height="560" fill={SCENE.background} />

      {/* ═══ ZONE FLOORS ═══ */}
      {/* Entrance + Hallway (top, one continuous space) */}
      <rect x="10" y="10" width="588" height="128" fill={SCENE.floors.hallway} rx="2" />
      {/* Main Office — floor colour from src/systems/officePalette.js (SCENE.floors.mainOffice). */}
      <rect x="10" y="163" width="588" height="236" fill={SCENE.floors.mainOffice} />
      {/* Meeting Room */}
      <rect x="623" y="10" width="167" height="408" fill={SCENE.floors.meeting} />
      {/* Lounge */}
      <rect x="10" y="419" width="446" height="131" fill={SCENE.floors.lounge} />
      {/* Research */}
      <rect x="464" y="419" width="326" height="131" fill={SCENE.floors.research} />

      {/* ═══ THICK WALLS (with depth for windows/clock) ═══ */}
      {/* North wall (entrance/hallway ↔ main office, 25px thick) */}
      <rect x="10" y="138" width="588" height="25" fill={SCENE.wallFace} />
      <rect x="10" y="160" width="588" height="3" fill={SCENE.wallEdge} opacity={SCENE.wallEdgeOpacity} />
      {/* South wall (main office ↔ lounge/research, 20px thick) */}
      <rect x="10" y="399" width="588" height="20" fill={SCENE.wallFace} />
      <rect x="10" y="399" width="588" height="3" fill={SCENE.wallEdge} opacity={SCENE.wallEdgeOpacity} />
      {/* East wall (main office ↔ meeting room, 25px thick) */}
      <rect x="598" y="10" width="25" height="408" fill={SCENE.wallFace} />
      <rect x="598" y="10" width="3" height="408" fill={SCENE.wallEdge} opacity={SCENE.wallEdgeOpacity} />
      {/* Lounge ↔ Research divider */}
      <rect x="456" y="419" width="8" height="131" fill={SCENE.wallFace} />

      {/* ═══ NORTH WALL (interior partition: hallway ↔ main office) ═══ */}
      {/* No sky-windows here — this is an INTERIOR wall (the hallway is on the other side, NOT the
          outside), so the previous "night sky through the window" was architecturally wrong
          (owner, 2026-06-27). Interior-wall decor instead: framed pictures + the wall clock. */}
      {/* Dimmed (o=0.7): these sit inside the agents' working-room visual field, so the decor
          whispers and never competes with status legibility (UX review). */}
      <FramedArt x={228} y={142} w={26} h={17} hue="#AD927A" o={0.7} />
      <FramedArt x={430} y={142} w={26} h={17} hue="#C9B07F" o={0.7} />
      {/* Clock mounted on north wall — own subscription so the minute tick doesn't
          re-render the whole office */}
      <ClockWidget x={540} y={150} r={10} />

      {/* ═══ DOOR OPENINGS (cut through thick walls) ═══ */}
      {/* Entrance → Main Office (north wall) */}
      <rect x="88" y="138" width="52" height="25" fill={SCENE.floors.mainOffice} />
      <rect x="86" y="138" width="3" height="25" fill={SCENE.doorPost} />
      <rect x="139" y="138" width="3" height="25" fill={SCENE.doorPost} />
      {/* Main Office → Lounge (south wall, centered at x≈240) */}
      <rect x="213" y="399" width="55" height="20" fill={SCENE.floors.lounge} />
      <rect x="211" y="399" width="3" height="20" fill={SCENE.doorPost} />
      <rect x="267" y="399" width="3" height="20" fill={SCENE.doorPost} />
      {/* Main Office → Research (south wall, centered at x≈535) */}
      <rect x="508" y="399" width="55" height="20" fill={SCENE.floors.research} />
      <rect x="506" y="399" width="3" height="20" fill={SCENE.doorPost} />
      <rect x="562" y="399" width="3" height="20" fill={SCENE.doorPost} />
      {/* Main Office → Meeting Room (east wall) */}
      <rect x="598" y="185" width="25" height="50" fill={SCENE.floors.meeting} />
      <rect x="598" y="183" width="25" height="3" fill={SCENE.doorPost} />
      <rect x="598" y="234" width="25" height="3" fill={SCENE.doorPost} />

      {/* ═══ WALKING CORRIDORS ═══ */}
      <g opacity={SCENE.corridorOpacity}>
        <rect x="10" y="280" width="588" height="16" fill={SCENE.corridorTint} />
        <rect x="68" y="163" width="20" height="236" fill={SCENE.corridorTint} />
        <rect x="540" y="163" width="20" height="236" fill={SCENE.corridorTint} />
      </g>

      {/* Floor grid (static, pre-built outside component) */}
      <g opacity={SCENE.floorGridOpacity}>
        {GRID_LINES}
      </g>

      {/* Outer walls */}
      <rect x="0" y="0" width="800" height="10" fill={SCENE.outerFrame} />
      <rect x="0" y="550" width="800" height="10" fill={SCENE.outerFrame} />
      <rect x="0" y="0" width="10" height="560" fill={SCENE.outerFrame} />
      <rect x="790" y="0" width="10" height="560" fill={SCENE.outerFrame} />

      {/* ═══ ENTRANCE ═══ */}
      <WallWindow x={18} y={14} w={44} h={28} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      <WallWindow x={72} y={14} w={44} h={28} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      {/* Slice 2: fill the long windowless gap above the gate (owner: 窗戶位置) */}
      <WallWindow x={158} y={14} w={40} h={28} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      <GateBooth x={100} y={90} />
      <Plant x={170} y={50} />
      <rect x={65} y={120} width={70} height={12} rx={2} fill="#9B8B6B" opacity="0.7" />
      <text x={100} y={129} textAnchor="middle" fontSize="6.5" fill="#C8A878" fontFamily="monospace" opacity="0.85">WELCOME</text>

      {/* ═══ HALLWAY (connecting entrance to meeting room) ═══ */}
      <WallWindow x={250} y={14} w={44} h={28} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      <WallWindow x={350} y={14} w={44} h={28} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      <WallWindow x={450} y={14} w={44} h={28} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      <WallWindow x={550} y={14} w={44} h={28} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      {/* Notice board */}
      <rect x={220} y={55} width={50} height={35} rx={2} fill="#8B7355" stroke="#6B5335" strokeWidth="1" />
      <rect x={223} y={58} width={10} height={7} fill="#FFE066" />
      <rect x={236} y={58} width={10} height={7} fill="#FF9E9E" />
      <rect x={223} y={68} width={10} height={7} fill="#A8E6CF" />
      <rect x={236} y={68} width={10} height={7} fill="#87CEEB" />
      {!isPanel && <ScenePostcard onOpen={openSceneCard} sceneScale={sceneScale} />}
      <text x={245} y={87} textAnchor="middle" fontSize="6" fill="#8B7355" fontFamily="monospace" opacity="0.7">NOTICE</text>
      {/* Coat rack */}
      <line x1={400} y1={50} x2={400} y2={80} stroke="#6B5335" strokeWidth="2" />
      <circle cx={400} cy={47} r={3} fill="#6B5335" />
      <line x1={393} y1={55} x2={407} y2={55} stroke="#6B5335" strokeWidth="1.5" />
      {/* Slice 2: hallway enrichment — a small framed-art gallery on the wall (high, above the
          y50–80 overflow-agent band so it never sits behind a visiting agent), a balancing plant in
          the top-right corner, and a reception water cooler tucked clear of OVERFLOW_POSITIONS
          (max x≈540). All pure decor, zero status signal. */}
      <FramedArt x={310} y={18} hue="#C08A6A" />
      <FramedArt x={500} y={18} hue="#C98FA8" />
      <Plant x={558} y={48} />
      <WaterCooler x={582} y={50} />

      {/* Night sky visible through windows */}
      <NightSky hour={hour} still={reducedMotion} />

      {/* ═══ MAIN OFFICE ═══ */}
      {/* SHIP IT poster on north wall interior */}
      <rect x={15} y={170} width={50} height={28} rx={2} fill="#F5F0E0" stroke="#CCC" strokeWidth="0.8" />
      <text x={40} y={184} textAnchor="middle" fontSize="7" fill="#7F77DD" fontFamily="monospace">SHIP IT</text>
      <text x={40} y={194} textAnchor="middle" fontSize="6" fill="#888" fontFamily="monospace">everyday</text>

      {/* Sprint Kanban board on north wall, planning area (clear of door at x=88-140) */}
      <SprintKanban x={160} y={165} doneCount={totalDoneToday} />

      {/* Team area labels — faint opacity-0.4 BACKGROUND text that sits among the desks. Left at
          native size (NOT counter-scaled): enlarging them collides with the desk nameplates in the
          dense desk cluster (跑版). The desk nameplates below carry the readable "who sits here".
          Calm stationery pass: one ink colour for all three; ENGINEERING alone carries the short
          accent rule and a readable opacity (the room's single visual signature). PLANNING/REVIEW
          stay at their faint 0.4: PLANNING sits ON the sprint board and REVIEW beside the
          Researcher tag, so making them readable prints over both. No letter-spacing on
          ENGINEERING either — tracking widened it under the Developer name tag. Anchors unchanged. */}
      <text x={200} y={200} textAnchor="middle" fontSize="7" fill={SIGNS.ink} fontFamily="monospace" opacity={SIGNS.faintOpacity}>PLANNING</text>
      <text x={460} y={200} textAnchor="middle" fontSize="7" fill={SIGNS.ink} fontFamily="monospace" opacity={SIGNS.faintOpacity}>REVIEW</text>
      <text x={400} y={310} textAnchor="middle" fontSize="7" fill={SIGNS.ink} fontFamily={SIGNS.font} fontWeight="600" opacity={SIGNS.signatureOpacity}>ENGINEERING</text>
      <path d="M392 314.5h16" stroke={SIGNS.accent} strokeWidth="1.5" opacity={SIGNS.signatureOpacity} />

      {/* Personalized desks */}
      {DESK_DATA.map((d) => (
        <PersonalDesk
          key={d.id}
          x={d.x} y={d.y}
          label={d.label}
          color={d.color}
          variant={d.variant}
          coffeeCount={coffeeCountMap[d.id] || 0}
          stickyCount={stickyCountMap[d.id] || 0}
          booksCount={booksCountMap[d.id] || 0}
          onDeployClick={d.id === 'ops' ? handleDeployClick : undefined}
          labelScale={labelTextScale}
        />
      ))}

      {/* Whiteboard (left of east wall) — clickable triggers eureka */}
      <SceneAction name="whiteboard" labelKey="aria.whiteboardAria" fallback="Tap the whiteboard for an office moment"
        onActivate={() => triggerInteractiveEvent(useOfficeStore, 'eureka')}>
        <Whiteboard {...WHITEBOARD} />
      </SceneAction>
      <Plant x={575} y={385} />
      <Plant x={22} y={290} />

      {/* ═══ MEETING ROOM ═══ */}
      <ScaledText x={705} y={26} scale={labelTextScale} textAnchor="middle" fontSize="8" fill="#7070A0" fontFamily="monospace" opacity="0.7">MEETING</ScaledText>
      <Rug x={634} y={70} w={150} h={120} color="#7070A0" />
      <MeetingTable x={705} y={162} w={100} h={60} />
      <Plant x={630} y={55} />
      <WallWindow x={632} y={14} w={44} h={26} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      <WallWindow x={696} y={14} w={44} h={26} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      <WallWindow x={744} y={14} w={40} h={26} hour={hour} weather={weather} reducedMotion={weatherReduced} blind={blindFraction} />
      {/* Wall clock (a meeting room has one) — own minute subscription via ClockWidget, mounted IN
          the solid east-divider wall below the door (like the north-wall clock), beside the nook. */}
      <ClockWidget x={610} y={300} r={7} />
      {/* Breakout nook — fills the previously-empty lower meeting room (owner: 更多物件) with an
          informal corner: rug + couch + coffee table + plants. Pure decor (zero status signal →
          honesty-safe). The lower meeting room is never a pathfinding target (agents enter only for
          MEETING_CHAIRS up top), so no OBSTACLE_RECTS entry is needed (accepted-clipping policy). */}
      <Rug x={634} y={300} w={150} h={104} color="#8C8398" />
      <Couch x={646} y={316} width={74} color="#B97A4E" />
      <RoundTable x={683} y={382} r={17} />
      <Plant x={770} y={306} />
      <Plant x={644} y={390} />

      {/* ═══ RESEARCH ═══ */}
      <ScaledText x={700} y={432} scale={labelTextScale} textAnchor="middle" fontSize="7" fill="#6060A0" fontFamily="monospace" opacity="0.7">RESEARCH</ScaledText>
      {/* Bookshelves along south outer wall, away from door */}
      <Bookshelf x={470} y={440} width={65} rows={2} />
      <Bookshelf x={625} y={440} width={65} rows={2} />
      <Bookshelf x={700} y={440} width={65} rows={2} />
      <ServerRack x={770} y={442} />
      <Plant x={788} y={540} />

      {/* ═══ LOUNGE ═══ */}
      <ScaledText x={120} y={432} scale={labelTextScale} textAnchor="middle" fontSize="7" fill="#507050" fontFamily="monospace" opacity="0.7">LOUNGE</ScaledText>
      <Rug x={50} y={440} w={180} h={95} color="#507050" />
      <Couch x={55} y={450} width={90} color="#B97A4E" />
      <RoundTable x={175} y={490} r={22} />
      {!isPanel && <ScenePaperStar x={175} y={487} reducedMotion={reducedMotion} sceneScale={sceneScale} />}
      <CoffeeCorner />
      <WaterCooler x={48} y={448} />
      {/* Bookshelf (single, away from WC and doors) */}
      <Bookshelf x={280} y={520} width={60} rows={1} />
      <Plant x={17} y={540} />
      {/* Vending machine */}
      <rect x={22} y={505} width={18} height={22} rx={2} fill="#888" stroke="#666" strokeWidth="0.8" />
      <rect x={24} y={507} width={14} height={18} rx={1} fill="#AAA" />
      <circle cx={36} cy={516} r={1.5} fill="#444" />
      {/* Toilet / WC (bigger) */}
      <g>
        <rect x={340} y={445} width={80} height={55} rx={4} fill="#C8D8C0" stroke="#8A9A7A" strokeWidth="1" />
        <text x={380} y={458} textAnchor="middle" fontSize="7" fill="#5A6A4A" fontFamily="monospace" fontWeight="bold" opacity="0.8">WC</text>
        {/* Toilet stalls */}
        <rect x={348} y={465} width={18} height={14} rx={2} fill="#E8E0D0" stroke="#BBB" strokeWidth="0.5" />
        <rect x={370} y={465} width={18} height={14} rx={2} fill="#E8E0D0" stroke="#BBB" strokeWidth="0.5" />
        {/* Sink */}
        <rect x={395} y={465} width={18} height={10} rx={2} fill="#DDE8F0" stroke="#AAC" strokeWidth="0.5" />
        <circle cx={404} cy={470} r={2} fill="#88AACC" />
        {/* Mirror */}
        <rect x={396} y={460} width={16} height={4} rx={1} fill="#B0D0E8" stroke="#8AB" strokeWidth="0.3" />
        {/* Door line */}
        <line x1={340} y1={485} x2={420} y2={485} stroke="#8A9A7A" strokeWidth="0.5" opacity="0.5" />
        <text x={380} y={495} textAnchor="middle" fontSize="4" fill="#7A8A6A" fontFamily="monospace" opacity="0.6">🚻</text>
      </g>
      {/* Phone booth */}
      <g>
        <rect x={735} y={455} width={45} height={45} rx={4} fill="#8888AA" stroke="#6666AA" strokeWidth="1" />
        <text x={758} y={470} textAnchor="middle" fontSize="6" fill="#BBBBDD" fontFamily="monospace" fontWeight="bold" opacity="0.9">PHONE</text>
        {/* Phone on wall */}
        <rect x={745} y={478} width={14} height={16} rx={2} fill="#666688" />
        <circle cx={752} cy={485} r={4} fill="#555577" />
        <rect x={749} y={482} width={6} height={2} rx={1} fill="#7777AA" />
        {/* Receiver */}
        <line x1={748} y1={478} x2={756} y2={478} stroke="#AAAACC" strokeWidth="1.2" strokeLinecap="round" />
      </g>
      <Printer x={600} y={495} />

      {/* ═══ CONNECTION HINT (shown until first external status is received) ═══ */}
      {!hasEverReceivedStatus && (
        <ConnectionHint health={officeHealth} offline={apiOffline} reducedMotion={reducedMotion} />
      )}

      {/* ═══ TIME-OF-DAY LIGHTING ═══ (AVO-111 — full-canvas color-grade tint. Painted HERE on
          purpose: it washes the room/floor/furniture above, but sits BENEATH the agent + status
          layer below, so a backdrop can never dim or recolor status rings, name labels, or speech
          bubbles (status legibility is the #1 product law). Toggled off — or first-run under
          prefers-reduced-motion / prefers-contrast — renders no rect = clear midday baseline. */}
      {lightingEnabled && lightOverlay.opacity > 0 && (
        <rect x="0" y="0" width="800" height="560"
          fill={lightOverlay.fill} opacity={lightOverlay.opacity} pointerEvents="none" />
      )}

      {/* AVO-123: office theme tint — a light overlay grade composing on top of the lighting tint,
          BENEATH the agent/status layer (same legibility guarantee). Capped + summed-capped so it
          can never wash out status rings; Default → opacity 0 → no rect. */}
      {themeTintOpacity > 0 && (
        <rect x="0" y="0" width="800" height="560"
          fill={themeGrade.fill} opacity={themeTintOpacity} pointerEvents="none" />
      )}

      {/* ═══ NIGHT DESK-LAMP HALOS ═══ (AVO-125 — a warm pool of lamplight on the floor under each
          desk lamp. Rendered HERE (after the lighting tint, before the agent layer) so it washes the
          desk floor but sits BENEATH every sprite/ring/label/bubble — status legibility is the #1
          law. Status-AGNOSTIC furniture light (zero agent-state meaning), so it can never compete
          with the real status channel. Rides the AVO-111 `lightingEnabled` toggle + the lighting
          tint's own dark-room gate (lightOverlay.opacity > 0), so one switch governs the whole
          lighting story and halos vanish under reduced-motion/contrast first-run. Fully static. */}
      {lightingEnabled && lightOverlay.opacity > 0 && (
        <g pointerEvents="none">
          <GlowScale scale={glowScale}>
            {DESK_DATA.map((d) => (
              <ellipse key={`lamp-halo-${d.id}`} cx={d.x + 22} cy={d.y + 2} rx={28} ry={12}
                fill="url(#lamp-halo)" />
            ))}
          </GlowScale>
        </g>
      )}

      {/* ═══ NIGHT-EFFECTS LIGHTS ═══ (monitor screen-glow, desk lamps, ceiling/lounge warm light,
          late-night OVERTIME chip). Relocated HERE — beneath the agent/status layer, beside the
          AVO-111 tint + AVO-125 halos — so this ambient light never paints OVER a sprite/ring/label
          (the #1 status-legibility law; it used to render after the agents). Now rides the SAME gate
          as the tint + halos (`lightingEnabled && lightOverlay.opacity > 0`) instead of a bare
          `hour >= 19`, so one toggle governs the whole lighting story. Visuals otherwise identical. */}
      {lightingEnabled && lightOverlay.opacity > 0 && (
        <g pointerEvents="none">
          {/* Monitor screen glow on desks (gradients defined in <defs>) */}
          {DESK_DATA.map((d) => (
            <ellipse key={`glow-${d.id}`} cx={d.x} cy={d.y - 8} rx={32} ry={22} fill={`url(#scr-${d.id})`} />
          ))}
          {/* Desk lamps (warm glow) */}
          {DESK_DATA.map((d) => (
            <DeskLamp key={`lamp-${d.id}`} x={d.x + 22} y={d.y - 14} on />
          ))}
          {/* AVO-201: only the ceiling/lounge glows scale; monitor glow and lamp fixtures stay as they are. */}
          <GlowScale scale={glowScale}>
          {/* Meeting room ceiling light */}
          <ellipse cx={705} cy={162} rx={60} ry={45} fill="url(#mtg-light)" />
          {/* Breakout-nook ceiling light — lights the lower meeting room at night too */}
          <ellipse cx={705} cy={350} rx={55} ry={42} fill="url(#mtg-light)" />
          {/* Lounge ambient warm light */}
          <ellipse cx={120} cy={480} rx={80} ry={50} fill="url(#lounge-light)" />
          </GlowScale>
          {/* Late-night OVERTIME indicator (office clock hour ≥ 22). Declutter/calm-tech: a persistent
              CONDITION (it's late) gets a STEADY, muted chip — NOT the old infinite red pulse, which
              read as an alarm that re-fired the eye every 2s. The night lighting already signals late;
              this is a quiet confirmation, not a warning. (Red is reserved for real blocked state.) */}
          {showOvertime && (
            <g opacity="0.6">
              <rect x={485} y={142} width={45} height={14} rx={7} fill="#6B5335" />
              <text x={507} y={149} textAnchor="middle" dominantBaseline="middle" fontSize="6.5" fill="#E8D8B0" fontFamily="monospace" fontWeight="bold">
                OVERTIME
              </text>
            </g>
          )}
        </g>
      )}

      {/* ═══ OFFICE PET ═══ (#39 — ambient cat; signal-driven barometer. Painted behind agents so
          they naturally occlude it when overlapping. Renders nothing when toggled off.) */}
      <ContainedPet />

      {/* ═══ SUBAGENT HELPER HUDDLES ═══ (capped helper figures — painted BEHIND the agents
          so the full-size lead is never clipped by its own helpers; they trail the lead's live pos) */}
      <ErrorBoundary fallback={null}><HelperHuddles /></ErrorBoundary>

      {/* ═══ CO-EDITING PAIR LINK ═══ (AVO-106 — faint desk-to-desk link when two agents co-edit
          the same file; painted BEHIND agents so sprites occlude the endpoints. Pure overlay — never
          moves an agent. Renders nothing when no pair.) */}
      <ErrorBoundary fallback={null}><PairLinkOverlay /></ErrorBoundary>

      {/* ═══ AGENTS + EVENT VISITORS ═══ One keyed list so a visitor is painted between the
          employees above and below its feet (depth order) without remounting anyone. */}
      {(() => {
        const items = agentList.map((agent) => <AgentCharacter key={agent.id} agent={agent} />)
        const visitor = activeEvent?.id === 'boss-visit' ? <WalkingBoss key="visitor-boss" onFeetY={reportVisitorFeet} />
          : activeEvent?.id === 'dog-visit' ? <OfficeDog key="visitor-dog" onFeetY={reportVisitorFeet} />
          : null
        if (visitor) items.splice(Math.min(visitorDepth, items.length), 0, visitor)
        return items
      })()}

      {/* ═══ FLYING DOCUMENTS (handoff animation) ═══ */}
      <ErrorBoundary fallback={null}><FlyingDocuments /></ErrorBoundary>
      <ErrorBoundary fallback={null}><WhiteboardAnimation /></ErrorBoundary>
      <ErrorBoundary fallback={null}><EventJuice /></ErrorBoundary>
      <GateWaitingTray />

      {/* ═══ AGENT INSPECTOR (click-to-inspect popover) ═══ */}
      <ContainedInspector />

      {/* ═══ EVENT / WORKFLOW BANNER ═══ */}
      {(activeEvent || activeWorkflow) && (
        <g pointerEvents="none" transform={`translate(400, 2) scale(${bannerScale}) translate(-400, -2)`}>
          <rect x={250} y={2} width={300} height={26} rx={13}
            fill={activeWorkflow ? '#E8F5E9' : '#FFF8E1'}
            stroke={activeWorkflow ? '#4CAF50' : '#F5C842'}
            strokeWidth="1.5" opacity="0.95"
          >
            {!reducedMotion && (
              <OneShotSmil>
                <animate attributeName="opacity" values="0;0.95" dur="0.4s" fill="freeze" />
              </OneShotSmil>
            )}
          </rect>
          <circle cx={268} cy={15} r={4} fill={activeWorkflow ? '#4CAF50' : '#F5C842'}>
            {!reducedMotion && <animate attributeName="r" values="3;5;3" dur="1.5s" repeatCount="indefinite" />}
          </circle>
          <text x={400} y={16} textAnchor="middle" dominantBaseline="middle"
            fontSize="9" fontFamily="monospace" fontWeight="bold"
            fill={activeWorkflow ? '#2E7D32' : '#8B6914'}
          >
            {activeWorkflow || (activeEvent?.id ? eventName(activeEvent.id) : activeEvent?.name)}
          </text>
          {activeWorkflow && (
            <g transform="translate(535, 6)">
              <rect x={0} y={4} width={4} height={8} rx={2} fill="#378ADD" />
              <circle cx={2} cy={3} r={3} fill="#555" />
              <circle cx={2} cy={3} r={2} fill="#777" />
              <line x1={2} y1={12} x2={2} y2={16} stroke="#888" strokeWidth="0.8" />
              <line x1={0} y1={16} x2={4} y2={16} stroke="#888" strokeWidth="0.8" />
              <path d="M6,1 Q8,-1 6,3" fill="none" stroke="#4CAF50" strokeWidth="0.5" opacity={reducedMotion ? 0.4 : 0.6}>
                {!reducedMotion && <animate attributeName="opacity" values="0.6;0.2;0.6" dur="1s" repeatCount="indefinite" />}
              </path>
              <path d="M8,0 Q11,-2 8,4" fill="none" stroke="#4CAF50" strokeWidth="0.4" opacity={reducedMotion ? 0.25 : 0.4}>
                {!reducedMotion && <animate attributeName="opacity" values="0.4;0.1;0.4" dur="1.2s" repeatCount="indefinite" />}
              </path>
            </g>
          )}
        </g>
      )}
    </svg>
  )

  if (isPanel) {
    return (
      <div ref={containerRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {svgElement}
      </div>
    )
  }

  // Office-primary: the full scene by default at every size. The roster is shown ONLY when the user
  // manually toggles it (store.rosterMode) — an optional lens, never an automatic size-based switch.
  // Office branch centers the complete scene inside the available pane. Roster branch keeps its own
  // internal scroll.
  return rosterMode ? (
    <div ref={containerRef} className="w-full flex-1 overflow-hidden min-h-0">
      <NarrowRoster />
    </div>
  ) : (
    <>
      <div ref={containerRef} className="w-full flex-1 overflow-hidden min-h-0 flex items-center justify-center">
        {svgElement}
      </div>
      {cardInput && (
        <ErrorBoundary resetKey={cardInput} fallback={overlayFallback({
          titleKey: 'cozy.cardError', title: 'The postcard could not be made. Please try again.',
          onClose: closeSceneCard, userOpened: true,
        })}>
          <CozyCardPreview input={cardInput} onClose={closeSceneCard} reducedMotion={reducedMotion} />
        </ErrorBoundary>
      )}
    </>
  )
}

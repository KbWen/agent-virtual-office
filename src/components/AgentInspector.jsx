import React, { useEffect, useMemo, useRef } from 'react'
import { useOfficeStore, STATUS_COLORS } from '../systems/store'
import { charName, agentDisplayName, behaviorLabel, t, useLocale } from '../i18n'
import { formatTimeAgo } from '../utils/formatTime'
import { useNowTick, NOW_TICK_MS } from '../utils/useNowTick'
import { buildAgentInspectorMeta, fitInspectorName, INSPECTOR_CARD_W, INSPECTOR_NAME_MAX_WIDTH, INSPECTOR_NAME_WEIGHT, INSPECTOR_NAME_X, inspectorConnector, inspectorTaskLabel, placeInspector, stateDurationLabel } from './agentInspectorModel'
import { CARD } from '../systems/officePalette'
import { fitText, textMeasure } from '../utils/measureText'
import { activityFeedMessage } from '../utils/activityFeedLabel'
import { findInspectorOpener, focusElement, restoreInspectorFocus } from './inspectorFocus'

// POINT 2 follow-up: the inspector counter-scales so its small detail fonts (8–9px) stay readable
// at ANY office scale. Only ONE inspector is ever open and it is clamped inside the viewBox, so it
// has NO overlap constraint — instead of merely cancelling the shrink (net 1.0, which leaves the
// 8px detail text at 8px) we aim for a CONSTANT readable on-screen size ≈ 1.6× native
// (net = sceneScale × s = INSPECTOR_READ_TARGET), capped (×3) so the scaled panel still fits 800×560.
const INSPECTOR_READ_TARGET = 1.6
const INSPECTOR_SCALE_MAX = 3

// Look & type come from the office palette (src/systems/officePalette.js → CARD), whose rules test
// keeps the text readable. Status text is ink on purpose (palette rule R4): no STATUS_COLORS value
// reaches 4.5:1 as text, so the status colour stays on the dot (and the scene ring).

const statusEmoji = {
  idle: '💤',
  working: '⚡',
  done: '✅',
  blocked: '🚫',
  planning: '🧠',
  'awaiting-approval': '⏳',  // AVO-167: "waiting on you"
}

// AVO-225: card text is cut by the width it has, measured in its own font.
const HISTORY_X = 50
const measureBody = textMeasure(CARD.type.body, CARD.font)
const measureRow = textMeasure(CARD.type.row, CARD.font)
const measureHistory = textMeasure(CARD.type.history, CARD.font)

// The text of an SVG label, with the whole of it in a tooltip when it had to be cut.
function cut(value, maxWidth, measure) {
  const shown = fitText(value, maxWidth, measure)
  return shown === String(value ?? '') ? shown : <><title>{value}</title>{shown}</>
}

export default function AgentInspector() {
  useLocale()
  const selectedAgent = useOfficeStore((s) => s.selectedAgent)
  const agent = useOfficeStore((s) => s.selectedAgent ? s.agents[s.selectedAgent] : null)
  const ext = useOfficeStore((s) => s.selectedAgent ? s.externalStatus[s.selectedAgent] : null)
  // Gate the high-churn subscriptions on selectedAgent. eventFeed changes only for confirmed
  // hook/event/inferred entries; dailyDoneLedger changes on external status updates. Stable nulls
  // while closed keep these mutations from re-rendering an inspector that is not visible.
  const eventFeed = useOfficeStore((s) => s.selectedAgent ? s.eventFeed : null)
  const dailyDoneLedger = useOfficeStore((s) => s.selectedAgent ? s.dailyDoneLedger : null)
  const mood = useOfficeStore((s) => s.mood)
  const activeWorkflow = useOfficeStore((s) => s.activeWorkflow)
  const clearSelectedAgent = useOfficeStore((s) => s.clearSelectedAgent)
  // POINT 2: counter-scale factor so the popover holds a readable on-screen size as the office shrinks.
  const sceneScale = useOfficeStore((s) => s.sceneScale)
  // REV-01: the live viewBox (full office or panel crop) the card is clamped inside. The store keeps
  // the object's identity when unchanged, so this re-renders only on a real bounds change.
  const sceneBounds = useOfficeStore((s) => s.sceneBounds)
  // REV-08: while open, re-render every 10s so "waiting · 3m" and the activity times keep counting
  // when nothing else changes (every agent waiting on you). Off while closed — nothing to show.
  const now = useNowTick(NOW_TICK_MS, Boolean(selectedAgent))

  // Close on Escape
  useEffect(() => {
    if (!selectedAgent) return
    const handler = (e) => { if (e.key === 'Escape') clearSelectedAgent() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [selectedAgent, clearSelectedAgent])

  // AVO-213: focus path. On open, remember the opener (the agent <g>) and move focus into the
  // inspector dialog; on close, give focus back to the opener if it still exists.
  const dialogRef = useRef(null)
  useEffect(() => {
    if (!selectedAgent || typeof document === 'undefined') return
    const opener = findInspectorOpener(document, selectedAgent)
    focusElement(dialogRef.current)
    return () => {
      // Switching straight to another agent: that agent's own click keeps focus; don't yank it back.
      if (useOfficeStore.getState().selectedAgent) return
      restoreInspectorFocus(document, opener, dialogRef.current)
    }
  }, [selectedAgent])

  // Hooks must be called unconditionally (React Rules of Hooks),
  // so this must appear before the early-return guard.
  const recentActivities = useMemo(() => {
    if (!selectedAgent) return []
    return eventFeed
      .filter(a => a.agentId === selectedAgent)
      .slice(0, 5)
  }, [eventFeed, selectedAgent])

  const inspectorMeta = useMemo(() => {
    if (!selectedAgent) return { doneToday: 0, mood: 'normal', activeWorkflow: null }
    return buildAgentInspectorMeta(dailyDoneLedger, selectedAgent, mood, activeWorkflow)
  }, [activeWorkflow, dailyDoneLedger, mood, selectedAgent])

  if (!selectedAgent || !agent) return null

  const name = charName(selectedAgent)
  const displayName = agentDisplayName(selectedAgent)
  const status = agent.status || 'idle'
  const statusLabel = t(`statusLabels.${status}`, status)
  // AVO-169: inline "how long" for the actionable waiting states (honest, real changedAt, ≥30s only).
  const stateSince = stateDurationLabel(status, ext?.changedAt, now)
  const currentBehavior = behaviorLabel(agent.behavior)
  const task = inspectorTaskLabel(ext)
  const color = agent.color || '#888'
  const detailRows = [
    {
      label: t('inspector.doneToday', 'Done today'),
      value: String(inspectorMeta.doneToday),
    },
    {
      label: t('inspector.mood', 'Mood'),
      value: t(`moodLabels.${inspectorMeta.mood}`, inspectorMeta.mood),
    },
    inspectorMeta.activeWorkflow
      ? {
          label: t('inspector.activeWorkflow', 'Workflow'),
          value: inspectorMeta.activeWorkflow,
        }
      : null,
  ].filter(Boolean)

  // While moving, anchor to targetPosition so the panel follows where the agent is heading
  // rather than staying frozen at the departure point.
  const pos = (agent.isMoving ? agent.targetPosition : agent.position) || { x: 300, y: 250 }

  const detailsStartY = task ? 94 : 78
  const activityRows = Math.min(recentActivities.length, 3)
  let contentBottomY = task ? 78 : 62
  if (detailRows.length > 0) {
    contentBottomY = detailsStartY + (detailRows.length - 1) * 14
  }
  const activityDividerY = contentBottomY + 8
  const activityStartY = activityDividerY + 12
  if (activityRows > 0) {
    contentBottomY = activityStartY + (activityRows - 1) * 13
  }

  // Panel dimensions — expand for metadata and activity rows
  const W = INSPECTOR_CARD_W, H = contentBottomY + 16
  // POINT 2: scale the whole popover by `s` so its text stays readable when the office is small.
  // REV-01: placed above the agent and clamped (SCALED footprint) inside the live viewBox — the full
  // 800×560 office or a panel crop — shrinking `s` only if the card could not fit there at all.
  const readScale = Math.min(INSPECTOR_SCALE_MAX, Math.max(1, INSPECTOR_READ_TARGET / (sceneScale > 0 ? sceneScale : 1)))
  const { px, py, s } = placeInspector({ anchor: pos, W, H, scale: readScale, bounds: sceneBounds })
  const Hs = H * s
  const link = inspectorConnector({ anchor: pos, card: { x: px, y: py, w: W * s, h: Hs } })
  // Local units per CSS pixel, for the corner radius (the outline uses a non-scaling stroke instead).
  const netScale = s * (sceneScale > 0 ? sceneScale : 1)
  const cornerR = CARD.cornerCssPx / netScale

  return (
    <g
      ref={dialogRef}
      role="dialog" aria-label={displayName} tabIndex={-1}
      style={{ opacity: 1, transition: 'opacity 0.2s', outline: 'none' }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Backdrop click to close */}
      <rect x={0} y={0} width={800} height={560} fill="transparent" onClick={clearSelectedAgent} />

      {/* Connection line from the SCALED card's nearest edge to the agent */}
      {link && <line {...link} stroke={color} strokeWidth="1" strokeDasharray="3,3" opacity="0.5" />}

      {/* POINT 2: whole popover scaled by `s` — content authored in local 0..W / 0..H coords so the
          text grows with the panel and stays readable as the office shrinks. */}
      <g transform={`translate(${px}, ${py}) scale(${s})`}>
        {/* Panel background — paper card, 1 CSS-px outline, ~6 CSS-px corners. The existing subtle
            shared shadow is kept (paper vs floor is only 1.33:1); nothing is added. */}
        <rect x={0} y={0} width={W} height={H} rx={cornerR}
          fill={CARD.paper} stroke={CARD.line} strokeWidth="1" vectorEffect="non-scaling-stroke"
          filter="url(#bubble-shadow)" />

        {/* Header: a light role-colour tint instead of the saturated surface — role identity kept,
            name in readable ink. Rounded top corners follow the card radius. */}
        <path d={`M0 ${CARD.headerHeight} V${cornerR} A${cornerR} ${cornerR} 0 0 1 ${cornerR} 0 H${W - cornerR} A${cornerR} ${cornerR} 0 0 1 ${W} ${cornerR} V${CARD.headerHeight} Z`}
          fill={color} opacity={CARD.headerTintOpacity} />
        {/* AVO-215: a long name ends in an ellipsis before the close target (width-fitted like the speech
            bubbles); the clip is the hard edge where no canvas measurement exists. The full name stays on
            the dialog label and the tooltip. */}
        <clipPath id="inspector-name-clip">
          <rect x={0} y={0} width={INSPECTOR_NAME_X + INSPECTOR_NAME_MAX_WIDTH} height={CARD.headerHeight} />
        </clipPath>
        <text x={INSPECTOR_NAME_X} y={18} fontSize={CARD.type.name} fontFamily={CARD.font} fontWeight={INSPECTOR_NAME_WEIGHT} fill={CARD.ink}
          clipPath="url(#inspector-name-clip)">
          <title>{displayName}</title>
          {fitInspectorName(name)}
        </text>
        <g role="button" tabIndex={0} aria-label={t('aria.close', 'Close inspector')}
          onClick={clearSelectedAgent}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clearSelectedAgent() } }}
          style={{ cursor: 'pointer' }}>
          <rect x={W - 9.5 - CARD.closeHitSize / 2} y={14.5 - CARD.closeHitSize / 2}
            width={CARD.closeHitSize} height={CARD.closeHitSize} fill="transparent" />
          <text x={W - 14} y={18} fontSize={CARD.type.close} fontFamily={CARD.font} fill={CARD.mutedInk}>
            ✕
          </text>
        </g>

        {/* Status badge — status colour on the dot, readable ink on the text */}
        <circle cx={12} cy={42} r={5} fill={STATUS_COLORS[status] || color || '#888'} />
        <text x={22} y={45} fontSize={CARD.type.status} fontFamily={CARD.font} fill={CARD.ink} fontWeight="600">
          {statusEmoji[status]} {statusLabel}{stateSince ? ` · ${stateSince}` : ''}
        </text>

        {/* Current behavior */}
        <text x={10} y={62} fontSize={CARD.type.body} fontFamily={CARD.font} fill={CARD.mutedInk}>
          {currentBehavior}
        </text>

        {/* External task label (if any) */}
        {task && (
          <text x={10} y={78} fontSize={CARD.type.body} fontFamily={CARD.font} fill={CARD.ink}>
            {cut(task, W - 20, measureBody)}
          </text>
        )}

        {/* Summary details */}
        {detailRows.length > 0 && (
          <g>
            {detailRows.map((row, i) => {
              const rowY = detailsStartY + i * 14
              return (
                <g key={row.label}>
                  <text x={10} y={rowY} fontSize={CARD.type.row} fontFamily={CARD.font} fill={CARD.mutedInk}>
                    {row.label}
                  </text>
                  <text x={W - 10} y={rowY} fontSize={CARD.type.row} fontFamily={CARD.font} fill={CARD.ink}
                    textAnchor="end">
                    {cut(row.value, W - 26 - measureRow(row.label), measureRow)}
                  </text>
                </g>
              )
            })}
          </g>
        )}

        {/* Recent activities */}
        {recentActivities.length > 0 && (
          <g>
            <line x1={10} y1={activityDividerY} x2={W - 10} y2={activityDividerY}
              stroke={CARD.line} strokeWidth="1" vectorEffect="non-scaling-stroke" />
            {recentActivities.slice(0, 3).map((a, i) => {
              const baseY = activityStartY + i * 13
              const ago = formatTimeAgo(a.timestamp, { compact: true, now })
              return (
                <g key={a.id}>
                  <text x={10} y={baseY} fontSize={CARD.type.history} fontFamily={CARD.font} fill={CARD.mutedInk}>
                    {ago}
                  </text>
                  <text x={HISTORY_X} y={baseY} fontSize={CARD.type.history} fontFamily={CARD.font} fill={CARD.mutedInk}>
                    {cut(a.status === 'awaiting-approval' ? activityFeedMessage(a, { t }).text : a.message, W - 10 - HISTORY_X, measureHistory)}
                  </text>
                </g>
              )
            })}
          </g>
        )}
      </g>
    </g>
  )
}

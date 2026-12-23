---
title: Idle-gap inference for thinking
status: shipped
date: 2026-05-29
shipped_in: v1.1.0
commits: [b5efc92]
primary_files: [src/inference/idleGapInfer.js, src/components/PixelOffice.jsx]
test_file: tests/idleGapInfer.test.js
---

# Idle-gap inference (#C)

## Problem

Claude Code's hooks emit `PreToolUse` / `PostToolUse` / `Stop`, but
extended-thinking sessions and unanswered permission prompts produce no
intermediate events — the agent visually freezes mid-`working` or
mid-`blocked` for minutes. Pixel Agents (the upstream inspiration)
publicly admits this heuristic gap as the limit of hook-only inference.
The office needs to bridge it without inventing fake activity.

## Solution

`startIdleGapInference(store)` runs a 10s polling loop and a zustand
subscription. The subscription stamps `lastUpdatedAt.set(id, now())`
whenever an agent's status or task changes — *not* on position/behavior.
The two values are compared per agent, so a task may contain any
character, and an evicted agent's clock is forgotten at once
(changed 2026-12-23: a `;` in a task broke the old joined signature).
Each tick computes `elapsed = now - lastUpdatedAt[id]`. If an agent is
`working` and elapsed ≥45s, it is reclassified to `thinking`. A
`blocked` agent stays blocked: time alone never proves a pending approval
(changed 2026-12-23: signal-lifecycle-compatibility). Updates are
routed through `applyExternalStatus(..., { source: 'idle-gap-infer',
hasWorkflow: false })` so they share the real-hook pipeline (behavior
selection, classifier mapping) but skip the mood engine — inferred
states must not bias rushing/frustrated/stuck patterns. Real hook
events naturally overwrite the inferred status, giving reversibility
by construction.

## Files

- `src/inference/idleGapInfer.js` — `subscribeAgentUpdates()`, `tick()`, `startIdleGapInference()`,
  `_resetIdleGapState()` test helper.
- `src/components/PixelOffice.jsx` — `useEffect` starts the inference
  loop alongside the desktop notifier; cleanup returns the stop fn.
- `tests/idleGapInfer.test.js` — threshold edges, change detection,
  thrash prevention via `INFERRED_STATUSES` short-circuit, real-hook
  override, jsdom safety.

## Key decisions

- **Conservative threshold (45s)**: a normal Bash test can run
  30–60s with no hook traffic. 30s working would misfire on every test
  run; 45s catches genuine stalls.
- **Skip mood-engine emit**: `classifyStatus('thinking')` belongs to
  the COGNITION family; counting it toward team mood would conflate
  *inferred* state with *measured* state. `hasWorkflow: false` blocks
  the emit cleanly.
- **Status and task only, not the full agent**: movement rewrites
  position and behavior, which would otherwise keep resetting the clock.
- **No marker on the inferred state**: real hook events flow through
  `applyExternalStatus` and overwrite status directly; nothing to clean
  up. Reversibility is free.
- **Re-stamp inferred agents after firing**: prevents the same tick
  immediately re-firing on the next interval.

## Acceptance criteria (Done)

- [x] working + 45s gap → `thinking`
- [x] blocked stays blocked however long it is silent (changed 2026-12-23:
  signal-lifecycle-compatibility)
- [x] Real hook event overwrites inferred status
- [x] Mood engine does not see inferred events
- [x] No thrashing once an agent is already inferred
- [x] Stop function clears interval + unsubscribes

## Rollback

`git revert b5efc92` — removes the inference module and the PixelOffice
useEffect. Agents stuck in extended thinking will visually freeze again
(pre-#C behavior). Blast radius: PixelOffice only.

## References

- Commit: `b5efc92 feat(#C): idle-gap inference — close Pixel Agents'
  admitted heuristic gap`
- CHANGELOG v1.1.0 → "#C Idle-gap inference"
- Pixel Agents project (upstream): publicly documented heuristic gap
- Related: [[desktop-notifications]] (sister inference module),
  [[classifier-foundation]] (status family taxonomy)

## 2026-09-26 remediation amendment (`docs/specs/honest-office-events.md`, finding #2)

An audit found the inferred update — originally `{agentId, status}` only — was **not** carried
against the agent's existing `externalStatus` entry: `store.js`'s `buildExtEntry` writes
`u[f] || null` for every carry field, so `task`/`label`/`activeFile`/`reasonCode`/`skill`/`hint`
were silently wiped to `null` on every inferred tick, and `changedAt` was bumped as if a fresh
real signal had arrived — which a work-claim honesty gate could later misread as legitimate
freshness.

Fixed (no threshold/cadence change, this spec's ACs above are unaffected):
- `idleGapInfer.js`'s `tick()` now carries the agent's prior `externalStatus` carry-fields
  forward into the inferred update (`inferredUpdate()` helper).
- `store.js`'s `buildExtEntry` takes an `isInferred` flag (true for `meta.source ===
  'idle-gap-infer'`) and keeps `changedAt` unchanged for inferred updates — a heuristic
  re-interpretation of silence is not a fresh signal.
- `store.js`'s bubble-pop gate also skips inferred updates: the status ring + behavior pose
  already carry the visualization; this spec never called for a bubble on top of that.

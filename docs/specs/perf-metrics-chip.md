---
title: Perf metrics chip
status: shipped
date: 2026-05-29
shipped_in: v1.1.0
commits: [fca854a, 0f4ef51]
primary_files: [src/systems/store.js, src/components/ControlPanel.jsx]
test_file: tests/storeBlockedLedger.test.js
---

# Perf metrics chip (#6)

## Problem

The bottom status bar showed per-agent state and platform badge but no
aggregate "how is today going?" signal. `dailyDoneLedger` already counted
completions for character growth (#1), but `blocked` events were
visualized only per-agent and vanished as soon as the agent recovered —
there was no day-level tally to glance at.

## Solution

Add `dailyBlockedLedger` as a per-day transition counter parallel to
`dailyDoneLedger`: increment only when `previousStatus !== 'blocked' &&
nextStatus === 'blocked'` so a polling/SSE flap on a single stuck tool
call doesn't double-count. Both ledgers share the same `dayChanged`
gate inside `applyExternalStatus` so midnight rollover resets them
atomically even when the first cross-midnight update touches only one
counter. ControlPanel subscribes to both ledger objects via `useShallow`
(clone-on-write identity), sums in `useMemo`, and renders a compact
monospace `✓N / ✗M` chip in both Full and Panel modes with tooltip,
sr-only mirror, and i18n in en + zh-TW. No `eventKey` dedup — `blocked`
has no PostToolUse-style anchor to key on.

Several tabs of one office share one daily tally (changed 2026-12-23: tabs overwrote each other):

- An event that two tabs see counts once; an event only one tab sees is not lost.
- A tab that is still on yesterday, a corrupt store or a full store does not wipe today's tally.
- A finish or block that is still showing when the page is reloaded or reopened is not counted
  again; a new one after a reload or a closed tab is counted (changed 2026-12-23: it was missed).
- Counts for one agent within 45 s from tabs open together are one event (5 min when a tab meets the
  status for the first time). There is no cross-tab lock.

## Files

- `src/systems/store.js` — `createDailyBlockedLedger`,
  `ensureCurrentDailyBlockedLedger`, `validatePersistedDailyBlockedLedger`,
  transition-counting branch in `applyExternalStatus`, atomic dayChanged gate.
- `src/components/ControlPanel.jsx` — `useShallow` ledger subscription,
  `useMemo` reduction, two chip render sites (Full + Panel modes).
- `src/locales/en.json`, `src/locales/zh-TW.json` — `ui.todayMetricsTooltip`
  + `ui.todayMetricsA11y` keys.
- `tests/storeBlockedLedger.test.js` — 12 cases for transition counting,
  flap dedup, day rollover, clone-on-write identity, sanitization.

## Key decisions

- **Transition counter, not event counter**: `blocked` has no
  PostToolUse-anchored `eventKey`; the simpler "only count the first
  blocked tick in a contiguous run" rule avoids over-counting polling
  duplicates without inventing a fragile dedup key.
- **Shared dayChanged gate**: both ledgers must reset on the same tick.
  The 0f4ef51 follow-up hardens this so a stale dayKey in either ledger
  alone still triggers a full atomic rollover.
- **`useShallow` + `useMemo`**: ledger objects are clone-on-write — identity
  changes only on actual increment or rollover. The reduction therefore
  doesn't re-run on minute ticks or agent movement.

## Acceptance criteria (Done)

- [x] `dailyBlockedLedger` increments only on working→blocked transition
- [x] Day rollover resets both ledgers atomically
- [x] Chip visible in Full and Panel modes with i18n + sr-only + tooltip
- [x] 12 unit tests, 552/552 vitest at ship

## Rollback

`git revert 0f4ef51 fca854a` — removes the ledger field, chip, and i18n
keys. No data migration needed (persisted blocked ledger sanitizes to
null on load and re-seeds). Blast radius: ControlPanel chrome + store
state shape; no downstream consumers.

## References

- Commits: `fca854a feat(#6)`, `0f4ef51 fix(#6)` atomic rollover
- CHANGELOG v1.1.0 → "#6 底部效能指標"
- Backlog row: `_shipped-log.md` #6
- Related: [[character-growth-system]] (parallel `dailyDoneLedger`)

## 2026-09-26 hygiene update (client-runtime-hygiene)

Two persistence bugs affected both ledgers here (`dailyDoneLedger` and `dailyBlockedLedger`
alike, since they share `createPersistedState`/`loadPersistedState`/`savePersistedState`):

1. `savePersistedState`'s dedup key included `_savedAt` (stamped fresh via `Date.now()` on every
   call), so it never matched a byte-identical prior snapshot — `localStorage.setItem` ran on
   every 2s autosave tick regardless of whether either ledger's counts had actually changed.
2. `loadPersistedState` discarded the ENTIRE persisted blob (both ledgers included) once the
   blob was older than the 4h staleness cutoff — closing the tab for >4h on the SAME calendar
   day silently reset both "today" tallies to zero.

**2026-09-26 follow-up (review R6, low severity)**: fix #1 above meant `_savedAt` stopped
advancing while ledger content was unchanged, so the 4h cutoff in fix #2 silently started
measuring "since the last count changed" instead of "since the tab was last open" — a
long-quiet-but-open office could lose its agent positions on an unrelated reload.
`shouldWritePersistedSnapshot()` now still writes (refreshing only `_savedAt`) at least once
every 30 minutes even when content is unchanged.

Fixed via `persistedSnapshotKey()` (excludes `_savedAt` from the comparison) and
`salvageStalePersistedState()` (keeps same-day ledgers past the 4h cutoff, drops only the agent
position/behavior restore that cutoff exists to protect against; the existing
`validatePersistedDailyDoneLedger`/`validatePersistedDailyBlockedLedger` dayKey checks still
reset a ledger from a genuinely earlier day). See `docs/specs/client-runtime-hygiene.md` AC3/AC4.

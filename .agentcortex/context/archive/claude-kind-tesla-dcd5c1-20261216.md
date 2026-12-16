# Work Log: claude/kind-tesla-dcd5c1

## Header

- Branch: `claude/kind-tesla-dcd5c1`
- Classification: `architecture-change`
- Classified by: `claude-opus-5-5`
- Frozen: `2026-12-16`
- Created Date: `2026-12-16`
- Owner: `claude-kind-tesla-dcd5c1`
- Guardrails Mode: `Full`
- Current Phase: `ship`
- Diff Base SHA: `2bdcccf`
- Checkpoint SHA: `20613c2`
- Recommended Skills: `verification-before-completion`
- Primary Domain Snapshot: `hook-integration`
- SSoT Sequence: `170`

---

## Session Info

- Agent: `claude-opus-5-5`
- Session: `2026-12-16 09:42 UTC`
- Platform: `claude-code`
- Files Read: `0`
- Guardrails loaded: §1, §2, §4, §7, §8.1, §10 (core) + §6 (architecture-change)
- Override: none
- Downstream-Capabilities: main checkout `.agentcortex/context/private/downstream-capabilities.yaml` (0 skills, knowledge_sources: kb-main→OK@7aafda728112 plan=declared). Task (local hook session identity) is outside the KB's routes: no KB read.

---

## Task Description

Side session started by the session `local_229a02a4` (owner task): give each Claude desktop app worktree session its own office status file. Global hooks run with `process.cwd()` = the main checkout while the payload `cwd` is the worktree, so every desktop worktree session writes `office-status-main-<hash>.json`. Proposed design: persist the launch directory once per session, keyed by the session owner hash, on its first event; later events read the record. Three earlier attempts (a85aea6, bbc1461, ec7421f on `claude/strange-greider-1a78c7`, reverted in d179818) were withdrawn under the 2-strike rule.

---

## Phase Sequence

| Phase | Status | Entered | Notes |
|---|---|---|---|
| bootstrap | done | 2026-12-16T09:42:02Z | architecture-change: session-file naming (ADR-002 §1 review trigger) |
| plan | done | 2026-12-16T09:43:37Z | spec docs/specs/desktop-worktree-launch-identity.md + ADR-002 amendment |
| implement | done | 2026-12-16T09:43:37Z | hook launch record + tests |
| review | done | 2026-12-16T10:00:39Z | 2 fresh adversarial rounds; no identity hole |
| test | done | 2026-12-16T10:11:45Z | 20613c2 full suite green |
| handoff | done | 2026-12-16T10:11:45Z | Resume below |
| ship | done | 2026-12-16T10:12:28Z | SSoT 169 -> 170; archived |

---

## Phase Summary

- ship: ship:[doc=docs/specs/desktop-worktree-launch-identity.md][code=public/hooks/office-status-hook.js][log=.agentcortex/context/archive/claude-kind-tesla-dcd5c1-20261216.md]. SSoT 169 -> 170 via guard_context_write (Spec Index +1/-1 rotated to archive, Ship History +1/-1 rotated to ship-history-2026.md); check_ssot_caps OK 10/10, 30/30; spec status shipped. ⚡ ACX

- handoff: Resume block written; ship records go in the same PR. ⚡ ACX

- test: 20613c2: full suite 3168 passed / 3 skipped / 0 failed (PowerShell, 3 workers); 22 new tests fail with the record bypassed or on the origin/main hook. Live replay of two running desktop worktree sessions writes two files. ⚡ ACX

- review: Round 1 found no blocker; four should-fix items fixed (transient record read -> retry then skip, docs for /clear and CLI, sweep/stamp tests) plus UNC record nit. Round 2 (fresh reviewer) found no blocker or should-fix; its two nits fixed (unwritable record dir -> skip for worktree sessions; ENOTDIR = missing). ⚡ ACX

- implement: Launch record helpers in the hook; slug, status path, `_cwd` stamps and ghost sweep take the recorded checkout. ⚡ ACX

- plan: New spec frozen, ADR-002 amendment (2) written. Identity = first event's checkout, recorded once under office-session-launch/<owner hash>.json; no transcript reads; fallbacks keep process.cwd(). ⚡ ACX

- bootstrap: Read the three withdrawn attempts, the v1.7.3 spec §Out of scope and the archived log §Review Feedback. Every failure came from re-deriving identity per event or from the transcript. The new design reads neither: identity is recorded once from the first event's payload cwd and never re-derived. ⚡ ACX

---

## Gate Evidence

- Gate: bootstrap | Verdict: PASS | Classification: architecture-change | Timestamp: 2026-12-16T09:42:02Z
- Gate: plan | Verdict: PASS | Classification: architecture-change | Timestamp: 2026-12-16T09:43:37Z
- Gate: implement | Verdict: PASS | Classification: architecture-change | Timestamp: 2026-12-16T10:10:17Z
- Gate: review | Verdict: PASS | Classification: architecture-change | Timestamp: 2026-12-16T10:11:45Z
- Gate: test | Verdict: PASS | Classification: architecture-change | Timestamp: 2026-12-16T10:11:45Z
- Gate: handoff | Verdict: PASS | Classification: architecture-change | Timestamp: 2026-12-16T10:11:45Z
- Gate: ship | Verdict: PASS | Classification: architecture-change | Timestamp: 2026-12-16T10:12:28Z

---

## External References

- docs/adr/ADR-002-multi-worktree-session-design.md (§1 session slug; amended by this change)
- docs/specs/worktree-identity-and-token-continuity.md (shipped; §Out of scope names this follow-up)
- docs/specs/desktop-worktree-launch-identity.md (new)
- .agentcortex/context/archive/claude-strange-greider-1a78c7-20261216.md (§Review Feedback, §Drift Log)
- Withdrawn attempts: a85aea6, bbc1461, ec7421f; revert d179818
- Plan: Target files public/hooks/office-status-hook.js (launch record: resolve/create/read/prune; slug, `_cwd`, ghost sweep and status path take the recorded dir), tests/desktopLaunchIdentity.test.js (spawned hook from the main checkout of real git worktrees + unit tests), ADR-002 amendment, spec. Steps: implement -> focused tests -> live replay of captured desktop payloads -> full vitest -> fresh adversarial review. Risk: a session pinned to a wrong first cwd (upgrade window, documented); record dir growth (30-day prune). Rollback: revert the commit; records become unused. AC coverage: AC-1..AC-7 each get a test. Confidence: 88% — the design removes the per-event derivation every prior failure shared; Claude Code resume keeping session_id is assumed from the `--fork-session` flag semantics.

---

## Known Risk

- Root Cause: the hook names its file and `_cwd` from `process.cwd()`; the Claude desktop app runs global hooks from the main checkout, so all desktop worktree sessions of one repo share one file.
- Sessions already running when the hook is upgraded are pinned to the cwd of their first event under the new hook (which may follow a `cd`). Their pre-upgrade `office-status-main-*.json` is not deleted; it ages out in the 5-minute window.
- Two sessions that record the same checkout share one file, as two CLI sessions in one checkout do today (ADR-002 §1).

---

## Conflict Resolution

none

## Decisions

### D-1: Identity source = first event's payload cwd, recorded once
- Decision: the first event with a session_id and an absolute payload cwd writes `<status dir>/office-session-launch/<sha256(session_id)>.json`; every later event uses it.
- Reason: each withdrawn attempt failed because identity was re-derived per event (cd moved it) or from the transcript (lossy folder name, 64 KB head, forked history). A record read back never moves.
- Alternatives: transcript first cwd (fails on forks/long heads); folder-name anchor (lossy); per-event payload cwd (moves on cd); SessionStart hook (installer change, still needs a record).
- Impact: one small file per session; pruned after 30 days. → promoted: ADR-002

## Skill Notes

none

## Drift Log

- Recovered context: prior attempts archived under .agentcortex/context/archive/ (root; claude-strange-greider-1a78c7-20261216.md) — session: 2026-12-16
- Spec AC-5 refined after review round 1 (same branch, before merge): an unreadable/invalid record now makes the event write nothing instead of falling back to process.cwd(); CLI stay-on-launch-file stated. Authored in this session; not yet shipped.
- ADR amendment authority: amending accepted ADR-002 §1 was requested in the task brief from session local_229a02a4 (2026-12-16, "Governed as architecture-change: spec + ADR-002 §1 amendment"). The PR stays open for owner review; this session does not merge it.

## Review Feedback

- Round 2 (fresh reviewer): no identity hole; held the record open with FileShare.None -> event skipped in 162 ms, main file not written. Nits fixed: record-dir creation failure now skips a worktree-resolved event instead of writing main (test); ENOTDIR read = missing. Accepted by design: main-launched session that enters a worktree stays on main; CLI drive-letter respelling; prune cost on 20k records only at a new session's first event.
- Round 1 (fresh reviewer, diff + spec only): no blocker identity hole. Should-fix: (1) a non-ENOENT record read error (EBUSY/EPERM) or the empty instant of the `wx` fallback made one event fall back to process.cwd() = main file, where a prompt could take over main's file -> fixed: settled re-read (3 x 25 ms), then `{ skip: true }` (event writes nothing); (2) `/clear` after cd records the new cwd -> documented (spec Out of scope, ADR); (3) CLI mid-session behavior change undocumented -> documented + test; (4) sweep and Stop/SessionEnd stamps not proven -> tests added; mutations M3 sweep, skip->fallback and stamp revert now each fail 1-2 tests. Nit: UNC/device record paths -> rejected as invalid (test). Nit: path spelling splits a checkout into two files -> documented (no overwrite/delete).

## Red Team Findings

none

## Design Reference

none (no user-visible UI change; hook data path only)

## Observability

Sink: none (hook is crash-proof by contract; failures degrade to skip or the pre-change identity, never stderr noise) | Scope: public/hooks/office-status-hook.js | Verified: yes (tests for unreadable, invalid, unwritable records)

## Resume

- State: implementation, review and tests done on 20613c2; ship records in the same PR; PR left open for owner review.
- Completed: launch record in public/hooks/office-status-hook.js, tests/desktopLaunchIdentity.test.js, spec, ADR-002 amendment (2).
- Next: owner reviews and merges the PR; a release (version bump) is a separate step if wanted.
- Context: the installed hook at ~/.claude/office-status-hook.js is updated only by `agent-virtual-office setup` / a release, not by this PR.

### Read Map

- `docs/specs/desktop-worktree-launch-identity.md` (design, ACs, out of scope)
- `docs/adr/ADR-002-multi-worktree-session-design.md` (Amendment 2026-12-16 (2))
- `public/hooks/office-status-hook.js` (`resolveLaunchDir`, `sessionLaunchDir`, `getStatusFile`)

### Skip List

- Withdrawn attempts a85aea6/bbc1461/ec7421f: superseded by this design.

### Context Snapshot

- Desktop worktree sessions write `office-status-<branch>-<hash(worktree)>.json` with `_cwd` = worktree once the new hook is installed.

## Security Findings

- UNC/device paths: `resolveLaunchDir` returns before any filesystem probe for `\\`/`//` payload paths; records holding them are invalid (tests). Records store only the hash of session_id and a directory path; no secrets.

## Test Gate Results

- 20613c2, PowerShell: `npx vitest run --maxWorkers=3` 182 files passed / 1 skipped; 3168 tests passed / 3 skipped / 0 failed.
- `npm run build` OK; `node scripts/bundle-budget.mjs` PASS 554912 bytes (+1.38%, hook not bundled); `npm run smoke:pack` ALL ASSERTIONS PASSED; `validate.sh` 0 FAIL.
- Mutations: record bypassed 11/16 fail; origin/main hook 14/16 fail; sweep scope, skip->fallback and stamp reverts fail 1-2 tests each.
- Test run: `npx.cmd vitest run --maxWorkers=3` | exit: 0 | tree: 014ae54aaad305e1f4c1ae07e23420356e9bac36 | at: 2026-12-16T10:19:20Z

## Evidence

- implement: new tests/desktopLaunchIdentity.test.js 16/16 PASS (spawned hook, cwd = main checkout of a real repo with two `git worktree`s, temp HOME). Mutation: record bypassed (re-derive per event) -> 11/16 fail incl. every AC-2/AC-3/AC-4 case; origin/main hook -> 14/16 fail.
- Read-before-write (§12.1): hook = standalone CommonJS Claude hook; changed getSessionSlug (dir param), status-file path (lazy per checkout), cleanupGhostAliases scope, 5 `_cwd` stamps, processEvent entry; added launch-record helpers + exports.
- Live capture (opt-in marker on 09:48-09:49Z, capture file truncated back to 607221 bytes): 8 real payloads from two running desktop worktree sessions of this repo (kind-tesla-dcd5c1 owner 01ee5d1ed828; elated-elbakyan-ff0d7d owner 4406225b3a41). Replayed with hook process cwd = main checkout: new hook -> `office-status-claude-kind-tesla-dcd5c1-e3be.json` (_cwd kind-tesla) + `office-status-feat-codex-token-meter-ff6c.json` (_cwd elated-elbakyan), 2 records; origin/main hook -> one `office-status-main-2595.json`. scanAndMerge(root = main): new = sessionCount 2 (`claude-kind-tesla-dcd5c1-e3be~ops`, `feat-codex-token-meter-ff6c~dev`); origin/main = one merged session.

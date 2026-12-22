# Work Log: fix/vite-security-v1.7.5

## Header

- Branch: `fix/vite-security-v1.7.5`
- Classification: `hotfix`
- Classified by: `claude-fable-5-2`
- Frozen: `2026-12-22`
- Created Date: `2026-12-22`
- Owner: `claude-code (owner: KbWen)`
- Guardrails Mode: `Full`
- Current Phase: `ship`
- Diff Base SHA: `776fffb`
- Checkpoint SHA: `776fffb`
- Recommended Skills: `none`
- Primary Domain Snapshot: `hook-integration`
- SSoT Sequence: `172`

---

## Session Info

- Agent: `claude-fable-5-2`; one read-only review delegated to a Sonnet subagent
- Session: `2026-12-22 09:27 UTC`
- Platform: `claude-code`
- Guardrails loaded: core + testing + security (already in context from the same session's feature unit)

---

## Task Description

`npm audit` on `main` reported a critical advisory for the Vite dev server (GHSA-p4f5-76q4-ffq7), which the default launch runs. Update past it, then cut v1.7.5 for the 2026-12-22 wave (#283) as the owner asked ("expecting we can push a version users can feel").

---

## Phase Sequence

| Phase | Status | Entered | Notes |
|---|---|---|---|
| bootstrap | done | 2026-12-22 | hotfix: production dependency advisory |
| plan | done | 2026-12-22 | see ## Plan |
| implement | done | 2026-12-22 | scope grew by one defect, see ## Drift Log |
| review | done | 2026-12-22 | fresh read-only reviewer, PASS |
| test | done | 2026-12-22 | see ## Evidence |
| ship | done | 2026-12-22 | SSoT 172 -> 173 |

---

## Phase Summary

- bootstrap: hotfix. SSoT (seq 172) and backlog already read in this session.
- plan: see ## Plan.
- implement: Vite `~8.2.6`, Vitest `^4.1.12`; dev-server status-dir watcher made non-recursive (`vite.config.mjs`); test F-5 added; two load-sensitive waits fixed in tests; version 1.7.5; CHANGELOG; backlog rows AVO-232 to AVO-236; L2 entry.
- review: fresh Sonnet reviewer on the working tree, no blockers, four nits. Acted on: CHANGELOG wording (two places, one of them a wrong claim that screens dim), one comment reflow. Recorded: watcher is not re-armed after the status dir is recreated (both servers, AVO-234). Not acted on: closing the watcher when the HTTP server never listened (same as before the change).
- test: see ## Evidence.
- ship: SSoT sequence 172 -> 173, Ship History entry, oldest entry rotated, log archived, INDEX.jsonl appended.

⚡ ACX

---

## Plan

1. Update Vite past the advisory; keep the change as small as the advisory allows.
2. Verify on the updated tree: full suite, build, bundle budget, render/panel/pack smoke, a real browser load of the dev server.
3. Version 1.7.5 in `package.json` and both lockfile fields; CHANGELOG for this PR and #283; backlog; SSoT; archive.
4. After merge: annotated tag, GitHub Release. No npm publication.

Rollback: revert the squash commit; the lockfile returns to Vite 8.2.4.

---

## Gate Evidence

- Gate: bootstrap | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-22T09:27:26Z
- Gate: plan | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-22T09:27:26Z
- Gate: implement | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-22T11:14:21Z
- Gate: review | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-22T11:14:21Z
- Gate: test | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-22T11:14:21Z
- Gate: ship | Verdict: PASS | Classification: hotfix | Timestamp: 2026-12-22T11:14:21Z

---

## Evidence

- `npm audit`: before, 1 critical (vite 8.2.0 to 8.2.4); after `vite@8.2.6`, 2 moderate (vitest 4.1.11); after `vitest@4.1.12`, "found 0 vulnerabilities".
- `npx vitest run --maxWorkers=2`: 189 files / 3236 tests passed, exit 0. Four-worker runs while another process held the CPU at 100% failed one to three timing tests, a different set each run; each passed alone (AVO-236).
- `npm run build` exit 0; `bundle-budget PASS: 557585 bytes; baseline 547333 (+1.87%)`; `npm run smoke` PASS (4 viewports, 0 page errors); `npm run smoke:panel` PASS twice; `npm run smoke:pack` ALL ASSERTIONS PASSED; `scripts/verify-off-hours.mjs` exit 0 on Vite 8.2.6.
- Startup stall, real status dir (6,612 directories, 32,507 files): before, listening after 25.8 s, longest event-loop stall 62.8 s, 5 of 5 probe requests timed out; Vite 8.2.4 did not finish the probe in 170 s. After, listening after 1.3 s, longest stall 1.1 s, 5 of 5 answered; the isolated-dir control gave 1.2 s and 1.1 s. CPU profile before: fs watch start, stat, lstat, readdir on top.
- Live updates after the fix, real status dir: 60 `event: status` pushes in 45 s.
- Test F-5 fails on the old `vite.config.mjs` ("expected 2 to be 1") and passes three times on the new one.
- Vite 8.4.5 (what `npm audit fix` chose first): a second dev server in the same folder exits with "Found another Vite dev process for this project". Not shipped.

---

## External References

none

---

## Design Reference

none (no user-visible UI change in this unit)

---

## Known Risk

- `fs.watch` semantics differ by platform; the same call has run in `server.mjs`. CI on Linux is the cross-platform check.
- The 8.2 line may stop receiving fixes; AVO-235 tracks the move to 8.4.

---

## Decisions

- Stay on the patched 8.2 line (`~8.2.6`) rather than 8.4.5: 8.4 adds a one-server-per-project lock that would change launch behaviour inside a security patch.
- Fix the startup stall in the same PR: it is on the default launch path and was found by this unit's own verification.

---

## Conflict Resolution

none

---

## Skill Notes

none

---

## Drift Log

- Scope grew during implement: verifying the dependency update against the real status dir exposed the recursive-watcher stall (AVO-233). It is in the same module the hotfix exercises and in the owner's request to review past work for problems; fixed here and reported to the owner. Classification unchanged.
- First attempt used `npm audit fix` (Vite 8.4.5); replaced by 8.2.6 after the lock behaviour was seen.
- Receipts for implement/review/test/ship carry the clock time at which this log was written; the phases ran in order within one session.
- Backlog written directly at ship (AVO-232 to AVO-236, order of work, release decision removed, source summary).
- L2 entry appended to docs/architecture/hook-integration.log.md; it is in the PR diff.
- kb-consult: no downstream-capabilities.yaml in this worktree; nothing to read.

---

## Review Feedback

- Fresh reviewer (read-only, Sonnet), Verdict: PASS, no blockers. Nits: watcher not closed if the HTTP server never listened (unchanged from before); watcher not re-armed after dir recreation (parity with `server.mjs`, recorded in AVO-234); R-1 loop sound; CHANGELOG wording (fixed).

---

## Red Team Findings

none

---

## Observability

none

---

## Resume

- State: implementation, review and tests done; ship records are in the same PR.
- Completed: AVO-232, AVO-233, release preparation for v1.7.5.
- Next: merge #284, annotated tag `v1.7.5` on the merge commit, GitHub Release marked latest. No npm publication.
- Context: open owner decisions are at the top of `docs/specs/_product-backlog.md`.

### Read Map

- `vite.config.mjs` (status-dir watcher block in `officeStatusPlugin`), `server.mjs` (`_watcherHandle`)
- `tests/viteDevServerParity.test.js` (F-5)
- `docs/specs/_product-backlog.md` (AVO-232 to AVO-236)

### Skip List

- The Vite 8.4.5 attempt.

### Context Snapshot

- To reproduce the stall, start the dev server without `OFFICE_STATUS_DIR` on a machine with a large `~/.claude`; with an isolated status dir it does not show.
- vitest prints nothing until the end when its output is redirected; a full run with two workers on a loaded machine takes about 8 minutes.

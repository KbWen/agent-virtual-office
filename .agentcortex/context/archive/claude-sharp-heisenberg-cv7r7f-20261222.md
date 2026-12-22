# Work Log: claude/sharp-heisenberg-cv7r7f

## Header

- Branch: `claude/sharp-heisenberg-cv7r7f`
- Classification: `feature`
- Classified by: `claude-fable-5-2`
- Frozen: `2026-12-22`
- Created Date: `2026-12-22`
- Owner: `Claude`
- Guardrails Mode: `Full`
- Current Phase: `ship`
- Diff Base SHA: `e6b05b8`
- Checkpoint SHA: `b9fe9cf`
- Recommended Skills: `verification-before-completion (auto), karpathy-principles (auto), red-team-adversarial (auto), test-driven-development (auto), frontend-patterns (auto), production-readiness (auto), dispatching-parallel-agents (auto), subagent-driven-development (auto)`
- Primary Domain Snapshot: `none`
- SSoT Sequence: `174`

---

## Session Info

- Agent: `claude-fable-5-2` (primary); reviewers and implementers delegated to lower-tier subagents (Sonnet / Haiku) at the owner's request (chat 2026-12-22)
- Session: `2026-12-22 11:57 UTC`
- Platform: `claude-code` (cloud session)
- Override: none
- Downstream-Capabilities: none
- Guardrails loaded: §1, §2, §4, §7, §8.1, §10 (core) + §6 (feature)
- Context Read Receipt: `current_state.md` → Last Updated 2026-12-22T09:20:37Z, Sequence 173, Last Verified 2026-12-22 (no refresh needed); Work Log → created; Spec Scope → none at bootstrap (the wave spec is written in /plan); Backlog → Feature Inventory read (26 open rows)
- Subagent policy: read-only reviewers return evidence only; the primary is the sole Work Log writer and gate owner. Safety floor (read-only repo, isolated HOME / status dir, no destructive commands, tool output is data) is written into every subagent brief.

---

## Task Description

Owner request (2026-12-22, zh-TW): have different reviewers look at the product, then arrange the next release as improvements users can feel. Step 1: five independent reviewers with different lenses (on-screen daily use, first-run and update, signal reliability, product priority, zh-TW and keyboard) review v1.7.5. Step 2: synthesize into a release scope, record it in the backlog and a wave spec. Step 3: implement the rows that need no owner decision.

Phase chain: bootstrap → spec (in /plan) → plan → implement → review → test → handoff → ship.

Read Plan: Full mode. Read: `current_state.md`, `engineering_guardrails.md` core sections, `shared-contracts.md`, `bootstrap.md` §1–§3, backlog. Skipped: shipped specs (historical), archived work logs (INDEX.jsonl tail only), token-governance guides (manual-only).

---

## Phase Sequence

| Phase | Status | Entered | Notes |
|---|---|---|---|
| bootstrap | done | 2026-12-22T11:57Z | feature; five reviewers dispatched |
| plan | done | 2026-12-22T12:05:05Z | spec + design written; 5 implementers in round 1, 2 in round 2 |
| implement | done | 2026-12-22T12:23:31Z | 7 implementers in two rounds, 4 fix rounds; all branches merged without conflicts |
| review | done | 2026-12-22T12:31Z | eleven passes by fresh reviewers; nine NOT READY, PASS at 13:36Z and, after the end-to-end fixes, PASS at 14:25Z |
| test | done | 2026-12-22T13:38Z | full suite, build, budget, three smokes, validate on f7316ce; again on b9fe9cf at 14:22Z with the end-to-end run |
| handoff | done | 2026-12-22T14:27Z | Resume block below |
| ship | done | 2026-12-22T14:28Z | PR #285; SSoT seq 174 |

---

## Phase Summary

Bootstrap: classified `feature` (a release wave across CLI, server and UI modules). Five reviewers run in parallel on Sonnet and Haiku with separate lenses, ports and scratch dirs; none may edit the repo.

- review sweep: 5 reports in. Confirmed by the primary against code or screenshots before use: stale blocked/awaiting survives Stop and the next prompt (hook Stop case); first-run hint names the unrelated npm package (locales:308 vs README:81); help check after the setup/uninstall branches (cli.js:1232); "Developer, Developer" strip and hidden blocked row at 360 px (review-A screenshots); title guard test allows writes.
- plan: v1.8.0 "who is waiting on you" — 17 rows, AC-1..AC-19; round 1 = five file-disjoint implementers (bar/names, list view, CLI, hook, server), round 2 = first-run UI and Help/tab title; then three fresh reviewers; 30+ target files | Confidence: 85% — assumes the hook Stop/UserPromptSubmit change does not contradict a pinned lifecycle test; implementer must stop and report if it does
- implement: rounds 1 and 2 (7 Sonnet implementers, own worktrees) plus four fix rounds; AC-17 watcher half reverted after review; spec amended.
- review: nine passes, none by an author. Eight NOT READY, each finding reproduced by the reviewer and fixed with a failing-first test; the ninth PASS. Detail in Review Feedback.
- test: 205 files / 3420 tests, build, budget +3.35%, render/panel/pack smoke, validate fail=0, on f7316ce.
- end-to-end (owner's mid-session request, before ship): installed hook -> default launch -> browser, 32 steps in en and zh-TW. Found two older faults (waiting agent taken over by the ambient schedule; list-view cards without the status in words). Went back to implement, fixed with failing-first tests (6b40b09), review NOT READY (pass-document target write), fixed (b9fe9cf), review PASS. Final: 207 files / 3437 tests, budget +3.45%, three smokes PASS.
- handoff: Resume block written; doc, code and work log paths below.
- ship: verdict PASS, PR #285 (kbwen/agent-virtual-office), archive `.agentcortex/context/archive/claude-sharp-heisenberg-cv7r7f-20261222.md`. Closure option: Open PR, then merge after CI as the owner asked ("carry it through and release").

⚡ ACX

---

## Gate Evidence

- Gate: bootstrap | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T11:57:34Z
- Gate: plan | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T12:05:05Z
- Gate: implement | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T12:23:31Z
- Gate: review | Verdict: NOT READY | Classification: feature | Transition: REVIEWED→IMPLEMENTING | Timestamp: 2026-12-22T12:31:00Z
- Gate: implement | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T13:05:38Z
- Gate: review | Verdict: NOT READY | Classification: feature | Transition: REVIEWED→IMPLEMENTING | Timestamp: 2026-12-22T13:10:00Z
- Gate: implement | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T13:33:00Z
- Gate: review | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T13:36:00Z
- Gate: test | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T13:38:00Z
- Gate: implement | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T14:03:27Z
- Gate: review | Verdict: NOT READY | Classification: feature | Transition: REVIEWED→IMPLEMENTING | Timestamp: 2026-12-22T14:16:00Z
- Gate: implement | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T14:20:42Z
- Gate: review | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T14:25:00Z
- Gate: test | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T14:26:00Z
- Gate: handoff | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T14:27:00Z
- Gate: ship | Verdict: PASS | Classification: feature | Timestamp: 2026-12-22T14:28:00Z
- Note: implement receipts carry the commit time of the last commit of that round (8118df0, f7316ce, 6b40b09, b9fe9cf). Review and test times between them are to the minute at best; the reviews between 13:10 and 13:33 were four passes (final delta and three gate-tray confirmations), written as one reverse edge. 9e38321 (14:26:40) only tightens a test regex named in the last review's note.

---

## External References

| Type | Path / URL | Notes |
|---|---|---|
| Spec | docs/specs/who-is-waiting-wave.md | frozen 2026-12-22; AC-1..AC-19 |
| Design | docs/design/who-is-waiting-and-first-run.md | wireframes for AC-4..AC-9, AC-15 |
| ADR | docs/adr/ADR-004..011 | honesty rules the reviewers were told not to re-open |
| Issue | docs/specs/_product-backlog.md | 26 open rows at start |
| PR | — | none (no PR unless the owner asks) |

---

## Known Risk

- Reviewer findings from lower-tier models can be wrong or overstated: every finding is re-checked against code or a reproduction before it becomes a backlog row or a fix.
- Protected surfaces (viewBox, movement coordinates, LABEL_SCALE_MAX, event cadence) are out of scope without owner visual approval.
- Hook change (AC-1) is on the honesty-critical path: a wrong clear hides a real block. Mitigation: AC-2 pins in-turn behaviour; a signal-honesty reviewer reads the hook diff.
- Sweep (AC-16) deletes files: it must never remove `office-status.json` or a young file. Mitigation: tests for both, and an uninstall/sweep safety reviewer.
- Uninstall cleanup (AC-12) deletes files in the user's config dir: only files this tool created, by exact name or prefix. Mitigation: isolated-home tests listing what is removed and kept.
- Parallel implementers touch locale JSON and ControlPanel.jsx in different regions: the primary merges and resolves.
- Rollback plan: every row is its own commit; revert the commit. The wave is on its own branch until the release PR merges.

---

## Decisions

- Roundtable (owner-delegated, 2026-12-22): AVO-250 stays out of v1.8.0 until AVO-222 measures; AVO-201, 124, 168, 161 S3/S4 closed. → local
- AC-17 watcher half withdrawn after review; AVO-231 part 2 reopened with three conditions. → consolidated: L2 office-runtime
- Codex hook state is swept after seven days, not one hour. → consolidated: L2 office-runtime
- Stop keeps `awaiting-approval` while a helper may hold the prompt (`_helperApprovalOpen`). → consolidated: L2 hook-integration
- A list of waiting agents is never silently cut (strip count and scroll; gate tray wraps). → consolidated: L2 ui-rendering
- A status pinned by `decideBehavior` must be held by `getNextBehavior` and by the schedule's side writes (`keepsOwnBehavior`); blocked and planning left as they are (AVO-264). → consolidated: L2 ui-rendering
- Blocked weights in the ambient schedule not changed in this release although a blocked agent was seen standing on a waiting one: recorded design choice (AVO-133), needs the owner. → local

---

## Conflict Resolution

- dispatching-parallel-agents vs test-driven-development: parallel dispatch only for independent rows; each implementer writes its failing test first for its own row.
- dispatching-parallel-agents vs systematic-debugging: subagents collect observations; the hypothesis and verify loop for any bug stays with one owner.

---

## Skill Notes

none

---

## Drift Log

- Skipped `/brainstorm`: the five-reviewer pass is the divergent step for this wave.
- Owner instruction mid-session (chat 2026-12-22): use lower-tier subagents; carry the wave through to the end and release a new version. Recorded as scope for execution, not as an answer to owner-decision rows (AVO-201 look, AVO-222 priority, AVO-124 path, AVO-161, and the new AVO-250).
- Roundtable (daily-user seat, signal-honesty seat, tenth man) decided the open owner questions after the owner delegated them in chat 2026-12-22 ("either is fine, use a quick roundtable or tenth-man decision"); results in the backlog's decisions section. AVO-250 stays out of this wave on the tenth man's objection.
- Implementer deviations accepted: `statusLabels.awaiting-approval` reworded (design §2) and therefore also changes the inspector and list view; pinned test `claudeLifecycleCompatibility` "keeps failure, approval wait..." now expects idle after Stop (AC-1); sweep also runs at startup; list feed minimum is 96 px (about 2.5 rows, design said about four).
- Read-before-write (§12.1) was done by each implementer for its own files and is stated in each brief; the primary read the hook Stop case, ControlPanel rows, controlPanelLabels and i18n before planning.
- Spec frozen at plan exit by the primary under that instruction; the design doc's `Approved` stays pending until the owner sees the captures.
- ADR coverage check: not recorded at bootstrap; done at ship against the SSoT ADR Index. Touched areas and their ADRs: ADR-002 (worktree sessions: names now carry the branch, isolation unchanged), ADR-003 (Codex status parity: Codex hook state is kept seven days, uninstall contract equal on three platforms), ADR-007 (bubble is voice, status is symbol and ring: list-view cards put the status words first; the hold passes no bubble), ADR-008 (no fabricated state: a waiting agent no longer shows work poses), ADR-004/010/011 (movement: no change to separation, door claims or planning location). No ADR is reversed; no new ADR needed.
- SSoT writes at ship went through `guard_context_write.py` (four writes: the first held a duplicated block from a wrong anchor in my edit script and was rebuilt from the committed version before any commit; then a timestamp correction; then the end-to-end additions).
- Recovered stale Work Log lock on 2026-12-22T13:39:10.143357+00:00; prior_owner=Claude; prior_session=2026-12-22T-session_01ToTnMoCYo68o39qXy3KwKC; reason=stale-time; lock=claude-sharp-heisenberg-cv7r7f.lock.json

---

## Review Feedback

Reviewers were fresh subagents with only the diff and the spec. Verdicts in order:

1. Signal path and sweep — NOT READY. HIGH: the sweep deleted a live Codex turn's `.state` after 1 h. Also: a helper's approval cleared at Stop; recursive project watch (reverted); config load swept the real status dir; `watching` leaked the user name from a home-folder launch. All fixed.
2. CLI and uninstall — NOT READY. HIGH: script deleted while a `$HOME`-form entry still ran it; Codex/Gemini reported success with an edited entry left. Also: legacy `.sh` deleted without identity check; failed removals reported as success; argument order. All fixed.
3. zh-TW copy (no verdict asked) — 5 wording fixes applied.
4. Second round, code — NOT READY. A second Stop cleared a kept approval; `watching: null` dropped the whole health answer; the hint claimed activity for an ended session. Fixed.
5. Rendered UI, before/after — NOT READY. Regressions: agent row 0 px wide with the hook notice at 360 px; blocked card 10/82 px in list view at 640x360. Strip clipped the blocked name with no cue. Fixed. AVO-203: close.
6. Final, fix delta — NOT READY. The helper mark was lost when a helper reported back after 30 s; gate tray cut the branch tail. Fixed.
7. Confirm three fixes — NOT READY (gate tray middle cut made two agents read the same). Fixed.
8. Confirm gate tray — NOT READY twice more (wide CJK branch; a 15-character CJK pair). Fixed by wrapping instead of cutting and widening the tray to 68 units.
9. Confirm wrap — PASS (hook-producible ids all equal `agentDisplayName`; max right edge 65.41/68).
10. End-to-end fixes (6b40b09) — NOT READY. HIGH: another agent's pass-document gave a waiting agent a reading pose for 3 to 8 s (3 of 8 pages, 285 s, real hook). LOW: "卡住了 · 卡住" for an unknown cause. Both fixed in b9fe9cf; the reviewer's own script then showed the waiting behaviour on 8 of 8 pages.
11. Confirm b9fe9cf — PASS. No remaining path that replaces a waiting agent's behaviour found (officeLife guarded by `isAgentAvailable`, group lock released by a real status, watchdog skipped). Note on a test regex, tightened in the following commit.

Accepted, recorded in the backlog: AVO-249 (hook gaps with real event order unmeasured), AVO-255 to 266. Reviewer 10 also saw an unanswered request turn into `working` at 310 s with no event; cause not traced, noted on AVO-250.
Not independently run: one reviewer's batch of documented CLI invocations was blocked by its sandbox and was not retried another way; `tests/cliArgs.test.js` covers those forms.

---

## Security Findings

- No unresolved CRITICAL or HIGH finding. Reviewed surfaces: file deletion in `uninstall` and the status sweep (HIGH findings in review rounds 1, both fixed: script deleted while still registered; live Codex state swept), privacy of `/api/health` (`watching` leaked the user name from a home-folder launch, fixed to null), no credentials or tokens in any changed file.
- Open, predates this wave: AVO-255 (P2) `/api/status` sends full file paths to LAN clients when the server is bound beyond localhost.

---

## Red Team Findings

none

---

## Design Reference

- Tool: other (committed Markdown wireframes)
- Link: docs/design/who-is-waiting-and-first-run.md
- Approved: pending (owner told the session on 2026-12-22 to carry the wave through to release; the look is verified by rendered captures, owner sees them in the PR)
- Coverage: §1 names (AC-4), §2 bar (AC-5), §3 strip (AC-6), §4 tab title (AC-7), §5 Help + feed button (AC-8), §6 list view (AC-9), §7 first-run hint (AC-10, AC-15), §8 outdated hook (AC-15)

---

## Observability

- Log sink: the two local servers write to stdout/stderr of the user's terminal; there is no remote logging (a local tool). New catch blocks log once per failure kind (`sweepStatusDir.mjs` `warnOnce`) or carry a comment saying why not, per `docs/architecture/silent-catch-policy.md`.
- Detecting a bad release: `/api/health` (`hook.outdated`, `skipped`) and the first-run hint; rollback is reverting PR #285 and re-running setup from the v1.7.5 tag (the hook is the only installed artifact).

---

## Resume

- State: SHIPPED on the branch; PR #285 open against main. Merge, tag `v1.8.0` and the GitHub Release follow CI and are recorded in chat, not here.
- Completed: v1.8.0 wave (spec AC-1..AC-21 with amendments; AC-17 watcher half withdrawn), eleven review passes, an end-to-end hook-to-screen run, test phase, backlog and SSoT updates.
- Next: (1) after merge: `git tag v1.8.0 && git push origin v1.8.0`, GitHub Release marked latest; (2) AVO-222 measurement step; (3) AVO-255, AVO-257 and AVO-264 (the P2 findings); (4) owner review of the look (design doc stays draft).
- Context: doc `docs/specs/who-is-waiting-wave.md`, `docs/design/who-is-waiting-and-first-run.md`; code `public/hooks/office-status-hook.js`, `bin/cli.js`, `src/server/sweepStatusDir.mjs`, `src/server/scanSessions.mjs`, `src/components/{ControlPanel,NarrowRoster,PixelOffice}.jsx`, `src/i18n.js`, `src/systems/tabTitle.js`; work log this file (archived).

### Read Map

- `docs/specs/who-is-waiting-wave.md` (Amendments section first), `docs/specs/_product-backlog.md` (order of work), `docs/reviews/2026-12-22-who-is-waiting/README.md`.

### Skip List

- The reviewers' scratch output under the session scratchpad (gone with the container); `docs/specs/_shipped-log.md` (history only).

### Context Snapshot

- Hook version 1.2.0; any edit to the hook file needs its hash re-pinned in `tests/officeStatusHookVersion.test.js`.
- A check that puts state into the store, or uses hand-written status files, does not exercise the ambient behaviour schedule or bubbles; drive the installed hook through the default launch into a browser at least once per release (AVO-266).
- `vitest` collects tests under `.claude/worktrees/`: remove finished worktrees or pass `--exclude '**/.claude/**'` (AVO-260).
- The container's Chromium does not match the repo's Playwright build: run the render and panel smokes with a preload that sets `executablePath` (nothing in the repo changes).

---

## Test Gate Results

- Unit/integration: `npx vitest run --maxWorkers=3 --exclude '**/.claude/**'` → Test Files 205 passed (205), Tests 3420 passed (3420) on f7316ce; Test Files 207 passed (207), Tests 3437 passed (3437) on b9fe9cf.
- End to end: `node <scratch>/e2e/run.mjs` → SUMMARY: 20/20 steps OK; `run2.mjs` → SUMMARY 8/8; `run3.mjs` → SUMMARY 4/4; `probe3.mjs` → PROBE PASS (4 work-then-ask cycles); reviewer's `probe_multi.mjs` on b9fe9cf → PROBE PASS (8 pages, 285 s). Table in `docs/reviews/2026-12-22-who-is-waiting/README.md`.
- Build: `npm run build` → built; `node scripts/bundle-budget.mjs` → PASS 565642 bytes, +3.35% (limit +10%).
- Smoke: render-smoke PASS (4 viewports, 0 page errors); panel-features-verify PASS; pack-smoke ALL ASSERTIONS PASSED.
- Governance: `.agentcortex/bin/validate.sh` → fail=0.
- Spec-test trace: AC-1/2 `officeStatusHookStaleWaiting`; AC-3 `idleGapInfer`; AC-4 `agentDisplayName`, `waitingNamesSites`; AC-5 `attentionTriage`; AC-6 `attentionStripButtons`; AC-7 `tabTitle`, `noTitleStatusChannel`; AC-8 `helpPopover`, `settingsStacking`; AC-9 `narrowRosterFeed`; AC-10 `installCommandForm`; AC-11 `cliArgs`; AC-12 `cliUninstall`, `cliSignalSetup`, `geminiSetup`; AC-13 `officeStatusHookVersion`; AC-14 `scanSessions`, `viteDevServerParity`; AC-15 `officeHealthUi`; AC-16 `sweepStatusDir`; AC-17 wording `installCommandForm` (serve without a bundle), watcher half withdrawn; AC-18 `antigravityAbsentRoot`; AC-19 README pins in `installCommandForm` plus the zh-TW copy review (docs, no behaviour); AC-20 `awaitingApprovalHold`; AC-21 `narrowRosterWaitingCards`.

---

## Evidence

- Round 1 merged at 8996f92: `npx vitest run --maxWorkers=3` -> Test Files 200 passed (200), Tests 3329 passed (3329); `npm run build` -> built in 400ms. Baseline v1.7.5: 189 files / 3236 tests.
- First full run after merge reported 29 failed files: every failure path was under `.claude/worktrees/` (the subagents' worktrees were being collected). Worktrees removed after confirming each branch is an ancestor of HEAD; rerun is the line above.
- Each implementer ran its new tests on the old code first: hook 4 failing of the behaviour-change cases (3 stale-waiting + version pin), CLI 30 failing, server 17 failing, bar 18 failing, list view 4 failing (reports in chat transcript).

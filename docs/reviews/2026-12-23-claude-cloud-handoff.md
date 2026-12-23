# Claude Cloud handoff for PR #289

**Start at Phase 0 and continue through Phase 7.** For each confirmed defect, reproduce it, fix its cause, verify the result and open a focused pull request. Continue past the planning stage. This document records the owner's execution brief. Recording the handoff does not start a cloud session or certify any repair.

- **Project** · [KbWen/agent-virtual-office](https://github.com/KbWen/agent-virtual-office)
- **Tracking PR** · [#289](https://github.com/KbWen/agent-virtual-office/pull/289)
- **Single work queue** · [Consolidated review](2026-12-23-audit.md) and [synthetic screenshot](2026-12-23-waiting.png)
- **Reference point** · [Review at ce22b6f](https://github.com/KbWen/agent-virtual-office/blob/ce22b6fa12d85e632b0bec0539ce1fd4c76df0b3/docs/reviews/2026-12-23-audit.md), covering application baseline `7967639`. Use the two original snapshots only to trace evidence.

## Operating agreement

Read the review from PR #289 even if it has not merged. Record the current PR head and latest `origin/main` SHA separately. Base implementation branches on the latest main. Do not copy review-only commits into fix PRs. Check for existing work before opening a new branch.

Follow the applicable `AGENTS.md`, AgentCortex workflows, gates, locks, evidence rules, ADRs, specs and [backlog](../specs/_product-backlog.md). Use the required work log for each implementation branch. Update the relevant spec before changing a user-visible rule. Protect user data, unrelated edits and historical evidence. Keep changes small and reversible.

The owner authorizes local implementation, verification, commits, pushes and focused PRs for verified work. Keep #289 as the review and tracking entry point. Link each fix PR to #289 and the IDs it covers. Do not auto-merge, force-push, publish packages, tag or release. Do not use real credentials or provider data in fixtures, logs or screenshots.

Proceed independently on clear, safe work within existing decisions. Collect product choices, frozen-spec changes, architectural decisions and protected visual changes for the owner with a recommendation, alternatives and consequences. Honor every required stop or approval. Where the workflow permits, continue independent work while one item awaits a decision.

## Phase 0 · Establish current evidence

1. Compare the reviewed code with current main, existing PRs and shipped fixes. Recheck each issue's scope, likelihood, impact, dependencies and priority. Treat static traces as hypotheses until verified.
2. Create or resume a durable remediation tracker linked from #289. Use one row per independent cause. Record **all** associated IDs and existing AVO references on that row. Keep evidence and acceptance checks for each case even when one fix covers several IDs.
3. Capture the baseline test results, build, bundle size, representative runtime measurements and screenshots. Record the OS, Node version, browser, commit and fixture settings. The review's 3,433 passing and 4 skipped tests are historical evidence. Establish a fresh baseline.
4. Identify the first failing regression and proceed to Phase 1 under the repository workflow. If it is already fixed, record the proof and move to the next item.

| IDs and AVO links | Disposition | Evidence on main | Acceptance check | Branch, commit and PR | Verification, rollback or blocker |
|---|---|---|---|---|---|
| One or more source IDs | See below | File, line, fixture and result | Expected outcome | Link when available | Commands, results and next action |

Use **Confirmed**, **Fixed**, **False Positive**, **Already Resolved**, **Deferred** or **Needs Decision**. Leave unreviewed rows visibly pending until assessed. A failed reproduction alone does not establish a false positive. A verified change in an open PR is still unmerged. Record merge state separately.

## Phase ownership

Each source ID has one primary phase. Carry related evidence across phases without opening duplicate tickets. The 72 IDs identify review observations, including overlaps, non-defects and decisions.

| Phase | Primary IDs |
|---|---|
| 1 · Status | R1, R2, R3, R7, BUG-0, BUG-1, BUG-2, BUG-7, BUG-12, BUG-20, BUG-22 |
| 2 · Security | R4, SEC-1, SEC-2, SEC-3, SEC-4, SEC-5, SEC-6, SEC-7, SEC-8, SEC-9, SEC-10 |
| 3 · Reliability | BUG-3, BUG-4, BUG-5, BUG-6, BUG-8, BUG-9, BUG-10, BUG-11, BUG-13, BUG-14, BUG-15, BUG-16, BUG-17, BUG-18, BUG-19, BUG-21, BUG-23, BUG-24, BUG-25, HON-1, HON-2, HON-3, ARCH-1, ARCH-2, ARCH-3, ARCH-4 |
| 4 · Performance | PERF-1, PERF-2, PERF-3, PERF-4 |
| 5 · Experience | R5, R6, VIS-1, VIS-2, VIS-3, VIS-4, VIS-5, VIS-6, VIS-7, VIS-8, A11Y-1, A11Y-2, A11Y-3, A11Y-4, A11Y-5 |
| 6 · Delivery | CI-1, CI-2, HYG-1, HYG-2, HYG-3 |

## Phase 1 · Correctness and trustworthy status

- **First PR, R1 / BUG-7.** Replay the Gemini role change and switch between one and multiple sessions. Expect waiting counts `1 → 0 → 0 → 1 → 2`. Preserve manual updates and legitimate multi-role payloads.
- **Second PR, R2 / BUG-22.** Release an old heartbeat before and after a newer SSE update finishes debouncing. Expect `1 → 0 → 0 → 0`. Allow a legitimate session departure to lower the merged sequence.
- Recheck helper ownership, fallback after expiry, active counts, event ordering, direct and inferred approvals, and the intermittent Gemini writer failure. Diagnose R7 separately from abandoned locks. Preserve the AVO-222 measurement prerequisite for longer waits.
- Compare API, SSE, store, title, roster, inspector, activity feed, notifications and daily ledgers. Preserve explicit existing behavior such as direct-approval notification silence unless the owner changes it.

## Phase 2 · Security and privacy

Validate each security claim against the actual trust boundary. Prioritize confirmed high-impact risks. Review setup path quoting, local file handling, input limits, public fields, LAN exposure, bridges, permission checks and resource limits. For R4 / SEC-2, test both servers and every public delivery path. Preserve same-file pairing without exposing absolute paths or conflating equal basenames. Use synthetic inputs and retain protections, legitimate integrations and backward compatibility.

## Phase 3 · Reliability and architecture

Test publication and recovery, watcher errors, CLI lifecycle, Docker, reverse proxies, state cleanup, cross-platform behavior and honest scene reactions. Preserve project isolation and live lock ownership. Add contract tests before consolidating duplicates. Follow the [extraction map](../architecture/monolith-extraction-map.md) incrementally. Treat proposed architecture changes as decisions to evaluate. Avoid unrelated rewrites.

## Phase 4 · Performance

Profile React commits, store subscriptions, timers, SVG rendering, memory, file I/O and delivered assets. Compare before and after under the same hardware, build mode, seed, agent count, duration and viewports. Start with the review's 8- and 32-agent movement samples over 30 seconds. Record raw measurements and variance. Keep optimizations only when they deliver a measurable benefit without compromising correctness or visual quality.

## Phase 5 · Visual quality, accessibility and localization

Test status readability, overlap, animations, input focus, keyboard shortcuts, language persistence and Traditional Chinese. Retain the pixel-art style and truthful status cues. Use Playwright to capture comparable before/after images at **360×600, 640×360, 1280×800 and 1920×1080** in English and Traditional Chinese, light and dark themes, normal and reduced motion. Include empty, offline, active and multiple-waiting states, plus long branch names. Check office, roster and embedded panel where applicable.

For protected surfaces or a new art direction, provide choices and a preview for owner approval before changing production UI. Keep the open AVO-267 room-fit decision separate. Recheck the audit's corrections, including initial document language, before assigning fixes.

## Phase 6 · CI, tests and repository hygiene

Add regression and cross-platform coverage, isolate test homes and status fixtures, verify packaging and deployment, and synchronize relevant docs, specs and backlog through their permitted workflows. Check references, provenance and ownership before any cleanup. Preserve the original checkout's local changes, user data and previous evidence.

## Phase 7 · Independent review and delivery

Review the complete change set from a fresh perspective against the current base, acceptance criteria and original evidence. Recheck interactions between fixes, new security risks, speed regressions and visual differences. Reconcile all 72 source IDs, including those deferred or disproved. Keep optional product, art and architecture proposals in a separate ranked list.

Deliver the tracker, PR links and merge states, test and security evidence, performance comparisons, before/after screenshots, unresolved issues with reasons, and outstanding owner decisions with recommended defaults.

## Verification at every phase

Run the applicable project gates. For each fix, reproduce first and add a failing regression test where feasible. Run focused tests, then the full suite and standard checks. Build before tests that boot the production server. Use the repository's supported Node version and locked dependencies in an isolated checkout.

```sh
npm run build
npm test -- --maxWorkers=2
node scripts/bundle-budget.mjs
npm run smoke
npm run smoke:panel
git diff --check
```

Use disposable HOME and USERPROFILE directories for test and smoke processes. Let tests choose their own status paths. A global status-directory override invalidated three home-isolation checks during the review. Run package smoke, restricted Docker checks, soak, end-to-end tests and the repository validator as required by the change and workflow. Inspect the complete branch diff for secrets, scope and compatibility.

Record commands, outcomes, skips, changed files, risks and rollback in each phase. Keep unverified checks explicit. A failed required gate stays open. If blocked by permissions, environment or context, save a checkpoint with the current phase, branch, SHA, linked PRs, remaining IDs, missing evidence and exact next action. Continue the next permitted phase without waiting for routine confirmation.

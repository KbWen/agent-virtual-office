---
status: living
title: Agent Virtual Office — Product Backlog
created: 2026-05-29
last_updated: 2026-12-23
---

# Agent Virtual Office — Product Backlog

> Living index of planned features. Bootstrap reads this to detect ongoing product work.

> [!IMPORTANT]
> **Backlog hygiene rule (owner, 2026-06-15): there is no "Deferred" limbo state.** Every item is
> exactly one of: **DO** (open + actionable), **REFINE** (rewrite into a more precise item), or
> **CLOSE** (`Cancelled` — won't build; reason + decision record required). Items never linger as
> "maybe later". When closing, either delete or move to `## Closed` with a one-line reason.

> **Rotations:**
> - 2026-05-29 — prior backlog #1–#73 (~100% Done) rotated to `_shipped-log.md`.
> - 2026-06-15 — AVO-101+ wave (54 Done/Shipped rows) rotated to `_shipped-log.md`; 11 items
>   closed (7 off-mission per ADR-006 · 2 ADR-rejected · AVO-112 + AVO-137 closed on review).
>   `main` is the canonical product state (all waves merged).
> - 2026-12-22 — 23 Shipped rows (June to December) and the 2026-06-19 tuning, internal-audit and
>   round-2 sections rotated to `_shipped-log.md`. AVO-168, 170 and 181 became open rows, AVO-163 and
>   the AVO-184 remainder were closed, AVO-222 was added, and a second review sweep added AVO-223 to 231.
> - 2026-12-22 (later) — a five-lens review (on-screen use, first run and update, signal reliability,
>   product priority, zh-TW and keyboard) added AVO-237 to 254 and set the v1.8.0 wave.
> - 2026-12-22 (v1.8.0 ship, #285) — 18 wave rows moved to Recently Delivered; the previous wave's
>   7 rows rotated to `_shipped-log.md`; AVO-229 and AVO-203 closed; AVO-231 part 2 stays open;
>   AVO-255 to 260 added from the three review rounds.
> - 2026-12-23 — fixes for the consolidated review of #289 opened as separate pull requests; 14 rows are
>   In Progress until those merge, and AVO-269 to 275 were added. State and evidence: [tracker](../reviews/2026-12-23-remediation-tracker.md).

---

## Feature Inventory — Open / On-Mission Work

> **Found 2026-12-23:** the 2026-10-23 draft that AVO-202 and AVO-204 call "never committed" still exists, untracked, in the
> owner's main checkout (`visual-event-remediation.md`, in the specs folder). Ask the owner before rewriting it from scratch.

> **Order of work (2026-12-22, after v1.8.0).** v1.8.0 (#285, [spec](who-is-waiting-wave.md)) shipped the
> "who is waiting" wave; its rows are under Recently Delivered.
> (1) Next: AVO-222's measurement step, which decides how AVO-249 and AVO-250 (the remaining ways
> "waiting on you" can be wrong) are built. (2) AVO-255 (full paths sent to LAN clients) and AVO-257
> (the first-run hint is unreadable in a narrow window) are the review's two P2 findings.
> (3) AVO-205 is a small docs correction.
> (4) AVO-202 needs its spec written, then unblocks AVO-204's forced runs and AVO-207's remaining
> frames. (5) AVO-204. (6) AVO-200 is frozen and ready behind its
> flag. The P3 quick-wins (AVO-225, 230 remainder, 231 part 2, 235, 236, 170, 181, 211, 221, 252,
> 256, 258, 259, 260) are independent and can fill any gap.

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-222 | Read session status from the tools' own session logs; keep hooks only for blocked states | product | real-ai-behavior | P1 | [Evaluation](../reviews/2026-12-16-transcript-first-status-evaluation.md); spec and ADR to write | architecture-change | Pending | Owner goal: no re-install and no permission step after an update. Evaluated in PR #282, which recommends a hybrid: the server reads Claude transcripts and Codex rollouts, and a small optional hook reports only the blocked states. Step 1 is measurement, with no product code: answer the open questions in the evaluation (whether transcripts record permission-denied and API failures and how soon, how fresh a transcript is, whether Codex rollouts record approvals, how a log reader and a hook merge for one session). Then spec and ADR (it changes "hooks are the status source"), then a harness comparing the reader with today's hook output on the same sessions. Antigravity is out of scope. Priority proposed 2026-12-22, for the owner to confirm. Confirmed P1 by roundtable 2026-12-22; the measurement step is the first work after v1.8.0 and also answers AVO-249 and AVO-250 (add to its list: which event or log record follows an approval, a No, an Esc and a killed terminal). |
| AVO-205 | Correct the stale office-plan manifest and resume pointers | review-finding | tech-debt | P2 | — | quick-win | Pending | Refined 2026-12-22. The bundle this row once called untracked is committed (`docs/reviews/2026-10-19-office-plan-manifest.json`, `2026-10-19-office-plan-confirmation.md`, and the AVO-199/200/201 specs). What is left: the manifest still says `runtime_implementation: not-started`, although AVO-199 shipped and the AVO-201 runtime is merged behind its flag. Update or supersede it, and check that resume pointers in the docs name delivered state. |
| AVO-202 | Finish visitor lifecycle verification and size the foot-anchored boss | review-finding | game-feel | P1 | To write (the shared 2026-10-23 draft was never committed) | feature | Pending | Routing and collision part delivered in PR #267 (boss and dog on shared navigation, lounge collision fix). Still open, checked 2026-12-22: the boss is the inline drawing at `scale(1.35)` in [PixelOffice.jsx](../../src/components/PixelOffice.jsx), with no Pixel boss master. Write the spec first: footprint, door contention, pause and lifecycle checks against the current build. Existing before/after material: `docs/reviews/2026-11-08-visitor-routes/`. Blocks the forced visitor runs in AVO-204 and the boss, dog and cat frames in AVO-207. |
| AVO-204 | Soak timing/report truth, forced visitor coverage and watcher-test stability | review-finding | ci-infra | P2 | To write (the shared 2026-10-23 draft was never committed) | feature | Pending | Measurement foundation first; forced rendered visitor scenarios after AVO-202; coverage thresholds unchanged. The audit findings it cites (F-04, F-05) are not in the repo, so restate them from current behaviour in the spec. Includes the open half of AVO-195: promote the stale-label soak warning to a failing check after a quiet period. Watcher-test time limits were raised in AVO-220; what remains here is the soak timing and report truth. |
| AVO-200 | Signal-driven single planning seat in the existing meeting room | product | real-ai-behavior | P3 | docs/specs/avo-200-planning-pod-meeting-room.md | architecture-change | Pending | Plan frozen; ADR-011 and design accepted. Its dependency, the AVO-199 shared rollout config, is shipped. Runtime not started; it ships behind `planningPodEnabled` (default `false`). |
| AVO-207 | Pixel frames for the boss, dog and cat; optional redo of back and action views | product | brand | P3 | docs/specs/avo-207-pixel-walk-cycles.md | feature | Pending | Increments 1 and 2 shipped (PR #273, #274): the walk-cycle mechanism, the derivation recipe (`scripts/pixel_walk_derive.py`, `--review` overlay required) and walk cycles for all eight roles; the spec is marked shipped. Remaining, as a new increment with its own spec section: boss, dog and cat frames, which need a Pixel boss master first (AVO-202), and an optional sheet-based redo of back and action views. Frames must match the master natively; no resizing. |
| AVO-225 | Fit the remaining long labels by measured width | review-finding | ui-rendering | P3 | — | quick-win | In Progress | Follow-up to AVO-215, same rule (`fitBubbleText`; see the ui-rendering log). Sites still cut by character count or not at all: the inspector's task line and history rows (`truncate(task, 30)` and `truncate(a.message, 22)` overflow the 200-unit card with CJK text); the in-scene name pill (no width cap for a long custom name); the worktree branch badge (as wide as the name pill, narrower than its 16-character text for short names); the feed rows (a long name pushes the time label out); the pair-link file label. Source review 2026-12-22, each cause confirmed by reading the code; not rendered yet, so measure in a browser before fixing. Fix open 2026-12-23: [#313](https://github.com/KbWen/agent-virtual-office/pull/313), measured in Chromium at three sizes. |
| AVO-230 | Explain a session that is hidden: clock skew and subdirectory launches | review-finding | real-ai-behavior | P3 | — | feature | Pending | Two ways hooks fire while the office stays empty, with no hint. (1) A status stamped more than five minutes ahead of the server clock (`FUTURE_MS` in [scanSessions.mjs](../../src/server/scanSessions.mjs)) is skipped silently and never pruned; this can happen in a container after host sleep. (2) A session started in a subdirectory of the project does not match an office started at the repository root, because the git lookup only checks `<dir>/.git`. Count skipped sessions by reason in the health response and show a short hint; for (2), walk up to the git root before comparing. Status honesty applies: never show a skipped session as fresh. Source review 2026-12-22, cause confirmed by reading the code; not run, so reproduce with a fixture before fixing. |
| AVO-231 | Launcher paths: `serve` from the GitHub install, and the no-hooks file watcher | review-finding | tech-debt | P3 | — | quick-win | Pending | (1) `serve` needs `dist/index.html`, but `dist` is neither committed nor in the package `files`, and there is no `prepare` script, so `npx github:... serve` cannot find a bundle while the help text advertises it. Build on install, or reword the help and docs to "build in a clone, then `node server.mjs`". (2) The zero-config file watcher in `vite.config.mjs` filters on the Vite root, which is the package directory when started through the CLI, so edits in the user's project never reach it; use the resolved project root. Source review 2026-12-22, cause confirmed by reading the code; not run, so reproduce with a fixture before fixing. Review 2026-12-22: part 1 (wording) is in the v1.8.0 wave. Part 2 was built and then reverted: watching the user's project recursively can stall startup on a large tree (the AVO-233 failure), had no watcher error handler, and its fallback status carried no project, so another project's office showed it. Redo part 2 with a bounded watch (depth and ignore list measured on a large tree), an error handler, and the project stamped on the fallback write. Part 1 shipped in v1.8.0 (#285). |
| AVO-170 | Let the user choose whether the blocked alert plays a sound; one episode must not notify twice | product | info-density | P3 | — | quick-win | In Progress | Refined 2026-12-22 from the 2026-06-19 tuning list. `src/inference/desktopNotifier.js` sends both the 30 s blocked notice and the recurring-failure notice with `silent: false`. Add a preference whose default keeps the sound (it is a functional come-back alert), and a test that the two paths cannot both fire for one blocked episode. The visual banner is unchanged. Fix open 2026-12-23: [#302](https://github.com/KbWen/agent-virtual-office/pull/302) sends one notice per episode. Remaining: the sound preference. |
| AVO-181 | One checked source for the role list; decide whether planning counts as active | review-finding | tech-debt | P3 | — | quick-win | In Progress | Remainder of the 2026-06-19 sweep item; the blocked-family part shipped in PR #180. `VALID_ROLES` is defined in seven places (server scan, store, status contract, bridge, three hook files) and a parity test covers the Codex hook only (`tests/codexHookContractParity.test.js`). Hooks cannot import, so extend the parity test to every copy and import the shared list where that is possible. Separately, decide whether `planning` counts in the three "active" counts before merging them. Fix open 2026-12-23: [#309](https://github.com/KbWen/agent-virtual-office/pull/309) shares the role list and tests every copy; [#299](https://github.com/KbWen/agent-virtual-office/pull/299) counts `planning` as active. |
| AVO-211 | Run a focused Windows CLI smoke job in CI | infra | ci-infra | P3 | — | quick-win | In Progress | [CI](../../.github/workflows/ci.yml#L11) currently runs the product jobs on Ubuntu. The [pack smoke spec](npm-pack-install-smoke.md) scoped Windows to local verification. Reuse the existing Windows-aware setup, uninstall, and hook fixtures in a small `windows-latest` job with isolated temporary config directories. Fix open 2026-12-23: [#315](https://github.com/KbWen/agent-virtual-office/pull/315) adds the job as informational. Remaining: make it required after repeated passes on main. |
| AVO-221 | Keep a launch record intact on filesystems without hard links | review-finding | tech-debt | P3 | — | quick-win | In Progress | Review 2026-12-22 of the v1.7.3/v1.7.4 hook changes: where hard links are unavailable the launch record is written in place, so a crash mid-write can leave a truncated record and that session stays hidden until the 30-day prune. Write to a temporary name and rename, and treat an unparseable record as missing. While there, confirm whether a reused session id can stay pinned to a deleted worktree. No report from a real install yet. Kept open by roundtable 2026-12-22: a truncated record hides a live session, and nobody reports an agent they cannot see. Fix open 2026-12-23: [#299](https://github.com/KbWen/agent-virtual-office/pull/299), also for a deleted worktree. |
| AVO-235 | Decide how to move to Vite 8.4 and its one-server-per-project lock | chore | tech-debt | P3 | — | quick-win | Pending | Vite 8.4 refuses to start a second dev server for the same project folder ("Found another Vite dev process for this project", seen with 8.4.5 on 2026-12-22 using two ports in one checkout) unless `--bypass-lock` is passed. The launcher starts Vite with the install folder as its working directory, so two offices from one install would share that lock; this was not tried through the launcher. v1.7.5 therefore stays on the patched 8.2 line (`~8.2.6`). Decide: pass `--bypass-lock` from `bin/cli.js`, or accept one office per install; then widen the range. Re-run `npm audit` when the 8.2 line stops receiving fixes. |
| AVO-236 | Timing assertions that fail only on a saturated machine | review-finding | ci-infra | P3 | — | quick-win | In Progress | Seen 2026-12-22 in full-suite runs with four workers while another process held the CPU at 100%; each passed when run alone. `hookWriteLock` "returns ok:false within ~1 s" measured 1048 ms against a 1000 ms bound; `codexNativeHook` (hook callback timeout, then sequence assertions); `geminiHook` six-event acceptance script (5 s default limit). A different one failed in each run. Give the process-spawning files the 60 s ceiling the others received in AVO-220, and replace wall-clock upper bounds with a margin that survives load. Related to AVO-204. Fix open 2026-12-23: [#315](https://github.com/KbWen/agent-virtual-office/pull/315). |
| AVO-249 | "Waiting for approval" stays on through an approved, long-running tool | review-finding | real-ai-behavior | P2 | — | feature | Pending | Driven 2026-12-22: after `PermissionRequest` the status stays `awaiting-approval` until `PostToolUse`, so a two-minute command the user already approved still reads "waiting on you" and can fire the 30 s desktop alert. No hook event marks the approval. Measure first whether any event or transcript record does (shares the measurement step with AVO-222); otherwise decide the wording and whether this state should alert. From the v1.8.0 reviews (driven 2026-12-22, synthetic events): (a) a denied permission prompt sends no event, so with a helper running the role stays "waiting" until the next prompt or the 5-minute expiry; (b) two helpers of the same type share one role, so one finishing can clear the other's real wait; (c) `StopFailure` leaves a wait up until the next prompt; (d) an approval and a helper finish both inside the 30 s straggler window after Stop are dropped. Measure which of these real Claude Code produces before changing the hook. |
| AVO-250 | Keep a real "waiting for approval" on screen past five minutes, shown with its age | review-finding | real-ai-behavior | P1 | — | feature | Pending | Fixture 2026-12-22: a status aged 4 min 59 s shows, 5 min 01 s is gone (`STALE_MS` on the server, `expiresAt` in the store), so someone back from a break sees nobody waiting. Design decided by roundtable 2026-12-22: about one hour, for `awaiting-approval` only, only from a hook stamped 1.2.0 or later, counted per agent from the status's own time (siblings and the workflow banner still expire at five minutes; the client must not restart the clock on receipt), and after five minutes worded "asked N min ago", not a live "waiting" (takes AVO-254). `blocked` stays at five minutes. Not in v1.8.0: a prompt answered with No or Esc, and a killed terminal, may fire no event, and AVO-249 would stretch from five minutes to an hour. Build after the AVO-222 measurement shows what follows No, Esc and an approval. Reviewer's note from the v1.8.0 end-to-end work: an unanswered request left alone turned into `working` with a writing pose at 310 s with no hook event; the cause was not traced (expiry, or the quiet-gap guess). Trace it as the first step here, since the screen then claims work while the prompt may still be open. Traced 2026-12-23: the working pose came from a file edit seen by the file watcher; fix open in [#293](https://github.com/KbWen/agent-virtual-office/pull/293). The longer wait itself still waits for the measurement. |
| AVO-251 | Two sessions in one checkout: the older one goes invisible | review-finding | real-ai-behavior | P2 | — | architecture-change | Pending | Driven 2026-12-22: session A is editing, session B prompts and finishes, the office shows nobody active and A's later approval request is dropped. One shared status file belongs to the last prompt (ADR-002). AVO-222 would make this moot; otherwise it needs an ADR-002 amendment. |
| AVO-252 | Gemini hook: an update must not dead-end | review-finding | tech-debt | P3 | — | quick-win | In Progress | Simulated 2026-12-22: when the installed Gemini hook differs from the packaged one, `setup --platform gemini` exits 1 ("preserve or move the file manually") and `uninstall` says complete but leaves the script. The Codex path records ownership hashes; the Gemini path has none. Will bite on the next Gemini hook change. Fix open 2026-12-23: [#303](https://github.com/KbWen/agent-virtual-office/pull/303). A hook the user edited is still left alone. |
| AVO-253 | Speech bubbles cover each other when neighbours talk at once | review-finding | ui-rendering | P3 | — | feature | Pending | Rendered 2026-12-22 at 640x360 and 360x600: neighbours talking at once overlap and cut each other off. The end-to-end run of that day saw the same at 1280x800 (three bubbles over the Engineering desks, a waiting agent's line cut by a neighbour's). Bubble placement is next to protected surfaces (label scale, positions), so any fix needs the owner's visual approval. |
| AVO-255 | The status API sends full file paths to LAN clients | review-finding | privacy | P2 | — | feature | In Progress | Read 2026-12-22 during the v1.8.0 review: `/api/status` carries `activeFile` as a full path including the home folder, and the default launch binds to the LAN. Predates v1.8.0. Send the base name (or a project-relative path) and check every other field for paths; `/api/health` was already checked and is clean. Fix open 2026-12-23: [#294](https://github.com/KbWen/agent-virtual-office/pull/294), for both servers and every field; [#297](https://github.com/KbWen/agent-virtual-office/pull/297) for `/api/health`. |
| AVO-256 | A narrow bar shows only part of the waiting agents' rows | review-finding | ui-rendering | P3 | — | feature | In Progress | Rendered 2026-12-22 at 360x600 with two waiting: the blocked row shows 85 of 198 px, the awaiting row 0. v1.7.5 showed neither, and the strip and list view carry the names, so this is not a regression. Give narrow bars a shorter row form. Also from the final review: list-view cards and the inspector header show only "Developer" for two worktree developers, and a list-view handoff row with two long names cuts the target off at 360 px. Built 2026-12-23 as a draft: [#318](https://github.com/KbWen/agent-virtual-office/pull/318). Waits for the owner's view of the look. |
| AVO-257 | The first-run hint is too small to read in a narrow window | review-finding | ui-rendering | P2 | — | feature | In Progress | Rendered 2026-12-22: the hint's second line is 5.1 px at 640x360 and 3.6 px at 360x600 because it is drawn inside the scaled scene. It is the only instruction a new user gets. Draw it outside the scene, or scale it against the window. Touches a protected surface: needs the owner's visual approval. Built 2026-12-23 as a draft: [#318](https://github.com/KbWen/agent-virtual-office/pull/318). Waits for the owner's view of the look. |
| AVO-258 | A blocked row with a reason does not say "Blocked" in words | review-finding | ui-rendering | P3 | — | quick-win | In Progress | Rendered 2026-12-22: a blocked agent whose hook gave a reason reads "🛠️ Build" in red; the state is carried by colour and icon. Add the status word where there is room. v1.8.0 did this for list-view cards ("Blocked · Build"); the bar row is what remains. Built 2026-12-23 as a draft: [#318](https://github.com/KbWen/agent-virtual-office/pull/318). Waits for the owner's view of the look. |
| AVO-259 | `uninstall` misses hook entries it cannot recognise by file name | review-finding | tech-debt | P3 | — | quick-win | Pending | Run 2026-12-22: the script is still deleted, exit 0, when a remaining entry builds the file name from a variable, omits the extension, uses a glob or a wrapper script, or lives only in `settings.local.json`. v1.7.5 never checked at all, so not a regression. Read `settings.local.json` too; the other forms cannot be detected and should be documented. |
| AVO-260 | Test runs must not touch the developer's real status folder | review-finding | tech-debt | P3 | — | quick-win | In Progress | Found 2026-12-22: the Antigravity watcher still starts under test runners against the real status dir (the sweep no longer does), and `vitest` collects test copies under `.claude/worktrees/` (a 29-file false failure in this wave). Point tests at a temp status dir in setup and exclude that folder. Also: the Dockerfile does not copy `public/`, so the packaged hook version reads null in a container. Fix open 2026-12-23: [#315](https://github.com/KbWen/agent-virtual-office/pull/315); the container part in [#297](https://github.com/KbWen/agent-virtual-office/pull/297). |
| AVO-261 | Two long branch names can read the same | review-finding | real-ai-behavior | P3 | — | feature | In Progress | Run 2026-12-22 with the installed hook: the hook cuts a branch to 28 characters before adding its hash, so `feature/checkout-payment-retry-flow` and `…-retry-form` reach the office as the same text with different hashes. Names then differ only by four hash characters (`feature-c…t-1abc` and `…t-a69c`), and the scene's branch chip, cut to 16, is identical for both. No agent is hidden. Needs a hook change (a new hook version) to keep the distinguishing end of the branch. Fix open 2026-12-23: [#313](https://github.com/KbWen/agent-virtual-office/pull/313) keeps the end of the branch in the office. Remaining: the hook cuts very long names first. |
| AVO-262 | The inspector repeats the hook's own "Awaiting approval" line | review-finding | ui-rendering | P3 | — | quick-win | Pending | Run 2026-12-22: the inspector shows "Waiting for approval" and, under it, the hook's label "⏳ Awaiting approval"; the hook writes that label in its own language setting, so a zh-TW office can show the English line, and the hook's zh-TW wording (等待核准) differs from the office's (等你核准). Show one line, in the office's words. |
| AVO-263 | The gate tray calls a real approval request "inferred" | review-finding | ui-rendering | P3 | — | quick-win | Pending | Run 2026-12-22: the tray header reads "Needs your attention · inferred" for a request that came from the hook's `PermissionRequest` event. The marker dates from when this status was only ever guessed. Show it only when the status was guessed; the owner decides the wording. |
| AVO-264 | A blocked or planning agent still follows the ambient behaviour schedule | review-finding | real-ai-behavior | P2 | — | feature | In Progress | Read 2026-12-22 while fixing the same fault for `awaiting-approval` in v1.8.0: `behaviorEngine` gives a blocked agent a 40% chance per cycle of a work, daily, social or away behaviour, and has no entry for `planning`. The blocked weights are a recorded design choice ("those states deserve voice"), so changing them needs the owner's view and a rendered look. Seen in the end-to-end run of that day (`docs/reviews/2026-12-22-who-is-waiting/e2e2-gate-en.png`): a blocked DevOps walked over to a developer who was waiting for approval and stood on top of it, so the two labels and sprites overlap in the scene. The strip, bar, tab title and gate tray still listed all three. Also from the review: the pass-document write gives its target a reading pose and a line even when the target is a tracked agent that is really working (v1.8.0 guards only a target that waits for approval). Fix open 2026-12-23: [#305](https://github.com/KbWen/agent-virtual-office/pull/305) stops the document hand-over from replacing real poses. Remaining: the blocked weights, an owner decision. |
| AVO-265 | In the list view a working agent can sit below idle ones, out of view | review-finding | ui-rendering | P3 | — | feature | Pending | Run 2026-12-22 at 640x360 with three worktree sessions: the working `docs` developer was the fifth card, under idle roles, because working and idle share one tier ordered by id. The single tier is a recorded choice against a column that reshuffles, so the fix is a design question (for example leave out idle base roles while worktree sessions are present). |
| AVO-266 | Keep the hook-to-screen check as a script in the repository | review-finding | tech-debt | P3 | — | quick-win | Pending | The v1.8.0 end-to-end run (installed hook, default launch, browser, 32 steps in two languages) found two faults that store-level and hand-written-file checks had passed. It was run from scratch scripts that are not kept. Add it under `scripts/` with a temporary home and port, and decide whether CI runs it. |
| AVO-267 | The office fit rule contradicts the code | review-finding | ui-rendering | P3 | [responsive-office-roster](responsive-office-roster.md) | quick-win | Pending | Waits for the owner, see Decisions below. `current_state.md` Protected Surfaces demands fill-width with no space left or right; since PR #130 (2026-06-11) [PixelOffice.jsx](../../src/components/PixelOffice.jsx) shows the whole scene (`xMidYMid meet`), so a wide pane has space at the sides. Do not change either side before the answer. |
| AVO-268 | Shrink `current_state.md` below the 20 KB advisory | tech-debt | tech-debt | P3 | — | quick-win | Pending | 46 KB on 2026-12-23, read at the start of every governed task; Agentic OS v1.9.1 advises 20 KB. Candidates: the "Done" history under Active Backlog (already in `_shipped-log.md`) and long Spec Index descriptions. Move, do not drop; keep Global Lessons and Protected Surfaces whole. |
| AVO-269 | One rule for which role an edited file lights up | review-finding | real-ai-behavior | P3 | — | quick-win | Pending | The bridge and the file watcher map files to roles by other rules than the Claude hook, so the same edit can light up two characters. Owner decision 8 in the [tracker](../reviews/2026-12-23-remediation-tracker.md); default: the hook's rules everywhere. |
| AVO-270 | Reduced motion: agents jump to their spot instead of walking | review-finding | ui-rendering | P3 | — | feature | Pending | [#312](https://github.com/KbWen/agent-virtual-office/pull/312) stops all decorations, agents still walk. Owner decision 10 in the [tracker](../reviews/2026-12-23-remediation-tracker.md). Needs its own spec: queues at doors assume a walk. |
| AVO-271 | Keep the status of a Codex event over 64 KB | review-finding | real-ai-behavior | P3 | — | quick-win | Pending | The Codex hook drops the whole event, so a very long final message can leave a session shown as working. Read the first fields with a bound, as the Claude hook does since 1.3.0. |
| AVO-272 | Let the Claude hook follow `OFFICE_STATUS_DIR` for status files | review-finding | real-ai-behavior | P3 | — | feature | Pending | The Codex and Gemini hooks follow it, the Claude hook does not. Current behaviour is documented in `docs/INTEGRATIONS.md`. Status files only; records and settings stay in the home folder. |
| AVO-273 | Listen on this machine only by default, with `--host` to open it | review-finding | privacy | P2 | — | feature | Pending | The default launch is open to the LAN and reading needs no token. Owner decision 1 in the [tracker](../reviews/2026-12-23-remediation-tracker.md). Changes what LAN users see today, so it needs a changelog note. |
| AVO-274 | Share the API code of `server.mjs` and the dev server, tests first | review-finding | tech-debt | P3 | — | architecture-change | Pending | ARCH-1. Order in the [tracker](../reviews/2026-12-23-remediation-tracker.md): the same API tests on both servers, then the `/api/event` answer, then the storage helpers of `store.js`, then fixed furniture. |
| AVO-275 | Small flaws found during the 2026-12-23 fixes | review-finding | tech-debt | P3 | — | quick-win | Pending | Confetti grows from the corner of the room; Help does not close on a click outside; hovering a bottom bar row shows an internal behaviour name; a stalled upload delays stopping the server for 10 s. |

---

## Decisions Waiting on the Owner

**Open since 2026-12-23: AVO-267, how the office fits a wide window.** Default: keep today's whole scene with space at the
sides and correct the rule. Alternative: fill the width again, which clips top and bottom; that is a visual change and needs
before/after captures first.

**Also open since 2026-12-23: the 13 questions of the [remediation tracker](../reviews/2026-12-23-remediation-tracker.md)**, each with a default. AVO-267 is number 9 there.

> Earlier decisions: none open. On 2026-12-22 the owner delegated the open decisions to a quick roundtable (chat that
> day): a daily-user seat, a signal-honesty seat and a tenth man required to argue against each
> default. Results:

1. **AVO-201 look: closed.** All three seats: the treatment is barely visible even enlarged. The runtime stays merged behind `offHoursEnabled=false`; no more work goes into it.
2. **AVO-222: P1 confirmed.** Its measurement step is the first work after v1.8.0.
3. **AVO-124, AVO-168 and the AVO-161 S3/S4 remainder: closed.** No seat objected.
4. **AVO-221: kept open (P3).** Two of three seats: it hides a live session silently.
5. **AVO-203: closed** after the rendered look in the v1.8.0 review.
6. **AVO-250: one hour for `awaiting-approval`, with guards, after measurement.** The daily-user seat wanted it in v1.8.0; the signal-honesty seat and the tenth man showed it would lengthen two known false waits (AVO-249, and a prompt answered with No or Esc). The guards are in the row.

---

## Recently Delivered

> The latest wave only (v1.8.0, 2026-12-22). Earlier waves are in [_shipped-log.md](_shipped-log.md).

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-223 | Show the branch wherever a worktree agent is named, so "who is blocked" is answerable | review-finding | real-ai-behavior | P2 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): every site that names a worktree agent reads `Name (branch)`; a long branch is cut in the middle so the tail survives. |
| AVO-227 | Tell the user when the installed hook is older than the packaged one | review-finding | real-ai-behavior | P2 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the hook stamps `_hookVersion` (1.2.0), `/api/health` reports `hook.outdated`, and the health dot says so. In a narrow bar the notice has its own line. |
| AVO-228 | Uninstall: remove the registrations first, fail loudly, and clean up what it leaves behind | review-finding | tech-debt | P2 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): registrations go first; a script still named by any hook entry is kept and listed, exit 1, on all three platforms; failed removals are listed; leftovers in `~/.claude` are removed. Forms it cannot detect are AVO-259. |
| AVO-234 | Prune stale status files when the office runs from the default launch | review-finding | office-runtime | P2 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): one shared sweep in both servers (status and skill files after 1 h, temp files after 10 min, Codex hook state after 7 days); it starts with the server, never on config load. Includes AVO-229. |
| AVO-224 | List view: drop the feed focus when its agent leaves, and keep the last row clear of the bottom bar | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the feed filter is dropped when its agent leaves, and the roster keeps a bottom reserve clear of the bar. |
| AVO-226 | Bottom bar: bound the Help popover and colour a blocked agent's label by status | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the Help popover is a dialog, closes with Escape, and is bounded by the window; a blocked label is red. |
| AVO-237 | Clear a stale "blocked" or "waiting on you" when the user answers or the turn ends | review-finding | real-ai-behavior | P1 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the next prompt clears a stale blocked or awaiting-approval role; Stop clears awaiting-approval unless a helper may still have its prompt open. |
| AVO-238 | Bottom bar: agents who need you come first, with a status word and colour | review-finding | info-density | P1 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): bar order is blocked, awaiting, the rest; awaiting shows its status words; red and blue labels. |
| AVO-239 | "Waiting on you" names open that agent | review-finding | info-density | P2 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): each name in the strip is a button; the strip lists blocked first, shows the count, and scrolls sideways. |
| AVO-240 | List view: give the Activity feed a visible height | review-finding | info-density | P2 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the list-view feed keeps 96 px (32 px in a short window, where the waiting cards come first). |
| AVO-241 | Name the GitHub install, never the bare npm name, in every hint and message | review-finding | real-ai-behavior | P1 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): no user-visible text names the bare npm package; a guard test scans for it. |
| AVO-242 | `--help` never runs setup or uninstall; add `--version`; reject unknown subcommands | review-finding | tech-debt | P1 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): `--help` and `--version` print and exit; an unknown or misplaced command is an error. |
| AVO-243 | First run: say which folder is watched and why nothing shows | review-finding | real-ai-behavior | P2 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the first-run hint says when signals come from another folder or a session clock is ahead; `/api/health` gained `watching` and `skipped`. |
| AVO-244 | Idle-gap inference must not extend a status past its real expiry | review-finding | real-ai-behavior | P3 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): an inferred update keeps the expiry the status already had. |
| AVO-245 | Do not print an Antigravity warning on machines without Antigravity | review-finding | tech-debt | P3 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): an absent default Antigravity folder is silent; a configured one that fails still logs. |
| AVO-246 | Tab title shows how many agents are waiting on you | product | info-density | P2 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the tab title starts with the count of waiting agents; write-only. |
| AVO-247 | Keep the feed button from covering the Settings popover in a short window | review-finding | ui-rendering | P3 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the bar outranks the feed button while Settings is open. |
| AVO-248 | README: a current "Updating" note, and the missing zh-TW Antigravity and Gemini section | review-finding | tech-debt | P3 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): README "Updating" note; zh-TW Antigravity and Gemini CLI section. |

---

## Closed

> Decided-out items, kept so they are not silently re-proposed. `Cancelled` = won't build. Each
> carries a reason + decision record. (No `Deferred` — see the hygiene rule above.)

| # | Feature | Status | Decision record | Why |
|---|---------|--------|-----------------|-----|
| AVO-116 | Per-agent cost attribution & daily $ trend | Cancelled | ADR-006 | $ dashboard; contradicts shipped README FAQ "not a cost dashboard" |
| AVO-113 | OpenTelemetry GenAI export (OTLP) | Cancelled | ADR-006 | developer telemetry infra; no chill/fun surface |
| AVO-114 | Event-stream replay scrubber | Cancelled | ADR-006 | observability DVR; the live ambient scene is the point |
| AVO-118 | Workflow graph minimap (DAG view) | Cancelled | ADR-006 | the spatial office (+AVO-105 arrows) IS the multi-agent view |
| AVO-119 | Language / file-type breakdown | Cancelled | ADR-006 | WakaTime-style stats donut; analytics not ambient |
| AVO-109 | Recent-files heatmap | Cancelled | ADR-006 | hot-path stats overlay; clutter vs REDUCE-not-add |
| AVO-120 | Daily MVP / productivity leaderboard | Cancelled | ADR-006 | ranking = fabrication hazard; already decided-closed mid-AVO-115 |
| AVO-112 | Eureka cascade (2+ eureka/10s → office-wide confetti) | Cancelled | 2026-06-15 review | honesty flaw — real eureka comes from a slow `mood→smooth` distillation (`officeLife.js`), so it structurally can't cluster within 10s; the cascade would only ever fire from whiteboard-click theater (the AVO-120 trap). AVO-136 already gives eureka a sparkle. A genuine collective beat would be a NEW item tied to a real done-cluster / `/ship` signal, not this |
| AVO-137 | Density-layer foundation / zen far-view | Cancelled | 2026-06-15 review | the glance-L1-default motivation already shipped (vibe-rebalance AVO-126/127/128 + declutter bubble-cap PR #81); the only unbuilt remainder was a wall-TV/streamer zen far-view, which is not a target use case |
| AVO-142 | Drag-to-move agents | Cancelled | ADR-005 (rejected) | position=state honesty; interaction redirected to AVO-158 Poke (shipped) |
| AVO-144 | Sustained per-frame inter-agent separation | Cancelled | ADR-004 (rejected) | doorway geometry + R1; target-time deconfliction is the mechanism |
| AVO-162 | Real-clock time-of-day light wash | Cancelled | 2026-06-19 research | DUPLICATE — already shipped as AVO-111 (`src/systems/lighting.js`, 15-keyframe 24h grade, `lightingEnabled` toggle, real-clock `getHours`; AVO-123/125 depend on it; `_shipped-log.md:172`). Proposed in error 2026-06-19; caught same-session by codebase grep. Lesson: grep code + `_shipped-log.md` before proposing "new" candidates (AVO-111 was not in the SSoT Spec Index). |
| AVO-163 | Breathing/blink micro-loop for idle agents | Cancelled | 2026-06-19 panel; closed 2026-12-22 | The panel found it works against the calmer office the owner asked for, and it adds constant motion to idle agents. Not picked up in six months. Re-open only with a new panel and same-state captures. |
| AVO-203 | Procedural character action, direction and narrow-view readability | Cancelled | Roundtable 2026-12-22 + rendered look (docs/reviews/2026-12-22-who-is-waiting/) | Pixel walk cycles already shipped (AVO-207); the look found nothing that blocks reading who is doing what; at 360 px the strip and list view carry status |
| AVO-229 | Prune stale status files in the default launcher too | Shipped as part of AVO-234 | v1.8.0 | The same fix as AVO-234; one row was enough |
| AVO-184 (remainder) | Extract `startStatusIntegration` and the ledger and eviction helpers | Cancelled | closed 2026-12-22 | The reducer half shipped (PR #182 and the extraction branch). The rest was parked as off-mission tech debt. AVO-222 will rework the status source, so any extraction happens there, not as a separate item. |
| AVO-201 | Real-clock quiet night/weekend window: turning the look on | Cancelled | roundtable 2026-12-22 (owner-delegated) | The treatment is barely visible at normal size and says nothing about who needs the user. The runtime shipped behind `offHoursEnabled=false` on 2026-12-22 and stays there, off. Re-open only if the owner asks for a visibly stronger treatment, with same-state captures. |
| AVO-124 | Agent appearance customization (hats, accessories, outfits) | Cancelled | roundtable 2026-12-22 (owner-delegated) | Custom names and role colours already tell agents apart; cosmetics carry no status. Re-open with a concrete request. |
| AVO-168 | Make daily and rare ambient events rarer | Cancelled | roundtable 2026-12-22 (owner-delegated) | Barely perceptible, and never measured as a problem. |
| AVO-161 (S3, S4) | Seven-symbol status vocabulary and banter | Cancelled | roundtable 2026-12-22 (owner-delegated) | Undecided since June 2026; more symbols and chatter add surface while the basic "who is waiting" truth was still being fixed. |
| AVO-254 | Show how long an agent has been waiting | Cancelled | merged into AVO-250 | The age wording is part of AVO-250's design ("asked N min ago"). |

> **AVO-108 $ remainder cancelled** (ADR-006): the rolling-1h + $ cost + sparkline portion of the
> token meter is off-mission. AVO-108's honest core (🪙 ctx + model chip, in the inspector per
> AVO-127) stands as shipped.

> The two notes below moved here from the 2026-06-19 tuning section when it was rotated.
>
> **Considered & declined 2026-06-19** (recorded so they are NOT re-proposed as actionable): auto-apply
> a calendar season tint (conflicts with AVO-123's deliberate manual opt-in; only ½ the year has
> tints) · a "stale-feed" glyph on idle agents (marginal; a new visual channel = clutter; unverified
> write path) · clamping office-pet wander cadence (pet liveliness is user-chosen) · tightening the
> time-of-day refresh below 60s (lighting changes hourly — no perceptible lag) · a spatial "error
> corner" zone for blocked agents (**violates R1** — never relocate a real agent; the in-place
> gate-desk tray AVO-107 is the honest equivalent).
>
> **Already-shipped — do NOT re-propose:** background push-ping (#8) · weather (#14) · soundscape
> (AVO-122) · seasonal tint (AVO-123) · blocked/await-you reasons (AVO-110/148/107) · zen far-view
> (AVO-137 closed) · time-of-day lighting (AVO-111 — `lighting.js`) · generative backstory/gossip +
> cost/DAG charts (ADR-006).
>
> **Codebase-verified 2026-06-19:** **AVO-162 RETRACTED** — duplicate of shipped AVO-111 (moved to
> `## Closed`). AVO-138 supervising-breathe / working-pulse rings already exist (AVO-163 must not
> stack on them). AVO-165 extends the 2026-06-14 walk-rhythm ship (−28% out-trips). AVO-164/166/167/
> 169/170 confirmed not present; AVO-168 tunes existing constants.
>
> **Already-shipped — do NOT re-propose:** background push-ping (#8) · weather (#14) · soundscape
> (AVO-122) · seasonal tint (AVO-123) · blocked/await-you reasons (AVO-110/148/107) · zen far-view
> (AVO-137 closed) · time-of-day lighting (AVO-111 — `lighting.js`) · generative backstory/gossip +
> cost/DAG charts (ADR-006).
>
> **Codebase-verified 2026-06-19:** **AVO-162 RETRACTED** — duplicate of shipped AVO-111 (moved to
> `## Closed`). AVO-138 supervising-breathe / working-pulse rings already exist (AVO-163 must not
> stack on them). AVO-165 extends the 2026-06-14 walk-rhythm ship (−28% out-trips). AVO-164/166/167/
> 169/170 confirmed not present; AVO-168 tunes existing constants.
>
> **Minor cleanups (low value — recorded, likely decline):** hour-14 drowsiness fires N sequential
> `setAgentBehavior` writes vs one `setMultipleAgentGroupEvents` batch (`officeLife.js:812-817`, once/day)
> · two parallel 60s `setInterval` loops could merge (`officeLife.js:746-753`) · possibly-stale `esbuild`
> override (`package.json:78`) · PixelOffice 600ms self-heal poll runs in non-panel mode too (`:980`,
> no-ops so harmless).
>
> **Confirmed SAFE (audit reassurance):** clickable-object work-claims fully `eventEligible`-gated · pet
> CELEBRATE suppressed on real `blocked` (AVO-171 is only the `awaiting-approval` sub-case) · done-counter
> dedupe airtight · `AGENT_CARRY_FIELDS` drift CI-guarded · blocked↔awaiting flap does not double-notify ·
> all clocks real (no accelerated/fake time). **Barrel signal:** honesty discipline is strong; AVO-171 is
> the one materially-visible leak — further auditing yields diminishing returns.

---

## Status Key

- **Status**: `Pending` | `In Progress` | `Shipped` | `Cancelled` — **no `Deferred`** (banned by the hygiene rule).
- **Priority**: P0 (must) → P3 (nice to have)
- **Kind**: `product` (player-facing feature) | `infra` (developer-facing tooling/telemetry) | `chore` (hardening) | `review-finding` (a defect or gap found by a review or audit)
- **Tier**: expected classification when built (`feature` | `quick-win` | `architecture-change`)
- **Labels**: theme — `real-ai-behavior` · `multi-agent` · `info-density` · `game-feel` · `observability` · `brand` · `tech-debt` · `vibe-rebalance` · `ui-rendering` · `office-runtime` · `ci-infra`

---

## Source Summary

### v1.7.5 hotfix on 2026-12-22

The `npm audit` check on PR #283 reported a critical Vite advisory, already present on `main`. Fixing it (AVO-232) meant loading the dev server against the real status dir, which exposed a startup stall (AVO-233, fixed in the same PR) and three follow-ups recorded as AVO-234 to AVO-236. Each number in those rows was measured on 2026-12-22; the rows say what was not tried.

### Second sweep and backlog tidy on 2026-12-22

Three more read-only passes after the wave: client, status pipeline with CLI and install, and a backlog audit. Every finding was re-checked against the source before it became a row; none was rendered or run, and each row says so. New rows: AVO-223 to AVO-231 (nineteen findings grouped into nine rows) and AVO-222 for the session-log direction evaluated in PR #282. The audit found that the shared draft behind AVO-202 to AVO-205 and the 2026-10-23 audit they cite were never committed, that 23 shipped rows and three finished sections were still in this file, and that AVO-163, 168, 170, 181 and 184 had no do/refine/cancel decision; all of that is resolved in this edit.

### Review of the v1.7.2-v1.7.4 changes on 2026-12-22

Three read-only review passes (hooks/server/CLI, client, test health and docs) over the changes since v1.7.1, each finding re-checked against the source before acting. Fixed in the same wave: AVO-218, AVO-219, AVO-220, and the outdated multi-worktree section of `docs/INTEGRATIONS.md`. Recorded: AVO-221. One reported finding was wrong and dropped: status files are pruned (the server removes slugged status files older than one hour). PRs #279, #280 and #281 (v1.7.3 and v1.7.4) were hook and release deliveries without backlog rows; their record is the changelog.

### Worktree, inspector, and short-window sweep on 2026-11-11

Source-level Node fixtures reproduced the worktree omission, key repeat, unbounded name path and inspector history eviction. Keyboard focus and floating feed height were reviewed in source. The in-app browser could not reach the local preview, so this sweep has no new rendered measurements. Relevant code was checked against local `origin/main` at `3e0ddc8`.

### Small bug and visual polish sweep on 2026-11-11

Chromium checks used the existing 2026-10-30 production build with isolated status responses. The relevant Settings, Activity Feed, and storage code was also checked against local `origin/main` (`3e0ddc8`, v1.7.0). Pixel appearance and walk cycles already have AVO-160 and AVO-207 upstream. The new rows are backlog intake only.

### Complete remediation planning selected on 2026-10-23

The owner selected the complete 2026-10-23 audit follow-up scope and added visitor desk crossings and a visibly larger boss. AVO-202 through AVO-205 share a draft spec and design. PR #267 subsequently delivered visitor routing. The AVO-202 row records what still needs to be reconciled against the draft before implementation.

The planning draft records acceptance criteria, verification and rollback. Publish its references when the draft is ready to share. Correction 2026-12-22: that draft and the 2026-10-23 audit were never committed, so AVO-202 to AVO-205 now say "spec to write" and restate their scope in the rows.

The approved rollout and visual ordering are in the Feature Inventory. The asset track uses the shipped AVO-160 foundation, with AVO-207 for reviewed art batches and AVO-124 for cosmetics. The earlier unfreeze authorization covered the AVO-199/200/201 rollout scope.

## Implementation Notes

### AVO-207 Pixel art batches (P3, brand)
Use the v1.7.0 appearance manifest and the review checkpoints in
`docs/specs/phased-pixel-character-refresh.md`. The spec and the shipped assets are in `origin/main`.

### AVO-124 Agent appearance customization (P3, brand)
Name + color override already EXISTS and is documented (`?agents=` / `window.__office_config__`,
README) — that is identity color (inspector/roster/feed/idle name-pill), NOT pixel sprite
clothing. AVO-124 = the **sprite-cosmetic layer** (hats/accessories/outfits). Two impl paths:
(a) procedural — let users override `CHAR_STYLES` (hairStyle/clothes) per role, no asset pipeline;
(b) PNG sprite-assets via AVO-160. `characters.json` has an `accessory` field the renderer does
NOT consume (CHAR_STYLES is authoritative) — reconcile when building.

---

> History: 73 prior items shipped 2026-03–2026-05 and the 54-row AVO-101+ wave shipped
> 2026-05–2026-06 — both in `_shipped-log.md`. Off-mission scope boundary: `docs/adr/ADR-006`.

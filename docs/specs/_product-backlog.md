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
> - 2026-12-23 (v2.0.0 ship) — the fixes for the review of #289 and the owner's decisions of that day merged: 14 rows moved to
>   Recently Delivered, the v1.8.0 wave's 18 rows rotated to `_shipped-log.md`, AVO-270 to 272 and 274 to 276 added as open.
>   Evidence: [tracker](../reviews/2026-12-23-remediation-tracker.md).
> - 2026-12-23 (after v2.0.0) — every open row checked against the released code; version plan added. AVO-205 closed, AVO-263
>   merged into AVO-262, AVO-277 added, AVO-230 and AVO-211 refined. The 2026-12-22 roundtable results, the older source
>   summaries and the notes of finished items moved to `_shipped-log.md`.

---

## Version Plan

> Proposed 2026-12-23, after v2.0.0. The owner can move any item; the order inside a version is the order to build in.
> 27 open rows: 3 P1, 4 P2, 20 P3.

| Version | What the user gets | Rows (AVO-) | Starts when | Done when |
|---------|--------------------|-------------|-------------|-----------|
| **2.0.1** (fixes) | v2.0.0 settles: what daily use shows, and the small flaws already known | 262, 275, 259, plus defects from real use | After about a week of daily use, or at once for a serious defect | No known defect that shows a wrong status. No hook change, so nobody has to run `setup` again |
| **2.1.0** "Waiting on you is right every time" | A request stays visible until it is answered, and goes away when it is | 222, 277, 250, 249, 276, 271, 261, 272, 230 | Room in the bundle (277) and the measurement of 222, which **needs real sessions on the owner's machine** | 249 and 250 are checked against recorded real sessions, not only made-up events |
| **2.2.0** "A calmer, clearer room" | Visitors, bubbles and reduced motion behave; a sound switch | 202, 204, 270, 253, 265, 170, 207, 200 | The spec of 202 is written and the owner has seen the look | Soak and browser checks pass with the forced visitor scenes |
| **3.0.0** (candidate) "No re-install after an update" | The office reads the tools' own logs; hooks are optional | 222 step 2, 251, and removal of the deprecated `office-status-hook.sh` | The measurement says the logs are good enough, then the ADR | The log reader and today's hook agree on the same recorded sessions |
| **Any time** | Nothing visible: CI, tests, clean-up | 211, 266, 235, 231, 274, 268 | A gap between versions; 266 before 2.1.0 | See the row |

**Rules of the plan**

1. **All hook changes ship together, in 2.1.0** (276, 271, 261, 272 and what 249 and 250 need). Every hook change asks each user to run `setup` again, so ask once.
2. **Measure before 249 and 250.** Both change how long "waiting on you" stays; a guess would make the most important status wrong for longer.
3. **Release steps:** merge the release PR, then tag and GitHub Release. A cloud session may not tag or publish: it hands the owner the GitHub "new release" page with tag, target, title and notes already filled in, so that only "Publish release" is left.

---

## Feature Inventory — Open / On-Mission Work

> Sorted by version, then by build order. "Hook change" means users must run `setup` again.

| # | Version | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-222 | 2.1.0 (measure), 3.0.0 (build) | Read session status from the tools' own session logs; keep hooks only for blocked states | product | real-ai-behavior | P1 | [Evaluation](../reviews/2026-12-16-transcript-first-status-evaluation.md); spec and ADR to write | architecture-change | Pending | Owner goal: no re-install and no permission step after an update. The evaluation (PR #282) recommends a hybrid: the server reads Claude transcripts and Codex rollouts, a small optional hook reports only the blocked states. **Step 1, needs the owner's machine, no product code:** record real sessions and answer: which event or log record follows an approval, a No, an Esc, an API failure and a killed terminal, and how soon; how fresh a transcript is; whether Codex rollouts record approvals; how a log reader and a hook merge for one session. Step 2: spec and ADR (it changes "hooks are the status source"), then a harness that compares the reader with the hook on the same sessions. Antigravity is out of scope. P1 confirmed by roundtable 2026-12-22. |
| AVO-277 | 2.1.0 (first) | Make room in the JavaScript bundle before the next feature | review-finding | tech-debt | P2 | — | quick-win | Pending | Added 2026-12-23. v2.0.0 is 597,988 bytes; the gate in `scripts/bundle-budget.json` stops at 602,066 (10% over the baseline of 2026-11-09), so about 4 KB are left and a feature larger than that fails CI. First look for code the first screen does not need (Settings, daily card and inspector are candidates to load on demand; not measured). Raise the baseline only for what is left, with the reason in the PR. |
| AVO-250 | 2.1.0 | Keep a real "waiting for approval" on screen past five minutes, shown with its age | review-finding | real-ai-behavior | P1 | — | feature | Pending | Fixture 2026-12-22: a request aged 4 min 59 s shows, 5 min 01 s is gone, so someone back from a break sees nobody waiting. Design decided by roundtable 2026-12-22: about one hour, for `awaiting-approval` only, only from a hook stamped 1.2.0 or later, counted per agent from the status's own time (the client must not restart the clock; siblings and the banner still expire at five minutes), and after five minutes worded "asked N min ago". `blocked` stays at five minutes. Build after AVO-222 step 1: a prompt answered with No or Esc, or a killed terminal, may send no event, and a wrong "waiting" would then last an hour instead of five minutes. The working pose seen at 310 s came from the file watcher and is fixed in v2.0.0 ([#293](https://github.com/KbWen/agent-virtual-office/pull/293)). |
| AVO-249 | 2.1.0 | "Waiting for approval" stays on through an approved, long-running tool | review-finding | real-ai-behavior | P2 | — | feature | Pending | Driven 2026-12-22: the status stays `awaiting-approval` until `PostToolUse`, so an approved two-minute command still reads "waiting on you". No hook event marks the approval. After AVO-222 step 1: use the record that does, or change the wording. The same measurement covers four more cases (synthetic events so far): a denied prompt sends no event; two helpers of one type share a role, so one finishing clears the other's wait; `StopFailure` leaves a wait up; an approval inside the 30 s window after Stop is dropped. Until this is settled an approval request sends no desktop notice (owner decision 4, [tracker](../reviews/2026-12-23-remediation-tracker.md)). |
| AVO-276 | 2.1.0 | A folder above the project must not decide which character an edit lights up | review-finding | real-ai-behavior | P3 | [signal-lifecycle-compatibility](signal-lifecycle-compatibility.md) AC-10 | quick-win | Pending | Found 2026-12-23: the file rules of the Claude and Gemini hooks look at the whole path, so a project under a folder named `docs`, `tests` or `design` lights up one character for nearly every file. The Antigravity watcher, the bridge and the dev file watcher already look inside the project only. **Hook change.** |
| AVO-271 | 2.1.0 | Keep the status of a Codex event over 64 KB | review-finding | real-ai-behavior | P3 | — | quick-win | Pending | The Codex hook drops the whole event, so a very long final message can leave a session shown as working. Read the first fields with a bound, as the Claude hook does since 1.3.0. **Hook change.** |
| AVO-261 | 2.1.0 | Two long branch names can read the same | review-finding | real-ai-behavior | P3 | — | feature | Pending | Run 2026-12-22: the hook cuts a branch to 28 characters, so `feature/checkout-payment-retry-flow` and `…-retry-form` differ only by four hash characters. The office itself keeps the end of a branch since v2.0.0 ([#313](https://github.com/KbWen/agent-virtual-office/pull/313)). Remaining: the hook must keep the end too. **Hook change.** |
| AVO-272 | 2.1.0 | Let the Claude hook follow `OFFICE_STATUS_DIR` for status files | review-finding | real-ai-behavior | P3 | — | feature | Pending | The Codex and Gemini hooks follow it, the Claude hook does not (documented in `docs/INTEGRATIONS.md`). Status files only; records and settings stay in the home folder. **Hook change.** |
| AVO-230 | 2.1.0 | Show a session that was started in a subfolder of the project | review-finding | real-ai-behavior | P3 | — | feature | Pending | Refined 2026-12-23: the hint for skipped sessions shipped (v1.8.0 and [#318](https://github.com/KbWen/agent-virtual-office/pull/318)). Remaining, reproduced 2026-12-23 with a fixture: a session in `repo/sub` does not match an office at `repo`, because only `<dir>/.git` is checked, and the hint then blames "another folder". Walk up to the git root before comparing, with the same limits on paths as today. |
| AVO-262 | 2.0.1 | One wording for an approval request, in the office's language | review-finding | ui-rendering | P3 | — | quick-win | Pending | Run 2026-12-22. (1) The inspector shows "Waiting for approval" and, under it, the hook's own "⏳ Awaiting approval", which can be in another language than the office and differs in zh-TW (等待核准, 等你核准). Show one line, in the office's words. (2) From AVO-263: the tray header says "inferred" even for a request the hook reported itself. Say it only when the status was guessed. The owner sees the wording before it ships. |
| AVO-275 | 2.0.1 | Small flaws found during the v2.0.0 work | review-finding | tech-debt | P3 | — | quick-win | Pending | Confetti grows from the corner of the room; Help does not close on a click outside; hovering a bottom bar row shows an internal behaviour name; a stalled upload delays stopping the server for 10 s; an agent only guessed to be thinking can wander off during a long tool run; a page reload lists a still open approval request once more; `--host=0.0.0.0` is ignored (the start message then says "This computer only"). |
| AVO-259 | 2.0.1 | `uninstall` misses hook entries it cannot recognise by file name | review-finding | tech-debt | P3 | — | quick-win | Pending | Run 2026-12-22: the script is deleted, exit 0, when a remaining entry builds the file name from a variable, omits the extension, uses a glob or a wrapper, or lives only in `settings.local.json`. Read `settings.local.json` too; document the other forms, which cannot be detected. |
| AVO-202 | 2.2.0 | Finish visitor lifecycle verification and size the foot-anchored boss | review-finding | game-feel | P1 | To write | feature | Pending | Routing and collision shipped in PR #267. Still open: the boss is the inline drawing at `scale(1.35)` in [PixelOffice.jsx](../../src/components/PixelOffice.jsx), with no Pixel boss master. Write the spec first: footprint, door contention, pause and lifecycle checks. Ask the owner for the 2026-10-23 draft (`visual-event-remediation.md`, untracked in their main checkout) before writing from scratch. Before/after material: `docs/reviews/2026-11-08-visitor-routes/`. Blocks AVO-204's forced runs and AVO-207's remaining frames. |
| AVO-204 | 2.2.0 | Soak timing/report truth and forced visitor coverage | review-finding | ci-infra | P2 | To write | feature | Pending | Measurement first, forced visitor scenarios after AVO-202; coverage thresholds unchanged. The findings it came from (F-04, F-05) are not in the repo: restate them from current behaviour. Includes the open half of AVO-195: the stale-label soak warning becomes a failing check after a quiet period. |
| AVO-270 | 2.2.0 | Reduced motion: agents jump to their spot instead of walking | review-finding | ui-rendering | P3 | To write | feature | Pending | [#312](https://github.com/KbWen/agent-virtual-office/pull/312) stops all decorations, agents still walk. Owner decision 10 in the [tracker](../reviews/2026-12-23-remediation-tracker.md). Needs its own spec: queues at doors assume a walk. |
| AVO-253 | 2.2.0 | Speech bubbles cover each other when neighbours talk at once | review-finding | ui-rendering | P3 | — | feature | Pending | Rendered 2026-12-22 at 640x360, 360x600 and 1280x800: neighbours cut each other's lines, once the line of a waiting agent. Next to protected surfaces (label scale, positions), so the owner sees the fix before it ships. |
| AVO-265 | 2.2.0 | In the list view a working agent can sit below idle ones, out of view | review-finding | ui-rendering | P3 | — | feature | Pending | Run 2026-12-22 at 640x360 with three worktree sessions: the working developer was the fifth card. Working and idle share one tier on purpose (no reshuffling), so this is a design question: for example leave out idle base roles while worktree sessions are present. |
| AVO-170 | 2.2.0 | Let the user choose whether the blocked alert plays a sound | product | info-density | P3 | — | quick-win | Pending | One notice per episode shipped in v2.0.0 ([#302](https://github.com/KbWen/agent-virtual-office/pull/302)). Remaining: a preference in Settings for the two notices in `src/inference/desktopNotifier.js` (`silent: false` today). The default keeps the sound. |
| AVO-207 | 2.2.0 | Pixel frames for the boss, dog and cat; optional redo of back and action views | product | brand | P3 | docs/specs/avo-207-pixel-walk-cycles.md | feature | Pending | Walk cycles of all eight roles shipped (PR #273, #274). Remaining, with its own spec section: boss, dog and cat frames, which need the Pixel boss master of AVO-202. Frames must match the master natively, no resizing (`scripts/pixel_walk_derive.py`, `--review` overlay required). |
| AVO-200 | 2.2.0 | Signal-driven single planning seat in the existing meeting room | product | real-ai-behavior | P3 | docs/specs/avo-200-planning-pod-meeting-room.md | architecture-change | Pending | Spec frozen, ADR-011 and design accepted, dependency AVO-199 shipped. Not started; ships behind `planningPodEnabled` (default `false`). |
| AVO-251 | 3.0.0 | Two sessions in one checkout: the older one goes invisible | review-finding | real-ai-behavior | P2 | — | architecture-change | Pending | Driven 2026-12-22: session A is editing, session B prompts and finishes, the office shows nobody active and A's later approval request is dropped. One shared status file belongs to the last prompt (ADR-002). AVO-222 makes this moot; if its step 1 says no, this needs an ADR-002 amendment and moves to 2.1.0. |
| AVO-211 | any time | Make the Windows CI job required | infra | ci-infra | P3 | — | quick-win | Pending | The job runs on every pull request since v2.0.0 ([#315](https://github.com/KbWen/agent-virtual-office/pull/315)), as informational. Its condition is met: 12 passes in a row on main on 2026-12-23 (asked for: five). Remaining: take out `continue-on-error` and "(informational)" in [CI](../../.github/workflows/ci.yml); then **the owner** adds the check to the branch protection of main. |
| AVO-266 | any time | Keep the hook-to-screen check as a script in the repository | review-finding | tech-debt | P3 | — | quick-win | Pending | Two end-to-end runs (v1.8.0: 32 steps; v2.0.0: two sessions in a real browser) each found faults that all unit tests had passed. Both ran from scratch scripts that are not kept. Add one under `scripts/` with a temporary home and port, and decide whether CI runs it. Best done before 2.1.0, which changes the hooks. |
| AVO-235 | any time | Decide how to move to Vite 8.4 and its one-server-per-project lock | chore | tech-debt | P3 | — | quick-win | Pending | Vite 8.4 refuses a second dev server for the same folder unless `--bypass-lock` is passed (seen with 8.4.5; not tried through the launcher), so v2.0.0 stays on `~8.2.6`. Decide: pass the flag from `bin/cli.js`, or accept one office per install. Urgent only when the 8.2 line stops receiving fixes. |
| AVO-231 | any time | The no-hooks file watcher does not see the user's project | review-finding | tech-debt | P3 | — | quick-win | Pending | Part 1 (`serve` wording) shipped in v1.8.0. Part 2: the fallback watcher in `vite.config.mjs` filters on the Vite root, which is the package folder when started through the CLI. It was built once and reverted: a recursive watch can stall startup on a large tree, had no error handler, and its status carried no project. Redo with a bounded watch measured on a large tree, an error handler and the project stamped. |
| AVO-274 | any time | Share the API code of `server.mjs` and the dev server, tests first | review-finding | tech-debt | P3 | — | architecture-change | Pending | ARCH-1. Order in the [tracker](../reviews/2026-12-23-remediation-tracker.md): the same API tests on both servers, then the `/api/event` answer, then the storage helpers of `store.js`, then fixed furniture. |
| AVO-268 | any time | Shrink `current_state.md` below the 20 KB advisory | tech-debt | tech-debt | P3 | — | quick-win | Pending | 46 KB on 2026-12-23, read at the start of every governed task. Candidates: the "Done" history under Active Backlog (already in `_shipped-log.md`) and long Spec Index descriptions. Move, do not drop; keep Global Lessons and Protected Surfaces whole. |

---

## Decisions Waiting on the Owner

- **AVO-222 step 1** needs your computer: real Claude Code and Codex sessions, recorded there. Default: do it first, before any other 2.1.0 work.
- **AVO-211**: make the Windows check required on main (branch protection, only you can). Default: yes.
- **AVO-202**: is the 2026-10-23 draft in your main checkout still wanted? Default: use it as the start of the new spec.

The 13 decisions of 2026-12-23 are in the [remediation tracker](../reviews/2026-12-23-remediation-tracker.md#decisions).

---

## Recently Delivered

> The latest wave only (v2.0.0, 2026-12-23). Earlier waves are in [_shipped-log.md](_shipped-log.md).

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-225 | Fit the remaining long labels by measured width | review-finding | ui-rendering | P3 | — | quick-win | Shipped | Shipped 2026-12-23 in v2.0.0 ([#313](https://github.com/KbWen/agent-virtual-office/pull/313)): long names, branches, tasks and file labels are cut by measured width, checked in Chromium at three window sizes. |
| AVO-181 | One checked source for the role list; decide whether planning counts as active | review-finding | tech-debt | P3 | — | quick-win | Shipped | Shipped 2026-12-23 in v2.0.0 ([#309](https://github.com/KbWen/agent-virtual-office/pull/309), [#299](https://github.com/KbWen/agent-virtual-office/pull/299)): one shared role list, a parity test for every standalone copy, and `planning` counts as active. |
| AVO-221 | Keep a launch record intact on filesystems without hard links | review-finding | tech-debt | P3 | — | quick-win | Shipped | Shipped 2026-12-23 in v2.0.0 ([#299](https://github.com/KbWen/agent-virtual-office/pull/299)): the launch record is written to a temporary name and renamed; a damaged record, or one for a deleted worktree, no longer hides the session. |
| AVO-236 | Timing assertions that fail only on a saturated machine | review-finding | ci-infra | P3 | — | quick-win | Shipped | Shipped 2026-12-23 in v2.0.0 ([#315](https://github.com/KbWen/agent-virtual-office/pull/315)): process tests have the 60 s ceiling and bounds that survive a loaded machine. |
| AVO-252 | Gemini hook: an update must not dead-end | review-finding | tech-debt | P3 | — | quick-win | Shipped | Shipped 2026-12-23 in v2.0.0 ([#303](https://github.com/KbWen/agent-virtual-office/pull/303)): `setup --platform gemini` updates an older hook that the user did not edit; an edited one is left alone and named. |
| AVO-255 | The status API sends full file paths to LAN clients | review-finding | privacy | P2 | — | feature | Shipped | Shipped 2026-12-23 in v2.0.0 ([#294](https://github.com/KbWen/agent-virtual-office/pull/294), [#297](https://github.com/KbWen/agent-virtual-office/pull/297)): the public status and stream carry an allowed list of fields and base names only; `/api/health` was checked too. |
| AVO-256 | A narrow bar shows only part of the waiting agents' rows | review-finding | ui-rendering | P3 | — | feature | Shipped | Shipped 2026-12-23 in v2.0.0 ([#318](https://github.com/KbWen/agent-virtual-office/pull/318)): a narrow bar shows one waiting agent at a time with its status and a button for the next. |
| AVO-257 | The first-run hint is too small to read in a narrow window | review-finding | ui-rendering | P2 | — | feature | Shipped | Shipped 2026-12-23 in v2.0.0 ([#318](https://github.com/KbWen/agent-virtual-office/pull/318)): the first message is page text above the scene, readable in every window size, with a Copy button. |
| AVO-258 | A blocked row with a reason does not say "Blocked" in words | review-finding | ui-rendering | P3 | — | quick-win | Shipped | Shipped 2026-12-23 in v2.0.0 ([#318](https://github.com/KbWen/agent-virtual-office/pull/318)): a blocked row says "Blocked" in words next to its reason. |
| AVO-260 | Test runs must not touch the developer's real status folder | review-finding | tech-debt | P3 | — | quick-win | Shipped | Shipped 2026-12-23 in v2.0.0 ([#315](https://github.com/KbWen/agent-virtual-office/pull/315), [#297](https://github.com/KbWen/agent-virtual-office/pull/297)): tests use a temporary status folder and skip `.claude/worktrees/`; the container reports the packaged hook version. |
| AVO-264 | A blocked or planning agent still follows the ambient behaviour schedule | review-finding | real-ai-behavior | P2 | — | feature | Shipped | Shipped 2026-12-23 in v2.0.0 ([#305](https://github.com/KbWen/agent-virtual-office/pull/305), [#324](https://github.com/KbWen/agent-virtual-office/pull/324)): a blocked agent uses blocked poses only and a planning agent thinks or plans; a document hand-over leaves real poses alone. |
| AVO-267 | The office fit rule contradicts the code | review-finding | ui-rendering | P3 | [responsive-office-roster](responsive-office-roster.md) | quick-win | Shipped | Shipped 2026-12-23 in v2.0.0: owner decision: the whole room stays visible, with space at the sides. The rule in `current_state.md` now says so. |
| AVO-269 | One rule for which role an edited file lights up | review-finding | real-ai-behavior | P3 | — | quick-win | Shipped | Shipped 2026-12-23 in v2.0.0 ([#325](https://github.com/KbWen/agent-virtual-office/pull/325)): owner decision: the Claude hook's file rules are the rule for every writer, held by a parity test. |
| AVO-273 | Listen on this machine only by default, with `--host` to open it | review-finding | privacy | P2 | — | feature | Shipped | Shipped 2026-12-23 in v2.0.0 ([#323](https://github.com/KbWen/agent-virtual-office/pull/323)): owner decision: every launcher listens on this computer only; `--host` opens it to the network. |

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
| AVO-205 | Correct the stale office-plan manifest and resume pointers | Cancelled | backlog check 2026-12-23 | `docs/reviews/2026-10-19-office-plan-manifest.json` is a dated record of a planning checkpoint; `AGENTS.md` leaves such records as they were. The specs of AVO-199 and AVO-200 are right. One line is stale: `implementation_state: not-started` in the frozen spec of AVO-201, whose runtime is merged and off. Correct it when the owner next opens that spec. |
| AVO-263 | The gate tray calls a real approval request "inferred" | Cancelled | merged into AVO-262 | One change: how an approval request is worded on screen. |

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

The open rows come from the reviews of 2026-12-22 (five lenses, three rounds and an end-to-end run for v1.8.0) and from the
work on the review of [#289](https://github.com/KbWen/agent-virtual-office/pull/289) on 2026-12-23. Older summaries are in
[_shipped-log.md](_shipped-log.md).

---

> History: 73 prior items shipped 2026-03–2026-05 and the 54-row AVO-101+ wave shipped
> 2026-05–2026-06 — both in `_shipped-log.md`. Off-mission scope boundary: `docs/adr/ADR-006`.

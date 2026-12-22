---
status: living
title: Agent Virtual Office — Product Backlog
created: 2026-05-29
last_updated: 2026-12-22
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

---

## Feature Inventory — Open / On-Mission Work

> **Order of work (2026-12-22, after the five-lens review).** (1) **v1.8.0 wave, in progress**
> ([spec](who-is-waiting-wave.md)): AVO-237, 238, 223, 239, 246 (who is waiting), AVO-241, 242, 243,
> 227, 228, 231, 248 (first run, update, uninstall), AVO-234, 240, 224 part 1, 226, 244, 245, 247.
> (2) Next: AVO-222's measurement step, which decides how AVO-249 and AVO-250 (the remaining ways
> "waiting on you" can be wrong) are built.
> (3) AVO-205 is a small docs correction.
> (4) AVO-202 needs its spec written, then unblocks AVO-204's forced runs and AVO-207's remaining
> frames. (5) AVO-204. (6) AVO-200 is frozen and ready behind its
> flag. The P3 quick-wins (AVO-225, 230 remainder, 235, 236, 170, 181, 211, 221, 252) are
> independent and can fill any gap.

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-222 | Read session status from the tools' own session logs; keep hooks only for blocked states | product | real-ai-behavior | P1 | [Evaluation](../reviews/2026-12-16-transcript-first-status-evaluation.md); spec and ADR to write | architecture-change | Pending | Owner goal: no re-install and no permission step after an update. Evaluated in PR #282, which recommends a hybrid: the server reads Claude transcripts and Codex rollouts, and a small optional hook reports only the blocked states. Step 1 is measurement, with no product code: answer the open questions in the evaluation (whether transcripts record permission-denied and API failures and how soon, how fresh a transcript is, whether Codex rollouts record approvals, how a log reader and a hook merge for one session). Then spec and ADR (it changes "hooks are the status source"), then a harness comparing the reader with today's hook output on the same sessions. Antigravity is out of scope. Priority proposed 2026-12-22, for the owner to confirm. Confirmed P1 by roundtable 2026-12-22; the measurement step is the first work after v1.8.0 and also answers AVO-249 and AVO-250 (add to its list: which event or log record follows an approval, a No, an Esc and a killed terminal). |
| AVO-223 | Show the branch wherever a worktree agent is named, so "who is blocked" is answerable | review-finding | real-ai-behavior | P2 | — | quick-win | In Progress | With two worktree sessions of the same role, the bottom bar reads "Waiting on you: Developer, Developer". `charName` in [i18n.js](../../src/i18n.js) drops the branch prefix, and only the list view adds it back (AVO-212). Same ambiguity in the bar's presence rows, the Activity Feed, the inspector's dialog label, the gate tray and each agent's `aria-label`. Add one shared "Name (branch)" helper and use it at those sites. Source review 2026-12-22, each cause confirmed by reading the code; not rendered yet, so measure in a browser before fixing. |
| AVO-227 | Tell the user when the installed hook is older than the packaged one | review-finding | real-ai-behavior | P2 | — | quick-win | In Progress | Hook fixes reach a user only after they re-run `setup`, and nothing says so. `HOOK_VERSION` in [office-status-hook.js](../../public/hooks/office-status-hook.js) is still `1.1.0` from v1.6.14 although v1.7.3 and v1.7.4 changed the hook, and the value is not written to the status file or reported by the server. Stamp the version on each status write, bump it with every hook change (a test can enforce that), report "hook outdated" in the health response with a short hint in the office, and add a "re-run setup" line to changelog entries that change a hook. The same check can report a registered hook command that no longer runs (for example after a Node upgrade). AVO-222 would shrink this to the optional blocked-state hook; until then it is the cheapest way to stop "fixed but still broken" reports. Source review 2026-12-22, cause confirmed by reading the code; not run, so reproduce with a fixture before fixing. |
| AVO-228 | Uninstall: remove the registrations first, fail loudly, and clean up what it leaves behind | review-finding | tech-debt | P2 | — | quick-win | In Progress | (1) `uninstall` in [cli.js](../../bin/cli.js) deletes the hook script before it edits the tool settings; if the settings cannot be parsed or written it only warns, prints "hooks removed" and exits 0, leaving registrations that point at a missing script. Validate and edit the settings first, delete the script last, exit non-zero when a registration could not be removed. (2) It leaves files behind: the opt-in capture log and its marker (`office-hook-capture*`, raw tool input and output, up to about 20 MB), launch records, Codex state and lock files, and the legacy `.sh` hook. Remove them, list anything kept on purpose, and document the capture marker in `docs/INTEGRATIONS.md`. (3) Setup and uninstall reject a settings file that starts with a byte-order mark as invalid JSON; strip it before parsing. Privacy-relevant because of the capture log. Source review 2026-12-22, cause confirmed by reading the code; not run, so reproduce with a fixture before fixing. |
| AVO-234 | Prune stale status files when the office runs from the default launch | review-finding | office-runtime | P2 | — | quick-win | In Progress | `server.mjs` (the `serve` mode) removes slugged status files older than one hour, every ten minutes. The dev server in `vite.config.mjs`, which the default launch runs, has no such sweep (read 2026-12-22). On the owner's machine the status dir then held 312 status files, 214 older than an hour and 180 older than seven days, and `/api/status` took 100 to 120 ms against 8 to 37 ms with an empty dir. Share one sweep between both servers; never remove `office-status.json` or a file younger than the stale window. This corrects the 2026-12-22 review note that dropped "status files are never pruned" as wrong: it is wrong only for `serve`. Same pass (review of #284): neither server re-arms its status-dir watcher if that dir is removed and recreated while it runs, so live pushes stop until restart and the browser falls back to polling. |
| AVO-205 | Correct the stale office-plan manifest and resume pointers | review-finding | tech-debt | P2 | — | quick-win | Pending | Refined 2026-12-22. The bundle this row once called untracked is committed (`docs/reviews/2026-10-19-office-plan-manifest.json`, `2026-10-19-office-plan-confirmation.md`, and the AVO-199/200/201 specs). What is left: the manifest still says `runtime_implementation: not-started`, although AVO-199 shipped and the AVO-201 runtime is merged behind its flag. Update or supersede it, and check that resume pointers in the docs name delivered state. |
| AVO-202 | Finish visitor lifecycle verification and size the foot-anchored boss | review-finding | game-feel | P1 | To write (the shared 2026-10-23 draft was never committed) | feature | Pending | Routing and collision part delivered in PR #267 (boss and dog on shared navigation, lounge collision fix). Still open, checked 2026-12-22: the boss is the inline drawing at `scale(1.35)` in [PixelOffice.jsx](../../src/components/PixelOffice.jsx), with no Pixel boss master. Write the spec first: footprint, door contention, pause and lifecycle checks against the current build. Existing before/after material: `docs/reviews/2026-11-08-visitor-routes/`. Blocks the forced visitor runs in AVO-204 and the boss, dog and cat frames in AVO-207. |
| AVO-204 | Soak timing/report truth, forced visitor coverage and watcher-test stability | review-finding | ci-infra | P2 | To write (the shared 2026-10-23 draft was never committed) | feature | Pending | Measurement foundation first; forced rendered visitor scenarios after AVO-202; coverage thresholds unchanged. The audit findings it cites (F-04, F-05) are not in the repo, so restate them from current behaviour in the spec. Includes the open half of AVO-195: promote the stale-label soak warning to a failing check after a quiet period. Watcher-test time limits were raised in AVO-220; what remains here is the soak timing and report truth. |
| AVO-203 | Procedural character action, direction and narrow-view readability | review-finding | vibe-rebalance | P2 | To write (the shared 2026-10-23 draft was never committed) | feature | Pending | Re-scope before any work: Pixel walk cycles for all eight roles shipped after this was filed (AVO-207, PR #274), and the audit findings it cites (F-01 to F-03) are not in the repo. Check in Classic and Pixel views what is still hard to read (action, facing direction, narrow view); cancel if nothing remains. Scene geometry and the existing quiet controls stay as they are. Roundtable 2026-12-22: close it unless the rendered check of the v1.8.0 wave (Classic, Pixel and narrow views) finds an action or direction that is hard to read. |
| AVO-200 | Signal-driven single planning seat in the existing meeting room | product | real-ai-behavior | P3 | docs/specs/avo-200-planning-pod-meeting-room.md | architecture-change | Pending | Plan frozen; ADR-011 and design accepted. Its dependency, the AVO-199 shared rollout config, is shipped. Runtime not started; it ships behind `planningPodEnabled` (default `false`). |
| AVO-207 | Pixel frames for the boss, dog and cat; optional redo of back and action views | product | brand | P3 | docs/specs/avo-207-pixel-walk-cycles.md | feature | Pending | Increments 1 and 2 shipped (PR #273, #274): the walk-cycle mechanism, the derivation recipe (`scripts/pixel_walk_derive.py`, `--review` overlay required) and walk cycles for all eight roles; the spec is marked shipped. Remaining, as a new increment with its own spec section: boss, dog and cat frames, which need a Pixel boss master first (AVO-202), and an optional sheet-based redo of back and action views. Frames must match the master natively; no resizing. |
| AVO-224 | List view: drop the feed focus when its agent leaves, and keep the last row clear of the bottom bar | review-finding | info-density | P3 | — | quick-win | In Progress | (1) `expandedId` in [NarrowRoster.jsx](../../src/components/NarrowRoster.jsx) is never checked against the current rows: after an expanded worktree agent expires, the feed stays filtered to it and the row that would clear the filter is gone. (2) The roster scroll box has 8 px of padding while the control bar is fixed over the bottom 39 px (68 px with the waiting strip), so the last row can sit under it. Source review 2026-12-22, each cause confirmed by reading the code; not rendered yet, so measure in a browser before fixing. |
| AVO-225 | Fit the remaining long labels by measured width | review-finding | ui-rendering | P3 | — | quick-win | Pending | Follow-up to AVO-215, same rule (`fitBubbleText`; see the ui-rendering log). Sites still cut by character count or not at all: the inspector's task line and history rows (`truncate(task, 30)` and `truncate(a.message, 22)` overflow the 200-unit card with CJK text); the in-scene name pill (no width cap for a long custom name); the worktree branch badge (as wide as the name pill, narrower than its 16-character text for short names); the feed rows (a long name pushes the time label out); the pair-link file label. Source review 2026-12-22, each cause confirmed by reading the code; not rendered yet, so measure in a browser before fixing. |
| AVO-226 | Bottom bar: bound the Help popover and colour a blocked agent's label by status | review-finding | info-density | P3 | — | quick-win | In Progress | The first-run and Help popover in [ControlPanel.jsx](../../src/components/ControlPanel.jsx) has no height bound, no Escape handler and no dialog role, unlike the Settings popover (AVO-208/209). Also, an agent's task label in the bar is green whenever it has a status, including blocked. Source review 2026-12-22, each cause confirmed by reading the code; not rendered yet, so measure in a browser before fixing. |
| AVO-229 | Prune stale status files in the default launcher too | review-finding | tech-debt | P3 | — | quick-win | In Progress | The one-hour prune of slugged status files exists only in `server.mjs`; the dev launcher (`npx agent-virtual-office`, the path setup recommends) never deletes them, and nothing deletes the Codex hook's `.state` and `.lock` files. Every stale file is parsed before its age is checked, and the parse cache is cleared once it reaches its limit. Share one prune helper between both servers, include the Codex files, and check age before parsing. Source review 2026-12-22, cause confirmed by reading the code; not run, so reproduce with a fixture before fixing. |
| AVO-230 | Explain a session that is hidden: clock skew and subdirectory launches | review-finding | real-ai-behavior | P3 | — | feature | Pending | Two ways hooks fire while the office stays empty, with no hint. (1) A status stamped more than five minutes ahead of the server clock (`FUTURE_MS` in [scanSessions.mjs](../../src/server/scanSessions.mjs)) is skipped silently and never pruned; this can happen in a container after host sleep. (2) A session started in a subdirectory of the project does not match an office started at the repository root, because the git lookup only checks `<dir>/.git`. Count skipped sessions by reason in the health response and show a short hint; for (2), walk up to the git root before comparing. Status honesty applies: never show a skipped session as fresh. Source review 2026-12-22, cause confirmed by reading the code; not run, so reproduce with a fixture before fixing. |
| AVO-231 | Launcher paths: `serve` from the GitHub install, and the no-hooks file watcher | review-finding | tech-debt | P3 | — | quick-win | In Progress | (1) `serve` needs `dist/index.html`, but `dist` is neither committed nor in the package `files`, and there is no `prepare` script, so `npx github:... serve` cannot find a bundle while the help text advertises it. Build on install, or reword the help and docs to "build in a clone, then `node server.mjs`". (2) The zero-config file watcher in `vite.config.mjs` filters on the Vite root, which is the package directory when started through the CLI, so edits in the user's project never reach it; use the resolved project root. Source review 2026-12-22, cause confirmed by reading the code; not run, so reproduce with a fixture before fixing. Review 2026-12-22: part 1 (wording) is in the v1.8.0 wave. Part 2 was built and then reverted: watching the user's project recursively can stall startup on a large tree (the AVO-233 failure), had no watcher error handler, and its fallback status carried no project, so another project's office showed it. Redo part 2 with a bounded watch (depth and ignore list measured on a large tree), an error handler, and the project stamped on the fallback write. |
| AVO-170 | Let the user choose whether the blocked alert plays a sound; one episode must not notify twice | product | info-density | P3 | — | quick-win | Pending | Refined 2026-12-22 from the 2026-06-19 tuning list. `src/inference/desktopNotifier.js` sends both the 30 s blocked notice and the recurring-failure notice with `silent: false`. Add a preference whose default keeps the sound (it is a functional come-back alert), and a test that the two paths cannot both fire for one blocked episode. The visual banner is unchanged. |
| AVO-181 | One checked source for the role list; decide whether planning counts as active | review-finding | tech-debt | P3 | — | quick-win | Pending | Remainder of the 2026-06-19 sweep item; the blocked-family part shipped in PR #180. `VALID_ROLES` is defined in seven places (server scan, store, status contract, bridge, three hook files) and a parity test covers the Codex hook only (`tests/codexHookContractParity.test.js`). Hooks cannot import, so extend the parity test to every copy and import the shared list where that is possible. Separately, decide whether `planning` counts in the three "active" counts before merging them. |
| AVO-211 | Run a focused Windows CLI smoke job in CI | infra | ci-infra | P3 | — | quick-win | Pending | [CI](../../.github/workflows/ci.yml#L11) currently runs the product jobs on Ubuntu. The [pack smoke spec](npm-pack-install-smoke.md) scoped Windows to local verification. Reuse the existing Windows-aware setup, uninstall, and hook fixtures in a small `windows-latest` job with isolated temporary config directories. |
| AVO-221 | Keep a launch record intact on filesystems without hard links | review-finding | tech-debt | P3 | — | quick-win | Pending | Review 2026-12-22 of the v1.7.3/v1.7.4 hook changes: where hard links are unavailable the launch record is written in place, so a crash mid-write can leave a truncated record and that session stays hidden until the 30-day prune. Write to a temporary name and rename, and treat an unparseable record as missing. While there, confirm whether a reused session id can stay pinned to a deleted worktree. No report from a real install yet. Kept open by roundtable 2026-12-22: a truncated record hides a live session, and nobody reports an agent they cannot see. |
| AVO-235 | Decide how to move to Vite 8.4 and its one-server-per-project lock | chore | tech-debt | P3 | — | quick-win | Pending | Vite 8.4 refuses to start a second dev server for the same project folder ("Found another Vite dev process for this project", seen with 8.4.5 on 2026-12-22 using two ports in one checkout) unless `--bypass-lock` is passed. The launcher starts Vite with the install folder as its working directory, so two offices from one install would share that lock; this was not tried through the launcher. v1.7.5 therefore stays on the patched 8.2 line (`~8.2.6`). Decide: pass `--bypass-lock` from `bin/cli.js`, or accept one office per install; then widen the range. Re-run `npm audit` when the 8.2 line stops receiving fixes. |
| AVO-236 | Timing assertions that fail only on a saturated machine | review-finding | ci-infra | P3 | — | quick-win | Pending | Seen 2026-12-22 in full-suite runs with four workers while another process held the CPU at 100%; each passed when run alone. `hookWriteLock` "returns ok:false within ~1 s" measured 1048 ms against a 1000 ms bound; `codexNativeHook` (hook callback timeout, then sequence assertions); `geminiHook` six-event acceptance script (5 s default limit). A different one failed in each run. Give the process-spawning files the 60 s ceiling the others received in AVO-220, and replace wall-clock upper bounds with a margin that survives load. Related to AVO-204. |
| AVO-237 | Clear a stale "blocked" or "waiting on you" when the user answers or the turn ends | review-finding | real-ai-behavior | P1 | docs/specs/who-is-waiting-wave.md | feature | In Progress | Review 2026-12-22 (signal lens), reproduced by driving the hook: a role left `blocked` by a failed test stayed blocked after the agent fixed it and through the next prompt, and a rejected permission prompt stayed `awaiting-approval` through new prompts and `Stop`. Only a later event on the same role cleared it. AC-1 and AC-2 of the wave spec. |
| AVO-238 | Bottom bar: agents who need you come first, with a status word and colour | review-finding | info-density | P1 | docs/specs/who-is-waiting-wave.md | feature | In Progress | Review 2026-12-22 (on-screen lens), rendered: at 360 px wide the bar shows one row and a blocked agent is scrolled out of view; a blocked label and an awaiting-approval label are the same green as a working one. Absorbs the colour half of AVO-226. AC-5. |
| AVO-239 | "Waiting on you" names open that agent | review-finding | info-density | P2 | docs/specs/who-is-waiting-wave.md | feature | In Progress | The strip is plain text, so the user has to find the agent in the scene. Each name becomes a button that selects it. AC-6. |
| AVO-240 | List view: give the Activity feed a visible height | review-finding | info-density | P2 | docs/specs/who-is-waiting-wave.md | feature | In Progress | Rendered 2026-12-22: with about eight roster rows the feed list is 0 px tall at 360x600 and 600x800. AC-9, with AVO-224 part 1. |
| AVO-241 | Name the GitHub install, never the bare npm name, in every hint and message | review-finding | real-ai-behavior | P1 | docs/specs/who-is-waiting-wave.md | feature | In Progress | The first-run hint says `npx agent-virtual-office setup`; README states that npm name belongs to an unrelated package. Also in `bin/cli.js` and `server.mjs` messages. AC-10, with a guard test. |
| AVO-242 | `--help` never runs setup or uninstall; add `--version`; reject unknown subcommands | review-finding | tech-debt | P1 | docs/specs/who-is-waiting-wave.md | feature | In Progress | Run 2026-12-22 in an isolated home: `setup --help` installed the hooks and `uninstall --help` removed them; a typo such as `setpu` started the server. AC-11. |
| AVO-243 | First run: say which folder is watched and why nothing shows | review-finding | real-ai-behavior | P2 | docs/specs/who-is-waiting-wave.md | feature | In Progress | Run 2026-12-22: a session in another folder wrote a status file, the office stayed empty and still said "run setup". Health gains the watched folder name and counts of sessions skipped by reason; the hint uses them. Takes the clock-skew half of AVO-230. AC-14, AC-15. |
| AVO-244 | Idle-gap inference must not extend a status past its real expiry | review-finding | real-ai-behavior | P3 | docs/specs/who-is-waiting-wave.md | feature | In Progress | An inferred `thinking` at 60 s renewed the five-minute expiry, so a killed session lingered longer on a guess. AC-3. |
| AVO-245 | Do not print an Antigravity warning on machines without Antigravity | review-finding | tech-debt | P3 | docs/specs/who-is-waiting-wave.md | feature | In Progress | `[AVO-ANTIGRAVITY] root-unavailable` appears in every normal terminal and reads like a fault. AC-18. |
| AVO-246 | Tab title shows how many agents are waiting on you | product | info-density | P2 | docs/specs/who-is-waiting-wave.md | feature | In Progress | Review 2026-12-22 (product lens): from another tab nothing says an agent is blocked. Write-only, bound to the same list as the strip, cleared when the list is empty or the API is offline. AC-7. |
| AVO-247 | Keep the feed button from covering the Settings popover in a short window | review-finding | ui-rendering | P3 | docs/specs/who-is-waiting-wave.md | feature | In Progress | Rendered at 640x360: the button sits on the right end of the Language row. AC-8. |
| AVO-248 | README: a current "Updating" note, and the missing zh-TW Antigravity and Gemini section | review-finding | tech-debt | P3 | docs/specs/who-is-waiting-wave.md | feature | In Progress | Both READMEs still say "Upgrading to v1.6.14?"; README.zh-TW has no Antigravity or Gemini CLI text. AC-19. |
| AVO-249 | "Waiting for approval" stays on through an approved, long-running tool | review-finding | real-ai-behavior | P2 | — | feature | Pending | Driven 2026-12-22: after `PermissionRequest` the status stays `awaiting-approval` until `PostToolUse`, so a two-minute command the user already approved still reads "waiting on you" and can fire the 30 s desktop alert. No hook event marks the approval. Measure first whether any event or transcript record does (shares the measurement step with AVO-222); otherwise decide the wording and whether this state should alert. From the v1.8.0 reviews (driven 2026-12-22, synthetic events): (a) a denied permission prompt sends no event, so with a helper running the role stays "waiting" until the next prompt or the 5-minute expiry; (b) two helpers of the same type share one role, so one finishing can clear the other's real wait; (c) `StopFailure` leaves a wait up until the next prompt; (d) an approval and a helper finish both inside the 30 s straggler window after Stop are dropped. Measure which of these real Claude Code produces before changing the hook. |
| AVO-250 | Keep a real "waiting for approval" on screen past five minutes, shown with its age | review-finding | real-ai-behavior | P1 | — | feature | Pending | Fixture 2026-12-22: a status aged 4 min 59 s shows, 5 min 01 s is gone (`STALE_MS` on the server, `expiresAt` in the store), so someone back from a break sees nobody waiting. Design decided by roundtable 2026-12-22: about one hour, for `awaiting-approval` only, only from a hook stamped 1.2.0 or later, counted per agent from the status's own time (siblings and the workflow banner still expire at five minutes; the client must not restart the clock on receipt), and after five minutes worded "asked N min ago", not a live "waiting" (takes AVO-254). `blocked` stays at five minutes. Not in v1.8.0: a prompt answered with No or Esc, and a killed terminal, may fire no event, and AVO-249 would stretch from five minutes to an hour. Build after the AVO-222 measurement shows what follows No, Esc and an approval. |
| AVO-251 | Two sessions in one checkout: the older one goes invisible | review-finding | real-ai-behavior | P2 | — | architecture-change | Pending | Driven 2026-12-22: session A is editing, session B prompts and finishes, the office shows nobody active and A's later approval request is dropped. One shared status file belongs to the last prompt (ADR-002). AVO-222 would make this moot; otherwise it needs an ADR-002 amendment. |
| AVO-252 | Gemini hook: an update must not dead-end | review-finding | tech-debt | P3 | — | quick-win | Pending | Simulated 2026-12-22: when the installed Gemini hook differs from the packaged one, `setup --platform gemini` exits 1 ("preserve or move the file manually") and `uninstall` says complete but leaves the script. The Codex path records ownership hashes; the Gemini path has none. Will bite on the next Gemini hook change. |
| AVO-253 | Speech bubbles cover each other in short or narrow windows | review-finding | ui-rendering | P3 | — | feature | Pending | Rendered 2026-12-22 at 640x360 and 360x600: neighbours talking at once overlap and cut each other off. Bubble placement is next to protected surfaces (label scale, positions), so any fix needs the owner's visual approval. |
| AVO-255 | The status API sends full file paths to LAN clients | review-finding | privacy | P2 | — | feature | Pending | Read 2026-12-22 during the v1.8.0 review: `/api/status` carries `activeFile` as a full path including the home folder, and the default launch binds to the LAN. Predates v1.8.0. Send the base name (or a project-relative path) and check every other field for paths; `/api/health` was already checked and is clean. |
| AVO-256 | A narrow bar shows only part of the waiting agents' rows | review-finding | ui-rendering | P3 | — | feature | Pending | Rendered 2026-12-22 at 360x600 with two waiting: the blocked row shows 85 of 198 px, the awaiting row 0. v1.7.5 showed neither, and the strip and list view carry the names, so this is not a regression. Give narrow bars a shorter row form. Also from the final review: list-view cards and the inspector header show only "Developer" for two worktree developers, and a list-view handoff row with two long names cuts the target off at 360 px. |
| AVO-257 | The first-run hint is too small to read in a narrow window | review-finding | ui-rendering | P2 | — | feature | Pending | Rendered 2026-12-22: the hint's second line is 5.1 px at 640x360 and 3.6 px at 360x600 because it is drawn inside the scaled scene. It is the only instruction a new user gets. Draw it outside the scene, or scale it against the window. Touches a protected surface: needs the owner's visual approval. |
| AVO-258 | A blocked row with a reason does not say "Blocked" in words | review-finding | ui-rendering | P3 | — | quick-win | Pending | Rendered 2026-12-22: a blocked agent whose hook gave a reason reads "🛠️ Build" in red; the state is carried by colour and icon. Add the status word where there is room. |
| AVO-259 | `uninstall` misses hook entries it cannot recognise by file name | review-finding | tech-debt | P3 | — | quick-win | Pending | Run 2026-12-22: the script is still deleted, exit 0, when a remaining entry builds the file name from a variable, omits the extension, uses a glob or a wrapper script, or lives only in `settings.local.json`. v1.7.5 never checked at all, so not a regression. Read `settings.local.json` too; the other forms cannot be detected and should be documented. |
| AVO-260 | Test runs must not touch the developer's real status folder | review-finding | tech-debt | P3 | — | quick-win | Pending | Found 2026-12-22: the Antigravity watcher still starts under test runners against the real status dir (the sweep no longer does), and `vitest` collects test copies under `.claude/worktrees/` (a 29-file false failure in this wave). Point tests at a temp status dir in setup and exclude that folder. Also: the Dockerfile does not copy `public/`, so the packaged hook version reads null in a container. |

---

## Decisions Waiting on the Owner

> None open. On 2026-12-22 the owner delegated the open decisions to a quick roundtable (chat that
> day): a daily-user seat, a signal-honesty seat and a tenth man required to argue against each
> default. Results:

1. **AVO-201 look: closed.** All three seats: the treatment is barely visible even enlarged. The runtime stays merged behind `offHoursEnabled=false`; no more work goes into it.
2. **AVO-222: P1 confirmed.** Its measurement step is the first work after v1.8.0.
3. **AVO-124, AVO-168 and the AVO-161 S3/S4 remainder: closed.** No seat objected.
4. **AVO-221: kept open (P3).** Two of three seats: it hides a live session silently.
5. **AVO-203: close after one rendered look**, done as part of the v1.8.0 wave check.
6. **AVO-250: one hour for `awaiting-approval`, with guards, after measurement.** The daily-user seat wanted it in v1.8.0; the signal-honesty seat and the tenth man showed it would lengthen two known false waits (AVO-249, and a prompt answered with No or Esc). The guards are in the row.

---

## Recently Delivered

> The latest wave only. Earlier waves are in [_shipped-log.md](_shipped-log.md) (rotated 2026-12-22).

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-215 | Fit long custom names inside the agent inspector header | review-finding | ui-rendering | P3 | docs/design/inspector-header-and-feed-bounds.md | quick-win | Shipped | Shipped 2026-12-22: the header name is cut by measured width in its own font (the speech-bubble fit) and ends in an ellipsis at least 4 units before the close target; the full name stays on the dialog label and a tooltip. Measured in headless Chrome, full and panel views: an 80-character Latin name ran 211 units past the close target before, and now stops 4 units short of it; CJK 13 units short. |
| AVO-216 | Keep the expanded Activity Feed scrollable in short windows | review-finding | ui-rendering | P3 | docs/design/inspector-header-and-feed-bounds.md | quick-win | Shipped | Shipped 2026-12-22: the list height is bounded by the space above the bottom control bar, sized for the bar with its "Waiting on you" strip. Measured with 20 entries: at 640x360 the panel covered the bar by 34 px before and now ends 9 px above it even with a blocked agent; at 320x300 the last row is reachable; unchanged at 1280x800. |
| AVO-218 | Do not treat Ctrl/Cmd/Alt chords as office shortcuts | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 (found in the review of v1.7.2-v1.7.4 changes): Ctrl+L (browser address bar) also switched the office language, and Ctrl/Alt+Space toggled pause. Chords with Ctrl, Cmd or Alt are now ignored. |
| AVO-219 | Poke a focused agent once per key press | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 (same review): holding Space or Enter on a focused agent re-poked or re-toggled the inspector on every key repeat. The first press acts; repeats are swallowed and do not scroll the page. |
| AVO-220 | Stop slow-machine timeouts from failing process and filesystem tests | review-finding | ci-infra | P3 | — | quick-win | Shipped | Shipped 2026-12-22: the long-standing "Windows tar" failure was two things in `tests/googleAdaptersServerIntegration.test.js`: `npm pack` passing its 20 s limit under load, and Git for Windows tar reading `C:` in the archive path as a remote host (exit 128). Extraction now uses a relative archive name; five other spawn-heavy files get a 60 s ceiling. No assertion changed. |
| AVO-232 | Update Vite and Vitest past the advisories reported by `npm audit` | chore | tech-debt | P0 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.7.5 (#284), as a hotfix. Vite 8.2.4 to 8.2.6 clears the critical dev-server advisory GHSA-p4f5-76q4-ffq7 (the default launch runs that server); Vitest 4.1.11 to 4.1.12 clears two moderate ones that affect only the project's own tests. `npm audit` reports 0. The range is held on the 8.2 line (`~8.2.6`) on purpose: see AVO-235. |
| AVO-233 | Stop the default launch stalling at startup on a large `~/.claude` | review-finding | office-runtime | P1 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.7.5 (#284). Found while checking AVO-232: the dev server, which the default launch runs, added the whole status dir to Vite's recursive watcher. Measured with 6,612 directories and 32,507 files under `~/.claude`: listening after 25.8 s, longest event-loop stall 62.8 s, all five probe requests timed out; Vite 8.2.4 behaved the same (the probe did not finish in 170 s). Now a non-recursive `fs.watch`, as in `server.mjs`: listening after 1.3 s, longest stall 1.1 s, every request answered, equal to an isolated empty dir. Guarded by test F-5 in `tests/viteDevServerParity.test.js`, which fails on the old code. Another process held the CPU at 100% during all runs, so the absolute numbers are high; the contrast is the finding. |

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

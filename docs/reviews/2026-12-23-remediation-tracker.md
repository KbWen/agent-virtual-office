---
status: living
title: Remediation tracker for the 2026-12-23 review
created: 2026-12-23
---

# Remediation tracker, 2026-12-23

This tracks the fixes for the consolidated review in [#289](https://github.com/KbWen/agent-virtual-office/pull/289), following its [handoff](https://github.com/KbWen/agent-virtual-office/blob/470c0f1ef3d8e124c51bab86b21bc2d13fb1a596/docs/reviews/2026-12-23-claude-cloud-handoff.md). All 72 review IDs have a row below. The fixes are in 30 pull requests, all based on main at `9d37a1b`. **None is merged.** One is a draft that waits for the owner's view of its look.

"Fixed" below means fixed and tested in an open pull request.

1. [Result](#result)
2. [Decisions for the owner](#decisions-for-the-owner)
3. [Pull requests](#pull-requests)
4. [Merge notes](#merge-notes)
5. [Items](#items)
6. [Checks](#checks)
7. [Pictures](#pictures)
8. [Not verified](#not-verified)
9. [Architecture](#architecture)
10. [Optional proposals](#optional-proposals)
11. [Changelog lines](#changelog-lines)

## Result

- All pull requests except the draft were merged together in a local tree. That tree passes the build, 239 test files, 4113 tests passed, the bundle budget and both browser smoke tests.
- Three fresh reviewers read the combined changes for hooks, servers and client. They found no blocker. They did find gaps in five of the fixes, listed under [Checks](#checks); all five are closed.
- The JavaScript bundle grows from 566,237 to 590,646 bytes with everything merged. That is 7.9% above the recorded baseline; the limit is 10%, so about 11 KB is left. The draft would use 5 KB of it.
- Two rows are deferred, ARCH-1 and ARCH-4, with the next step named. Rows marked "Needs Decision" point to the list below.

## Decisions for the owner

Nothing here blocks the other pull requests. "Default" is what I recommend and what the code does until you say otherwise, unless the row says something else.

| # | Question | Default | Other choice and what it means |
|---|---|---|---|
| 1 | **Who may reach the office over the network? (SEC-2)** The launcher listens on the whole LAN and reading needs no token. Since [#294](https://github.com/KbWen/agent-virtual-office/pull/294) the answer has no full paths, but names, tasks and branches are visible. | Listen on this machine only, with `--host` to open it. Not built yet: it changes what a LAN user sees today | Keep the LAN default: works from a phone at once, and anyone on the network can read it. A read token would break the current address |
| 2 | **Pin the Docker base image by digest? (SEC-9)** | Pin it together with Dependabot, so updates still arrive. Not built | Keep the tag: always the newest patch, less reproducible |
| 3 | **Looks.** (a) The draft [#318](https://github.com/KbWen/agent-virtual-office/pull/318) has 8 choices with pictures (R5, VIS-7). (b) Rabbit, bird and hamster have new alert and celebration poses in [#312](https://github.com/KbWen/agent-virtual-office/pull/312) (VIS-8). (c) The doors need your visual check for [#319](https://github.com/KbWen/agent-virtual-office/pull/319) (BUG-21) | Merge as built | See the table in the draft; for the pets, keep the light fix and drop the poses |
| 4 | **Should a direct approval request send a desktop notice? (BUG-1)** Today only "blocked" does, and a test requires silence for approvals | Stay silent until AVO-249 is measured, because an approved long command still reads "waiting". Then: "asked for approval 30+ seconds ago" | Notify now: you hear about real requests, and also about commands you already approved |
| 5 | **Should the activity list record approval requests? (BUG-20)** | One row per direct request, never for a guessed one. Not built | Leave out: the list stays shorter, and a request that expired leaves no trace |
| 6 | **OVERTIME chip with the off-hours scene switched off (HON-3).** It can show without fresh work. The rule is in the frozen spec AVO-201 | Require fresh work in both modes. Needs your OK to change the frozen spec | Leave: the chip can show for an office where nobody works |
| 7 | **How a blocked agent behaves (HON-1, AVO-264).** It may still wander or chat. Also: status bubbles now speak in 20% of changes, as AC-S1b says; before it was 100% | Blocked agents use frustrated poses only, after a rendered look. Keep the 20% | Keep the wandering ("those states deserve voice"); raise the rate if the office feels too quiet |
| 8 | **Which role does an edited file light up? (ARCH-3)** The bridge and the file watcher use other rules than the hook. Also: `planning` counts as active in [#299](https://github.com/KbWen/agent-virtual-office/pull/299) | Use the hook's rules everywhere, as a separate small change | Leave: the same file can light up two different characters |
| 9 | **Room fit (AVO-267).** The rule says fill the width, the code shows the whole room | Keep the whole room and correct the rule | Fill the width: larger characters, cut top and bottom |
| 10 | **Walking with reduced motion (VIS-2).** Decorations now stand still; agents still walk | Let them jump to their spot, with its own spec | Leave: walking shows who goes where |
| 11 | **Read the tools' own session logs (ARCH-4, AVO-222).** The first step is a measurement with real sessions, which I may not do | You or a session on your machine measure what follows No, Esc and an approval; then the spec and ADR | Start with the design: faster, and it may rest on wrong guesses |
| 12 | **Files to delete (HYG-1, BUG-18).** `docs/screenshot.png` and `docs/screenshot-zh-TW.png` (662 KB) are used nowhere. Three tracked pictures lie in `output/playwright/`. `office-status-hook.sh` is installed by nothing | Delete the first two, move the three to `docs/reviews/`, mark the shell hook as deprecated and remove it one minor version later | Keep: no risk, more to maintain |
| 13 | **Two readings to confirm.** [#308](https://github.com/KbWen/agent-virtual-office/pull/308) reads the frozen helper spec as "a helper belongs to its own session's character". [#309](https://github.com/KbWen/agent-virtual-office/pull/309) hides a broken decoration until the page is reloaded | Keep both | Tell me the intended reading; both are small changes |

## Pull requests

State on 2026-12-23. All target main and none is merged. Commit, evidence and risk are in each pull request.

| Pull request | What | IDs | State |
|---|---|---|---|
| [#290](https://github.com/KbWen/agent-virtual-office/pull/290) | Retire the previous Gemini or Antigravity role when its session changes role | R1, BUG-7 | open |
| [#291](https://github.com/KbWen/agent-virtual-office/pull/291) | Keep late HTTP responses from bringing back state that newer updates replaced | R2, BUG-22 | open |
| [#292](https://github.com/KbWen/agent-virtual-office/pull/292) | Register the Claude hook correctly when the home folder has special characters | SEC-1 | open |
| [#293](https://github.com/KbWen/agent-virtual-office/pull/293) | Do not show old file edits as new work after an approval wait expires | BUG-0 | open |
| [#294](https://github.com/KbWen/agent-virtual-office/pull/294) | Send only allowed status fields to the browser, without full file paths | R4, SEC-2, ARCH-1 | open |
| [#295](https://github.com/KbWen/agent-virtual-office/pull/295) | Stop bridge links from sending on load and browser messages from posing as hooks | BUG-15, BUG-19, SEC-5, SEC-10 | open |
| [#296](https://github.com/KbWen/agent-virtual-office/pull/296) | Make the Codex, generic and shell status writers safer under load | BUG-9, BUG-10, BUG-13, BUG-18, SEC-6, SEC-8 | open |
| [#297](https://github.com/KbWen/agent-virtual-office/pull/297) | Let the Docker office show host sessions and give the status stream its own proxy rule | BUG-8, BUG-11, HYG-1, HYG-3 | open |
| [#298](https://github.com/KbWen/agent-virtual-office/pull/298) | Keep ambient sound from getting stuck, and stop its timer when nobody works | BUG-24 | open |
| [#299](https://github.com/KbWen/agent-virtual-office/pull/299) | Claude hook 1.3.0: private labels and files, input limits, matching counts | BUG-2, BUG-10, BUG-17, SEC-2, SEC-6, SEC-8, PERF-4 | open |
| [#300](https://github.com/KbWen/agent-virtual-office/pull/300) | Keep Space and L from reaching the office while a dialog or control has focus | A11Y-2, A11Y-3 | open |
| [#301](https://github.com/KbWen/agent-virtual-office/pull/301) | Make the daily postcard readable on rainy and stormy skies | VIS-5 | open |
| [#302](https://github.com/KbWen/agent-virtual-office/pull/302) | Custom names that always load, and one desktop notice per blocked episode | BUG-1, BUG-20 | open |
| [#303](https://github.com/KbWen/agent-virtual-office/pull/303) | Recover Gemini and Antigravity status after a writer is killed | R7, BUG-4, BUG-12, BUG-14 | open |
| [#304](https://github.com/KbWen/agent-virtual-office/pull/304) | Say so when a language switch could not be saved for hooks | R6, BUG-10 | open |
| [#305](https://github.com/KbWen/agent-virtual-office/pull/305) | Stop idle characters from claiming work, and protect real poses | BUG-3, HON-1, HON-2 | open |
| [#306](https://github.com/KbWen/agent-virtual-office/pull/306) | Remove broken installer copies and complete the Chinese troubleshooting notes | HYG-1, HYG-3 | open |
| [#307](https://github.com/KbWen/agent-virtual-office/pull/307) | Make setup work without hard links and stop the dev server cleanly | BUG-17, SEC-9 | open |
| [#308](https://github.com/KbWen/agent-virtual-office/pull/308) | Show sub-agent helpers on their own session's character | R3 | open |
| [#309](https://github.com/KbWen/agent-virtual-office/pull/309) | Contain broken overlays, keep logic layers free of components, one role list | ARCH-2, ARCH-3 | open |
| [#310](https://github.com/KbWen/agent-virtual-office/pull/310) | Make focus, screen reader names, touch targets and list times easier to use | A11Y-4, A11Y-5 | open |
| [#311](https://github.com/KbWen/agent-virtual-office/pull/311) | Do not let browsers keep unversioned images for a year; correct the single-file docs | PERF-3, PERF-4 | open |
| [#312](https://github.com/KbWen/agent-virtual-office/pull/312) | Keep decoration still under reduced motion, and put the eureka drawing on the board | VIS-1, VIS-2, VIS-8 | open |
| [#313](https://github.com/KbWen/agent-virtual-office/pull/313) | Fix the inspector line, clipped labels and unclear token numbers | VIS-3, VIS-4, VIS-6 | open |
| [#314](https://github.com/KbWen/agent-virtual-office/pull/314) | Reset the thinking clock for every task text, and redraw the bottom bar less | BUG-23, PERF-1, PERF-2 | open |
| [#315](https://github.com/KbWen/agent-virtual-office/pull/315) | Keep test and smoke runs away from the operator's own office, and add a Windows job | CI-1, CI-2 | open |
| [#316](https://github.com/KbWen/agent-virtual-office/pull/316) | Harden the local servers: linked builds, watcher errors, odd files, stream limits | BUG-5, BUG-6, BUG-16, SEC-3, SEC-4, SEC-7, SEC-10 | open |
| [#317](https://github.com/KbWen/agent-virtual-office/pull/317) | Make the coffee machine, whiteboard and deploy button usable with the keyboard | A11Y-1 | open |
| [#318](https://github.com/KbWen/agent-virtual-office/pull/318) | Preview: make the first message and the waiting agents readable in a small window | R5, VIS-7 | open, draft |
| [#319](https://github.com/KbWen/agent-virtual-office/pull/319) | Stop two agents from heading to one spot, and merge daily counts across tabs | BUG-21, BUG-25 | open |

## Merge notes

Each pull request merges cleanly into today's main. Some touch the same lines, so later ones will show a conflict once the earlier ones are in. I resolved them all once in a local tree; these are the ones that need care.

| Pull requests | File | Resolution |
|---|---|---|
| [#290](https://github.com/KbWen/agent-virtual-office/pull/290) and [#291](https://github.com/KbWen/agent-virtual-office/pull/291) | `src/inference/inferStatus.js` | Merge the first one first. Keep its `sharesHookClock(pendingMsg)` check and the other's `return false` |
| [#293](https://github.com/KbWen/agent-virtual-office/pull/293) and [#316](https://github.com/KbWen/agent-virtual-office/pull/316) | `src/server/scanSessions.mjs` | **No conflict is shown, but one line must change:** `latestHookSeq` must read files with `readRegularFile(fullPath)`, or a pipe in the status folder can stop the server again |
| [#293](https://github.com/KbWen/agent-virtual-office/pull/293) and [#316](https://github.com/KbWen/agent-virtual-office/pull/316) | `vite.config.mjs` | The fallback loop uses `readRegularFile` and keeps the `!d._cwd &&` condition |
| [#297](https://github.com/KbWen/agent-virtual-office/pull/297) and [#316](https://github.com/KbWen/agent-virtual-office/pull/316) | `DEPLOYMENT.md`, `server.mjs` | Keep the new table and the line on stream limits; keep both imports |
| [#296](https://github.com/KbWen/agent-virtual-office/pull/296) and [#299](https://github.com/KbWen/agent-virtual-office/pull/299) | `docs/specs/hook-robustness-privacy.md` | Keep both sections |
| [#309](https://github.com/KbWen/agent-virtual-office/pull/309) and [#310](https://github.com/KbWen/agent-virtual-office/pull/310) | `ErrorBoundary.jsx`, `ActivityFeed.jsx`, language files | Buttons from the second with `onClick={this.reset}`; fallback and `resetKey` from the first; keep all texts |
| [#310](https://github.com/KbWen/agent-virtual-office/pull/310) and [#312](https://github.com/KbWen/agent-virtual-office/pull/312) | `ActivityFeed.jsx` | Keep `ref={rootRef}` and `motion-reduce:transition-none` |
| [#308](https://github.com/KbWen/agent-virtual-office/pull/308), [#310](https://github.com/KbWen/agent-virtual-office/pull/310) and [#313](https://github.com/KbWen/agent-virtual-office/pull/313) | `NarrowRoster.jsx` | Keep the existing block and use `shortBranch(session)` |
| [#312](https://github.com/KbWen/agent-virtual-office/pull/312) and [#317](https://github.com/KbWen/agent-virtual-office/pull/317) | `PixelOffice.jsx` | Wrap the board: `<SceneAction …><Whiteboard {...WHITEBOARD} /></SceneAction>` |
| [#305](https://github.com/KbWen/agent-virtual-office/pull/305) and [#319](https://github.com/KbWen/agent-virtual-office/pull/319) | `AgentCharacter.jsx`, `store.js`, one test | Keep the status checks of the first and `clearBubbleLater` / `paintBubble` of the second. `clearBubbleIfStill` is then unused; remove it and test `clearBubble(id, bubbleId)` instead |
| [#318](https://github.com/KbWen/agent-virtual-office/pull/318) (draft) | `ControlPanel.jsx`, `NarrowRoster.jsx`, `PixelOffice.jsx` | Not resolved yet. Bring the draft up to date after its choices are made |

Suggested order: the security and status fixes first ([#294](https://github.com/KbWen/agent-virtual-office/pull/294), [#292](https://github.com/KbWen/agent-virtual-office/pull/292), [#316](https://github.com/KbWen/agent-virtual-office/pull/316), [#290](https://github.com/KbWen/agent-virtual-office/pull/290), [#291](https://github.com/KbWen/agent-virtual-office/pull/291), [#293](https://github.com/KbWen/agent-virtual-office/pull/293), [#299](https://github.com/KbWen/agent-virtual-office/pull/299)), then the rest in number order, then [#319](https://github.com/KbWen/agent-virtual-office/pull/319). After [#299](https://github.com/KbWen/agent-virtual-office/pull/299), [#303](https://github.com/KbWen/agent-virtual-office/pull/303) and [#296](https://github.com/KbWen/agent-virtual-office/pull/296) are released, users run `setup` once again.

## Items

Branch names start with `claude/289-`. "Revert" means reverting that pull request. References to decisions and proposals point to the lists on this page.

| IDs and AVO links | Disposition | Evidence on main | Acceptance check | Pull request, branch, commit | Verification, rollback or blocker |
|---|---|---|---|---|---|
| R1, BUG-7 | Fixed | A Gemini role change left the old character waiting: server 0, tab and strip 1; 2 and 4 with a second session. `src/inference/inferStatus.js:838` knew three source names only | Waiting counts 1 → 0 → 0 → 1 → 2 in API, title and strip; manual updates survive | [#290](https://github.com/KbWen/agent-virtual-office/pull/290) `gemini-role-retirement` 01abb0f | Browser replay and unit tests, before and after. Revert the commit |
| R2, BUG-22 | Fixed | A held heartbeat response brought a cleared alert back: 1 → 0 → 1 → 0 | 1 → 0 → 0 → 0; a session that leaves may still lower the merged sequence | [#291](https://github.com/KbWen/agent-virtual-office/pull/291) `late-response-order` 1c4fe26 | Browser replay; 9 of 51 tests fail on main. Revert the commit |
| R3 | Fixed, reading of a frozen spec to confirm | A helper of one worktree's QA was drawn at, and counted on, the idle QA (`src/server/scanSessions.mjs:414`) | Helper follows its own session's character, or is not drawn | [#308](https://github.com/KbWen/agent-virtual-office/pull/308) `helper-worktree` 901ef3b | Browser before and after with two sessions; 10 new cases fail on main. Revert the commit |
| R4, AVO-255 | Fixed | Full edit paths and internal hook fields reached every reader of `/api/status` and the stream, on both servers | One allowlist for both servers; same file still pairs, same name in two folders does not | [#294](https://github.com/KbWen/agent-virtual-office/pull/294) `public-status-schema` 1f4953b | 16 transport cases on both servers fail on main; path forms found in review added. Revert the commit |
| R5, AVO-256, AVO-257, AVO-258 | Needs Decision (look); draft PR | At 360×600 the first-run text is 3.6 to 4.3 px high. Of two waiting agents, the bar shows 90 of 140 px of the first row and nothing of the second | First action readable outside the scaled scene; every waiting agent has a readable row or name | [#318](https://github.com/KbWen/agent-virtual-office/pull/318) `waiting-first-run` a0d61d7 | Decision 3 below. Before and after pictures in the draft |
| R6 | Fixed | `src/i18n.js:46` caught only rejected requests; 401, 403, 429 and 500 were silent | Local choice kept, one localized line, last switch wins | [#304](https://github.com/KbWen/agent-virtual-office/pull/304) `language-save` 5efcf70 | 17 cases fail on main; Chromium with a 401. Revert the commit |
| R7, AVO-211 | Fixed in part, cause of the Windows run unproven | 0 of 450 loaded runs failed on Linux. Two real loss paths shown by fault injection: lock held over 180 ms, and `EPERM` from a file being deleted | Final event is idle under both faults, within the same 1 s limit | [#303](https://github.com/KbWen/agent-virtual-office/pull/303) `gemini-writer-locks` 27ada79 | 0 of 300 failures after the change. Needs repeated runs on Windows. Revert the commit |
| BUG-0, AVO-250, AVO-231 | Fixed for the replayed fallback; original incident still open | With an approval at 0 s and a watched edit at 20 s the office showed "working" from 300 s | No working status from an older fallback; other projects unaffected | [#293](https://github.com/KbWen/agent-virtual-office/pull/293) `stale-fallback` 67fbc93 | Mock-clock replay at 299, 301, 310 and 321 s. AVO-222 measurement stays a prerequisite for longer waits. Revert the commit |
| BUG-1 | Needs Decision | `src/inference/desktopNotifier.js` starts its 30 s timer only for `blocked`; an existing test requires silence for a direct approval | Owner chooses the notification scope | none | Decision 4 below |
| AVO-170 (part of BUG-1) | Fixed | One blocked episode raised two desktop notices | One notice per episode, whichever comes first | [#302](https://github.com/KbWen/agent-virtual-office/pull/302) `profiles-notify` faec8bd | Both orders fail on main. Revert the commit |
| BUG-2, AVO-181, AVO-249 | Fixed (count); most of the claimed event loss is a False Positive | The Claude hook counted working and blocked only. One narrow late-callback case was real | File count equals the client's count through stop, prompt, permission and planning | [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` b20e07e | Counts 1 against 2 on main. Revert the commit and run `setup` again |
| BUG-3 | Fixed | Every status change spoke (rate 1.0); idle characters claimed work | 20% as AC-S1b says; idle never claims work | [#305](https://github.com/KbWen/agent-virtual-office/pull/305) `dialogue-honesty` a999329 | 10,000 seeded draws: 1.000 → 0.200. Revert the commit |
| BUG-4, AVO-252 | Fixed | A killed writer's lock silenced its session for good; `setup` refused its own older Gemini hook | Orphan recovered, live owner never robbed at any age | [#303](https://github.com/KbWen/agent-virtual-office/pull/303) `gemini-writer-locks` 27ada79 | Real `SIGKILL` test. Revert the commit |
| BUG-5 | Fixed | `server.mjs` compared a resolved file with an unresolved folder: every page answered 403 when `dist/` was a link | 200 through a link, 403 for a link that leaves the folder | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 869e990 | Test failed first. Windows drive letter case not tested. Revert the commit |
| BUG-6 | Fixed | An error event from the status folder watcher ended the server with code 1 | One warning, up to 5 restarts, polling continues, a deleted and recreated folder is watched again, clean stop in under 1 s with a browser open | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 869e990 | Test failed first. Revert the commit |
| BUG-8 | Fixed | In the container the project was always `/app`, so every host status file was skipped; the packaged hook file was missing | Project identity and packaged hook check work in the container; other projects stay hidden | [#297](https://github.com/KbWen/agent-virtual-office/pull/297) `deployment` 6cbfcc5 | Compose run locally and in CI. Revert the commit |
| BUG-9 | Fixed | `generic-llm-bridge.js` sent no token, went quiet for any project's Claude session, let a late "done" replace a new edit, and read old diffs as activity | A late clear never removes a newer edit; configured token is sent | [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` da337db | New cases fail on main. Revert the commit |
| BUG-10 | Already Resolved (server), documented (hooks) | Both servers and the Claude hook use the home folder for the language whatever `OFFICE_STATUS_DIR` says | Behaviour covered by tests and written in `docs/INTEGRATIONS.md` | [#304](https://github.com/KbWen/agent-virtual-office/pull/304) `language-save` 5efcf70, [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` b20e07e, [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` da337db | New tests pass on unchanged servers |
| BUG-11 | False Positive as written, sample hardened | The unchanged sample proxy kept a stream open for 40 s; heartbeats arrive every 15 s | A stream stays open through the sample proxy | [#297](https://github.com/KbWen/agent-virtual-office/pull/297) `deployment` 6cbfcc5 | 40 s idle stream through `nginx:alpine`. Revert the commit |
| BUG-12 | False Positive | Equal priority never keeps a permission wait: a same-millisecond tool event clears it | Test for same-time events | [#303](https://github.com/KbWen/agent-virtual-office/pull/303) `gemini-writer-locks` 27ada79 | Test only |
| BUG-13 | Fixed | One failed rename or lock write in the Codex hook dropped the event and could leave files behind | A rename failure on Windows loses nothing | [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` da337db | Contention simulated. Needs a Windows run. Revert the commit |
| BUG-14 | Fixed (read cost); refusal of foreign paths kept | Above 32 conversations the watcher read 8 MB every 10 s | Unchanged files are read once | [#303](https://github.com/KbWen/agent-virtual-office/pull/303) `gemini-writer-locks` 27ada79 | 156 reads → 0 after the first pass. Revert the commit |
| BUG-15, BUG-19 | Fixed | `send()` did nothing after `stop()`; free text became an invalid status; docs promised embedding that production forbids | Bridge can stop and start again; panel examples match the frame rules | [#295](https://github.com/KbWen/agent-virtual-office/pull/295) `browser-bridge` ba367de | New cases fail on main. Revert the commit |
| BUG-16 | Fixed (route, heartbeat, health error); HEAD body and `setTimeout(0)` False Positive | The dev server answered `/api/health/foo`, sent a heartbeat every 30 s, and a failed health read ended the server | Same routes, 15 s heartbeat and a 500 on both servers | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 869e990 | Revert the commit |
| BUG-17, AVO-221 | Fixed; AVO-259 stays in the backlog | Setup failed without hard links; a server that ignored Ctrl+C kept running; a truncated or outdated launch record hid a session for up to 30 days | Setup, stop and uninstall cases in both test files | [#307](https://github.com/KbWen/agent-virtual-office/pull/307) `cli-robustness` e2fb5b5, [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` b20e07e | Hard-link failure simulated. Revert the commits |
| BUG-18 | Fixed; removal is a decision | Two runs of the shell hook at once shared one temporary file and failed | Concurrent shell runs publish complete files | [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` da337db | Revert the commit |
| BUG-20 | Fixed (profiles); feed row Needs Decision | A `null` profile entry stopped the app from loading; the URL name was lost when the config set a colour | URL name wins, bad entries ignored, 40 characters | [#302](https://github.com/KbWen/agent-virtual-office/pull/302) `profiles-notify` faec8bd | 6 of 11 cases fail on main. Revert the commit |
| BUG-21 | Fixed; instant release of a spot and abort during a walk are False Positives | Queued walks did not publish their destination; new worktree agents ignored claims; a delayed cleanup removed a newer bubble | One agent per spot; ADR-010 queue rules unchanged | [#319](https://github.com/KbWen/agent-virtual-office/pull/319) `movement-slots` d1e2505 | Door check passes at all 4 doors. Owner's visual check at the doors (AC 13) is open. Revert the commit |
| BUG-23 | Fixed; id reuse False Positive | A `;` in a task text hid a task change, so a busy agent could look idle | Status and task compared per agent | [#314](https://github.com/KbWen/agent-virtual-office/pull/314) `idle-gap-cost` 859e7a1 | 2 cases fail on main. Revert the commit |
| BUG-24 | Fixed | One early click could spend the only chance to start sound; a 500 ms timer ran for ever at zero activity | Sound starts on a later press; no timer at zero | [#298](https://github.com/KbWen/agent-virtual-office/pull/298) `ambient-sound` 691269e | 9 cases fail on main; Chromium. Revert the commit |
| BUG-25 | Fixed | Two tabs overwrote each other's daily counts | Shared events count once, separate events are kept, also after a reload or a closed tab | [#319](https://github.com/KbWen/agent-virtual-office/pull/319) `movement-slots` d1e2505 | 19 cases on two tabs; 8 of the first 12 fail on main; two real pages. Two tabs that each saw a different event of one agent within 45 s still count one. Revert the commit |
| HON-1 | Fixed; AVO-264 Needs Decision | Handing over a document overwrote real poses and bubbles | Real status owns pose and bubble | [#305](https://github.com/KbWen/agent-virtual-office/pull/305) `dialogue-honesty` a999329 | Revert the commit |
| HON-2 | Fixed | The pet celebrated expiry, eviction and disconnection | Only confirmed progress celebrates | [#305](https://github.com/KbWen/agent-virtual-office/pull/305) `dialogue-honesty` a999329 | Revert the commit |
| HON-3 | Already Resolved with the scene on; off is Needs Decision | `tests/offHoursScene.test.jsx` proves fresh work is needed | Default unchanged | none | Decision 6 below |
| SEC-1 | Fixed | A home folder containing `$`, a backtick, a quote or a backslash broke the registered command. No sign that another party controls that path | Command runs through a real shell for each path; old entry upgraded, foreign entries kept | [#292](https://github.com/KbWen/agent-virtual-office/pull/292) `setup-path-quoting` bd54312 | 15 of 40 cases fail on main. Needs a Windows run. Revert the commit |
| SEC-2 | Fixed (fields and labels); bind and read access Needs Decision | Labels carried search patterns, queries and paths; the status carried internal fields | No path, query or internal field in any response | [#294](https://github.com/KbWen/agent-virtual-office/pull/294) `public-status-schema` 1f4953b, [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` b20e07e | Decision 1 below. Revert the commits |
| SEC-3 | Fixed | A named pipe in the status folder froze the server; file size had no limit | Regular files up to 1 MiB only, checked on the opened handle | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 869e990 | Test failed first. Revert the commit |
| SEC-4 | Fixed (stream limit); missing timeouts False Positive | The dev server had no stream limit. Node's 60 s header and 300 s request limits apply to both servers | 503 over `OFFICE_MAX_SSE_CLIENTS` on both servers | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 869e990 | Revert the commit |
| SEC-5 | Fixed | A page on another site could change what the office shows through a framed bridge link. No write to the server was possible | Sending needs a press; a browser message cannot claim a hook's name | [#295](https://github.com/KbWen/agent-virtual-office/pull/295) `browser-bridge` ba367de | Cross-origin check in Chromium. Revert the commit |
| SEC-6 | Fixed | No input limit; capture log and records readable by other users | 8 MiB bounded input, owner-only private files | [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` b20e07e, [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` da337db | Revert the commits |
| SEC-7 | Fixed | After a 413 both servers kept receiving the body without end | Connection closed 2 s after the answer; a normal client still reads the 413 | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 869e990 | Endless upload test. Revert the commit |
| SEC-8 | Fixed | A transcript path to a pipe hung the hook; network paths were opened | Only a local regular file is read, on the opened handle | [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` b20e07e, [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` da337db | Revert the commits |
| SEC-9 | Fixed (`npm ci`); image digest Needs Decision | A clone installed with `npm install` despite its lockfile | A lockfile means `npm ci` | [#307](https://github.com/KbWen/agent-virtual-office/pull/307) `cli-robustness` e2fb5b5 | Decision 2 below. Revert the commit |
| SEC-10 | Fixed (browser); Already Resolved (server) | The bridge accepted settings outside its documented set. Accepting any IP address in `Host` is documented | Only documented bridge messages act | [#295](https://github.com/KbWen/agent-virtual-office/pull/295) `browser-bridge` ba367de, [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 869e990 | Revert the commits |
| PERF-1 | Fixed; "60 writes per second" False Positive | The bar redrew on each agent movement: 52 redraws in 30 s with 8 agents, 95 with 32. Store writes are 3 to 5 per second | 16 and 24 redraws | [#314](https://github.com/KbWen/agent-virtual-office/pull/314) `idle-gap-cost` 859e7a1 | Table below. CPU time unchanged. Revert the commit |
| PERF-2 | Fixed (empty helper updates); the rest measured and left | With 32 agents 11 to 12 needless wake-ups in 30 s | 0 | [#314](https://github.com/KbWen/agent-virtual-office/pull/314) `idle-gap-cost` 859e7a1 | Tab title and calm check cost under 0.1 ms per 30 s. Revert the commit |
| PERF-3 | Fixed (docs) | `docs/ARCHITECTURE.md` promised a single file that opens with a double click; it opens blank | Text says what the command makes | [#311](https://github.com/KbWen/agent-virtual-office/pull/311) `static-serving` eee0f4a | A real single file is proposal 3 below |
| PERF-4 | Fixed (cache headers, hook); no file cache needed | 39 of 56 images with fixed names were kept for a year; a page load costs 13 to 31 ms | Only hashed files are kept; image addresses carry their hash | [#311](https://github.com/KbWen/agent-virtual-office/pull/311) `static-serving` eee0f4a, [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` b20e07e | `/api/status` with 200 files takes 2 to 4 ms. Revert the commits |
| VIS-1 | Fixed | The eureka drawing was fixed at y=282, above the board at y=300 | Drawing follows the board's numbers; board not moved | [#312](https://github.com/KbWen/agent-virtual-office/pull/312) `scene-motion` 80e7954 | Pictures below. Revert the commit |
| VIS-2 | Fixed | With reduced motion 8 to 45 elements still moved | 0 moving decorations, day and night, in 3 office states | [#312](https://github.com/KbWen/agent-virtual-office/pull/312) `scene-motion` 80e7954 | Two paused pictures 1.5 s apart are identical. Agents still walk (decision 10). Revert the commit |
| VIS-3 | Fixed | The inspector line crossed its own card | Line starts at the nearest edge, none when the card covers the agent | [#313](https://github.com/KbWen/agent-virtual-office/pull/313) `labels-connectors` 1660602 | Chromium, 3 sizes, 2 languages. Revert the commit |
| VIS-4, AVO-261 | Fixed in the office; hook half open | Two branches with the same start looked the same | Ends stay visible in scene, list and bar | [#313](https://github.com/KbWen/agent-virtual-office/pull/313) `labels-connectors` 1660602 | The hook still cuts very long names first (backlog). Revert the commit |
| AVO-225 (with VIS-4) | Fixed | A Chinese name ran 32 units over, a branch badge 44 px, an inspector line 140 px | Text measured and cut, full text in a tooltip | [#313](https://github.com/KbWen/agent-virtual-office/pull/313) `labels-connectors` 1660602 | 26 new tests fail on main. Revert the commit |
| VIS-5 | Fixed | Mood word 1.53:1 on storm, 2.87:1 on rain; small text 3.70:1; the blocker line crossed the footer rule | 4.5:1 small, 3:1 large, no overlap in 7 moods and 2 languages | [#301](https://github.com/KbWen/agent-virtual-office/pull/301) `daily-card` bb3203d | 11 cases fail on main; exported cards compared. Revert the commit |
| VIS-6 | Fixed | The list shows output, Help shows context; both said "tokens" only | Each number names what it counts | [#313](https://github.com/KbWen/agent-virtual-office/pull/313) `labels-connectors` 1660602 | Both numbers are correct and stay. Revert the commit |
| VIS-7 | Needs Decision (look); draft PR | Desk labels are low in contrast against the floor; the event banner covers the first-run hint | Measured contrast, one message area without overlap | [#318](https://github.com/KbWen/agent-virtual-office/pull/318) `waiting-first-run` a0d61d7 | Decision 3 below |
| VIS-8 | Fixed; new poses for the owner to look at | The vacuum's light left its body; rabbit, bird and hamster had one pose | Light stays on the body; alert and celebration poses, still under reduced motion | [#312](https://github.com/KbWen/agent-virtual-office/pull/312) `scene-motion` 80e7954 | Decision 3 below. Revert the commit |
| A11Y-1 | Fixed | Coffee machine, whiteboard and deploy button had no keyboard access | Named buttons, one action per Enter or Space, no pause | [#317](https://github.com/KbWen/agent-virtual-office/pull/317) `scene-keyboard` 5236432 | 7 tests fail on main; Chromium. Revert the commit |
| A11Y-2 | Fixed | Space paused the office and L changed the language from inside an open dialog | Shortcuts act only while the office has focus | [#300](https://github.com/KbWen/agent-virtual-office/pull/300) `shortcut-scope` 68f8294 | 14 cases fail on main; Chromium. Revert the commit |
| A11Y-3 | False Positive | `src/main.jsx:8` sets the language before the first key press | Test added | [#300](https://github.com/KbWen/agent-virtual-office/pull/300) `shortcut-scope` 68f8294 | Test only |
| A11Y-4 | False Positive in normal and reduced motion; Fixed in forced colors | A pixel comparison at every Tab stop showed no focus change for list cards, health dot and postcard buttons in forced colors | Visible outline everywhere | [#310](https://github.com/KbWen/agent-virtual-office/pull/310) `panel-a11y` 2652758 | Real Windows high contrast not tested. Revert the commit |
| A11Y-5 | Fixed; small targets in part | Settings was a menu, the feed had no state or dismissal, dots had no names, light list times were 2.4:1 | Roles, names, Escape, 24 px targets, 4.5:1, Reload on the error screen | [#310](https://github.com/KbWen/agent-virtual-office/pull/310) `panel-a11y` 2652758 | Review tray is 18 px at 360×600. Real screen readers not tested. Revert the commit |
| ARCH-1 | Deferred, measured order proposed | `server.mjs` and `vite.config.mjs` still hold two copies of the API; `store.js` and `PixelOffice.jsx` are large | Contract tests on both servers before each extraction | [#294](https://github.com/KbWen/agent-virtual-office/pull/294) `public-status-schema` 1f4953b (first shared part) | Order in "Architecture" below |
| ARCH-2 | Fixed | Logic files imported component files; an error in one overlay blanked the office | Overlay errors stay in the overlay; a test guards the layers | [#309](https://github.com/KbWen/agent-virtual-office/pull/309) `layer-imports` 96e349c | Forced errors in 4 overlays in Chromium. Revert the commit |
| ARCH-3, AVO-181 | Fixed (role list); file routing Needs Decision | The role list existed in seven places; the same file lights up different roles in different paths | One shared list, parity test for the standalone copies | [#309](https://github.com/KbWen/agent-virtual-office/pull/309) `layer-imports` 96e349c | Decision 8 below. Revert the commit |
| ARCH-4, AVO-222 | Deferred | Reading session logs is a separate design; its first step is a measurement with real sessions | Evaluation, then spec and ADR | none | Needs real provider sessions, which this work may not use. Decision 11 below |
| CI-1, AVO-260, AVO-236 | Fixed | Smoke, soak, capture and test runs read or wrote the developer's real home; nested checkouts were collected | No access to the real home; no short time limits in hook tests | [#315](https://github.com/KbWen/agent-virtual-office/pull/315) `ci-hermetic` 2447990 | A marker in the home file was served on main, not after. Revert the commit |
| CI-2, AVO-211 | Fixed; Windows job is informational | Package smoke skipped Gemini and uninstall; no Windows run; workflows had broad rights | All setups and uninstalls, read-only rights, weekly scan, Windows job | [#315](https://github.com/KbWen/agent-virtual-office/pull/315) `ci-hermetic` 2447990 | Make the Windows job blocking after repeated passes on main. Revert the commit |
| HYG-1, HYG-3 | Fixed in part; deletions Needs Decision | `scripts/deploy_brain.*` point to a missing path; the Chinese README lacked the host-name entry | Only unreferenced, broken files removed | [#306](https://github.com/KbWen/agent-virtual-office/pull/306) `repo-hygiene` d2804a9, [#297](https://github.com/KbWen/agent-virtual-office/pull/297) `deployment` 6cbfcc5 | Decision 12 below. Revert the commit |
| HYG-2 | Confirmed, no change needed | The hook files (188 KB) and one Markdown file are served publicly. They hold no secrets | — | none | Smaller install is proposal 4 below |

## Checks

Machine: Linux container with 4 CPUs, Node 22.24, Chromium from Playwright 1.62.1. Every run used a throwaway home folder and made-up status data.

| | Main at `9d37a1b` | All fixes merged locally, without the draft |
|---|---|---|
| Tests | 207 files, 3437 passed | 239 test files, 4113 tests passed |
| Build, bundle budget | pass, 566,237 bytes | pass, 590,646 bytes |
| Render smoke, 4 window sizes | pass | pass |
| Panel smoke | pass | pass |
| Walking and scheduling, 6 minutes | not run | pass, 1435 samples, 0 violations |

Every branch also passed all of these on its own before its pull request was opened. The numbers are in each pull request.

**CI.** All jobs pass on every pull request, on 2026-12-23. The new Windows job passes too: 21 files, 653 tests passed, 1 skipped.

**Review by fresh eyes.** Three reviewers who had not written the code read the hooks, the servers and the client. No blocker. Gaps they found in the fixes, all closed with a test that failed first:

- Paths in Git Bash, WSL, `/var/home`, editor links and folder names with spaces still reached the browser in labels ([#294](https://github.com/KbWen/agent-virtual-office/pull/294)), and the user name still showed in `/api/health` in the same cases ([#297](https://github.com/KbWen/agent-virtual-office/pull/297)).
- The status folder watcher counted restarts for ever and did not notice a deleted and recreated folder ([#316](https://github.com/KbWen/agent-virtual-office/pull/316)).
- A record folder made by another user, for example under `sudo`, silenced the Claude hook ([#299](https://github.com/KbWen/agent-virtual-office/pull/299)).
- A finish after a page reload was not counted ([#319](https://github.com/KbWen/agent-virtual-office/pull/319)).

Merging everything also showed one wrong test fixture, corrected in [#294](https://github.com/KbWen/agent-virtual-office/pull/294), and stopping the server took 10 seconds when a browser held an unused connection, corrected in [#316](https://github.com/KbWen/agent-virtual-office/pull/316). The first run on Windows failed in one test because of how that test set `PATH`; corrected in [#315](https://github.com/KbWen/agent-virtual-office/pull/315).

Accepted as it is: two machines that share one status folder and have the same host name could take each other's Gemini lock.

**Security.** Each fix has a test that shows the problem on main: full paths in the public status, a status file that is a pipe, an endless upload, a stream limit, a home folder with `$` or quotes in the hook command, a message from a foreign page, a transcript path that is not a file. No real credentials or sessions were used.

**Performance.** 30 seconds of movement, 1280×800, production build, 3 runs each, main and merged tree in turn. Median, with the lowest and highest value in brackets.

| | 8 agents, main | 8 agents, merged | 32 agents, main | 32 agents, merged |
|---|---|---|---|---|
| Browser main thread busy, s | 8.81 (8.32 to 9.54) | 9.00 (8.97 to 9.25) | 17.89 (17.30 to 18.59) | 19.01 (16.78 to 19.31) |
| of that, scripts, s | 0.92 (0.87 to 1.05) | 0.95 (0.92 to 0.96) | 1.58 (1.57 to 1.75) | 1.72 (1.57 to 1.76) |
| of that, layout, s | 0.47 (0.44 to 0.52) | 0.53 (0.52 to 0.54) | 0.62 (0.59 to 0.67) | 0.67 (0.55 to 0.70) |
| React updates | 973 (971 to 997) | 1,019 (1,008 to 1,035) | 2,145 (1,915 to 2,332) | 2,216 (2,180 to 2,296) |
| Frames drawn | 1,800 (1,794 to 1,802) | 1,801 (1,797 to 1,802) | 1,792 (1,788 to 1,798) | 1,783 (1,766 to 1,801) |
| Tasks over 50 ms | 0 | 0 | 0 | 0 (0 to 1) |
| Memory at the end, MB | 5.5 | 5.6 | 8.3 (8.2 to 8.3) | 8.8 |
| Page elements | 2,295 | 2,295 | 7,289 (7,273 to 7,290) | 7,303 (7,297 to 7,303) |

The fixes do not make the office faster or slower to a degree this test can show: nearly all ranges overlap, and both trees draw 60 frames per second. Two values are slightly higher with everything merged: layout with 8 agents by 0.06 s in 30 s, and memory with 32 agents by 0.5 MB. What did get smaller is counted, not timed: the bottom bar redraws 16 times instead of 52 with 8 agents and 24 instead of 95 with 32, 11 to 12 needless wake-ups are gone, and the Antigravity watcher no longer reads unchanged files again.

## Pictures

Before is main, after is the pull request.

**Office details** ([#312](https://github.com/KbWen/agent-virtual-office/pull/312), [#313](https://github.com/KbWen/agent-virtual-office/pull/313)). The drawing sits on the board; long names and task texts stay inside their boxes.

![Office details before and after](2026-12-23-remediation/office-details.png)

**List and daily card** ([#313](https://github.com/KbWen/agent-virtual-office/pull/313), [#301](https://github.com/KbWen/agent-virtual-office/pull/301)). The branch keeps its ending; the card's text is readable in a storm and does not cross the line.

![List and daily card before and after](2026-12-23-remediation/list-and-card.png)

**Pets** ([#312](https://github.com/KbWen/agent-virtual-office/pull/312)). New "alert" and "celebrate" poses, two columns on the right.

![Pet poses before and after](2026-12-23-remediation/pets.png)

**Draft, for the owner to look at** ([#318](https://github.com/KbWen/agent-virtual-office/pull/318)).

![First run before and after](2026-12-23-remediation/first-run.png)

![Event banner and desk names before and after](2026-12-23-remediation/banner-and-desk-names.png)

![Two waiting agents before and after](2026-12-23-remediation/two-waiting.png)

## Not verified

- **Real sessions.** Claude Code, Codex, Gemini CLI and Antigravity were replayed with made-up events only.
- **Windows and macOS on a desk.** The Windows CI job passes for the hook and command line tests of [#315](https://github.com/KbWen/agent-virtual-office/pull/315); the hook changes of the other pull requests have not run on Windows yet, because that job is not in main. Drive letter case, file locks and a home folder on a network share were simulated.
- **R7.** The failure once seen on Windows did not happen in 450 loaded runs on Linux. Two real causes of the same symptom are fixed; whether one of them was the cause is unknown. Next step: repeated runs of the Windows job on main.
- **BUG-0.** The replayed case is fixed. The original sighting was never traced.
- **Screen readers, Windows high contrast, Firefox, Safari and real phones** were not used.

## Architecture

ARCH-1 is deferred on purpose: moving code before both servers have the same tests would hide differences. Suggested order, following the [extraction map](../architecture/monolith-extraction-map.md):

1. Run one set of API tests against `server.mjs` and the dev server. [#294](https://github.com/KbWen/agent-virtual-office/pull/294) and [#316](https://github.com/KbWen/agent-virtual-office/pull/316) already do this for status, stream and limits.
2. Move the building of the `/api/event` answer into `src/server/`, used by both.
3. Move the saving and loading helpers out of `store.js`.
4. Move the furniture that never changes out of `PixelOffice.jsx`.

`office-status-hook.js` stays one standalone file, because it is copied into the user's home folder.

## Optional proposals

Ranked by use to the owner. None was asked for by the review.

1. **Make the Windows job required** after five passes in a row on main. It is informational now.
2. **Let the Claude hook follow `OFFICE_STATUS_DIR`** for status files, as the Codex and Gemini hooks do. Helps Docker users.
3. **A real single-file build** that opens with a double click. The documentation promised one; it never worked.
4. **A smaller install.** `export-ignore` for reviews, tests and captures takes the GitHub download from 16.3 MB to about 4.3 MB.
5. **Codex events over 64 KB** are dropped whole, so a very long final message can leave a session shown as working. Read the first fields instead, as the Claude hook now does.
6. **Small flaws seen on the way:** confetti grows from the corner of the room; Help does not close on a click outside; hovering a bottom bar row shows an internal name; a stalled upload still delays stopping the server for 10 seconds.

Proposals 2, 5 and 6 are rows in the [backlog](../specs/_product-backlog.md).

## Changelog lines

For the next release. The hook lines need the note "run `setup` again".

- After a Gemini CLI or Antigravity session changed role, the old character no longer stays on screen as "waiting on you". ([#290](https://github.com/KbWen/agent-virtual-office/pull/290))
- A slow status answer can no longer bring back an alert that was already cleared, and quick finished or blocked updates count in today's numbers. ([#291](https://github.com/KbWen/agent-virtual-office/pull/291))
- `setup` works for home folders with `$`, backticks, quotes or backslashes, and upgrades the old hook entry. ([#292](https://github.com/KbWen/agent-virtual-office/pull/292))
- The office no longer shows an agent as working because a file was edited while an approval request was open. ([#293](https://github.com/KbWen/agent-virtual-office/pull/293))
- The status API no longer sends full file paths or internal fields to the browser or the network. The "same file" link still works. ([#294](https://github.com/KbWen/agent-virtual-office/pull/294))
- A `bridge.html?…` link only fills in the form; press Send to broadcast. A browser message can no longer pose as a tool's hook. ([#295](https://github.com/KbWen/agent-virtual-office/pull/295))
- Codex updates survive short Windows file locks. The generic bridge works with `OFFICE_API_TOKEN` and no longer goes quiet because of other projects. ([#296](https://github.com/KbWen/agent-virtual-office/pull/296))
- Docker: the container can show sessions of the host (set `OFFICE_PROJECT_ROOT`) and reports the packaged hook version. ([#297](https://github.com/KbWen/agent-virtual-office/pull/297))
- The background sound no longer stays off after an early click, and is fully silent when nobody works. ([#298](https://github.com/KbWen/agent-virtual-office/pull/298))
- Claude hook 1.3.0: bubbles no longer show search text, questions or paths; private files are readable by you only; very large events are handled; planning and approval waits count as active; a damaged session record no longer hides a session. ([#299](https://github.com/KbWen/agent-virtual-office/pull/299))
- Space and L no longer act while you use a dialog, a form or an input method. ([#300](https://github.com/KbWen/agent-virtual-office/pull/300))
- The daily card is readable on rain and storm, and long or Chinese text stays in place. ([#301](https://github.com/KbWen/agent-virtual-office/pull/301))
- The name in the web address wins over the config file, a wrong config no longer stops the page, and one block sends one notification. ([#302](https://github.com/KbWen/agent-virtual-office/pull/302))
- Gemini and Antigravity status no longer sticks after a stopped process, and `setup --platform gemini` updates an older hook that you did not edit. ([#303](https://github.com/KbWen/agent-virtual-office/pull/303))
- The office says so when a language change could not be saved for the hooks. ([#304](https://github.com/KbWen/agent-virtual-office/pull/304))
- Idle characters no longer say that they work, and the pet celebrates only problems that were really solved. ([#305](https://github.com/KbWen/agent-virtual-office/pull/305))
- Setup works on drives without hard links, stopping waits for the server to end, and a clone installs from its lockfile. ([#307](https://github.com/KbWen/agent-virtual-office/pull/307))
- With several sessions open, helpers stand with the character of their own session. ([#308](https://github.com/KbWen/agent-virtual-office/pull/308))
- A broken panel no longer blanks the whole office. ([#309](https://github.com/KbWen/agent-virtual-office/pull/309))
- Settings and the activity list work better with keyboard, screen reader and high contrast. The error screen has a Reload button. ([#310](https://github.com/KbWen/agent-virtual-office/pull/310))
- New character pictures reach the browser after an upgrade. ([#311](https://github.com/KbWen/agent-virtual-office/pull/311))
- With reduced motion, decorations stand still. Rabbit, bird and hamster react to alerts and celebrations. ([#312](https://github.com/KbWen/agent-virtual-office/pull/312))
- Long branch names keep their ending, long labels stay in their boxes, and the token numbers say what they count. ([#313](https://github.com/KbWen/agent-virtual-office/pull/313))
- A `;` in a task no longer makes a busy agent look idle, and the bottom bar redraws less. ([#314](https://github.com/KbWen/agent-virtual-office/pull/314))
- A linked `dist/` folder works again, a folder watcher error no longer stops the server, odd or very large status files are skipped, and stopping no longer takes 10 seconds with a browser open. ([#316](https://github.com/KbWen/agent-virtual-office/pull/316))
- Coffee machine, whiteboard and deploy button work with the keyboard. ([#317](https://github.com/KbWen/agent-virtual-office/pull/317))
- Two agents no longer walk to the same spot, and two open tabs no longer overwrite each other's daily numbers. ([#319](https://github.com/KbWen/agent-virtual-office/pull/319))
- The first message is readable in a small window and has a Copy button, narrow windows show each waiting agent with its status, and desk names are darker. (Draft) ([#318](https://github.com/KbWen/agent-virtual-office/pull/318))

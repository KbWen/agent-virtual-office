---
status: living
title: Remediation tracker for the 2026-12-23 review
created: 2026-12-23
---

# Remediation tracker, 2026-12-23

This tracks the fixes for the consolidated [review](2026-12-23-audit.md) of [#289](https://github.com/KbWen/agent-virtual-office/pull/289), following its [handoff](2026-12-23-claude-cloud-handoff.md). All 72 review IDs have a row below. The fixes are in 34 pull requests. **All of them are merged and released in v2.0.0.** On 2026-12-23 the owner asked to finish everything in order with the recommended defaults and to publish a large release.

The rows describe each fix as it was tested on its own branch; "on main" there means main at `9d37a1b`, before the fixes.

1. [Result](#result)
2. [Decisions](#decisions)
3. [Pull requests](#pull-requests)
4. [How it was merged](#how-it-was-merged)
5. [Items](#items)
6. [Checks](#checks)
7. [Pictures](#pictures)
8. [Not verified](#not-verified)
9. [Architecture](#architecture)
10. [Optional proposals](#optional-proposals)

## Result

- The released tree passes the build, 245 test files, 4165 tests passed, the bundle budget and both browser smoke tests.
- The JavaScript bundle grew from 566,237 to 597,988 bytes, 9.3% above the recorded baseline. The limit is 10%, so about 4 KB is left for the next change.
- Two review items are deferred with the next step named: ARCH-1 (AVO-274) and ARCH-4 (AVO-222). Walking with reduced motion (VIS-2) is AVO-270.


## Decisions

On 2026-12-23 the owner accepted the recommended defaults. This is what they are and where they live.

| # | Question | Decision | Where |
|---|---|---|---|
| 1 | Who may reach the office over the network? (SEC-2) | This computer only. `--host` opens it to the network | [#323](https://github.com/KbWen/agent-virtual-office/pull/323) |
| 2 | Pin the Docker base image by digest? (SEC-9) | Yes, with Dependabot proposing updates weekly | [#321](https://github.com/KbWen/agent-virtual-office/pull/321) |
| 3 | Looks: first message, waiting row and desk names (R5, VIS-7), pet poses (VIS-8), door routes (BUG-21) | As built. A later wish to change a look is a new backlog row | [#318](https://github.com/KbWen/agent-virtual-office/pull/318), [#312](https://github.com/KbWen/agent-virtual-office/pull/312), [#319](https://github.com/KbWen/agent-virtual-office/pull/319) |
| 4 | Should an approval request send a desktop notice? (BUG-1) | No, until AVO-249 is measured. An approved long command still reads "waiting" today | Unchanged; AVO-249 |
| 5 | Should the activity list record approval requests? (BUG-20) | One row per direct request, never for a guessed one | [#324](https://github.com/KbWen/agent-virtual-office/pull/324) |
| 6 | OVERTIME chip with the off-hours scene switched off (HON-3) | Needs fresh work in both modes. Recorded as an amendment to the frozen spec AVO-201 | [#324](https://github.com/KbWen/agent-virtual-office/pull/324) |
| 7 | How a blocked agent behaves (HON-1, AVO-264) | Blocked poses only, no walks or chats. Status bubbles stay at 20% of changes | [#324](https://github.com/KbWen/agent-virtual-office/pull/324) |
| 8 | Which role does an edited file light up? (ARCH-3, AVO-269) | The hook's rule everywhere. `planning` counts as active | [#325](https://github.com/KbWen/agent-virtual-office/pull/325), [#299](https://github.com/KbWen/agent-virtual-office/pull/299) |
| 9 | Room fit (AVO-267) | The whole room stays visible; the rule in the project state is corrected | Release commit |
| 10 | Walking with reduced motion (VIS-2) | Agents should jump to their spot. Needs its own spec | Open: AVO-270 |
| 11 | Read the tools' own session logs (ARCH-4) | Measure first, with real sessions on the owner's machine | Open: AVO-222 |
| 12 | Files to delete (HYG-1, BUG-18) | Two unused pictures deleted, three moved to [reviews](2026-04-08-codex-routes/), the shell hook marked as deprecated | [#321](https://github.com/KbWen/agent-virtual-office/pull/321) |
| 13 | Two readings: a helper belongs to its own session's character; a broken decoration stays hidden until a reload | Both kept | [#308](https://github.com/KbWen/agent-virtual-office/pull/308), [#309](https://github.com/KbWen/agent-virtual-office/pull/309) |

## Pull requests

Commit, evidence and risk are in each pull request.

| Pull request | What | IDs | State |
|---|---|---|---|
| [#290](https://github.com/KbWen/agent-virtual-office/pull/290) | Retire the previous Gemini or Antigravity role when its session changes role | R1, BUG-7 | merged |
| [#291](https://github.com/KbWen/agent-virtual-office/pull/291) | Keep late HTTP responses from bringing back state that newer updates replaced | R2, BUG-22 | merged |
| [#292](https://github.com/KbWen/agent-virtual-office/pull/292) | Register the Claude hook correctly when the home folder has special characters | SEC-1 | merged |
| [#293](https://github.com/KbWen/agent-virtual-office/pull/293) | Do not show old file edits as new work after an approval wait expires | BUG-0 | merged |
| [#294](https://github.com/KbWen/agent-virtual-office/pull/294) | Send only allowed status fields to the browser, without full file paths | R4, SEC-2, ARCH-1 | merged |
| [#295](https://github.com/KbWen/agent-virtual-office/pull/295) | Stop bridge links from sending on load and browser messages from posing as hooks | BUG-15, BUG-19, SEC-5, SEC-10 | merged |
| [#296](https://github.com/KbWen/agent-virtual-office/pull/296) | Make the Codex, generic and shell status writers safer under load | BUG-9, BUG-10, BUG-13, BUG-18, SEC-6, SEC-8 | merged |
| [#297](https://github.com/KbWen/agent-virtual-office/pull/297) | Let the Docker office show host sessions and give the status stream its own proxy rule | BUG-8, BUG-11, HYG-1, HYG-3 | merged |
| [#298](https://github.com/KbWen/agent-virtual-office/pull/298) | Keep ambient sound from getting stuck, and stop its timer when nobody works | BUG-24 | merged |
| [#299](https://github.com/KbWen/agent-virtual-office/pull/299) | Claude hook 1.3.0: private labels and files, input limits, matching counts | BUG-2, BUG-10, BUG-17, SEC-2, SEC-6, SEC-8, PERF-4 | merged |
| [#300](https://github.com/KbWen/agent-virtual-office/pull/300) | Keep Space and L from reaching the office while a dialog or control has focus | A11Y-2, A11Y-3 | merged |
| [#301](https://github.com/KbWen/agent-virtual-office/pull/301) | Make the daily postcard readable on rainy and stormy skies | VIS-5 | merged |
| [#302](https://github.com/KbWen/agent-virtual-office/pull/302) | Custom names that always load, and one desktop notice per blocked episode | BUG-1, BUG-20 | merged |
| [#303](https://github.com/KbWen/agent-virtual-office/pull/303) | Recover Gemini and Antigravity status after a writer is killed | R7, BUG-4, BUG-12, BUG-14 | merged |
| [#304](https://github.com/KbWen/agent-virtual-office/pull/304) | Say so when a language switch could not be saved for hooks | R6, BUG-10 | merged |
| [#305](https://github.com/KbWen/agent-virtual-office/pull/305) | Stop idle characters from claiming work, and protect real poses | BUG-3, HON-1, HON-2 | merged |
| [#306](https://github.com/KbWen/agent-virtual-office/pull/306) | Remove broken installer copies and complete the Chinese troubleshooting notes | HYG-1, HYG-3 | merged |
| [#307](https://github.com/KbWen/agent-virtual-office/pull/307) | Make setup work without hard links and stop the dev server cleanly | BUG-17, SEC-9 | merged |
| [#308](https://github.com/KbWen/agent-virtual-office/pull/308) | Show sub-agent helpers on their own session's character | R3 | merged |
| [#309](https://github.com/KbWen/agent-virtual-office/pull/309) | Contain broken overlays, keep logic layers free of components, one role list | ARCH-2, ARCH-3 | merged |
| [#310](https://github.com/KbWen/agent-virtual-office/pull/310) | Make focus, screen reader names, touch targets and list times easier to use | A11Y-4, A11Y-5 | merged |
| [#311](https://github.com/KbWen/agent-virtual-office/pull/311) | Do not let browsers keep unversioned images for a year; correct the single-file docs | PERF-3, PERF-4 | merged |
| [#312](https://github.com/KbWen/agent-virtual-office/pull/312) | Keep decoration still under reduced motion, and put the eureka drawing on the board | VIS-1, VIS-2, VIS-8 | merged |
| [#313](https://github.com/KbWen/agent-virtual-office/pull/313) | Fix the inspector line, clipped labels and unclear token numbers | VIS-3, VIS-4, VIS-6 | merged |
| [#314](https://github.com/KbWen/agent-virtual-office/pull/314) | Reset the thinking clock for every task text, and redraw the bottom bar less | BUG-23, PERF-1, PERF-2 | merged |
| [#315](https://github.com/KbWen/agent-virtual-office/pull/315) | Keep test and smoke runs away from the operator's own office, and add a Windows job | CI-1, CI-2 | merged |
| [#316](https://github.com/KbWen/agent-virtual-office/pull/316) | Harden the local servers: linked builds, watcher errors, odd files, stream limits | BUG-5, BUG-6, BUG-16, SEC-3, SEC-4, SEC-7, SEC-10 | merged |
| [#317](https://github.com/KbWen/agent-virtual-office/pull/317) | Make the coffee machine, whiteboard and deploy button usable with the keyboard | A11Y-1 | merged |
| [#318](https://github.com/KbWen/agent-virtual-office/pull/318) | Make the first message and the waiting agents readable in a small window | R5, VIS-7 | merged |
| [#319](https://github.com/KbWen/agent-virtual-office/pull/319) | Stop two agents from heading to one spot, and merge daily counts across tabs | BUG-21, BUG-25 | merged |
| [#321](https://github.com/KbWen/agent-virtual-office/pull/321) | Pin the Docker base image, remove unused pictures and deprecate the old shell hook | SEC-9, HYG-1, HYG-3 | merged |
| [#323](https://github.com/KbWen/agent-virtual-office/pull/323) | Listen on this computer only by default; --host opens the office to the network | SEC-2 | merged |
| [#324](https://github.com/KbWen/agent-virtual-office/pull/324) | Keep blocked agents in place, list approval requests, and tie OVERTIME to fresh work | BUG-20, HON-1, HON-3 | merged |
| [#325](https://github.com/KbWen/agent-virtual-office/pull/325) | Use the Claude hook's file rules everywhere a file decides the character | ARCH-3 | merged |

## How it was merged

One at a time, each brought up to date with main first and merged only after every CI job had passed on that exact commit. Where two pull requests touched the same lines, the result is the one that had been tested before in a local tree with all fixes merged; the content of main was compared with that tree at the end.

After an update users run `setup` once more, because the Claude, Codex and Gemini hooks changed.

## Items

Branch names start with `claude/289-`. "Revert" means reverting that pull request. References to decisions and proposals point to the lists on this page.

| IDs and AVO links | Disposition | Evidence on main before the fix | Acceptance check | Pull request, branch, commit on main | Verification, rollback or blocker |
|---|---|---|---|---|---|
| R1, BUG-7 | Fixed | A Gemini role change left the old character waiting: server 0, tab and strip 1; 2 and 4 with a second session. `src/inference/inferStatus.js:838` knew three source names only | Waiting counts 1 → 0 → 0 → 1 → 2 in API, title and strip; manual updates survive | [#290](https://github.com/KbWen/agent-virtual-office/pull/290) `gemini-role-retirement` 675e810 | Browser replay and unit tests, before and after. Revert the commit |
| R2, BUG-22 | Fixed | A held heartbeat response brought a cleared alert back: 1 → 0 → 1 → 0 | 1 → 0 → 0 → 0; a session that leaves may still lower the merged sequence | [#291](https://github.com/KbWen/agent-virtual-office/pull/291) `late-response-order` e2f8585 | Browser replay; 9 of 51 tests fail on main. Revert the commit |
| R3 | Fixed, reading of a frozen spec to confirm | A helper of one worktree's QA was drawn at, and counted on, the idle QA (`src/server/scanSessions.mjs:414`) | Helper follows its own session's character, or is not drawn | [#308](https://github.com/KbWen/agent-virtual-office/pull/308) `helper-worktree` d9179f4 | Browser before and after with two sessions; 10 new cases fail on main. Revert the commit |
| R4, AVO-255 | Fixed | Full edit paths and internal hook fields reached every reader of `/api/status` and the stream, on both servers | One allowlist for both servers; same file still pairs, same name in two folders does not | [#294](https://github.com/KbWen/agent-virtual-office/pull/294) `public-status-schema` cad15ba | 16 transport cases on both servers fail on main; path forms found in review added. Revert the commit |
| R5, AVO-256, AVO-257, AVO-258 | Fixed | At 360×600 the first-run text is 3.6 to 4.3 px high. Of two waiting agents, the bar shows 90 of 140 px of the first row and nothing of the second | First action readable outside the scaled scene; every waiting agent has a readable row or name | [#318](https://github.com/KbWen/agent-virtual-office/pull/318) `waiting-first-run` 90f5f77 | Decision 3 above. Before and after pictures below |
| R6 | Fixed | `src/i18n.js:46` caught only rejected requests; 401, 403, 429 and 500 were silent | Local choice kept, one localized line, last switch wins | [#304](https://github.com/KbWen/agent-virtual-office/pull/304) `language-save` c292b1d | 17 cases fail on main; Chromium with a 401. Revert the commit |
| R7, AVO-211 | Fixed in part, cause of the Windows run unproven | 0 of 450 loaded runs failed on Linux. Two real loss paths shown by fault injection: lock held over 180 ms, and `EPERM` from a file being deleted | Final event is idle under both faults, within the same 1 s limit | [#303](https://github.com/KbWen/agent-virtual-office/pull/303) `gemini-writer-locks` 71d6f6c | 0 of 300 failures after the change. Needs repeated runs on Windows. Revert the commit |
| BUG-0, AVO-250, AVO-231 | Fixed for the replayed fallback; original incident still open | With an approval at 0 s and a watched edit at 20 s the office showed "working" from 300 s | No working status from an older fallback; other projects unaffected | [#293](https://github.com/KbWen/agent-virtual-office/pull/293) `stale-fallback` 49ce436 | Mock-clock replay at 299, 301, 310 and 321 s. AVO-222 measurement stays a prerequisite for longer waits. Revert the commit |
| BUG-1 | Decided: no change until AVO-249 is measured | `src/inference/desktopNotifier.js` starts its 30 s timer only for `blocked`; an existing test requires silence for a direct approval | A direct approval stays silent | none | Decision 4 above |
| AVO-170 (part of BUG-1) | Fixed | One blocked episode raised two desktop notices | One notice per episode, whichever comes first | [#302](https://github.com/KbWen/agent-virtual-office/pull/302) `profiles-notify` bd1f6c4 | Both orders fail on main. Revert the commit |
| BUG-2, AVO-181, AVO-249 | Fixed (count); most of the claimed event loss is a False Positive | The Claude hook counted working and blocked only. One narrow late-callback case was real | File count equals the client's count through stop, prompt, permission and planning | [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` e55c308 | Counts 1 against 2 on main. Revert the commit and run `setup` again |
| BUG-3 | Fixed | Every status change spoke (rate 1.0); idle characters claimed work | 20% as AC-S1b says; idle never claims work | [#305](https://github.com/KbWen/agent-virtual-office/pull/305) `dialogue-honesty` b23c7f9 | 10,000 seeded draws: 1.000 → 0.200. Revert the commit |
| BUG-4, AVO-252 | Fixed | A killed writer's lock silenced its session for good; `setup` refused its own older Gemini hook | Orphan recovered, live owner never robbed at any age | [#303](https://github.com/KbWen/agent-virtual-office/pull/303) `gemini-writer-locks` 71d6f6c | Real `SIGKILL` test. Revert the commit |
| BUG-5 | Fixed | `server.mjs` compared a resolved file with an unresolved folder: every page answered 403 when `dist/` was a link | 200 through a link, 403 for a link that leaves the folder | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 7555b6d | Test failed first. Windows drive letter case not tested. Revert the commit |
| BUG-6 | Fixed | An error event from the status folder watcher ended the server with code 1 | One warning, up to 5 restarts, polling continues, a deleted and recreated folder is watched again, clean stop in under 1 s with a browser open | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 7555b6d | Test failed first. Revert the commit |
| BUG-8 | Fixed | In the container the project was always `/app`, so every host status file was skipped; the packaged hook file was missing | Project identity and packaged hook check work in the container; other projects stay hidden | [#297](https://github.com/KbWen/agent-virtual-office/pull/297) `deployment` 05375a4 | Compose run locally and in CI. Revert the commit |
| BUG-9 | Fixed | `generic-llm-bridge.js` sent no token, went quiet for any project's Claude session, let a late "done" replace a new edit, and read old diffs as activity | A late clear never removes a newer edit; configured token is sent | [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` 871dbdb | New cases fail on main. Revert the commit |
| BUG-10 | Already Resolved (server), documented (hooks) | Both servers and the Claude hook use the home folder for the language whatever `OFFICE_STATUS_DIR` says | Behaviour covered by tests and written in `docs/INTEGRATIONS.md` | [#304](https://github.com/KbWen/agent-virtual-office/pull/304) `language-save` c292b1d, [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` e55c308, [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` 871dbdb | New tests pass on unchanged servers |
| BUG-11 | False Positive as written, sample hardened | The unchanged sample proxy kept a stream open for 40 s; heartbeats arrive every 15 s | A stream stays open through the sample proxy | [#297](https://github.com/KbWen/agent-virtual-office/pull/297) `deployment` 05375a4 | 40 s idle stream through `nginx:alpine`. Revert the commit |
| BUG-12 | False Positive | Equal priority never keeps a permission wait: a same-millisecond tool event clears it | Test for same-time events | [#303](https://github.com/KbWen/agent-virtual-office/pull/303) `gemini-writer-locks` 71d6f6c | Test only |
| BUG-13 | Fixed | One failed rename or lock write in the Codex hook dropped the event and could leave files behind | A rename failure on Windows loses nothing | [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` 871dbdb | Contention simulated. Needs a Windows run. Revert the commit |
| BUG-14 | Fixed (read cost); refusal of foreign paths kept | Above 32 conversations the watcher read 8 MB every 10 s | Unchanged files are read once | [#303](https://github.com/KbWen/agent-virtual-office/pull/303) `gemini-writer-locks` 71d6f6c | 156 reads → 0 after the first pass. Revert the commit |
| BUG-15, BUG-19 | Fixed | `send()` did nothing after `stop()`; free text became an invalid status; docs promised embedding that production forbids | Bridge can stop and start again; panel examples match the frame rules | [#295](https://github.com/KbWen/agent-virtual-office/pull/295) `browser-bridge` 504ac5a | New cases fail on main. Revert the commit |
| BUG-16 | Fixed (route, heartbeat, health error); HEAD body and `setTimeout(0)` False Positive | The dev server answered `/api/health/foo`, sent a heartbeat every 30 s, and a failed health read ended the server | Same routes, 15 s heartbeat and a 500 on both servers | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 7555b6d | Revert the commit |
| BUG-17, AVO-221 | Fixed; AVO-259 stays in the backlog | Setup failed without hard links; a server that ignored Ctrl+C kept running; a truncated or outdated launch record hid a session for up to 30 days | Setup, stop and uninstall cases in both test files | [#307](https://github.com/KbWen/agent-virtual-office/pull/307) `cli-robustness` df6d585, [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` e55c308 | Hard-link failure simulated. Revert the commits |
| BUG-18 | Fixed; removal is a decision | Two runs of the shell hook at once shared one temporary file and failed | Concurrent shell runs publish complete files | [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` 871dbdb | Revert the commit |
| BUG-20 | Fixed | A `null` profile entry stopped the app from loading; the URL name was lost when the config set a colour | URL name wins, bad entries ignored, 40 characters | [#302](https://github.com/KbWen/agent-virtual-office/pull/302) `profiles-notify` bd1f6c4, [#324](https://github.com/KbWen/agent-virtual-office/pull/324) `honest-behaviour` 77c3033 | 6 of 11 cases fail on main. Decision 5 above. Revert the commits |
| BUG-21 | Fixed; instant release of a spot and abort during a walk are False Positives | Queued walks did not publish their destination; new worktree agents ignored claims; a delayed cleanup removed a newer bubble | One agent per spot; ADR-010 queue rules unchanged | [#319](https://github.com/KbWen/agent-virtual-office/pull/319) `movement-slots` 5f0fe7f | Door check passes at all 4 doors. Owner's visual check at the doors (AC 13) is open. Revert the commit |
| BUG-23 | Fixed; id reuse False Positive | A `;` in a task text hid a task change, so a busy agent could look idle | Status and task compared per agent | [#314](https://github.com/KbWen/agent-virtual-office/pull/314) `idle-gap-cost` cef0de0 | 2 cases fail on main. Revert the commit |
| BUG-24 | Fixed | One early click could spend the only chance to start sound; a 500 ms timer ran for ever at zero activity | Sound starts on a later press; no timer at zero | [#298](https://github.com/KbWen/agent-virtual-office/pull/298) `ambient-sound` 6447e79 | 9 cases fail on main; Chromium. Revert the commit |
| BUG-25 | Fixed | Two tabs overwrote each other's daily counts | Shared events count once, separate events are kept, also after a reload or a closed tab | [#319](https://github.com/KbWen/agent-virtual-office/pull/319) `movement-slots` 5f0fe7f | 19 cases on two tabs; 8 of the first 12 fail on main; two real pages. Two tabs that each saw a different event of one agent within 45 s still count one. Revert the commit |
| HON-1 | Fixed | Handing over a document overwrote real poses and bubbles | Real status owns pose and bubble | [#305](https://github.com/KbWen/agent-virtual-office/pull/305) `dialogue-honesty` b23c7f9, [#324](https://github.com/KbWen/agent-virtual-office/pull/324) `honest-behaviour` 77c3033 | Decision 7 above. Revert the commits |
| HON-2 | Fixed | The pet celebrated expiry, eviction and disconnection | Only confirmed progress celebrates | [#305](https://github.com/KbWen/agent-virtual-office/pull/305) `dialogue-honesty` b23c7f9 | Revert the commit |
| HON-3 | Already Resolved with the scene on; fixed with it off | `tests/offHoursScene.test.jsx` proves fresh work is needed | Fresh work needed in both modes | [#324](https://github.com/KbWen/agent-virtual-office/pull/324) `honest-behaviour` 77c3033 | Decision 6 above. Revert the commit |
| SEC-1 | Fixed | A home folder containing `$`, a backtick, a quote or a backslash broke the registered command. No sign that another party controls that path | Command runs through a real shell for each path; old entry upgraded, foreign entries kept | [#292](https://github.com/KbWen/agent-virtual-office/pull/292) `setup-path-quoting` 577dc25 | 15 of 40 cases fail on main. Needs a Windows run. Revert the commit |
| SEC-2 | Fixed | Labels carried search patterns, queries and paths; the status carried internal fields | No path, query or internal field in any response; this computer only by default | [#294](https://github.com/KbWen/agent-virtual-office/pull/294) `public-status-schema` cad15ba, [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` e55c308, [#323](https://github.com/KbWen/agent-virtual-office/pull/323) `local-only-default` 0b8c62c | Decision 1 above. Revert the commits |
| SEC-3 | Fixed | A named pipe in the status folder froze the server; file size had no limit | Regular files up to 1 MiB only, checked on the opened handle | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 7555b6d | Test failed first. Revert the commit |
| SEC-4 | Fixed (stream limit); missing timeouts False Positive | The dev server had no stream limit. Node's 60 s header and 300 s request limits apply to both servers | 503 over `OFFICE_MAX_SSE_CLIENTS` on both servers | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 7555b6d | Revert the commit |
| SEC-5 | Fixed | A page on another site could change what the office shows through a framed bridge link. No write to the server was possible | Sending needs a press; a browser message cannot claim a hook's name | [#295](https://github.com/KbWen/agent-virtual-office/pull/295) `browser-bridge` 504ac5a | Cross-origin check in Chromium. Revert the commit |
| SEC-6 | Fixed | No input limit; capture log and records readable by other users | 8 MiB bounded input, owner-only private files | [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` e55c308, [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` 871dbdb | Revert the commits |
| SEC-7 | Fixed | After a 413 both servers kept receiving the body without end | Connection closed 2 s after the answer; a normal client still reads the 413 | [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 7555b6d | Endless upload test. Revert the commit |
| SEC-8 | Fixed | A transcript path to a pipe hung the hook; network paths were opened | Only a local regular file is read, on the opened handle | [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` e55c308, [#296](https://github.com/KbWen/agent-virtual-office/pull/296) `other-hooks` 871dbdb | Revert the commits |
| SEC-9 | Fixed | A clone installed with `npm install` despite its lockfile | A lockfile means `npm ci`; base image pinned by digest | [#307](https://github.com/KbWen/agent-virtual-office/pull/307) `cli-robustness` df6d585, [#321](https://github.com/KbWen/agent-virtual-office/pull/321) `tidy-and-pin` 3bfc973 | Decision 2 above. Revert the commits |
| SEC-10 | Fixed (browser); Already Resolved (server) | The bridge accepted settings outside its documented set. Accepting any IP address in `Host` is documented | Only documented bridge messages act | [#295](https://github.com/KbWen/agent-virtual-office/pull/295) `browser-bridge` 504ac5a, [#316](https://github.com/KbWen/agent-virtual-office/pull/316) `server-boundaries` 7555b6d | Revert the commits |
| PERF-1 | Fixed; "60 writes per second" False Positive | The bar redrew on each agent movement: 52 redraws in 30 s with 8 agents, 95 with 32. Store writes are 3 to 5 per second | 16 and 24 redraws | [#314](https://github.com/KbWen/agent-virtual-office/pull/314) `idle-gap-cost` cef0de0 | Table below. CPU time unchanged. Revert the commit |
| PERF-2 | Fixed (empty helper updates); the rest measured and left | With 32 agents 11 to 12 needless wake-ups in 30 s | 0 | [#314](https://github.com/KbWen/agent-virtual-office/pull/314) `idle-gap-cost` cef0de0 | Tab title and calm check cost under 0.1 ms per 30 s. Revert the commit |
| PERF-3 | Fixed (docs) | `docs/ARCHITECTURE.md` promised a single file that opens with a double click; it opens blank | Text says what the command makes | [#311](https://github.com/KbWen/agent-virtual-office/pull/311) `static-serving` 155bebc | A real single file is proposal 3 below |
| PERF-4 | Fixed (cache headers, hook); no file cache needed | 39 of 56 images with fixed names were kept for a year; a page load costs 13 to 31 ms | Only hashed files are kept; image addresses carry their hash | [#311](https://github.com/KbWen/agent-virtual-office/pull/311) `static-serving` 155bebc, [#299](https://github.com/KbWen/agent-virtual-office/pull/299) `claude-hook` e55c308 | `/api/status` with 200 files takes 2 to 4 ms. Revert the commits |
| VIS-1 | Fixed | The eureka drawing was fixed at y=282, above the board at y=300 | Drawing follows the board's numbers; board not moved | [#312](https://github.com/KbWen/agent-virtual-office/pull/312) `scene-motion` 011bc5f | Pictures below. Revert the commit |
| VIS-2 | Fixed | With reduced motion 8 to 45 elements still moved | 0 moving decorations, day and night, in 3 office states | [#312](https://github.com/KbWen/agent-virtual-office/pull/312) `scene-motion` 011bc5f | Two paused pictures 1.5 s apart are identical. Agents still walk (decision 10). Revert the commit |
| VIS-3 | Fixed | The inspector line crossed its own card | Line starts at the nearest edge, none when the card covers the agent | [#313](https://github.com/KbWen/agent-virtual-office/pull/313) `labels-connectors` f20b55d | Chromium, 3 sizes, 2 languages. Revert the commit |
| VIS-4, AVO-261 | Fixed in the office; hook half open | Two branches with the same start looked the same | Ends stay visible in scene, list and bar | [#313](https://github.com/KbWen/agent-virtual-office/pull/313) `labels-connectors` f20b55d | The hook still cuts very long names first (backlog). Revert the commit |
| AVO-225 (with VIS-4) | Fixed | A Chinese name ran 32 units over, a branch badge 44 px, an inspector line 140 px | Text measured and cut, full text in a tooltip | [#313](https://github.com/KbWen/agent-virtual-office/pull/313) `labels-connectors` f20b55d | 26 new tests fail on main. Revert the commit |
| VIS-5 | Fixed | Mood word 1.53:1 on storm, 2.87:1 on rain; small text 3.70:1; the blocker line crossed the footer rule | 4.5:1 small, 3:1 large, no overlap in 7 moods and 2 languages | [#301](https://github.com/KbWen/agent-virtual-office/pull/301) `daily-card` 95ac771 | 11 cases fail on main; exported cards compared. Revert the commit |
| VIS-6 | Fixed | The list shows output, Help shows context; both said "tokens" only | Each number names what it counts | [#313](https://github.com/KbWen/agent-virtual-office/pull/313) `labels-connectors` f20b55d | Both numbers are correct and stay. Revert the commit |
| VIS-7 | Fixed | Desk labels are low in contrast against the floor; the event banner covers the first-run hint | Measured contrast, one message area without overlap | [#318](https://github.com/KbWen/agent-virtual-office/pull/318) `waiting-first-run` 90f5f77 | Decision 3 above |
| VIS-8 | Fixed | The vacuum's light left its body; rabbit, bird and hamster had one pose | Light stays on the body; alert and celebration poses, still under reduced motion | [#312](https://github.com/KbWen/agent-virtual-office/pull/312) `scene-motion` 011bc5f | Decision 3 above. Revert the commit |
| A11Y-1 | Fixed | Coffee machine, whiteboard and deploy button had no keyboard access | Named buttons, one action per Enter or Space, no pause | [#317](https://github.com/KbWen/agent-virtual-office/pull/317) `scene-keyboard` 2413351 | 7 tests fail on main; Chromium. Revert the commit |
| A11Y-2 | Fixed | Space paused the office and L changed the language from inside an open dialog | Shortcuts act only while the office has focus | [#300](https://github.com/KbWen/agent-virtual-office/pull/300) `shortcut-scope` f84794f | 14 cases fail on main; Chromium. Revert the commit |
| A11Y-3 | False Positive | `src/main.jsx:8` sets the language before the first key press | Test added | [#300](https://github.com/KbWen/agent-virtual-office/pull/300) `shortcut-scope` f84794f | Test only |
| A11Y-4 | False Positive in normal and reduced motion; Fixed in forced colors | A pixel comparison at every Tab stop showed no focus change for list cards, health dot and postcard buttons in forced colors | Visible outline everywhere | [#310](https://github.com/KbWen/agent-virtual-office/pull/310) `panel-a11y` 2b37b82 | Real Windows high contrast not tested. Revert the commit |
| A11Y-5 | Fixed; small targets in part | Settings was a menu, the feed had no state or dismissal, dots had no names, light list times were 2.4:1 | Roles, names, Escape, 24 px targets, 4.5:1, Reload on the error screen | [#310](https://github.com/KbWen/agent-virtual-office/pull/310) `panel-a11y` 2b37b82 | Review tray is 18 px at 360×600. Real screen readers not tested. Revert the commit |
| ARCH-1 | Deferred, measured order proposed | `server.mjs` and `vite.config.mjs` still hold two copies of the API; `store.js` and `PixelOffice.jsx` are large | Contract tests on both servers before each extraction | [#294](https://github.com/KbWen/agent-virtual-office/pull/294) `public-status-schema` cad15ba (first shared part) | Order in "Architecture" below |
| ARCH-2 | Fixed | Logic files imported component files; an error in one overlay blanked the office | Overlay errors stay in the overlay; a test guards the layers | [#309](https://github.com/KbWen/agent-virtual-office/pull/309) `layer-imports` c8a339c | Forced errors in 4 overlays in Chromium. Revert the commit |
| ARCH-3, AVO-181 | Fixed | The role list existed in seven places; the same file lights up different roles in different paths | One shared list, parity test for the standalone copies | [#309](https://github.com/KbWen/agent-virtual-office/pull/309) `layer-imports` c8a339c, [#325](https://github.com/KbWen/agent-virtual-office/pull/325) `file-role-rule` 02d11f0 | Decision 8 above. Revert the commits |
| ARCH-4, AVO-222 | Deferred | Reading session logs is a separate design; its first step is a measurement with real sessions | Evaluation, then spec and ADR | none | Needs real provider sessions, which this work may not use. Decision 11 above |
| CI-1, AVO-260, AVO-236 | Fixed | Smoke, soak, capture and test runs read or wrote the developer's real home; nested checkouts were collected | No access to the real home; no short time limits in hook tests | [#315](https://github.com/KbWen/agent-virtual-office/pull/315) `ci-hermetic` 8207ab7 | A marker in the home file was served on main, not after. Revert the commit |
| CI-2, AVO-211 | Fixed; Windows job is informational | Package smoke skipped Gemini and uninstall; no Windows run; workflows had broad rights | All setups and uninstalls, read-only rights, weekly scan, Windows job | [#315](https://github.com/KbWen/agent-virtual-office/pull/315) `ci-hermetic` 8207ab7 | Make the Windows job blocking after repeated passes on main. Revert the commit |
| HYG-1, HYG-3 | Fixed | `scripts/deploy_brain.*` point to a missing path; the Chinese README lacked the host-name entry | Only unreferenced files removed | [#306](https://github.com/KbWen/agent-virtual-office/pull/306) `repo-hygiene` fa7efc9, [#297](https://github.com/KbWen/agent-virtual-office/pull/297) `deployment` 05375a4, [#321](https://github.com/KbWen/agent-virtual-office/pull/321) `tidy-and-pin` 3bfc973 | Decision 12 above. Revert the commits |
| HYG-2 | Confirmed, no change needed | The hook files (188 KB) and one Markdown file are served publicly. They hold no secrets | — | none | Smaller install is proposal 4 below |

## Checks

Machine: Linux container with 4 CPUs, Node 22.24, Chromium from Playwright 1.62.1. Every run used a throwaway home folder and made-up status data.

| | Main at `9d37a1b` | Everything merged, as released |
|---|---|---|
| Tests | 207 files, 3437 passed | 245 test files, 4165 tests passed |
| Build, bundle budget | pass, 566,237 bytes | pass, 597,988 bytes |
| Render smoke, 4 window sizes | pass | pass |
| Panel smoke | pass | pass |
| 220 screenshots: 4 window sizes, 2 languages, light and dark, normal and reduced motion, 5 states | no page errors; 8 to 12 decorations still move with reduced motion | no page errors; 0 still move |
| Walking and scheduling, 6 minutes | not run | pass, 1436 samples, 0 violations |

Every branch also passed the tests, build, bundle budget and smoke tests on its own before its pull request was opened. The numbers are in each pull request.

**CI.** Each pull request was merged only after all nine jobs had passed on its last commit, brought up to date with main. The new Windows job runs the hook and command line tests and has been part of that since [#315](https://github.com/KbWen/agent-virtual-office/pull/315), the second one merged.

**Review by fresh eyes, first round.** Three reviewers who had not written the code read the hooks, the servers and the client. No blocker. Gaps they found in the fixes, all closed with a test that failed first:

- Paths in Git Bash, WSL, `/var/home`, editor links and folder names with spaces still reached the browser in labels ([#294](https://github.com/KbWen/agent-virtual-office/pull/294)), and the user name still showed in `/api/health` in the same cases ([#297](https://github.com/KbWen/agent-virtual-office/pull/297)).
- The status folder watcher counted restarts for ever and did not notice a deleted and recreated folder ([#316](https://github.com/KbWen/agent-virtual-office/pull/316)).
- A record folder made by another user, for example under `sudo`, silenced the Claude hook ([#299](https://github.com/KbWen/agent-virtual-office/pull/299)).
- A finish after a page reload was not counted ([#319](https://github.com/KbWen/agent-virtual-office/pull/319)).

Merging everything also showed one wrong test fixture, corrected in [#294](https://github.com/KbWen/agent-virtual-office/pull/294), and stopping the server took 10 seconds when a browser held an unused connection, corrected in [#316](https://github.com/KbWen/agent-virtual-office/pull/316). The first runs on Windows failed in two tests because of how the tests set `PATH` and built a relative path; corrected in [#315](https://github.com/KbWen/agent-virtual-office/pull/315) and [#296](https://github.com/KbWen/agent-virtual-office/pull/296). During the merge, one test on Node 24 failed while it cleaned up a process that had just ended; corrected in [#308](https://github.com/KbWen/agent-virtual-office/pull/308).

**Second round, on the changes made for the owner's decisions.** One reviewer read those three changes with fresh eyes and found two defects, both reproduced, fixed and covered by tests that fail without the fix: with two sessions waiting in the same role, the activity list could repeat the first request and miss the second ([#324](https://github.com/KbWen/agent-virtual-office/pull/324)); and in the dev file watcher, a folder above the project decided the character ([#325](https://github.com/KbWen/agent-virtual-office/pull/325)). A six-minute soak of the merged tree had 0 violations in 1,436 samples.

Accepted as it is: two machines that share one status folder and have the same host name could take each other's Gemini lock.

**Security.** Each fix has a test that shows the problem on main: full paths in the public status, a status file that is a pipe, an endless upload, a stream limit, a home folder with `$` or quotes in the hook command, a message from a foreign page, a transcript path that is not a file. No real credentials or sessions were used.

**Performance.** 30 seconds of movement, 1280×800, production build, 3 runs each, main and a merged tree in turn. That tree had neither [#318](https://github.com/KbWen/agent-virtual-office/pull/318) nor the four pull requests for the owner's decisions. Median, with the lowest and highest value in brackets.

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

**First message, event banner, desk names and waiting row** ([#318](https://github.com/KbWen/agent-virtual-office/pull/318)).

![First run before and after](2026-12-23-remediation/first-run.png)

![Event banner and desk names before and after](2026-12-23-remediation/banner-and-desk-names.png)

![Two waiting agents before and after](2026-12-23-remediation/two-waiting.png)

## Not verified

- **Real sessions.** Claude Code, Codex, Gemini CLI and Antigravity were replayed with made-up events only.
- **Windows and macOS on a desk.** The Windows CI job runs the hook and command line tests of every merged change; no one has looked at the office itself there. Drive letter case, file locks and a home folder on a network share were simulated.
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

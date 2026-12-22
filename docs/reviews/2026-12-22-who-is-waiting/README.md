# Who is waiting wave: rendered UI review (independent reviewer)

Before: `e6b05b8` (v1.7.5). After: `e99a6f0` (archived snapshot, committed files only).
Headless Chromium, device scale 1, isolated status folder, file watcher off. File names are
`<before|after>-<scene>-<window>-<language>.png`. Verdict at capture time: NOT READY.

| Scene | Files | What it shows |
|---|---|---|
| Triage | `before-A-360x600-en`, `after-A-360x600-en`, `after-A-640x360-en`, `after-A-1280x800-zh-TW` | Two worktree developers in the strip and bar |
| Three waiting | `after-K3-360x600-en` | Blocked developer's name is cut off the strip (9 of 104 px) |
| Long branches | `after-Klong-1280x800-en` | Two branches read identically |
| List view | `before-Alist-640x360-en`, `after-Alist-640x360-en` | The blocked card is squeezed to 10 of 82 px |
| List feed | `after-E-360x600-en` | Feed rows lack the branch |
| First run | `after-none-…`, `after-other-…`, `after-ahead-…` | The three hint variants |
| Outdated hook | `after-outdated-1280x800-zh-TW`, `before-/after-outdatedBlocked-360x600-en` | Presence row lost at 360 px |
| Popovers | `after-help-640x260-zh-TW-strip`, `after-settings-640x360-en-strip` | Help and Settings |
| AVO-203 | `after-walk-classic-…`, `after-walk-pixel-…` | Walking, Classic and Pixel |

## End-to-end run: hook to screen (primary session, after the reviews above)

The owner asked for a check that the designs show the information they are meant to show. Every
earlier rendered check put state into the store or used hand-written status files. This run used
the real path: `setup` into a temporary home, the installed hook script fed real event sequences
(`UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse` with an error, `Stop`), the
default launch (`bin/cli.js`), and headless Chromium reading the page. English and Traditional
Chinese, 1280x800 unless noted.

| Step | What the screen had to show | Result |
|---|---|---|
| First run, nothing received | Hint with the GitHub install command; plain tab title | OK |
| Session in another folder | "Agent signals are coming from another folder" and the watched folder's name; no agent drawn | OK |
| Prompt and edit in this project | An agent working; hint gone | OK |
| `PermissionRequest` | Strip, "Waiting for approval" in the bar, tab title `⚠ 1` | OK |
| Failed test in the same turn | Two waiting, blocked listed first, count in the strip, tab title `⚠ 2` | OK |
| `Stop` | Approval cleared, block kept, `⚠ 1` | OK |
| Next prompt | Nothing waiting; tab title back | OK |
| Two worktree sessions ask | `Developer (feat-login-…)` and `Developer (fix-cart-…)` in strip and bar | OK |
| v1.7.5 hook installed | "Hook outdated: run setup again" at the health dot; gone again with the current hook | OK |
| Strip click | Inspector opens for the agent clicked, status in words | OK |
| Gate tray, two long branches | Both names inside the box, different from each other | OK |
| List view, 360x640 and 640x360 | Blocked card, then approval card, both in view, status in words | OK after fix |
| Waiting agent over two minutes | Hourglass behaviour held, agent stays in place; resumes after the answer | OK after fix |

Two faults found and fixed in this wave (spec AC-20, AC-21):

1. A waiting agent was taken over by the ambient behaviour schedule within seconds: sampled
   behaviours while `awaiting-approval` were `await-approval, pass-document, reading-screen,
   typing, writing-notes`, at 19 positions. After the fix: `await-approval` only, for 120 s, and in
   four work-then-ask cycles. An independent review of that fix then ran eight pages for 285 s and
   caught a second writer in three of them: another agent's pass-document gave the waiting agent a
   reading pose for 3 to 8 s. That write is guarded too.
2. List-view waiting cards showed the agent's speech line in place of the status, and the approval
   card came above the blocked card. After the fix: "Blocked · Test run", then "Waiting for
   approval".

Seen and left for the backlog: AVO-261, 262, 263, 264 (see `e2e2-gate-en.png`: a blocked agent
standing on a waiting one), 265, and the wider note on AVO-253.

Captures: `e2e-2-other-folder-zh-TW`, `e2e-5-blocked-and-awaiting-zh-TW`, `e2e-8-worktrees-en`,
`e2e-9-hook-outdated-zh-TW`, `e2e2-gate-en`, `e2e3-list-zh-TW-360x640`, `e2e3-list-en-640x360`
(device scale 2). Not covered: a real Claude Code session producing the events (the hook was fed
by hand, in the event shapes its tests use), Codex and Gemini hooks, Windows and macOS.


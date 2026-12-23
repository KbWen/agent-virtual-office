---
status: shipped
title: "v1.8.0 wave: who is waiting on you, and an honest first run"
source: internal
created: 2026-12-22
updated: 2026-12-22
primary_domain: office-runtime
secondary_domains: [hook-integration, ui-rendering]
signal_tier: none
---

# v1.8.0 wave: who is waiting on you, and an honest first run

## Goal

The office exists to answer one question at a glance: which agent needs me. Five independent
reviews of v1.7.5 on 2026-12-22 (on-screen use, first run and update, signal reliability, product
priority, zh-TW and keyboard) found that the answer is often wrong, hidden or unclear, and that a
new user can be sent to someone else's package. This wave fixes those. Design:
`docs/design/who-is-waiting-and-first-run.md`.

## Evidence the wave rests on

Each item was reproduced by a reviewer and then checked against the code by the primary session.

- Two worktree sessions of one role read "Waiting on you: Developer, Developer" (rendered).
- At 360 px wide the bar shows one row; a blocked agent is scrolled out of view (rendered).
- A blocked label and an awaiting-approval label are the same green as a working one (rendered).
- The hook's `Stop` branch keeps `blocked` and `awaiting-approval`, and `UserPromptSubmit` carries
  them into the next turn (`public/hooks/office-status-hook.js`, `Stop` case; driven with events).
- The first-run hint says `npx agent-virtual-office setup` (`src/locales/*.json`
  `hint.noConnectionCommand`); README states that npm name belongs to an unrelated package.
- `setup --help` installs hooks and `uninstall --help` removes them: the help check in
  `bin/cli.js` sits after both subcommand branches (run in an isolated home).
- `uninstall` with an unparsable settings file deletes the hook script, prints "hooks removed" and
  exits 0 with every registration still present (run).
- An old and a new hook both report `HOOK_VERSION = '1.1.0'`; nothing tells the user (run).
- The default launch never prunes status files (312 synthetic files stayed 312; `serve` pruned).
- The list view's feed list is 0 px tall at 360x600 and 600x800 (rendered).

## Acceptance Criteria

Signal truth

- **AC-1 (AVO-237)** A role left `blocked` or `awaiting-approval` by an earlier turn is `idle` in
  the status file written for the next `UserPromptSubmit` of the same session, with its label, hint
  and reason code cleared. A `Stop` writes `awaiting-approval` roles as `idle`; `blocked` roles are
  kept at `Stop` (the turn ended on a failure nobody has answered yet).
- **AC-2 (AVO-237)** Within a turn nothing changes: a `PermissionRequest` still shows
  `awaiting-approval`, a failed tool still shows `blocked`, and both still clear on the role's next
  successful event.
- **AC-3 (AVO-244)** An idle-gap inferred status never moves `expiresAt` later than the value the
  last real signal set.

Who needs you

- **AC-4 (AVO-223)** One helper returns `Name (branch)` for a worktree agent and the plain name
  otherwise; a custom name wins and gets no suffix; a branch over 16 characters is cut to 15 plus
  `…`. It is used at every site listed in design §1.
  *(changed 2026-12-23: two branches differing at the end read the same)* The scene branch badge and
  the list-view branch chip cut a long branch the same way.
- **AC-5 (AVO-238)** Bar rows are ordered blocked, awaiting-approval, then the rest, stable within
  each group. Label colour and the awaiting-approval words follow design §2.
- **AC-6 (AVO-239)** Each name in the "Waiting on you" strip is a button that selects that agent
  and never deselects it.
- **AC-7 (AVO-246)** The tab title follows design §4 and no file under `src/` reads
  `document.title`.
- **AC-8 (AVO-226, AVO-247)** Help popover and feed button follow design §5.
- **AC-9 (AVO-224 part 1, AVO-240)** List view follows design §6.

First run, update and uninstall

- **AC-10 (AVO-241)** No user-visible string, CLI output, server message or README line tells the
  user to run the bare `npx agent-virtual-office`; all name `npx github:KbWen/agent-virtual-office`.
  A test fails if the bare form reappears in `src/`, `bin/`, `server.mjs` or `public/`.
- **AC-11 (AVO-242)** `--help` or `-h` anywhere on the command line prints help and exits 0 without
  installing, removing or starting anything. `--version` or `-v` prints the package version and
  exits 0. An unknown subcommand prints an error naming it, then the usage line, and exits 1.
- **AC-12 (AVO-228)** `uninstall` reads and edits the tool settings before it deletes the hook
  script; if a registration cannot be removed it keeps the script, says what is left and where, and
  exits non-zero. A settings file with a UTF-8 byte-order mark is accepted by setup and uninstall.
  A successful uninstall removes the capture log and its marker, the launch records, the Codex state
  and lock files and the legacy `.sh` hook, and lists anything it keeps on purpose. A hook script
  path that is a symbolic link is kept and listed, and its target is not touched (changed
  2026-12-23: setup never creates a link, so it is the user's).
- **AC-13 (AVO-227)** `HOOK_VERSION` is `1.2.0`; every status file the Claude hook writes carries
  `_hookVersion`. A test pins the hook file's content hash to its version, so a hook change without
  a version change fails.
- **AC-14 (AVO-227, AVO-243)** `GET /api/health` on both servers adds
  `watching` (base name of the watched project folder; `null` when that folder is the server's
  home folder or above it, or by its shape a home folder: `/home`, `/Users`, one folder inside
  either, or `/root`, with or without a drive letter, also as written by WSL, Git Bash or Fedora Atomic:
  `/mnt/c/Users`, `/c/Users`, `/var/home`, `\\wsl$\<distro>\home`; a Windows path read by a server in a
  Linux container shows its last folder only) (changed 2026-12-23: in a container the watched
  root is a host path, which exposed a whole Windows path or the user name),
  `hook: { packaged, seen, outdated }` and
  `skipped: { otherProject, futureClock }`.
  `hook.outdated` is true only when a fresh status file of this project written by the Claude hook
  has no `_hookVersion` or a lower one than the packaged hook; with no such file `seen` is `null`
  and `outdated` is false. `skipped` counts fresh status files left out because they belong to
  another project, or are stamped more than the allowed future window ahead. No path and no other
  project's name appears in the response.
- **AC-15 (AVO-243, AVO-227)** The first-run hint and the health detail follow design §7 and §8.
- **AC-16 (AVO-234, absorbs AVO-229)** Both servers run one shared sweep that removes slugged
  status files older than the stale-file window and the Codex hook's orphaned `.state` and `.lock`
  files older than it; it never removes `office-status.json` or a file younger than the window, and
  it checks a file's age before parsing it.
- **AC-17 (AVO-231)** The zero-config file watcher watches the resolved project folder, not the
  package folder. The `serve` help text, error message and docs say how to get a bundle (`npm run
  build` in a clone), and no longer promise `serve` from the GitHub install.
- **AC-18 (AVO-245)** A machine without Antigravity prints no `[AVO-ANTIGRAVITY] root-unavailable`
  line at normal verbosity.
- **AC-19 (AVO-248)** README and README.zh-TW carry a current "Updating" note (re-run `setup` after
  an update; how to check the version), and README.zh-TW has the Antigravity and Gemini CLI section.

## Amendments after independent review (2026-12-22)

Two fresh reviewers ran the round-1 code and returned NOT READY. These changes to the criteria
above follow from their findings; the owner had delegated wave decisions that day (chat).

- **AC-1.** A background subagent's permission prompt can still be open when the main agent's
  `Stop` fires. `Stop` therefore clears `awaiting-approval` only when the status file records no
  live helper; with a live helper those roles are kept as before. The next prompt still clears them.
- **AC-12.** Applies to all three platforms: a registration that still runs the tool's script keeps
  that script and makes `uninstall` exit non-zero, whatever form the command takes. A removal that
  fails is listed and exits non-zero. The legacy `.sh` hook is removed only when it carries this
  tool's header.
- **AC-14.** `watching` is `null` when the project root is the home folder or an ancestor of it.
- **AC-16.** The Codex hook's `.state` and `.lock` files are swept after seven days, not one hour:
  a live turn paused for over an hour needs its state, and losing it hides a later approval
  request. The sweep starts with the dev server, never when the config is merely loaded.
- **AC-17, watcher half: withdrawn.** Watching the user's project recursively brought back the
  risk AVO-233 removed (a large tree stalls startup), had no error handler, and wrote a fallback
  status without its project, so another project's office could show it. The change was reverted;
  AVO-231 part 2 stays open with these three conditions. The wording half of AC-17 stands.

## Domain Decisions

- [DECISION] A user's next prompt is the real signal that an earlier block or approval request is
  answered. The office never guesses approval inside a turn.
- [DECISION] `blocked` survives `Stop`; `awaiting-approval` does not: a turn cannot end while a
  permission prompt is still open, but it can end on a failure.
- [DECISION] Health exposes counts and one base name only. The server can be opened to the
  LAN with `--host`, so paths and other projects' names stay out of it. (changed 2026-12-23: the owner
  chose a local-only default)
- [DECISION] The tab title is write-only and derived from the same list as the strip, so it cannot
  disagree with the office or feed back into status.

## Constraints

- Status honesty (ADR-007, ADR-008): no new inferred state, no relocation of agents, nothing shown
  as fresh that is stale.
- Protected surfaces are untouched: viewBox, movement coordinates, `LABEL_SCALE_MAX`, event cadence.
- The bundle budget (`scripts/bundle-budget.json`) must pass.
- Hooks cannot import; shared values stay duplicated and are covered by parity tests.

## Out of scope

Recorded as backlog rows, not built here: `awaiting-approval` lasting through an approved tool run
(AVO-249); a real waiting state expiring after five minutes (AVO-250, owner decision); two sessions
in one checkout (AVO-251); the Gemini hook's update path (AVO-252); overlapping speech bubbles in
narrow windows (AVO-253, protected surface); waiting duration on the strip (AVO-254); the
subdirectory half of AVO-230; AVO-222. Considered and declined: translating scene signage
(SPRINT, LOUNGE and so on are part of the drawing) and localizing CLI output.

## Verification

- Unit and component tests per AC, each failing on the old code.
- Full suite, build, bundle budget, render, panel and pack smoke.
- Headless Chrome before/after at 1280x800, 640x360 and 360x600, en and zh-TW, for AC-4 to AC-9 and
  AC-15, saved under `docs/reviews/2026-12-22-who-is-waiting/`.
- Fresh reviewers on the diff: correctness, signal honesty and uninstall safety, rendered UI.

## Rollback

Each row is its own commit on the wave branch; reverting the commit removes the row. The hook
change is carried by the installed hook file: a user returns to the old behaviour by installing the
previous release and running `setup`.

## Amendments after the end-to-end run (2026-12-22)

The owner asked for a check that the screen shows what the signals say. The installed hook was
driven with real event sequences, through the default launch, into a browser, in English and
Traditional Chinese: first run, signals from another folder, working, approval request, failed
test, Stop, next prompt, worktree sessions, an older installed hook, the gate tray, a strip click,
and the list view at 360x640 and 640x360. Thirty-two steps passed. Two faults were found and fixed
in this wave, both older than it:

- **AC-20 (added).** An agent whose status is `awaiting-approval` keeps the waiting behaviour and
  its place until the status changes. Before, the ambient behaviour schedule took it over within
  seconds (`pass-document`, `typing`). The schedule's two side writes also leave it alone: the
  behaviour queued before a walk ended, and the reading pose given to the target of another
  agent's pass-document (found by the review of the first fix, in 3 of 8 browser pages).
  Tests: `tests/awaitingApprovalHold.test.js`.
- **AC-21 (added).** A list-view card for a blocked or awaiting-approval agent states that status
  in words whatever the agent is saying, and blocked cards come before awaiting-approval cards.
  Tests: `tests/narrowRosterWaitingCards.test.jsx`.

Seen and not changed, now on the backlog: AVO-261 (two long branch names read the same), AVO-262
(the inspector repeats the hook's own label), AVO-263 (the gate tray says "inferred" for a real
request), AVO-264 (blocked and planning agents on the ambient schedule), AVO-265 (a working card
under idle ones in the list view), and the wider note on AVO-253 (bubbles overlap at desktop size).

## Approval requests in the activity list (changed 2026-12-23: owner decision)

- **AC-27.** An agent entering `awaiting-approval` from a direct signal (hook or API) adds one
  activity row, "Asked for your approval" with the tool name when known, in both languages; an
  inferred status adds none. The same request seen again (heartbeat, poll, re-read, renamed
  `role` ↔ `slug~role`) adds no second row; a new request after an answer, or for another tool,
  does. A second session waiting in the same role is a request of its own. A reloaded page or second tab starts its own list and shows the open request once. The row
  is not counted in the daily done or blocked numbers and sends no desktop notice. Design:
  `docs/design/who-is-waiting-and-first-run.md` §Approval row. Tests: `tests/honestBehaviour.test.js`.

## Proposed: readable first action (2026-12-23, waits for the owner's look)

**Proposed, not accepted.** These criteria are built as a preview. Design and open choices:
`docs/design/readable-first-action.md`. Until the owner approves them, AC-4 to AC-21 are the
accepted rules; where approval would change one, it is named here.

- **AC-22 (proposed, AVO-257).** The first-run message is page text above the office, outside the
  scaled scene: 14 px title and detail, a 12 px selectable command, and a keyboard-operable Copy
  button. A failed copy selects the command and says so. It changes the box of AC-15 (design §7);
  the three reasons stay, and a long folder name wraps instead of being cut.
- **AC-23 (proposed).** The first verified activity removes the message and closes the Help that
  opened by itself. Help opened by the user, or holding keyboard focus, stays. The office is never
  switched to list view.
- **AC-24 (proposed, AVO-256).** Below 768 px the bar shows one waiting agent at a time with name,
  status in words and position, a control for the next one, and every waiting name for screen
  readers. Choosing it opens that agent's inspector. It replaces the scrolling strip at that width
  (AC-6 holds).
- **AC-25 (proposed, AVO-258).** A blocked row in the bar says "Blocked" in words, with the reason
  when known ("Blocked · Build"). It changes the label words of AC-5.
- **AC-26 (proposed).** Desk names have at least 4.5:1 contrast on the main floor colour. The
  first-run message and the event banner never overlap.

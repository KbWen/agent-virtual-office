---
status: shipped
title: Desktop worktree sessions get their own status file (launch identity)
source: internal
created: 2026-12-16
updated: 2026-12-23
primary_domain: hook-integration
secondary_domains: [office-runtime]
signal_tier: none
---

# Desktop worktree sessions get their own status file (launch identity)

## Goal

The Claude desktop app runs global hooks with `process.cwd()` set to the project's main checkout,
while the session works in a linked worktree (the payload `cwd`). The hook names its status file
and stamps `_cwd` from `process.cwd()`, so every desktop worktree session of a project writes one
shared `office-status-main-<hash>.json` and only the latest prompter is visible. Each desktop
worktree session should appear as its own character.

v1.7.3 withdrew three attempts at this (commits a85aea6, bbc1461, ec7421f; spec
`worktree-identity-and-token-continuity.md` §Out of scope). Each one derived the identity again
on every event, or read it from the transcript:

| Attempt | Identity source | Why it failed |
|---|---|---|
| a85aea6 | payload `cwd` on every event | A mid-session `cd`/EnterWorktree moved the session onto another checkout's file; it took over or deleted that file. |
| bbc1461 | transcript project-folder name | The folder encoding is lossy (punctuation and case collapse), and the guard only worked one way. |
| ec7421f | first `cwd` in the transcript | The first `cwd` can sit past a 64 KB head (23 of 993 transcripts); forked or resumed transcripts begin with another session's history (14 of 993). |

## Design

**Identity is decided once per session and never again.** On the first event that carries a
`session_id` and an absolute payload `cwd`, the hook resolves the session's checkout and writes a
launch record. Every later event of that session reads the record and uses it, whatever its
payload `cwd` says. Transcripts are not read for identity.

- **Record:** `<status dir>/office-session-launch/<sha256(session_id)>.json` holding
  `{ "v": 1, "dir": "<absolute path>" }`. `<status dir>` is `~/.claude`, or the directory of
  `OFFICE_STATUS_FILE` when that override is set. The key is the hash the hook already stamps as
  `_sessionOwnerHash`; the raw `session_id` is not written.
- **Resolve (first event only):** the git root above the payload `cwd`, used only when it is a
  different checkout of the same repository as `process.cwd()` (equal git common directory) and
  `process.cwd()` is itself a checkout root. In every other case (no repository, another
  repository, a submodule, `process.cwd()` inside a subdirectory) the record holds
  `process.cwd()`, which is the identity the hook used before this change.
- **Create once:** the record is written to a temporary file and hard-linked into place, which
  fails if a record already exists. When two first events race, exactly one record wins and both
  events use it. If hard links are unavailable, an exclusive create (`wx`) is used instead.
- **Replace** (changed 2026-12-23: a crash mid-write, or a deleted worktree, hid the session for
  up to 30 days): a record whose content is empty or not a v1 record, 10 seconds or more after
  its last write, or whose directory no longer exists, is replaced from the current event's `cwd`
  through a temporary file and rename. A claim file makes concurrent events agree on one record.
- **Use:** the recorded directory replaces `process.cwd()` for the file name (`getSessionSlug`),
  the `_cwd` stamp and the branch-hop ghost sweep. The branch is still read from that checkout's
  `HEAD` on every event, so the existing branch-switch behavior is kept.
- **Lifetime:** a record is pruned when it has not been read for 30 days; a read refreshes its
  mtime at most once a day. Pruning runs only when a new record is created and only touches
  `^[0-9a-f]{64}\.json$` files in the record directory. Records are not deleted on `SessionEnd`,
  because a resumed session keeps its `session_id` and must keep its file.

**The safety property** that each withdrawn attempt broke: after its first event a session's file
name, `_cwd` and sweep scope never change, so a `cd` or EnterWorktree cannot move the session onto
another checkout's file, take that file over, or delete it, for as long as the recorded directory
exists (changed 2026-12-23: see Replace). Two sessions share a file only when
they recorded the same checkout. That is the rule ADR-002 §1 already applies to two sessions in
one checkout.

## Acceptance Criteria

- AC-1: Two desktop worktree sessions of one repository (hook `process.cwd()` = main checkout,
  payload `cwd` in linked worktrees W1 and W2) write two files,
  `office-status-<W1 branch>-<hash(W1)>.json` and `office-status-<W2 branch>-<hash(W2)>.json`,
  stamped `_cwd` = W1 and W2. Neither writes the main checkout's file.
- AC-2: After the first event, a payload `cwd` that moves (into the main checkout, a sibling
  worktree, a subdirectory or an unrelated directory) does not change the session's file name or
  `_cwd`, and the session never writes, deletes or takes over another checkout's file. Only when
  the recorded directory no longer exists does the session record the checkout of its current
  event, under the same-checkout rule (changed 2026-12-23).
- AC-3: Fork and resume. A forked session (new `session_id`) records its own first-event checkout,
  not its parent's. A resumed session (same `session_id`) keeps its record. No transcript is read
  for identity, so transcript content (forked history, a long head) cannot change it.
- AC-4: A first event in a non-main `cwd` pins that event's checkout: a subdirectory of a linked
  worktree pins the worktree root; a directory outside the repository pins `process.cwd()`. Later
  events stay on the pinned file.
- AC-5: Fallbacks keep the pre-change identity, and once a record exists a session never switches
  files. With no `session_id`, or a missing or relative payload `cwd`, the event uses
  `process.cwd()` and writes no record (real Claude payloads always carry both). When the record
  directory is not writable, a session whose checkout is `process.cwd()` keeps that identity, and
  a session resolved to another checkout writes nothing for that event. A record directory that
  this user cannot enter is different: every event uses `process.cwd()` (added 2026-12-23). A record that exists but cannot be read is re-read
  up to three times (25 ms apart); if it is still unreadable, or unusable and written less than
  10 seconds ago, it is left as it is and the event writes nothing, so a pinned session never
  lands on the main checkout's file. An older unusable record counts as missing and is replaced
  (changed 2026-12-23). Records holding a UNC or device path are unusable. CLI sessions (payload `cwd` root = `process.cwd()`)
  keep their file name on their first event and then stay on it, even if later hook processes run
  from another directory (before this change, a CLI session moved files when its hook process
  directory changed).
- AC-6: Two first events that race create exactly one record. Pruning removes only records
  untouched for 30 days and never other files.
- AC-7: Tests cover each AC with real git worktrees and fail with the record removed. The full
  suite passes. A live capture shows two desktop worktree sessions writing two files.

## Domain Decisions
- [DECISION] A Claude hook session's checkout is recorded once, on its first event, keyed by the session owner hash; later events never re-derive it.
- [CONSTRAINT] The identity never comes from the transcript (lossy folder name, long heads, forked history).
- [CONSTRAINT] A session's identity only differs from `process.cwd()` when its first-event checkout is a linked worktree of the same repository.

## Constraints

- ADR-002 §1 (amended 2026-12-16 by this change): the slug comes from the session's recorded
  checkout, not from `process.cwd()`.
- The hook stays a standalone CommonJS file with no new dependency; the status-file schema is
  unchanged.
- No change to the server, the Codex hook, the shell hook or the installer.

## Out of scope

- Sessions already running when the hook is upgraded are pinned to the checkout of their first
  event under the new hook. If they changed directory before the upgrade, that is where they pin.
  The `office-status-main-*.json` they wrote before the upgrade is not deleted; it ages out in the
  5-minute window.
- `/clear` starts a new `session_id`, so the cleared session records the checkout it is in at
  that moment (after any EnterWorktree), like any new session. If another session works in that
  checkout, the two share its file (the same-checkout rule).
- Path spelling: two sessions whose payload `cwd` spells one checkout differently (drive-letter
  case, a junction or 8.3 alias) get two files for that checkout. Nothing is overwritten or
  deleted; the checkout shows two characters, as with the `process.cwd()` naming before.
- A `SessionStart` hook (not registered by the installer; the first event gives the same `cwd`).
- Native Codex token usage (rollout `token_count` events).

## Rollback

Revert the commit. Existing status files keep their schema; the `office-session-launch/`
directory is then unused and can be deleted.

---
status: shipped
title: Same-repository worktree visibility and token-meter continuity
source: internal
created: 2026-12-16
updated: 2026-12-23
primary_domain: hook-integration
secondary_domains: [office-runtime]
---

# Same-repository worktree visibility and token-meter continuity

## Goal

Keep the office honest when Claude Code sessions run in git worktrees of one project, and keep
the token meter attached to the session it describes. A live audit on 2026-12-16 found:

1. **Worktree sessions are filtered out or collapsed.** A Claude Code CLI session started inside a
   linked worktree stamps `_cwd` with the worktree path, and the server's exact-path project filter
   rejects it when the office runs from the main checkout (and the other way round). Separately,
   the Claude desktop app runs global hooks from the main checkout, so every desktop worktree
   session of a project writes one shared `office-status-main-<hash>.json`.
2. **Token reads miss after large tool results.** `readLatestTokenUsage` reads a fixed 64 KB tail.
   When a tool result larger than that follows the last assistant message, the read returns null.
   This happened for 8 of 300 recent local transcripts; a 256 KB tail found usage in all 300.
3. **Token and effort fields drop out of the status file.** A null read omits `tokens`, events
   without an effort level omit `effort`, and the Stop write rebuilds the file without either.
   The multi-session merge takes them from the most recent active session that has them, so the
   meter can show a different session's numbers.

This change ships the server half of (1) plus (2) and (3). The desktop half of (1) is deferred:
see Out of scope.

## Acceptance Criteria

- AC-3: The server's project filter (GET merge, observed-activity state and health counts) also
  accepts a `_cwd` whose git common directory equals the project root's. Exact and physical-path
  matches behave as before. Only absolute, non-UNC paths are inspected, results are cached with a
  bounded size and short TTL, and a foreign repository, submodule or non-repository path is never
  accepted.
- AC-4: `readLatestTokenUsage` widens its tail from 64 KB to 256 KB and then 1 MB, only while no
  usage is found, without re-reading bytes. The default call and its result shape are unchanged.
- AC-5: When an event yields no token usage or effort level, the hook carries the file's previous
  value forward only if the file belongs to the same session (`_sessionOwnerHash` equal and
  non-null). Stop and StopFailure writes include the turn's final usage. A new session never
  inherits another session's tokens or effort.
- AC-6: Tests cover each AC, including the rejection cases, and fail with the guarded behavior
  removed. The full suite, build, bundle budget and pack smoke pass.

- AC-7 (added 2026-12-23: helpers were drawn and counted on another session's idle role): With two
  or more sessions, each helper belongs to the lead of its own session. The merge adds
  `parentId` (`<session>~<parentRole>`) to every helper and leaves `parentRole` as the base role.
  The scene, the list count and the lead's "supervising" mark use `parentId` when present. When
  that character is not in the office, the helper is drawn and counted nowhere. Between equally
  urgent roles of one session, the one that leads helpers represents the session; a more urgent
  role still wins. `parentId` comes only from the server merge: a value in a session file or a
  browser message is ignored. With one session nothing changes. Cap, "+N" and heavy-load cue of
  `subagent-helper-huddle.md` apply to each lead.

(AC-1 and AC-2, the hook-side worktree identity, were withdrawn from this release; see below.)

## Domain Decisions
- [DECISION] The server's project filter is "same git repository" (equal git common directory) in addition to exact and physical path; other clones, submodules and non-repository paths stay isolated.
- [CONSTRAINT] Tokens and effort carry forward only within the same session; the meter is a context-size indicator, never a cost or history view (ADR-006).
- [CONSTRAINT] The server inspects only absolute local paths for repository membership, never UNC or device paths.
- [DECISION] The Claude hook keeps naming its status file from `process.cwd()` in this release; a per-session identity for desktop worktree sessions needs a launch directory that is stable for the whole session (deferred).

## Constraints

- ADR-002 (amended 2026-12-16): project isolation is "same git repository", not "same path".
- ADR-006: the token meter stays a context-size indicator. No cost, totals or history.
- The hook remains a standalone CommonJS file with no new dependency.
- No change to the office-status schema, roles, statuses or UI. (changed 2026-12-23: AC-7 adds the
  server-derived helper field `parentId`)

## Out of scope

- **Desktop worktree identity (withdrawn AC-1/AC-2).** Three review rounds showed that deriving
  the identity from per-event data is unsafe: the payload `cwd` moves with `cd`/EnterWorktree; the
  transcript project-folder name is lossy; the transcript's first `cwd` can sit past a 64 KB head
  (23 of 993 local transcripts) and forked or resumed transcripts begin with another session's
  history (14 of 993). Each produced a path where one session takes over or deletes another
  session's file. A follow-up should persist the launch directory once per session (keyed by the
  session owner hash) on its first event. The attempts are in commits a85aea6, bbc1461 and
  ec7421f on branch `claude/strange-greider-1a78c7`.
- Native Codex token usage (rollout `token_count` events).

## Rollback

Revert the commit. The status-file schema is unchanged.

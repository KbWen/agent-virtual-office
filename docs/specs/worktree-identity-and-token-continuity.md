---
status: frozen
title: Worktree session identity and token-meter continuity
source: internal
created: 2026-12-16
updated: 2026-12-16
primary_domain: hook-integration
secondary_domains: [office-runtime]
---

# Worktree session identity and token-meter continuity

## Goal

Keep the office honest when several Claude Code sessions run in parallel git worktrees of one
project, and keep the token meter attached to the session it describes. A live audit on
2026-12-16 found three gaps:

1. **Worktree sessions collapse into one file.** The hook names its status file and stamps
   `_cwd` from `process.cwd()`. The Claude desktop app runs global hooks from the main checkout,
   while the payload's `cwd` is the session's worktree. Every worktree session of a project
   therefore writes `office-status-main-<hash>.json`. The session-owner guard drops the others'
   events, so the office shows only the most recent prompter, labelled `main`. A CLI session
   started inside a worktree writes `_cwd` = worktree path, which the server's exact-path project
   filter rejects when the office runs from the main checkout. Either way, ADR-002's "multiple
   worktrees for the same project each get a visible character" does not hold.
2. **Token reads miss after large tool results.** `readLatestTokenUsage` reads a fixed 64 KB tail.
   When a tool result larger than that follows the last assistant message, the read returns null.
   This happened for 8 of 300 recent local transcripts; a 256 KB tail found usage in all 300.
3. **Token and effort fields drop out of the status file.** A null read omits `tokens`, events
   without an effort level omit `effort`, and the Stop write rebuilds the file without either.
   The browser store keeps its last value for a single session. The multi-session merge, however,
   takes `tokens`/`effort` from the most recent active session that has them, so the meter can show
   a different session's numbers.

## Acceptance Criteria

- AC-1: The Claude hook resolves the session's directory from its launch directory: the first
  `cwd` recorded in the session's transcript (the payload `cwd` only while the transcript has
  none), then the nearest ancestor that contains `.git`. A later `cd` or EnterWorktree never moves
  the identity, so a session never moves onto, takes over or deletes another session's file. The
  hook uses that directory for the slug, cwd hash, ghost-alias sweep and `_cwd` only when it is a
  different checkout by real path and belongs to the same git repository as `process.cwd()`
  (equal git common directory). No usable launch directory, a non-repository directory, a
  submodule or an unrelated repository (for example a git-tracked home folder) keeps today's
  `process.cwd()` identity.
- AC-2: When the hook switches away from the `process.cwd()` identity, it removes that identity's
  status file only if it proves to be this session's own alias (`source === 'claude-cli'` and the
  same `_sessionOwnerHash`). It never removes a file written by another session or producer.
- AC-3: The server's project filter (GET merge, observed-activity state and health counts) also
  accepts a `_cwd` whose git common directory equals the project root's. Exact and physical-path
  matches behave as before. Only absolute, non-UNC paths are inspected, results are cached with a
  bounded size and short TTL, and a foreign repository or a non-repository path is never accepted.
- AC-4: `readLatestTokenUsage` widens its tail from 64 KB to 256 KB and then 1 MB, only while no
  usage is found. The default call and its result shape are unchanged.
- AC-5: When an event yields no token usage or effort level, the hook carries the file's previous
  value forward only if the file belongs to the same session (`_sessionOwnerHash` equal and
  non-null). Stop and StopFailure writes include the turn's final usage. A new session never
  inherits another session's tokens or effort.
- AC-6: Tests cover each AC, including the rejection cases. The full suite, build, bundle budget
  and pack smoke pass. A live check on this machine shows a worktree session writing its own file
  with its branch slug.

## Constraints

- ADR-002 (amended 2026-12-16): project isolation is "same git repository", not "same path".
- ADR-006: the token meter stays a context-size indicator. No cost, totals or history.
- The hook remains a standalone CommonJS file with no new dependency. Hook latency stays O(1):
  one walk up the directory tree and two small file reads.
- No change to the office-status schema, roles, statuses or UI.

## Out of scope

- Native Codex token usage (rollout `token_count` events). Proposed as a follow-up.
- Walking up from a subdirectory `_cwd` on the server side.

## Rollback

Revert the commit. Old and new hooks write the same schema; files written by the new hook under
worktree slugs simply expire after the 5-minute stale window.

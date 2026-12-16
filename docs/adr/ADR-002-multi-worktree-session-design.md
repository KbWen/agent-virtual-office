---
title: "ADR-002 — Multi-Worktree Session Design"
date: 2026-04-02
status: accepted
applies_to:
  - "public/hooks/office-status-hook.js"
  - "public/hooks/office-status-hook.sh"
  - "public/hooks/office-status-codex.js"
  - "src/server/scanSessions.mjs"
  - "bin/cli.js"
  - "server.mjs"
lifecycle:
  owner: KbWen
  review_cadence: on-event
  review_trigger: "session-file naming, _cwd isolation, or representative-selection change"
  supersedes: none
  superseded_by: none
---

# ADR-002 — Multi-Worktree Session Design

**Status:** Accepted
**Date:** 2026-04-02
**Branch:** `fix/agent-inspector-hooks-crash`

---

## Context

Claude Code allows multiple worktrees to run in parallel (e.g., `main`, `feat/xyz`, `fix/abc`). All of them write hook events to the same `~/.claude/` directory. The virtual office needs to distinguish events from *this* project vs. other projects, and show one representative character per active session.

---

## Decision

### 1. Session slug naming

Each session writes to a separate file: `~/.claude/office-status-{slug}.json`

The slug is derived from the current git branch at hook invocation time:
```
git rev-parse --abbrev-ref HEAD  →  "feat/my-feature"
slug = "feat-my-feature"         →  replace /[^a-z0-9]/g with "-", lowercase
```

The bare file `office-status.json` is preserved as a legacy fallback for old hooks.

### 2. Project isolation via `_cwd`

Every session file written by the hook includes the project root:
```json
{ "_cwd": "/Users/x/projects/my-app", ... }
```

The GET `/api/status` handler filters:
- If `_cwd` is set and does not resolve to the project root → **skip** (other project). The project root is `OFFICE_PROJECT_ROOT` when set, otherwise the launching directory — `process.cwd()` alone is wrong under `npx` (#201).
- If `_cwd` is absent and filename is NOT `office-status.json` → **skip** (slugged file from old hookless run)
- If `_cwd` is absent and filename IS `office-status.json` → **allow** (legacy fallback)

### 3. One representative per session

When multiple worktrees are active, the GET handler picks one representative character per slug:
- Priority: `blocked` > `working` (never show `done` or `idle` as representative)
- Representatives are displayed as overflow characters in the lobby

### 4. Agent ID for worktree agents

Overflow characters use the agentId format `{slug}~{role}` (e.g., `feat-my-feature~dev`). The UI strips the prefix for style/name lookups and shows the branch slug as a badge.

### 5. Deduplication within 2 seconds

Old user-level hooks (without `_cwd`) may write `office-status.json` at the same time as the new slugged file. The GET handler deduplicates: if the same `_seq` arrives within 2 seconds with the same role/status, it is collapsed to one entry.

---

## Consequences

- **Pro:** Multiple worktrees for the same project each get a visible character in the lobby; different projects are fully isolated.
- **Pro:** Old hooks (no `_cwd`) continue to work as the `office-status.json` fallback.
- **Con:** Slugged files accumulate in `~/.claude/` — they expire after 5 minutes of inactivity (TTL enforced by GET handler).
- **Con:** Branch renames during a session will result in a new slug and a brief duplicate until the old file expires.

---

## Alternatives Considered

| Option | Rejected reason |
|--------|----------------|
| Single `office-status.json` with a `sessions[]` array | Race conditions when two worktrees write simultaneously without atomic locks |
| WebSocket push from hooks | Requires persistent process; contradicts "no backend" principle |
| Polling `git worktree list` from the server | Shell dependency; too slow for sub-second status updates |

---

## Amendment — 2026-12-16: worktree identity and same-repository isolation

**Why:** A live audit showed the Consequences above did not hold. The Claude desktop app runs
global hooks from the main checkout, so the hook's `process.cwd()` named one shared file for every
worktree session. A CLI session inside a worktree stamped `_cwd` = worktree path, which the
exact-path filter rejected. Spec: `docs/specs/worktree-identity-and-token-continuity.md`.

**Decision changes:**

- §1 Session slug: the hook takes its session directory from the session's launch directory
  (the first `cwd` in its transcript; the payload `cwd` until there is one), resolved to the
  nearest ancestor containing `.git`, when that checkout shares the git common directory of
  `process.cwd()`. Otherwise it keeps `process.cwd()`. The launch anchor keeps one session on one
  file for its whole life.
- §2 Project isolation: `_cwd` is the session's checkout. The server accepts a `_cwd` that equals
  the project root (literal or physical path) **or** shares the project root's git common
  directory. Different repositories, including other clones of the same remote, stay isolated.

**Alternative rejected:** stamping `_cwd` with the main checkout from the hook. A server started
inside a worktree would then filter out its own sessions.

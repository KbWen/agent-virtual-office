# Transcript-first status reading: evaluation

Date: 2026-12-16
Scope: research only. No application code or installed configuration was changed by this evaluation.
Repository: `768f06e` (v1.7.4). Claude Code 2.1.345 (desktop app); Codex CLI 0.178.0-alpha.5; Node 24.13.1.

## Why this was asked

Getting status into the office today needs a hook that `setup` copies into `~/.claude` (Claude Code)
or into a project's `.codex/hooks` (Codex, which also needs a per-project trust review in `/hooks`).
Releases do not update an installed hook. On 2026-12-16 the owner's installed Claude hook was still
the v1.7.2 copy after v1.7.3 and v1.7.4 shipped hook fixes, and nothing in the office said so. Most
of the v1.7.3/v1.7.4 work (worktree identity, token meter) went into getting facts that the
providers already write to their own session logs. The owner asked whether the office could simply
read those logs.

## Method

- Hook inventory: `public/hooks/hooks-config.json` registers PreToolUse, PostToolUse,
  PostToolUseFailure, SubagentStart, SubagentStop, UserPromptSubmit, Stop, PermissionDenied,
  StopFailure, PermissionRequest and SessionEnd. A live status file of this session was read to see
  the fields the office consumes: per-role `status`, `task`, `label`, `reasonCode`, plus `tokens`,
  `effort`, `_cwd`.
- Claude transcript: one live desktop-app session (`~/.claude/projects/<folder>/<session>.jsonl`,
  about 2,000 records) was tallied by record type, content-block type, `stop_reason`, `effort`,
  `permissionMode` and `permissionDecision`.
- Codex rollouts: the 15 most recent `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` were tallied
  by record and payload type; all 26 local rollouts were searched for approval/permission events.

## Findings

### Readable from the logs without any hook

| Office fact | Claude transcript | Codex rollout |
|---|---|---|
| Session, checkout, branch | `sessionId`, `cwd`, `gitBranch` on every message record | `session_meta`, `turn_context` (cwd, model) |
| Working vs turn done | assistant `stop_reason`: `tool_use` (524) vs `end_turn` (26) | `event_msg` `task_started` / `task_complete` (137 each) |
| Current tool (role, task label) | `tool_use` content blocks (254) | `custom_tool_call` / `function_call` |
| Token meter | `message.usage` on 550 of 550 assistant records | `event_msg` `token_count` (1,333) |
| Model, effort | `message.model`, `effort` (all records `high` in this session) | `turn_context` model |
| Subagents | separate `<session>/subagents/` folder; `isSidechain` | not examined |

The checkout and branch are recorded per message. The worktree identity problem that took most of
v1.7.3/v1.7.4 (desktop hooks run with the main checkout as process cwd) does not exist in this data.

### Not readable from the logs: the blocked state

- **Waiting for the user's approval.** Claude writes `permissionDecision` on the tool-result record
  only after the decision (all 254 seen were `accept`, sources classifier/mode/rule). While the
  prompt is open, the transcript holds a `tool_use` with no result, which looks the same as a tool
  that is still running. No Codex rollout contained any approval or permission event.
- **Denials and API failures** (PermissionDenied, StopFailure) were not confirmed as transcript
  records in this sample.

"Blocked, waiting for you" is the office's most valuable signal (status visibility, blocked-reason
tags). Inferring it from "a tool has been open for N seconds" would be dishonest and must not be done.

### Risks of reading the logs

- **Format stability.** Transcripts and rollouts are not a public contract. This sample already
  contains many internal record types (`data-flow-records`, `api-request`, `atis-latch`, ...). A
  provider update can change field names without notice; hook payloads are the documented interface.
- **Privacy.** The logs hold full conversation text. A reader must extract only counts, tool names,
  paths and timestamps, persist no text, and have tests that enforce this.
- **Cost.** Logs grow to many MB. Reads must stay tail-only and incremental (the hook's 64 KB →
  256 KB → 1 MB windows are a starting point), and the server must poll many files.

## Recommendation: hybrid

1. **Base mode needs no install.** The office server reads Claude transcripts and Codex rollouts
   directly for sessions, checkout/branch, working/done, current tool, tokens, model and effort. It
   works right after the office starts, needs no permission step, and is updated by the office
   release itself, so an installed copy can no longer fall behind.
2. **Hooks become an optional, small add-on** that reports only the blocked states: waiting for
   approval, permission denied, and API failure. A small hook changes rarely, so it rarely needs
   re-installing, and its definitions should stay fixed so updates never ask for trust again.
3. **Governance.** This changes the "hooks are the status source" decision, so it is an
   architecture-change: a spec plus an ADR before any code, then a characterization harness that
   compares the log reader with today's hook output on the same sessions.
4. The proposed "office warns when the installed hook is outdated" task becomes lower priority:
   it would only cover the optional blocked-state hook.

## Open questions before planning

- Do Claude transcripts record PermissionDenied and API failures, and how soon after the event?
- How fresh is the transcript in practice (is each record written as it completes, or buffered)?
- Does the Codex rollout record approvals when an approval actually happens (none occurred in the
  26 local rollouts)?
- Antigravity has no token data and its own watcher (`src/server/antigravityWatcher.mjs`); it is out
  of scope for this change.
- How do two sources (log reader and hook) merge for the same session without double characters?

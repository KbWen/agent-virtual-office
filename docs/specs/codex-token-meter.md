---
status: shipped
title: Token meter for native Codex sessions
source: internal
created: 2026-12-16
updated: 2026-12-16
primary_domain: hook-integration
secondary_domains: []
---

# Token meter for native Codex sessions

## Goal

Claude Code sessions show a context-size meter in the office (AVO-108, hardened in v1.7.3 by
`worktree-identity-and-token-continuity.md`). Native Codex sessions showed none, because the
Codex hook (`public/hooks/office-status-codex-hook.js`) never read token usage. That spec listed
"Native Codex token usage" as out of scope. This one covers it.

## Source data

The Codex hook payload carries `transcript_path` and `model`. The transcript is a rollout JSONL
(`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`). Its `event_msg` records of type `token_count`
carry `info.last_token_usage` for the latest model request:
`input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens, reasoning_output_tokens, total_tokens`.

Measured on 1,347 `token_count` records in 26 local rollouts (Codex CLI 0.172, 2026-12-16):

- `cached_input_tokens <= input_tokens` in every record: cached input is a subset of input.
- `total_tokens === input_tokens + output_tokens` in 1,339 records.
- The other 8 come right after a `compacted` record and carry only `total_tokens`
  (input = output = 0). This is Codex's own size of the compacted context.
- At most 15 KB followed the latest `token_count` in any file.

## Definition

- `ctx` = `last_token_usage.input_tokens`. Cached input is never added again. This is the prompt
  size of the latest request, the same quantity as the Claude meter's
  `input + cache_creation + cache_read`.
- For a record with `input_tokens` = 0, `ctx` = `total_tokens - output_tokens`, so the meter drops to
  the compacted size after compaction instead of reading 0.
- `out` = `last_token_usage.output_tokens` (reasoning included; `last_usage_includes_reasoning` was
  true in every record).
- `model` = the hook payload's `model`, else the nearest earlier `turn_context.model` within the
  read window, else null.
- Thread totals (`total_token_usage`), `token_usage_record` and `rate_limits` are not read.

## Acceptance Criteria

- AC-1: The Codex hook writes top-level `tokens {ctx, out, model}` with the definition above, in the
  shape the server already merges and the client already sanitizes.
- AC-2: The read uses the Claude hook's progressive tail (64 KB → 256 KB → 1 MB, `TOKEN_TAIL_WINDOWS`),
  never reads past 1 MB, and never throws. With no payload model it keeps widening for a
  `turn_context` within the same 1 MB bound.
- AC-3: When an event yields no usage, the hook carries the previous meter from its own status file,
  validated like `carriedTokens`. The status file is keyed by (cwd, session_id), so a new session
  never inherits another session's meter.
- AC-4: Tests built from real record shapes (anonymized) cover each AC and fail on the hook without
  this change.
- AC-5 *(changed 2026-12-23: the list showed output and the bar showed context, neither said so)*:
  each meter, for any source, says in words which number it is (bar: context size; list: last output),
  in English and Traditional Chinese. Its tooltip and screen-reader text add that it is the latest
  request of the most recently active session.

## Domain Decisions
- [DECISION] Codex ctx is `last_token_usage.input_tokens` (cached input already inside it); a post-compaction record with input 0 uses `total_tokens - output_tokens`.
- [DECISION] Only `event_msg`/`token_count` is read for usage; thread totals, `token_usage_record` and `rate_limits` are ignored.
- [CONSTRAINT] The Codex meter carries forward only from its own (cwd, session_id)-keyed status file; it is a context-size indicator, never cost or history (ADR-006).

## Constraints

- ADR-006: a context-size indicator only. No cost, totals or history.
- The hook stays a standalone CommonJS file with no new dependency; the tail reader is a copy, and a
  test pins its windows to the Claude hook's.
- No change to the status schema, server merge or UI.

## Out of scope

- Codex sessions whose hooks Codex has not trusted (no hook runs, so no meter).
- `effort` for Codex (present in `turn_context`, not requested here).

## Verification

- Tests and a real-corpus comparison cover AC-1 to AC-4 (see the work log).
- Office replay: a real rollout went through the new hook into an isolated office (own dev server,
  empty `OFFICE_STATUS_DIR`, headless Chromium). The chip showed `🪙 169k`, tooltip
  `Context: 169,070 tokens · last output 163`.
- **Not done: a live run where Codex itself invokes the hook.** Codex runs a project's hooks only
  after it trusts them, and the one-run trust bypass (`--dangerously-bypass-hook-trust`) was not
  used. Owner decision (2026-12-16): ship with the replay evidence. The first real Codex session
  after install is the live check.

## Rollback

Revert the commit. The status-file schema is unchanged; old Codex status files simply lack `tokens`.

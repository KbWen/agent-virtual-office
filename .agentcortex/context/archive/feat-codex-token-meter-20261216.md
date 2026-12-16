# Work Log: feat/codex-token-meter

## Header

- Branch: `feat/codex-token-meter`
- Classification: `quick-win`
- Classified by: `claude-opus-5-5`
- Frozen: `2026-12-16`
- Created Date: `2026-12-16`
- Owner: `claude-code side session (started by local_229a02a4)`
- Guardrails Mode: `Quick`
- Current Phase: `ship`
- Diff Base SHA: `2bdcccf`
- Checkpoint SHA: `e01c8ac`
- Recommended Skills: `none`
- Primary Domain Snapshot: `hook-integration`
- SSoT Sequence: `169`

---

## Session Info

- Agent: `claude-opus-5-5`
- Session: `2026-12-16 09:20 UTC`
- Platform: `claude-code`

---

## Task Description

Give native Codex CLI sessions the token meter Claude Code sessions have: the Codex hook reads
`last_token_usage` from the rollout transcript tail and writes `tokens {ctx,out,model}`. Spec:
`docs/specs/codex-token-meter.md`.

---

## Phase Sequence

| Phase | Status | Entered | Notes |
|---|---|---|---|
| bootstrap | done | 2026-12-16 | quick-win: one hook module + tests + spec |
| plan | done | 2026-12-16 | ctx definition measured on real rollouts first; tests-first |
| implement | done | 2026-12-16 | hook reader + carry; red → green |
| review | skipped | — | optional for quick-win |
| test | skipped | — | quick-win: evidence inline below |
| handoff | n/a | — | quick-win exempt |
| ship | done | 2026-12-16 | rebased on 7ba6413 (#281); v1.7.4 release cut in the same PR |

---

## Phase Summary

- bootstrap: classified quick-win (1 module: `public/hooks/office-status-codex-hook.js`, plus a new test file and spec). Server merge, client sanitizer and UI are unchanged; the meter already renders whatever top-level `tokens` a session file carries.
- plan: measured 1,347 real `token_count` records before deciding ctx. `cached_input_tokens` is a subset of `input_tokens`, so ctx = input (no cache addition); post-compaction records carry only `total_tokens`, so ctx falls back to total − output. Recorded in the spec.
- implement: `readLatestCodexTokenUsage` (copy of the Claude hook's progressive tail with the same windows, pinned by a parity test), `carriedTokens` mirror, carry from the session-keyed status file. The read happens before the lock.
- ship: PASS; PR #280 rebased onto 7ba6413 (#281), carries the v1.7.4 bump + CHANGELOG; SSoT seq 170 -> 171 (Spec Index + Ship History, oldest of each rotated); L2 hook-integration entry; archived to `.agentcortex/context/archive/feat-codex-token-meter-20261216.md`. Live run with Codex invoking the hook not done (owner decision).

⚡ ACX

---

## Gate Evidence

- Gate: bootstrap | Verdict: PASS | Classification: quick-win | Timestamp: 2026-12-16T09:52:22Z
- Gate: plan | Verdict: PASS | Classification: quick-win | Timestamp: 2026-12-16T09:52:22Z
- Gate: implement | Verdict: PASS | Classification: quick-win | Timestamp: 2026-12-16T09:52:22Z
- Gate: ship | Verdict: PASS | Classification: quick-win | Timestamp: 2026-12-16T10:31:21Z

---

## Evidence

- Red: `tests/codexTokenMeter.test.js` on the unchanged hook: 13 of 14 failed (`readLatestCodexTokenUsage is not a function`, `tokens` undefined in the status file). The 14th (malformed carry is dropped) passes trivially because nothing is written.
- Green: the same file 15/15, with `codexNativeHook`, `codexHookIsolation`, `codexHookContractParity`, `officeStatusCodex`, `tokenMeterContinuity` all green.
- Real corpus: hook tail read vs an independent whole-file parse over 26 local rollouts: ctx/out equal in all 19 files with usage; model equal in 18. The 1 miss is model = null when `turn_context` sits more than 1 MB above the usage line and no payload model is given (bounded by design; the payload carries `model`).
- Office replay (isolated `OFFICE_STATUS_DIR`, own vite, headless Chromium): a real rollout through the hook → `/api/status` `tokens {ctx:169070,out:163,model:"<turn_context model>"}` → chip `🪙 169k`, tooltip `Context: 169,070 tokens · last output 163 · <model>`.
- Full `npx vitest run --maxWorkers=4` at 8935e3e (after `npm run build`): 182 files passed, 1 skipped; 3161 tests passed, 3 skipped, 0 failed. Default-worker runs: see Known Risk.
- Release (owner request via the parent session): package.json + both package-lock.json root fields 1.7.3 -> 1.7.4; CHANGELOG v1.7.4 covers #281 and #280 (e01c8ac after rebase).
- SSoT: `git diff origin/main -- .agentcortex/context/current_state.md` shows only seq 170 -> 171, Last Updated, the new Spec Index line, character-roster-lore.md moved to the Spec Index Archive, the new Ship History entry and Ship-fix-seated-chair-back-2026-11-09 moved to `archive/ship-history-2026.md`. `check_ssot_caps.py`: 10/10, 30/30.

---

## Drift Log

- Gate blocks were not printed in chat at each phase entry: this side session received a fully scoped task (goal, data source, done criteria) from the parent session and went straight to measurement → tests → implementation. Receipts above record phases that did run.
- kb-consult: `knowledge_sources` declared; `task_routing` has no hook/transcript route, so no KB read.
- Live check with a real Codex run: `codex exec --dangerously-bypass-hook-trust` was denied by the permission classifier. Not worked around; replay of a real rollout used instead, real run left for the owner.

---

## Known Risk

- Live run NOT done: no run where Codex itself invoked the hook (Codex hook trust; `--dangerously-bypass-hook-trust` not used). Owner decision relayed by the parent session (2026-12-16): ship PR #280 without it, on the replay evidence above. Recorded in the spec's Verification section.
- Full suite under the current machine load: this branch 3157–3158 pass with 3–4 failures, all 5 s timeouts in `antigravityWatcher` (2–3) and `codexNativeHook` "requires valid turn ids" (1). Unchanged `origin/main` (2bdcccf) in a temporary worktree, same load: 3143 pass, the same 3 timeouts. Both files pass alone (59/59). Pre-existing and load-dependent, not from this change.
- Rollback: revert the PR's commits; the status-file schema is unchanged and old Codex status files simply lack `tokens`.

---

## Decisions

none (domain decisions live in the spec and the hook-integration L2 entry of 2026-12-16)

---

## Resume

- State: shipped in PR #280 (not merged; owner merges, tags and releases v1.7.4).
- Completed: Codex token meter in `public/hooks/office-status-codex-hook.js`, `tests/codexTokenMeter.test.js`, spec, L2 entry, v1.7.4 version bump + CHANGELOG.
- Next: after merge, owner tags v1.7.4 and creates the GitHub release; the first real Codex session with the installed hook is the live check.
- Context: installed Codex hooks (`.codex/hooks/`) update only when `agent-virtual-office setup --platform codex` is re-run.

### Read Map

- `docs/specs/codex-token-meter.md` (source data, ctx definition, ACs, verification)
- `public/hooks/office-status-codex-hook.js` (`readLatestCodexTokenUsage`, `codexUsageTokens`, `carriedTokens`, `writeEvent`)
- `docs/architecture/hook-integration.log.md` (entry 2026-12-16, feat/codex-token-meter)

### Skip List

- `public/hooks/office-status-hook.js` token reader: reference only, unchanged.
- Server merge (`src/server/scanSessions.mjs`) and client sanitizer (`src/inference/inferStatus.js`): unchanged; they already carry top-level `tokens`.

### Context Snapshot

- Codex rollout `event_msg/token_count.info.last_token_usage`: cached_input_tokens is a subset of input_tokens; post-compaction records carry only total_tokens.
- The Codex hook's status file is keyed by (cwd, session_id), so carrying the meter from it never crosses sessions.

---

## Security Findings

- The hook now reads the file named by the payload's `transcript_path` (Codex-supplied). It persists only two non-negative safe integers and a model string capped at 200 chars; non-integer or negative counts are rejected; malformed carried values are dropped. No transcript text, tool data or ids are written. The read is bounded at 1 MB and never throws. No CRITICAL/HIGH findings.

---

## Test Gate Results

- e01c8ac (rebased on 7ba6413): full run recorded below.
- Test run: `npx.cmd vitest run --maxWorkers=4` | exit: 0 | tree: 303e326168a8605c1421ed3c27fca65e0dac83f5 | at: 2026-12-16T10:32:41Z

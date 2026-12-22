# Hook Integration Decision Log

### [hook-integration][2026-04-08][main]
source_spec: docs/specs/codex-status-parity-and-done-count.md
cross_ref: docs/architecture/office-runtime.log.md

- [CROSS-REF] Claude file hooks remain the baseline external integration path and must stay backward compatible.
- [CROSS-REF] Codex CLI helper and Codex App bridge are parity extensions that emit the same normalized `office-status` payloads instead of introducing a parallel hook contract.

### [hook-integration][2026-05-29][main]
source_spec: docs/specs/desktop-notifications.md, docs/specs/idle-gap-inference.md, docs/specs/classifier-foundation.md
cross_ref: docs/architecture/office-runtime.log.md

- [DECISION] The classifier consumes the existing `task` string from `office-status` payloads as-is. No hook contract change required for v1.1.0 — MCP, Tier 3 verb routing, role overrides, workflow handoffs all parse what already arrives.
- [DECISION] Inferred statuses (`thinking`, `awaiting-approval`) are pre-registered in `classify.js` STATUS_TABLE but only produced by the local `idleGapInfer` module, never emitted by hook scripts directly. Hook authors don't need to learn the new values.
- [DECISION] `desktopNotifier` subscribes to store state, not to the hook channel. The hook fires → `applyExternalStatus` → store mutation → notifier reads the next tick. This keeps the hook contract unchanged and the notification logic testable without simulating a transport.
- [DECISION] `unknownLog` records raw hook payloads that fall to Tier 5. Repeat unknowns are the signal to extend Tier 0 — operationally, hook authors and classifier maintainers communicate via this log rather than direct schema coordination.
- [TRADEOFF] Idle-gap inference uses a 10-second polling tick rather than reacting to absence-of-events on the SSE channel. Polling is simpler and decoupled from transport, at the cost of up to a 10-second jitter before inferring `thinking` / `awaiting-approval`.
- [CONSTRAINT] OpenTelemetry GenAI semantic conventions (`gen_ai.tool.name`, `gen_ai.usage.*`) are the target for future hook payload upgrades. The classifier's `visualLabel`, MCP server::tool routing, and `unknownLog` keys are deliberately compatible with that direction.
- [FORWARD-LOOKING] AVO-101 plan-mode visualization and AVO-108 token & cost meter will require hook payload extensions. Until then they live as backlog items, not partial implementations on the existing contract.

### [hook-integration][2026-05-30][main (PR #22)]
source_spec: docs/specs/_product-backlog.md (AVO-101 / AVO-108 / AVO-102 — hook-data wave)
cross_ref: docs/architecture/office-runtime.log.md
note: RESOLVES the [FORWARD-LOOKING] deferral in the 2026-05-29 entry above — AVO-101/108/102 shipped (PR #22, squash-merged to main). The hook payload was extended as anticipated. (Routed during the 2026-06-05 doc-baseline drift sweep; the forward-looking line above is preserved as append-only history.)

- [DECISION] AVO-101 (plan-mode): `statusForPreToolUse` emits `status:'planning'` when `permission_mode==='plan'` (`public/hooks/office-status-hook.js:491`). No dedicated plan event exists, but `permission_mode` rides every tool payload.
- [DECISION] AVO-108 (token meter): the hook tail-reads `transcript_path` (a JSONL; 64 KB from end) for the latest `usage` and emits `tokens:{ctx,out,model}` where `ctx = input + cache_creation + cache_read` (`office-status-hook.js:499`). Token/cost is NOT in the raw hook payload — the transcript is the data path.
- [DECISION] AVO-102 (effort aura): the hook emits `effort.level` (low|medium|high|xhigh|max) from `event.effort.level` (`office-status-hook.js:528`).
- [CONSTRAINT] All three are ADDITIVE to the normalized office-status contract — no existing field changed; consumers ignoring planning/tokens/effort are unaffected. `transcript_path` tailing is read-only and bounded (64 KB); hook authors must not assume the full transcript is parsed. OT GenAI `gen_ai.usage.*` remains the forward target for the token-field naming.

### [hook-integration][2026-06-11][main]
source_review: docs/reviews/2026-06-11-tech-debt-audit.md
cross_ref: docs/architecture/silent-catch-policy.md

- [DECISION] Bridge page dynamic UI must avoid inline handlers and dynamic `innerHTML`. The launcher keeps the external script split (`public/bridge.html` + `public/bridge-ui.js`) so the existing CSP can block inline script without breaking controls.
- [CONSTRAINT] Hook and bridge failure handling is intentionally crash-proof, but new silent catches must follow `docs/architecture/silent-catch-policy.md`; user-visible API failures remain observable through status codes or sanitized logs.
- [CONSTRAINT] Hook hot paths must stay fast and avoid logging raw prompts, command bodies, token payloads, or local paths unless an existing sanitized diagnostic channel explicitly allows it.

### [hook-integration][2026-09-08][fix/audit-2026-09-08 (audit remediation)]
source_review: docs/reviews/2026-09-08-audit-handoff.md
source_sha: 936d92baae08f709d75c5134af183db1c667d559
cross_ref: docs/architecture/ui-rendering.log.md

- [DECISION] Every restatement of the office-status contract outside `src/utils/statusContract.mjs` is a MIRROR and must be pinned by a drift-guard test. Three mirrors had silently drifted behind AVO-101/AVO-167: `public/hooks/office-status-codex.js` (a standalone CJS script that cannot `require` the ESM contract), `public/bridge.js`, and `public/bridge-ui.js`'s identity colours. The mirrors stay -- what changed is that an unpinned mirror is now considered a defect, not a shortcut.
- [DECISION] A missing status in a mirror is not a filter, it is a MISCLASSIFICATION. `bridge.js` treated any non-whitelisted value as a task NAME, so `{ dev: 'planning' }` produced a "working" agent labelled "planning"; the codex hook DROPPED the agent outright. Both failure modes are silent and neither surfaces as an error.
- [DECISION] `server.mjs` now resolves its status directory through `OFFICE_STATUS_DIR`, matching `vite.config.js`, and announces an active override in the startup banner. The dev-server precedent deliberately scoped that variable to `configureServer` so it could not reach a built office; that claim is about the vite plugin's own registration and the browser payload (still true -- `grep -rl OFFICE_STATUS_DIR dist/` finds nothing). Extending it to the production server adds no fabrication capability, only a second way to point at the file the existing `/api/status` writer already owns.
- [DECISION] `_seq` is a MILLISECOND epoch across every transport. The shell hook had been emitting `date +%s%N` -- nanoseconds on GNU date, and a literal `"1757318400N"` on BSD/macOS. Both break consumers written against milliseconds: `scanSessions` dedups a bare status file against a slugged one inside a 2s window and expires `done` against `Date.now()`, and the client keeps a numeric high-water mark.
- [CONSTRAINT] `server.mjs` is NOT self-contained. It imports `src/server/scanSessions.mjs` and `src/utils/normalizePost.mjs`, so any packaging step that ships the server must ship that import closure. The Dockerfile runner stage did not, and every container built from it exited on `ERR_MODULE_NOT_FOUND` while the build, the tests and the smoke gates all stayed green. `tests/dockerRuntimeClosure.test.js` now walks the graph and fails when it reaches outside what the runner copies.
- [CONSTRAINT] Hand-wiring instructions are part of the contract. `bin/cli.js` registers 8 hook events; `docs/INTEGRATIONS.md` said 6 and `public/hooks/hooks-config.json` -- the file the docs tell you to paste -- omitted `PermissionDenied` and `StopFailure`, which are exactly what turn a denied tool call or a Claude-API failure into an honest `blocked` state. A hand-wired install silently lost that. Pinned to `bin/cli.js` by `tests/hookEventRegistrationParity.test.js`.
- [CONSTRAINT] Hook-authored labels must resolve language through `detectHookLang()` (`~/.claude/office-lang`, default `en`). `generic-llm-bridge.js` had hard-coded Traditional Chinese, so an English office showed Chinese status text with no way to change it.
- [TRADEOFF] The Docker runner copies `src/server` + `src/utils` (56 KB) rather than all of `src/` (1.1 MB). The narrower copy keeps app source out of the runtime image but can be outgrown by a future import -- which is why it ships paired with the import-graph guard rather than on its own.

### [hook-integration][2026-09-20][chore/vite-config-esm]
source_spec: docs/specs/vite-config-esm.md
source_sha: f49a69c

- [DECISION] The dev-server config is a native ES module (`vite.config.mjs`) importing the transport contract from `statusContract.mjs` directly; the package stays `"type": "commonjs"` so bin/ and the hooks are untouched.
- [CONSTRAINT] Build/packaging manifests that name repo paths (Dockerfile `COPY`, package.json `files`) are guarded by a test that every named path exists — both consumers drop a missing path silently, so a rename can otherwise ship a broken image or tarball with every gate green.

### [hook-integration][2026-09-27][fix/hook-robustness-privacy]
source_spec: docs/specs/hook-robustness-privacy.md
source_sha: e3199900f26649a5ccec77e0afb29068319e273c

- [DECISION] `GET /api/status` stays unauthenticated and keeps serving `activeFile`/`_cwd`
  verbatim — the default bind is loopback-only, so exposure only reaches another machine once
  the operator has already opted into `--host` (the same trust boundary the existing write-side
  warning covers); fixing the read side touches `server.mjs`, outside this branch's target files.
- [TRADEOFF] Identity-verified lock steal (owner token + mtime, re-checked after the rename) adds
  ~93-320ms measured worst-case latency under active contention in exchange for closing the
  double-steal TOCTOU; accepted since steals are already the rare, already-contended path and the
  common case (no contention) adds 0ms.
- [DECISION] Accept the move-aside/rename-back window's two residual outcomes — a bounded
  double-claim when a third acquirer races the restore, and a bounded (≤staleMs) self-healing
  zombie lock — rather than adding OS-level file locking (`flock`/`LockFileEx`) or a second lock
  primitive; both match the pre-lock baseline hazard this file exists to narrow, not a new class.
- [CONSTRAINT] The hook must never hang or add unbounded latency — every steal-path addition
  (identity check, EPERM/EBUSY retry, orphan cleanup) stays inside the existing
  `maxRetries × waitMs` budget.
- [DECISION] `WebSearch`/`Agent` privacy fixes reuse the existing generic-noun fallback labels
  (no new locale strings) rather than inventing new office-vibe copy for two tools.
- [DECISION] `bridge.js` duplicates `HOOK_ORIGIN` from `inferStatus.js` (kept in sync via a
  comment) rather than adding a bundler dependency to a standalone, no-build-step script.
- [DECISION] `saveSkillContext`'s non-atomic write is left untouched — it is a single-agent cache
  file, not the shared multi-writer `STATUS_FILE` the audit scoped `atomicWriteJson` to; folding
  it in would be an unrequested refactor of a file the audit never flagged.
- [TRADEOFF] `releaseStatusLock`'s read-token-then-`rmSync` residual (LOW #4) is documented, not
  closed with a rename-verify release — the window is narrower than the acquire-side one and its
  severity (LOW) does not currently justify the added machinery.


### [hook-integration][2026-10-20][feat/antigravity-gemini-hook]
source_spec: docs/specs/antigravity-gemini-hook-integration.md
source_sha: 79c2e869a056b6d9c3b4acc663734ffd06b1b762

- [DECISION] One feature delivers two platform-specific adapters; shared branding does not imply shared protocol.
- [DECISION] Antigravity desktop uses passive observation; Gemini CLI uses explicit project hook installation.
- [CONSTRAINT] Existing contract/scanner own the UI-facing path; no fabricated done/planning/workflow/approval signals.
- [CONSTRAINT] Identity includes platform, canonical project root and source session.
- [TRADEOFF] Bounded observation and 15s neutralization can miss silent work; honest neutral wins over manufactured freshness.
- [CONSTRAINT] Raw source text is neither persisted nor executed; fixtures are synthetic.
- [TRADEOFF] Standalone Gemini mirrors small rules under parity tests to avoid side-effectful hook imports and premature abstractions.
- [CONSTRAINT] Both server paths and packed runtime need automated evidence before delivery; unavailable live-source/platform validation stays explicitly unverified under the owner-approved delivery scope.


### [hook-integration][2026-10-21][codex/avo-199-all-quiet]
source_spec: docs/specs/avo-199-all-quiet-calm-state.md
source_sha: 41b81c7c8b9f72ec24366ab9d2d7c4e385c043ef

- Cross-reference: docs/architecture/office-runtime.log.md, AVO-199 entry dated 2026-10-21; authoritative decisions are consolidated there.

### [hook-integration][2026-10-30][main]
source_spec: docs/specs/signal-lifecycle-compatibility.md
source_sha: d53fdf27938cd3e8e9f050e64f0b6c2e08ca461b

- [DECISION] Claude and Codex producers use the existing normalized office-status transport and UI; producer files remain separate to prevent collisions.
- [CONSTRAINT] Native integrations observe events only. They do not decide approvals, modify trust/notify settings, or bypass platform consent.
- [CONSTRAINT] The native Codex adapter persists only bounded, fixed status metadata; it does not persist prompts, arguments, patches, output, transcript contents, or raw session IDs.
- [DECISION] Claude's supported lifecycle evidence includes tool/subagent work, attributable approval waits, reported failures, turn end, and session end; unsupported paths remain gaps.
- [DECISION] For a Claude branch/working-directory lane, the latest verified session owns its visible state; handoff drops the previous owner's helpers and stale roles, and stale callbacks must not revive them.
- [DECISION] Codex native status represents one root thread per session. Child events do not create office roles or finish the parent; separate producers remain isolated and merge as session representatives.
- [CONSTRAINT] Approval requires attributable lifecycle evidence; PermissionDenied is auto-mode-only, and idle/notification signals do not imply approval.
- [CONSTRAINT] Tool callback completion and Stop are not business-task success. Thinking remains an elapsed-time inference, not direct upstream evidence.
- [TRADEOFF] Keep coverage honest and partial: do not fabricate work, failure, success, approval, or unsupported cross-provider child-agent visibility.

### [hook-integration][2026-12-16][feat/codex-token-meter]
source_spec: docs/specs/codex-token-meter.md
source_sha: e01c8acd9c425b99adc2a6d1c3c173e6fb7ca7e6

- [DECISION] Codex ctx is `last_token_usage.input_tokens` (cached input already inside it); a post-compaction record with input 0 uses `total_tokens - output_tokens`.
- [DECISION] Only `event_msg`/`token_count` is read for usage; thread totals, `token_usage_record` and `rate_limits` are ignored.
- [CONSTRAINT] The Codex meter carries forward only from its own (cwd, session_id)-keyed status file; it is a context-size indicator, never cost or history (ADR-006).
- [CONSTRAINT] Scope of the 2026-10-30 rule "the native Codex adapter does not persist transcript contents": the adapter now reads the rollout transcript tail but persists only two non-negative integers (ctx, out) and a model id (string, at most 200 chars). No message text, tool arguments, output or ids from the transcript are written.

### [hook-integration][2026-12-22][fix/vite-security-v1.7.5]
source_spec: none (hotfix; backlog AVO-232 and AVO-233)
source_sha: 776fffba05dae2a0da0a086cd183d7624e547d8e

- [DECISION] The dev server watches the status dir with a non-recursive `fs.watch`, the watcher `server.mjs` already uses, and no longer adds that dir to Vite's shared chokidar watcher.
- [CONSTRAINT] Never hand the status dir to a recursive watcher. Its default is `~/.claude`, which holds every transcript: with 6,612 directories there, startup stalled for over a minute and requests timed out.
- [CONSTRAINT] Vite stays on the patched 8.2 line (`~8.2.6`) until the 8.4 one-server-per-project lock is decided (AVO-235).
- [TRADEOFF] Changes in folders below the status dir are no longer seen. Only top-level `office-status*.json` files were ever acted on, so no status is lost.

### [hook-integration][2026-12-22][claude/sharp-heisenberg-cv7r7f]
source_spec: docs/specs/who-is-waiting-wave.md
source_sha: f7316ce8e43c00e889f6288449cdd19dda68db9b

- [DECISION] Claude hook 1.2.0: `UserPromptSubmit` clears every role left `blocked` or `awaiting-approval` by an earlier turn. `Stop` clears `awaiting-approval` and keeps `blocked`.
- [CONSTRAINT] `Stop` does not clear `awaiting-approval` while a helper (subagent) is registered: the open prompt may be the helper's. `Stop` empties the helper list, so it leaves the mark `_helperApprovalOpen`, which later events of the same turn carry while a role is still waiting. Only the next prompt drops it.
- [DECISION] Every status write is stamped `_hookVersion`; a file without it counts as older than any version. `tests/officeStatusHookVersion.test.js` pins the hook file's hash to its version, so a hook edit without a version decision fails.
- [CONSTRAINT] `uninstall` removes registrations before scripts and keeps a script while any remaining hook entry names its file, on Claude Code, Codex and Gemini CLI. Anything kept or not removable is listed and the exit code is non-zero. A file is removed only when it is recognisably this tool's (name pattern, or header for the legacy `.sh`).
- [CONSTRAINT] No user-visible text may name the bare npm package `agent-virtual-office` (an unrelated package on the registry); `tests/installCommandForm.test.js` scans for it.
- [TRADEOFF] Known gaps, not measured against real Claude Code (AVO-249): a denied prompt sends no event; two helpers of one type share a role; `StopFailure` leaves a wait until the next prompt.

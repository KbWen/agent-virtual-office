# Project Current State (vNext)

- **Project Name**: Agent Virtual Office
- **Project Intent**: Build a self-managed Agent OS for Codex Web / Codex App / Google Antigravity to reduce human procedural burden and continuously lower token costs.
- **Core Guardrails**:
  - Correctness first: No claim of completion without evidence.
  - Small & reversible: Prioritize small, reversible changes; avoid unauthorized refactoring.
  - Document-first: Core logic or structural changes require a Spec/ADR first.
  - Handoff gate: Non-`tiny-fix` tasks must produce a traceable handoff summary.
- **System Map**:
  - Global SSoT: `.agentcortex/context/current_state.md`
  - Task Isolation: `.agentcortex/context/work/<worklog-key>.md`
  - Active Work Log Path: derive <worklog-key> from the raw branch name using filesystem-safe normalization before any gate checks.
  - Workflows & Policies: `.agent/workflows/*.md`, `.agent/rules/*.md`
- **Last Updated**: 2026-12-22T14:28:00Z
- **Last Verified**: 2026-12-22
- **Update Sequence**: 174
- **ADR Index**:
  - docs/adr/ADR-001-vnext-self-managed-architecture.md — vNext self-managed AI architecture
  - docs/adr/ADR-002-multi-worktree-session-design.md — multi-worktree session isolation design
  - docs/adr/ADR-003-status-source-parity-for-codex.md — status-source parity for Codex
  - docs/adr/ADR-004-no-per-frame-agent-separation.md — AVO-144 resolved by decision: per-frame separation rejected (3-lens panel); re-open conditions recorded
  - docs/adr/ADR-005-no-user-drag-to-move-agents.md — AVO-142 rejected by decision: user drag-to-move rejected (4-lens panel unanimous); position=state honesty; interaction redirected to AVO-158 Poke; re-open conditions recorded
  - docs/adr/ADR-006-no-observability-cost-dashboard-scope.md — AVO is not an observability/cost dashboard; Cancels off-mission AVO-109/113/114/116/118/119/120 + descopes AVO-108 $ remainder; conditions for opening a NEW item recorded
  - docs/adr/ADR-007-dialogue-channel-separation-and-honesty-gate.md — dialogue layer: bubble=voice / status=symbol+ring (detail→inspector, blocked=exception) + open-ended non-conclusive content rule + inter-agent honesty gate G1–G10 (reject relationship-memory); applies_to: src/systems/{roleArchetype,behaviorEngine,officeLife,contextBubble}, src/components/{AgentCharacter,BehaviorBubble}, src/locales/*.json
  - docs/adr/ADR-008-no-fabricated-need-ambient-honesty.md — ambient/companion honesty rule: no fabricated need/engagement/emotional-state (N1–N7 checklist: anti decay/streak/loot-for-time-open; pet hides on blocker incl. awaiting-approval; no unbound decorative channel; degrade to honest neutral; real-clock-only variety; no engagement notification); consolidates ADR-004/005/006/007; closes backlog AVO-166
  - docs/adr/ADR-009-no-in-repo-portable-core-extraction.md — portable status-core extraction stays OUT of AVO (deferred to a clean-room NEW repo; AVO untouched, unpublished). `codex/product-action-strip` PR #195 Phase-1 UI polish ships; Phase-2 in-repo package API (34 subpaths / .mjs mirrors / manifest) parked-not-merged. YAGNI/REDUCE + no npm consumer + 88-byte bundle headroom; preserves Phase-2 findings F1–F9 for the future extraction (F1/F4 honesty-critical). Re-open: a concrete consumer project is ready to depend on the core
  - docs/adr/ADR-010-atomic-door-route-claims.md — AVO-187 shipped atomic full-route physical-door claims with FIFO fairness and fenced lifecycle; extends ADR-004; applies_to: movementSystem, store, AgentCharacter, doorway tests and soak
  - docs/adr/ADR-011-signal-driven-planning-location.md — Accepted 2026-10-19: narrowly scoped real-planning location intent; applies_to: planningPod/store/movementSystem/AgentCharacter
  - .agentcortex/adr/ADR-001-vnext-self-managed-architecture.md — framework scaffold mirror of ADR-001
- **Active Backlog**: `docs/specs/_product-backlog.md`
  - **As of 2026-12-22 (v1.8.0)** the backlog file is the count of record: 32 open rows after the v1.8.0 "who is waiting" wave (18 rows shipped, AVO-229 and AVO-203 closed, AVO-249 to 253 and 255 to 266 open from that day's reviews and end-to-end run; AVO-222's measurement step is next).
  - **As of 2026-12-22** (earlier that day): 26 open rows after the v1.7.5 hotfix of that day (23 after the tidy, plus AVO-234 to AVO-236 found while fixing AVO-232 and AVO-233; order of work and owner decisions are at the top of the file; delivered rows and the 2026-06-19 sections were rotated to `_shipped-log.md`). AVO-201 is In Progress (runtime merged behind `offHoursEnabled=false`, owner capture approval pending); AVO-222 (status from session logs) is the proposed next large item. The 2026-06-15 line below is history.
  - **As of 2026-06-15 cleanup** — **no-"Deferred" hygiene rule**: every item is DO / REFINE / CLOSE, never parked. **3 open on-mission items**: AVO-160 (sprite-asset pipeline, P3) · AVO-124 (sprite cosmetics, P3) · AVO-141 (comms rail optimization, P2). 54 Done/Shipped rows rotated to `_shipped-log.md` (AVO-101+ wave). **11 items Cancelled**: 7 off-mission per **ADR-006** (cost/observability/analytics out of scope) + AVO-142/144 (rejected by ADR-005/004) + AVO-112 (eureka cascade — honesty flaw: real eureka can't cluster in 10s) + AVO-137 (density-layer — glance-default already shipped, zen far-view not a target). Drift reconciled: AVO-147 stale-"In Progress"→Done, AVO-120 stale-"Pending"→Cancelled. The highest next-value work (sprite ART, dialogue/text 台詞文字) is intentionally **unticketed** until scoped — do not backfill busywork (REDUCE-not-add). Pre-AVO historical notes below retained for provenance only.
  - 15 features across 5 themes (historical, pre-AVO): 辦公室生命感、資訊密度、互動性、整合延伸、視覺升級
  - **Done (branch `fix/agent-inspector-hooks-crash`, 2026-04-02)**:
    - #10 smart file routing (fileToRole in hook)
    - #11 multi-worktree (session slug files, 1-per-session merge)
    - #12 webhook endpoint (/api/event, 11 events + custom)
    - Designer character (pink female, design corner, poetic bubbles)
    - Skill-aware hooks: Stop/UserPromptSubmit/subagent skill context
    - Compound skill routing (eng_review→arch, ceo-review→gate, etc.)
    - Review P0/P1 fixes (event validation, project scoping, dead cache)
    - AgentCortex upgraded to v5.4.0
  - **Done (branch `claude/condescending-raman-1e48a0`, 2026-05-16)**:
    - #1 角色成長系統 — deskItemCount daily reset, 4-level growthLevel(), % 6 bug fixed, shouldCount gate
    - #7 可點擊辦公室物件 — all three objects clickable (coffee machine→tea-break, whiteboard→eureka, deploy button→deploy-success); shipped in v0.10 (5b79616), closure-documented 2026-05-16
  - **Done (branch `main`, 2026-05-29)**:
    - #6 底部效能指標 — `dailyBlockedLedger` transition counter parallel to `dailyDoneLedger`; ControlPanel Full + Panel chip `✓N / ✗M` with i18n + sr-only + tooltip
    - #14 天氣系統 — `moodToWeather()` pure mapping + `WeatherOverlay` SVG (rain/cloudy/thunderstorm); WallWindow weather prop wired to `store.mood`; reducedMotion drops animations; lightning capped 0.35/5s for photosensitivity safety
    - #15 白板手寫動畫 — confirmed pre-existing (`PixelOffice.jsx:169` `WhiteboardAnimation`); closure-documented at #14 ship time (similar to #7 pattern)
    - **#A1 classifier foundation** — pure module `src/systems/classify.js` (Tier 0 builtin + Tier 3 W3C verb + Tier 4 MCP namespace + Tier 5 unknown) with 90 unit tests; standards-aligned (W3C Activity Streams 2.0 / OpenTelemetry GenAI / MCP spec per panel discussion). Foundation only — downstream wiring is #A2.
    - **#A2 classifier wiring** — `store.applyExternalStatus` now falls back to `familyToBehavior(classifyTask(task).family)` for non-built-in tasks; `moodToWeather` delegates to `classifyMood(mood).family`. Bash/Read/Grep/Glob keep byte-identical behavior (regression-tested); MCP / verb-classified / unknown tasks now get family-appropriate animations (`writeFile`→writing-notes, `authenticate`→shield-verify, `dispatchJob`→gantt-chart, etc.). Bundle +6 KB raw / +2.4 KB gzip.
    - **#A2.1 role-aware classifier** — added `classifyRole`, `classifyWorkflow`, `decideBehavior` 4-priority resolver (status > workflow > role > family-default). Drove `store.applyExternalStatus` to use it. Same tool now produces different animations based on role + active workflow phase: `qa+Bash`→magnifier, `ops+Bash`→deploy-button, `gate+Bash`→shield-verify, `designer+Edit`→whiteboard, `pm+Write`→gantt-chart, `dev+Bash` during `/test`→magnifier, `dev+Bash` during `/ship`→deploy-button. dev role keeps zero overrides → all prior tests stay green. Driven by feedback "don't classify too casually" (saved as memory).
    - **#A3 unknownLog (self-improving classifier)** — `src/systems/unknownLog.js` aggregates Tier 5 unknown task/status/mood/role/workflow raws into dev-mode buckets (capped 200/kind). Exposes `window.__office_unknownLog` + `window.__office_logUnknowns()` for DevTools inspection. Production: zero-cost via `import.meta.env.PROD` gate. LangSmith-style — high-frequency unknowns reveal what needs Tier 0 promotion.
    - **#8 桌面通知** — `src/inference/desktopNotifier.js` 5s-poll loop; fires browser Notification when an agent stays blocked ≥30s + tab hidden + permission granted. Per-episode dedupe via `office-blocked-<id>` tag; transition out of blocked resets dedupe. ControlPanel 🔔 button requests permission on user gesture. Full i18n in en + zh-TW.
    - **#C idle-gap inference** — `src/inference/idleGapInfer.js` closes Pixel Agents' admitted heuristic gap. Conservative thresholds (working+45s gap → thinking; blocked+90s gap → awaiting-approval) injected back through `applyExternalStatus(source: 'idle-gap-infer')` so they pass through `decideBehavior` + `classifyStatus`. Inferred statuses already pre-registered in classify.js STATUS_TABLE since #A1. lastUpdatedAt stamped via zustand subscription on status/task signature changes only (not position ticks).
    - **2 follow-up fixes from spawned chips** — (a) moodEngine `pushEventBatch([])` now strict no-op (`if (added > 0)` gate) so empty batches can't accidentally flip mood→idle; (b) classifyTask Tier 4 (MCP namespace) now bubbles the inner verb's family up — `mcp__notion__create_page` → CREATE → writing-notes, `mcp__notion__delete_page` → DELETE (high severity), `mcp__atlassian__search_*` → SEARCH → research. EXTERNAL fallback retained for MCP tools with no inner verb match.
    - **#27 CSP compatibility** — weather `@keyframes` moved from inline `<style>` (CSP violation under strict `style-src 'self'`) to bundled `src/index.css`. Production JS now has 0 `@keyframes`. README troubleshooting expanded with CSP guidance.
    - **Session wrap-up** — backlog rotated (73 shipped items moved to `docs/specs/_shipped-log.md`); fresh backlog with 15 new AVO-101..AVO-115 items (Plan-mode viz, handoff arrows, token meter, MCP tool inventory, OT GenAI export, etc.); `CHANGELOG.md` summarising the whole session; README architecture tree + tech highlights refreshed with new modules (classifier, desktopNotifier, idleGapInfer, weather overlay); WeatherOverlay clipPath `<defs>` wrappers removed (12→1 DOM nodes saved during active weather).
    - **AVO-105 handoff arrows** — `src/inference/workflowHandoff.js` watches `activeWorkflow`; on 7 mapped phase transitions (`/spec-intake→/spec`, `/spec→/plan`, `/plan→/implement`, `/implement→/test`, `/implement→/review`, `/test→/review`, `/review→/ship`) fires `addHandoff(from, to, {subtle: true})`. `FlyingDocument` gained `subtle` prop — workflow handoffs render the calm variant (no sparkle, 60° rotation, no scale pulse) per "畫面清楚好懂、不過分花俏" brief; organic officeLife handoffs (subtle: false) keep the original flashier 360° + sparkle. Re-entrant bug caught in live preview (zustand sync subscription) and pinned as test.
    - **AVO-103 tool inventory label** — `AgentCharacter.jsx` `TaskLabel` SVG component subscribes per-agent to `externalStatus[id]?.task` and renders `classifyTask(task).visualLabel` in a 7px monospace pill at y=-29 (below name tag, above head). Built-ins show concise names (`Bash`, `Read`, `Edit`, `Notebook`, `Plan`); MCP tools collapse via inner-verb bubble-up (`mcp__notion__create_page` → `notion::create`). Live-verified during implementation against real Claude Code hook events: dev showed `Claude_Preview::preview_eval` for an MCP tool call, ops showed `Bash` for shell commands, qa/designer showed `Edit` for file edits.
    - **Session closure** — final retro at `docs/reviews/2026-05-29-session-retro.md` (snapshot, not authoritative). 27 commits ahead of `origin/main`, 0 behind. `main` branch is the canonical state; `_product-backlog.md` lean (14 items: AVO-101..AVO-115 minus done + #20 deferred); `_shipped-log.md` holds 73 prior shipped rows; vitest 960/960; build 887ms clean. All work-log archives in place + INDEX.jsonl up to date. Push to origin pending human confirmation.
  - **Branch status**: All feature branches closed/merged. main is HEAD.
- **Spec Index**:
  - [office-runtime] docs/specs/who-is-waiting-wave.md [Shipped] [Updated: 2026-12-22] *(v1.8.0: stale blocked/awaiting cleared by the next prompt and at Stop (hook 1.2.0, helper-aware); `Name (branch)` everywhere; waiting agents first in the bar, clickable counted strip, tab-title count; first-run hint and hook-outdated notice from `/api/health`; `--help`/`--version`, safer uninstall, GitHub install form in every message; one shared status-file sweep; AC-17 watcher half withdrawn)*
  - [hook-integration] docs/specs/codex-token-meter.md [Shipped] [Updated: 2026-12-16] *(v1.7.4: native Codex sessions show the token meter; ctx = last_token_usage.input_tokens (cached input is a subset, never added again), post-compaction total - output; same progressive tail as the Claude hook; persists only ctx/out integers + model id; live run with Codex invoking the hook not done, replay evidence by owner decision)*
  - [hook-integration] docs/specs/desktop-worktree-launch-identity.md [Shipped] [Updated: 2026-12-16] *(each Claude desktop worktree session records its checkout once on its first event (office-session-launch/<owner hash>.json) and keeps its own status file; ADR-002 amendment (2); unreadable record -> event skipped, never the main file)*
  - [hook-integration] docs/specs/worktree-identity-and-token-continuity.md [Shipped] [Updated: 2026-12-16] *(v1.7.3: server same-repository worktree matching (ADR-002 amendment), token tail widening and same-session token/effort carry; hook-side desktop worktree identity withdrawn under the 2-strike rule and deferred)*
  - [ui-rendering] docs/specs/avo-207-pixel-walk-cycles.md [Shipped] [Updated: 2026-11-14] *(AVO-207 increments 1-2; increment 2: all eight roles walk -- Arch/Dev single-frame cycles (+ near/far tone fixes), PM/QA/Ops/Designer/Gate from 2x2 walk sheets uniformly scaled to master height; vertical walking reuses the side cycle; halo rule. Increment 1: Pixel walk cycle for Res (right frames, mirrored left, front master for up/down + reduced motion) and the raw-frame derivation recipe scripts/pixel_walk_derive.py; other roles join as data after review)*
  - [ui-rendering] docs/specs/phased-pixel-character-refresh.md [Shipped] [Updated: 2026-11-09] *(AVO-160 [chair back 2026-11-09]: optional Classic/Pixel appearance — 8 masters, atomic preload, seated back view while working, honesty-gated signature poses, visitor routes on shared navigation; gait frames continue in AVO-207)*
  - [hook-integration] docs/specs/signal-lifecycle-compatibility.md [Shipped] [Updated: 2026-10-30] *(Claude/native Codex lifecycle parity, truthful source/subagent retirement, safe installation and privacy; v1.6.14)*
  - [ui-rendering] docs/specs/cozy-interactions.md [Shipped] [Updated: 2026-10-24] *(AVO-206: scene gestures, duration star, decorated postcard and CSP-safe preview/Blob export; owner-authorized agent validation; code 5a08b58)*
  - [office-runtime] docs/specs/avo-199-all-quiet-calm-state.md [Shipped] [Updated: 2026-10-21] *(AVO-199: honest observed-idle calm; visual acceptance and automatic gates passed; enabled)*
  - [hook-integration] docs/specs/antigravity-gemini-hook-integration.md [Shipped] [Updated: 2026-10-20] *(AVO-198: passive Antigravity observer and separate Gemini CLI hooks; owner-approved live-validation limits documented)*
  - [maintenance] docs/specs/engineering-audit-remediation.md [Shipped]  *(2026-09-24 audit remediation: dev server monotonic clock parity F-01, bridge UI planning/awaiting-approval toggles F-05; 2026-09-26 server-hardening wave: malformed-request crash guard, SSE heartbeat/client cap, Host-header DNS-rebinding allowlist, vitest CVE bump; 2026-09-26 dev-server-parity wave: file-watcher fallback root-scoping + `.claude`-segment fix, STALE_MS-based overwrite window, add/unlink SSE watch, dev CORS parity, LAN/no-token warning parity; 2026-09-27 follow-ups: `OFFICE_ALLOWED_HOSTS` also governs the dev server via shared `src/utils/hostAllowlist.mjs`, render-smoke exit-race teardown)*
  - [ci-infra] docs/specs/sim-soak-gate.md [Shipped]  *(AVO-157 — nightly world-invariant soak: teleport/stack/frozen/off-floor; test-the-test 11 pins)*
  - [ci-infra] docs/specs/avo-190-soak-target-identity.md [Shipped]  *(AVO-190 — fail-closed AVO identity preflight for soak and overlap recorder targets)*
  - [ci-infra] docs/specs/avo-189-reachable-raf-watchdog-diagnostic.md [Shipped]  *(AVO-189 — first proven focused lost-chain restart is observable)*
  - [data-path] docs/specs/avo-188-abort-movement-in-place.md [Shipped]  *(AVO-188 — aborted walks stop at rendered truth without stale motion or teleporting)*
  - [office-runtime] docs/specs/standing-overlap-deconfliction.md [Shipped]  *(AVO-156 — standing-stack五層根因: isWalking lifecycle + door jitter + journeyTarget + ellipse spacing + arrival nudge; live A/B 12→0 events)*
  - [office-runtime] docs/specs/avo-187-temporal-doorway-claim.md [Shipped]  *(AVO-187 — atomic full-route physical-door claims; FIFO, fencing, lifecycle release, all-door forced evidence)*
  - [ui-rendering] docs/specs/shareable-daily-card.md [Shipped]  *(AVO-115 / #31 — cozy pixel-art postcard share card; weather/mood hero + 1 number + warm caption; client-side canvas→PNG, opt-in ⚙ Share; honest (no event counting — Option C, derived from done+mood); store.js untouched)*
  - [ui-rendering] docs/specs/poke-acknowledge.md [Shipped]  *(AVO-158 — Poke / acknowledge micro-interaction (Model A, layered on existing click); honest in-place bob + real-status quip; ZERO position/status write; replaces rejected AVO-142 per ADR-005)*
  - [office-runtime] docs/specs/blocked-reason-tags.md [Shipped]  *(AVO-110 / #29 — honest-narrow blocked-reason badge; reasonCode contract)*
  - [office-runtime] docs/specs/recurring-failure-detection.md [Shipped]  *(AVO-117 — recurring blocked-reason detection; downstream of AVO-110)*
  - [data-path] docs/specs/status-field-schema-unification.md [Shipped] [Updated: 2026-06-14 — #122 runtime mirror eliminated → statusContract.mjs single source]  *(AVO-146 / hardening-wave H2 — AGENT_CARRY_FIELDS canonical schema; 9-site map; drift-guarded)*
  - [hook-io] docs/specs/hook-status-write-lock.md [Shipped]  *(#20 / hardening-wave H3 — bounded-wait RMW lock; multi-process proof)*
  - [office-runtime] docs/specs/structured-error-reasons.md [Shipped]  *(AVO-148 / hardening-wave H5 — event-driven permission-denied / api-rate-limit / api-auth-failed)*
  - [ci-infra] docs/specs/npm-pack-install-smoke.md [Shipped]  *(AVO-151 / stability-wave W3 — pack→install→setup/hook/boot smoke gate)*
  - [ci-infra] docs/specs/transport-spine-e2e.md [Shipped]  *(AVO-150 / stability-wave W2 — 19-case real-server API e2e; HOME-override isolation)*
  - [game-feel] docs/specs/cozy-micro-interactions.md [Shipped]  *(AVO-125 / chill-fun wave — night desk-lamp halos beneath the status layer; status-tinted monitor glow DROPPED on honesty (desk-fixed glow vs walking agents))*
  - [game-feel] docs/specs/ambient-soundscape.md [Shipped]  *(AVO-122 / chill-fun wave — off-by-default 0-KB procedural Web Audio; clatter∝teamPulse (silent@0) + double-gated rain; coffee gurgle DROPPED on honesty (tea-break is a clock event))*
  - When reading specs: only open files tagged with the current task's module.
  - Older `[Shipped]` index lines are in `## Spec Index Archive` at the bottom of this file. Spec bodies stay in `docs/specs/` — only index lines rotate.
- **Canonical Commands**:
  - `/spec-intake`: Import external specs (from other LLMs, documents, or natural language). Handles large product specs via decomposition. Runs before `/bootstrap`.
  - `/bootstrap`: Task initialization & classification freeze.
  - `/plan`: Define target files, steps, risks, and rollback.
  - `/implement`: Execute implementation only when `IMPLEMENTABLE`.
  - `/review`: Check AC alignment & scope creep.
  - `/test`: Report test coverage via Test Skeleton.
  - `/handoff`: Output resumable state summary (mandatory for non-tiny-fix).
  - `/decide`: Record key decisions with reasoning to prevent cross-session re-derivation.
  - `/test-classify`: Auto-select test depth and evidence format based on task classification.
  - `/ship`: Consolidate evidence and update/archive state.
  - `ask-openrouter`: [OPTIONAL] External model delegation (natural language or `/or-*` commands). See `.agent/workflows/ask-openrouter.md`.
  - `codex-cli`: [OPTIONAL] Codex CLI delegation. See `.agent/workflows/codex-cli.md`.
- **References**:
  - `AGENTS.md`
  - `.agent/rules/engineering_guardrails.md`
  - `.agent/rules/state_machine.md`
  - `.agentcortex/docs/CODEX_PLATFORM_GUIDE.md`
  - `.agentcortex/docs/guides/token-governance.md` *(manual-only — do NOT auto-read during bootstrap or phase entry)*
  - `.agentcortex/docs/guides/context-budget.md` *(manual-only — do NOT auto-read during bootstrap or phase entry)*

> [!NOTE]
> This file is the Single Source of Truth for global project context only.
> Do not store per-task progress here; write progress to `.agentcortex/context/work/<worklog-key>.md`.

## Global Lessons (AI Error Pattern Registry)
>
> Structured format:
> `- [Category: <tag>][Severity: <HIGH|MEDIUM|LOW>][Trigger: <normalized-trigger>] <lesson>`
>
> `/implement` reviews active HIGH-severity lessons before code changes. `/retro` may append new structured entries via guarded write.

- [Category: global-memory][Severity: MEDIUM][Trigger: archive-handoff][prev: GENESIS] Branch-local lessons are lost after archival. Use the Global Lessons registry for repeatable patterns that should survive work log rotation.
- [Category: format-safety][Severity: HIGH][Trigger: apply-patch-line-numbers][prev: 80ca8332] Do not copy line numbers from view tools into edits; they corrupt file patches.
- [Category: path-safety][Severity: HIGH][Trigger: bulk-rename][prev: fdff36cc] Validate for accidental double-prefix replacements like `agentcortex/agentcortex/...` immediately after bulk path rewrites.
- [Category: wrapper-validation][Severity: MEDIUM][Trigger: wrapper-validation][prev: b02467e3] Wrapper checks should assert behaviorally equivalent path construction, not only one literal path string.
- [Category: shell-portability][Severity: MEDIUM][Trigger: cross-platform-validation][prev: c093febc] Cross-platform validation entrypoints should prefer portable `grep`-style checks over environment-specific `rg` assumptions.
- [Category: worklog-contract][Severity: HIGH][Trigger: branch-normalization][prev: 7d3ebcee] Resolve filesystem-safe work log keys from raw branch names before gate checks; missing active logs are recoverable, but missing evidence is not.
- [Category: patch-fallback][Severity: LOW][Trigger: apply-patch-instability][prev: 0d81c21e] When `apply_patch` is unstable on this Windows workspace, use tightly scoped whole-file rewrites only for new or text-only files, then immediately re-verify with `git diff --check`.
- [Category: detector-validation][Severity: MEDIUM][Trigger: integrity-baseline][prev: bcf3b211] Validate new integrity checks against real repo bytes before baselining, or pure-LF files may be misclassified as mixed EOL.
- [Category: shell-dependency][Severity: HIGH][Trigger: validation-runtime-dependency][prev: 18be92af] Cross-platform validation entrypoints must not add new hard runtime dependencies unless the migration path is documented.
- [Category: path-separation][Severity: HIGH][Trigger: framework-path-migration][prev: b8dcf50e] Downstream-facing artifacts such as specs and ADRs must stay in project-visible `docs/` paths, not hidden framework directories.
- [Category: review-process][Severity: LOW][Trigger: multi-role-review][prev: a9f0a54f] Different reviewer personas catch different failure classes; multi-role review is useful for high-risk template changes.
- [Category: guard-placement][Severity: HIGH][Trigger: write-path-guard][prev: d5689fc7] Place guardrail rules where all relevant classifications read them, not only in documents that some tiers skip.
- [Category: packaging][Severity: MEDIUM][Trigger: dependency-presence-check][prev: 9da72f26] An installed package's CLI launcher must detect its own runtime deps via `require.resolve(dep, {paths:[root]})` (honors npm hoisting to a parent node_modules), not `fs.existsSync(root/node_modules/<dep>)` — the latter always misses hoisted deps and re-runs `npm install` on every launch.

- [Category: verification][Severity: HIGH][Trigger: green-tests-hide-defects][prev: 0d9a1cd6] A full green suite + clean build can still hide HIGH correctness/honesty defects: a fresh adversarial reviewer (review.md freshness invariant — diff+spec only, no implementer rationale) caught a regex word-boundary that leaked colon/dot-suffixed inputs AND a 4th/5th data-path whitelist silently dropping a new field, both invisible to 1385 passing tests. For truth/data features: a fresh reviewer is mandatory, and 'trace the new field through EVERY normalizer/whitelist' must be an explicit review item.
- [Category: honesty-design][Severity: MEDIUM][Trigger: adversarial-reason-taxonomy][prev: 6dcab086] When designing a classifier/taxonomy that asserts meaning to users, run an adversarial honesty audit per proposed category BEFORE building — it refuted 6 of 7 candidate reasons here (over-claiming a specific cause from a coincidental signal). Default every category to refuted/unknown until a real observable signal proves it; ship the honest 'unknown' floor as the load-bearing default (mirrors the pet hide-on-blocker guarantee).
- [Category: text-integrity][Severity: MEDIUM][Trigger: append-existing-file-eol][prev: 9672c90b] Appending to an existing tracked file via a bash heredoc (cat >>) writes LF lines; if that file is CRLF in the working tree it becomes mixed-EOL and fails validate.sh text integrity. Prefer the Edit tool (preserves EOL) or normalize the whole file to one EOL after appending.
- [Category: gate-chain][Severity: MEDIUM][Trigger: gate-receipt-ordering][prev: 6c281ae5] validate.sh parses Work Log Gate Evidence receipts in FILE ORDER, not by timestamp. Inserting a missing receipt (e.g. bootstrap) out of phase order triggers illegal gate phase progression even when its timestamp is earlier. Always place receipts in bootstrap, plan, implement, review, test, handoff, ship order.
## Protected Surfaces (layout/movement/scale-critical — DO NOT casually edit)

> These have caused repeated visual regressions. `preview_screenshot` is BROKEN here and `preview_eval`
> CANNOT reach the running app's store (module duplication) — so an AI **cannot see pixels**. Before
> changing ANY of these, verify by `getBoundingClientRect`/computed-font measurement across window
> sizes AND get OWNER VISUAL CONFIRMATION. Never claim a visual change "works" from code/tests alone.

- **Office viewBox `0 0 800 560` + width-fill layer** (`PixelOffice.jsx` svgElement: `aspect-ratio:800/560`, center, clip) — the responsive proportion. Owner requires fill-width, no L/R whitespace, no crop of agents. Changing risks re-breaking proportions.
- **`movementSystem.js` agent coordinates / HOME_POSITIONS / MEETING_CHAIRS / event gather spots** (`officeLife.js` EVENT_HANDLERS) — hardcoded. Tight gather spots caused an all-agent pile-up (sprites stack → SVG occlusion hides the lower one). NOW the store (`setMultipleAgentGroupEvents`/`setAgentGroupEvent`) runs every `groupTarget` through `clampToFloor` + `avoidOverlap` (≥`MIN_AGENT_DIST`) so participants can't stack — guarded by `tests/agentSeparationInvariants.test.js`. Keep that deconfliction; don't bypass it by writing `groupTarget`/`position` directly elsewhere. NOTE: there is still NO per-frame separation in free movement (agents pass through each other in transit — AVO-144).
- **`LABEL_SCALE_MAX = 1.5`** (`AgentCharacter.jsx`) — POINT-2-tuned so active name tags don't collide. Raising it improves small-dock readability but risks label collision — owner's call, verify collisions by measuring label rects at a small window.
- **`officeLife.js` event cadence** — real-seed triggers are GLOBAL-cooldown-gated to stay rare (calm-tech); do NOT seed all-gather events (e.g. `standup`) off frequent signals (SubagentStart) — that froze the office in perpetual gathering.
- **A green sim-soak does NOT mean movement is healthy.** Preserved here because the ship entry carrying this warning was rotated to `archive/ship-history-2026.md` on 2026-08-16, and archived entries are not auto-read at bootstrap. For 32 runs the soak's stack data was *uninterpretable, not merely false-red*: the rig injected ~22 spurious 3s freezes per 150s AND released the journey claim (the only anti-stack mechanism) ~22x per 150s, so a real stack was indistinguishable from a manufactured one. The 2026-07-16 fix repaired the GATE, not the office — it means we can finally measure, not that movement is fine. Full account: archived `Ship-fix-soak-gate-2026-07-16`.
- **Verification reality**: behavioral correctness = the **test suite** (vitest = real modules, no dup). Pixel/visual correctness = **owner only**. `preview_screenshot` must NOT be relied on (hangs).

## Ship History

### Ship-claude-sharp-heisenberg-cv7r7f-2026-12-22
- Feature wave and release v1.8.0 (#285), "who is waiting on you": hook 1.2.0 clears a stale blocked or awaiting-approval role on the next prompt and clears awaiting-approval at Stop unless a helper may still hold the prompt (AVO-237); inferred updates no longer extend expiry (AVO-244); `Name (branch)` at every naming site (AVO-223); bar order and status words (AVO-238); clickable, counted, scrolling strip (AVO-239); tab-title count (AVO-246); Help popover and feed-button stacking (AVO-226, 247); list-view feed (AVO-224, 240); first-run hint and hook-outdated notice from new `/api/health` fields (AVO-243, 227); CLI help/version/unknown command, uninstall safety on three platforms, GitHub install form in every message (AVO-242, 228, 241); one shared status sweep (AVO-234 with 229); Antigravity quiet when absent (AVO-245); README updates (AVO-248); AVO-231 wording half. Added after an end-to-end run (installed hook, default launch, browser): an agent waiting for approval keeps the waiting behaviour and its place instead of being taken over by the ambient behaviour schedule (AC-20), and list-view cards state blocked or waiting-for-approval in words, blocked first (AC-21). Version 1.8.0 in package.json and both lockfile fields; CHANGELOG entry tells users to run setup again.
- Verification: 207 files / 3437 tests passed; build and bundle budget PASS (+3.45%); render, panel and pack smoke PASS (render and panel run with the container's Chromium through a local preload, since the repo's Playwright build does not match it); validate fail=0. End-to-end, hook to screen, in English and Traditional Chinese: 32 steps passed after the two fixes above. Eleven independent review passes: nine NOT READY, each finding fixed with a failing-first test; PASS on the wave and PASS on the end-to-end fixes; captures in docs/reviews/2026-12-22-who-is-waiting/. Not verified: the owner's approval of the look (design stays draft); real Claude Code event order around background subagents (synthetic events only); one reviewer's manual run of documented CLI forms (blocked by its sandbox, covered by tests). Merge, tag and GitHub Release are recorded externally, not assumed here. No npm publication.
- Backlog: 18 rows shipped; AVO-229 and AVO-203 closed; the AC-17 watcher change was reverted and stays open as AVO-231 part 2; AVO-255 to 266 added; AVO-250 held behind AVO-222's measurement by roundtable decision; 32 open rows.

### Ship-fix-vite-security-v1.7.5-2026-12-22
- Hotfix and release v1.7.5 (#284): Vite 8.2.4 to 8.2.6 past the critical dev-server advisory GHSA-p4f5-76q4-ffq7 and Vitest 4.1.11 to 4.1.12 (`npm audit` reports 0), held on the 8.2 line because Vite 8.4 allows one dev server per project folder (AVO-235); the dev server now watches the status dir with a non-recursive `fs.watch` instead of Vite's recursive watcher (AVO-233, a startup stall on a large `~/.claude`, found while verifying the update); version 1.7.5 in package.json and both lockfile fields; the CHANGELOG entry covers this PR and the #283 wave.
- Verification: 189 files / 3236 tests passed with two workers (four-worker runs on a CPU held at 100% by another process failed one to three timing tests, a different set each run, each green alone: AVO-236); build and bundle budget PASS (+1.87%); render, panel and pack smoke PASS; real status dir probe before and after (listening 25.8 s to 1.3 s, longest event-loop stall 62.8 s to 1.1 s) and 60 SSE pushes in 45 s after; test F-5 fails on the old code. Merge, tag and GitHub Release are recorded externally, not assumed here. No npm publication.
- Backlog: AVO-232 and AVO-233 shipped; AVO-234 (the default launch never prunes status files), AVO-235 and AVO-236 added; 26 open rows.

### Ship-claude-hopeful-mahavira-1c200c-2026-12-22
- Feature wave: AVO-201 runtime behind `offHoursEnabled=false` (quiet night/weekend blinds clipped inside each window, softer room glow, OVERTIME chip only with fresh real work; flag off is today's office); AVO-215 inspector header name cut by measured width before the close target; AVO-216 Activity Feed bounded above the control bar including its "Waiting on you" strip; review of v1.7.1..v1.7.4 fixed Ctrl/Cmd/Alt chords acting as office shortcuts (AVO-218), key-repeat re-poking a focused agent (AVO-219) and load-sensitive test timeouts plus a non-portable tar call (AVO-220); AVO-221 recorded.
- Verification: 189 files / 3235 tests passed, build and bundle budget PASS (+1.91%); headless Chrome before/after measurements for AVO-215/216 and `scripts/verify-off-hours.mjs` over 4 views x 4 scenarios (docs/reviews/2026-12-22-wave/). Not done: owner approval of the off-hours look (very faint at normal size), flag enablement, merge and release are not assumed here.
- Backlog: a second review sweep added AVO-222 to AVO-231; 23 shipped rows and three finished sections rotated to the shipped log; AVO-163 and the AVO-184 remainder closed; AVO-168, 170 and 181 refined into open rows.

### Ship-feat-codex-token-meter-2026-12-16
- v1.7.4 release cut (PR #280): native Codex sessions show the token meter (ctx = input_tokens incl. cached; post-compaction total - output; same 64 KB -> 1 MB tail; same-session carry), plus the CHANGELOG for #281 (desktop worktree sessions get their own status file). package.json + both lockfile root fields 1.7.3 -> 1.7.4.
- Verification: 15 new tests (13/14 red on the old hook); ctx/out equal an independent parse in 19/19 real rollouts; isolated office replay of a real rollout shows the meter. Not done: a live run with Codex invoking the hook (owner decision: ship on replay evidence). Full suite and validator: see the archived log.

### Ship-claude-kind-tesla-dcd5c1-2026-12-16
- Desktop worktree sessions get their own status file: the hook records each session's checkout once (first event, keyed by owner hash) and never re-derives it; mid-session cd/EnterWorktree, fork, resume and transcript content cannot move it. Follow-up to the identity withdrawn from v1.7.3.
- Verification: 3168 passed / 3 skipped; 22 spawned-hook tests on real worktrees (fail when the record is bypassed); live replay of two running desktop sessions -> two files; 2 fresh adversarial reviews, no identity hole.

### Ship-claude-strange-greider-1a78c7-2026-12-16
- v1.7.3: server same-repository worktree matching (CLI worktree sessions visible), token tail widening (8/300 -> 0/300 misses) and same-session token/effort carry incl. Stop/StopFailure. Hook-side desktop worktree identity withdrawn after 3 review rounds (2-strike); follow-up recorded in the spec.
- Verification: 3146 passed / 3 skipped, build + budget (+1.38%), pack smoke 5/5, live repo checks; validator before merge.

### Ship-codex-agent-signals-172-2026-12-04
- v1.7.2 fixes native hook visibility in linked projects, keyboard repeat (AVO-214) and confirmed inspector history (AVO-217).
- Verification: 3136 tests passed / 3 skipped, package smoke 5/5, production server received Claude, Codex and Gemini events.

### Ship-chore-release-v1.7.1-2026-11-22
- Release cut: v1.7.1 packages #274 (every Pixel role walks), #276 (AVO-208/209/210/212/213 settings, storage, list-view and inspector focus fixes) plus housekeeping #271/#272/#275. Three version fields agree; CHANGELOG under-sells (housekeeping separated).
- Verification: build + bundle budget, pack smoke, vitest and validate before cut; annotated tag + GitHub Release made after the squash merge. No npm publication.

### Ship-claude-project-sorting-optimization-e0f24e-2026-11-22
- Quick-win shipped (PR #276): top-ranked P2 review findings AVO-208 (gear toggle + focus), AVO-209 (settings menu bounded and scrollable in short windows, above the Activity Feed), AVO-210 (office loads when localStorage throws; safeStorage helper), AVO-212 (worktree agents and their blockers in list view), AVO-213 (inspector dialog focus path). Implemented by 4 parallel Sonnet subagents in isolated worktrees, merged and reviewed here.
- Tests: focused 63/63; full 3132 PASS / 5 fail (watcher + codex hook load flakes pass alone 59/59; Windows tar test pre-existing); build + budget PASS (+1.37%); independent review: 2 minor findings fixed (444e15f); headless Chrome checks per item.

### Ship-chore-upgrade-agentic-os-v1.8.39-2026-11-15
- Hotfix shipped: governance brain Agentic OS v1.8.25 (f250db1) -> v1.8.39 (21b2a9a, main tip = tag). Deploy 203 updated / 2 skipped / 5 new; git: 75 modified + 5 new, framework paths only; 192 manifest files byte-equal to upstream. Kept team-owned current_state.md, .claude/settings.json and .codex/INSTALL.md (deploy force-overwrite reverted: it removed the AVO native Codex hooks section); product EOL rules re-appended below the new framework-scoped .gitattributes block. Owner request 2026-11-15.
- Tests: validate fail=0; vitest PASS except the pre-existing Windows tar test (watcher flake passes alone); independent review PASS (no blocking defects).

## Spec Index Archive

  - [ui-rendering] docs/specs/dialogue-interaction-layer.md [Shipped]  *(dialogue layer — ADR-007 channel separation + open-ended content + honesty gate; S1/S1b reduction commits, S2–5 killable hypotheses; red-team + expert/PM hardened; Wave B shipped 2026-10-01)*
  - [ui-rendering] docs/specs/character-roster-lore.md [Shipped]  *(character roster lore & interconnected storylines + automated visual preview asset)*
  - [ui-rendering] docs/specs/calm-stationery-palette.md [Shipped]  *(warm-oak floor/walls + paper inspector with role-tint header, owner-chosen from rendered candidates; all shell/sign/card colours are tokens in `src/systems/officePalette.js` with enforced legibility rules R1–R5)*
  - [ui-rendering] docs/specs/review-2026-09-19-remediation.md [Shipped]  *(2026-09-19 external review, wave 1 — REV-01/02/03/08/09: panel-mode overlays clamp to the live viewBox; no speech is moved into view for an off-crop speaker (both axes + the #47 clamp); dead page-title status channel deleted; relative times tick every 10 s; PR #236)*
  - [hook-io] docs/specs/hook-robustness-privacy.md [Shipped]  *(2026-09-26 audit remediation: lock TOCTOU identity-verified steal-close (token+mtime post-rename recheck) + orphan `.stale.*` cleanup; `atomicWriteJson` EPERM/EBUSY retry; `WebSearch`/`Agent` privacy-leak fixes (raw query/description no longer surfaced); `bridge.js` client-forgeable `source` field closed; `generic-llm-bridge.js` `--watch`-dir git-diff scope + anchored ignore regex + `--port=` support; `cli.js` symlink-safe settings write + null-guard uninstall)*
  - [office-runtime] docs/specs/client-runtime-hygiene.md [Shipped]  *(2026-09-26 audit remediation: confirmed-unchanged (304) poll refreshes the 120s staleness timer; SSE retries every 60s post-give-up, cadence-down gated on a genuine `open` event; persist dedupe key fixed (`_savedAt` excluded); same-day `dailyDoneLedger`/`dailyBlockedLedger` survive a >4h tab-closed gap; `desktopNotifier` per-tick eviction pruning; `clearExternalStatus` eviction parity with `applyExternalStatus`/`abortAgentMovement`)*
  - [office-runtime] docs/specs/honest-office-events.md [Shipped]  *(2026-09-26 audit remediation: `hasRequiredActors()` symmetric pre-fire refusal for a non-empty-but-wrong cast (AVO-191 sibling); idle-gap inference preserves real carry-fields/`changedAt` instead of a synthetic-fresh signal; real work releases a stale group-event pose; `fireWithCast` exported + mutex/epoch-guarded against stale/aborted-fire races; owner-visible Friday-15:00 cadence swap to `group-meeting` (G2))*
  - [multi-agent] docs/specs/pair-programming-huddle.md [Shipped]  *(AVO-106 — co-editing pair OVERLAY (desk-to-desk link); per-agent activeFile, edit-only; redesigned from a huddle per expert panel)*
  - [ci-infra] docs/specs/ci-render-smoke.md [Shipped]  *(AVO-145 / hardening-wave H1 — blocking render-smoke gate; AC-6 test-the-test proven)*
  - [hook-io] docs/specs/hook-runtime-contract.md [Shipped]  *(AVO-153 / stability-wave W4 — live-captured fixtures + 143 contract tests; found the tool_response/tool_result divergence → AVO-154)*

> Rotated out of the live **Spec Index** on 2026-08-16 to satisfy the `check_ssot_caps.py`
> 30-entry advisory cap. These are index lines only — every spec body remains at its
> `docs/specs/` path and is still validated for completeness (both validators union this
> section with the live index; `validate.ps1:2243`). Never delete entries from here.

  - [subagent] docs/specs/subagent-helper-huddle.md [Frozen]  *(SubagentStart→helper sprites; shipped)*
  - [hook-integration] docs/specs/vite-config-esm.md [Shipped]  *(REV-05 — dev-server config renamed to native ESM `vite.config.mjs`; three Vite config-loader warnings gone; Dockerfile/package.json path-drift guard; PR #238; closes F-11 of 2026-09-08)*
  - [vibe-rebalance] docs/specs/control-bar-reduction.md [Shipped]  *(AVO-130 / #116 — 4 health pills→1 expandable health dot; lang/run/view/help/platform demoted into ⚙ menu / info popover)*
  - [feature] docs/specs/agent-inspector-info-enhancement.md [Shipped]
  - [architecture] docs/specs/codex-status-parity-and-done-count.md [Shipped]
  - [feature] docs/specs/character-growth-system.md [Shipped]
  - [feature] docs/specs/clickable-office-objects.md [Shipped]
  - [v1.1.0 classifier] docs/specs/classifier-foundation.md [Shipped]  *(#A1)*
  - [v1.1.0 classifier] docs/specs/classifier-wiring.md [Shipped]  *(#A2 + #A2.1)*
  - [v1.1.0 classifier] docs/specs/classifier-unknown-log.md [Shipped]  *(#A3)*
  - [v1.1.0 classifier] docs/specs/mcp-inner-verb-fix.md [Shipped]  *(MCP follow-up)*
  - [v1.1.0 visual] docs/specs/perf-metrics-chip.md [Shipped]  *(#6)*
  - [v1.1.0 visual] docs/specs/weather-system.md [Shipped]  *(#14 + #15 closure)*
  - [v1.1.0 visual] docs/specs/tool-inventory-label.md [Shipped]  *(AVO-103)*
  - [v1.1.0 visual] docs/specs/workflow-handoff-arrows.md [Shipped]  *(AVO-105)*
  - [v1.1.0 inference] docs/specs/desktop-notifications.md [Shipped]  *(#8)*
  - [v1.1.0 inference] docs/specs/idle-gap-inference.md [Shipped]  *(#C)*
  - [v1.1.0 compatibility] docs/specs/csp-compatibility.md [Shipped]  *(#27)*
  - [vibe-rebalance] docs/specs/ux-vibe-rebalance.md [Shipped]  *(AVO-126/127/128/129/131/132 — MERGED to main via squash PR #44, v1.2.0, 2026-06-05)*
  - [living-office] docs/specs/living-office-events.md [Shipped]  *(AVO-140 — MERGED to main via squash PR #44, v1.2.0, 2026-06-05)*
  - [real-ai-behavior] docs/specs/skill-activation-badge.md [Shipped]  *(AVO-104 / #30 — transient skill bubble on SubagentStart via existing bubble cap (working-tier); panel Option B, honest no-over-head-element)*
  - [game-feel] docs/specs/event-juice-pass.md [Shipped]  *(AVO-136 / #117 — rare-event juice: deploy confetti + eureka sparkle + desk-slam local shake; pure juiceForEvent resolver, reduced-motion-safe, never occludes status)*
  - [multi-agent] docs/specs/review-gate-waiting.md [Shipped]  *(AVO-107 / #112 — honest reframe: gate-desk "waiting" in-tray driven by awaiting-approval only; no queue/type fabrication; complements AVO-105 arrows; panel-decided)*
  - [brand] docs/specs/office-theme-selector.md [Shipped]  *(AVO-123 / #41 — lightweight overlay-grade theme tint beneath status layer; Default/Winter/Autumn light tints; contrast-guarded; Dark/Retro/Cyberpunk deferred)*
  - [game-feel] docs/specs/office-pet-barometer.md [Shipped]  *(#39 / AVO-121 — signal-driven office pet)*

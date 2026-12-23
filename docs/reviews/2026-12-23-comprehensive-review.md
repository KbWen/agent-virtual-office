---
title: "Comprehensive 6-Dimension Project Review & Security Audit (v1.8.0 Baseline)"
date: 2026-12-23
scope: full-repo
baseline: "7967639 (v1.8.0, main)"
companion_to: "docs/reviews/2026-12-23-audit.md"
type: review-snapshot
doc_state: snapshot
note: "Temporal review record prepared for Claude Cloud handoff on PR #289. Existing specs, ADRs (ADR-001..011), and Protected Surfaces remain authoritative; visual proposals require owner confirmation."
---

# Agent Virtual Office — Comprehensive 6-Dimension Review (2026-12-23)

> **Baseline:** `v1.8.0` at [`7967639`](https://github.com/KbWen/agent-virtual-office/tree/796763902bd24ff1ac4997db6bb4cb2aa3f6199d) (`main`) · **Companion report:** [2026-12-23-audit.md](2026-12-23-audit.md) (PR #289, R1–R7).
> **Method:** Four parallel source-verified static passes across backend/server/CLI/hooks/security, frontend runtime/state/honesty, visual rendering/a11y/UX/product, and build/CI/packaging/repo hygiene, plus `npm audit` (`0` vulnerabilities) and baseline asset/bundle checks. No live provider sessions, penetration tests, or visual owner approvals were run here.
> **Scope discipline:** Every item is tagged `NEW` or `Extends AVO-xxx` / `Extends R#` against `docs/specs/_product-backlog.md` and `2026-12-23-audit.md`. Closed/rejected proposals (`ADR-004..009`, `AVO-112/124/137/163/201`) are never re-proposed.

---

## Executive Triage (Start Here for Claude Cloud)

Pair this report with [2026-12-23-audit.md](2026-12-23-audit.md) (**R1–R7**). Together they form a non-overlapping execution queue:

| Priority | ID | Area | Headline Finding | Location | Tag |
|---|---|---|---|---|---|
| **P0** | **SEC-1** | Security (A03) | Claude hook registration uses unescaped POSIX double quotes (`node "${hookDest}"`) | `bin/cli.js:1265` | `NEW` |
| **P1** | **BUG-0** | Correctness | **AVO-250 310s mystery traced:** `HOOK_ACTIVE_MS = 10s` lets `fileWatcherFallbackPlugin` plant a hidden `working`/`writing-notes` file that surfaces at `300–310s` (plus ambient `idle` roll at `305–313s`) | `vite.config.mjs:67,774-797`, `scanSessions.mjs:255-277`, `behaviorEngine.js:244` | `Extends AVO-250, AVO-231` |
| **P1** | **BUG-1** | Correctness | Direct `PermissionRequest` (`awaiting-approval`) **never** triggers the 30s desktop alert | `src/inference/desktopNotifier.js:161-175` | `NEW` |
| **P1** | **BUG-2** | Correctness | Claude hook omits `planning` & `awaiting-approval` from `activeCount`, re-arming `_stopped: true` and dropping live events | `public/hooks/office-status-hook.js:1596,1902` | `Extends AVO-181, AVO-249` |
| **P1** | **BUG-3** | Honesty / Bugs | `generateContextBubble` always returns non-null for all 11 roles — bypasses the 20% working-bubble gate, strands 66 dead `gossip` strings, and paints working bubbles on `idle` agents | `src/systems/contextBubble.js:110-177`, `src/systems/store.js:1359-1363` | `NEW` |
| **P1** | **BUG-4** | Reliability | Permanent lock wedge in both `antigravityWatcher.mjs` and `office-status-gemini.js` (no stale-lock recovery + excluded from `sweepStatusDir.mjs`) | `src/server/antigravityWatcher.mjs:121-147`, `public/hooks/office-status-gemini.js:187-202`, `src/server/sweepStatusDir.mjs:16-24` | `NEW · Extends R7` |
| **P1** | **BUG-5** | Correctness | `server.mjs` `serveStatic` returns **403 Forbidden** for every file when `dist/` sits under a symlinked path or Windows drive-case mismatch | `server.mjs:46,584-586` | `NEW` |
| **P1** | **BUG-6** | Reliability | `server.mjs` `fs.watch` lacks an `'error'` listener (uncaught EventEmitter crash on Windows `EPERM` or dir removal) | `server.mjs:744-760` | `NEW` |
| **P1** | **SEC-2** | Security (A01/A02) | Default CLI binds `0.0.0.0`; read endpoints ignore `OFFICE_API_TOKEN`; single-session `/api/status` leaks internal `_` hook fields + `WebFetch.query` / `AskUserQuestion` / `Grep` / Windows `Agent` paths | `bin/cli.js:1503`, `server.mjs:143,330`, `scanSessions.mjs:319`, `office-status-hook.js:930-972` | `Extends AVO-255, R4` |
| **P1** | **SEC-3** | Security (A04/A05) | `readSessionFileCached` follows symlinks (`statSync`) and reads unbounded files/FIFOs synchronously on the main event loop | `src/server/scanSessions.mjs:214-243` | `NEW` |
| **P1** | **SEC-4** | Security (A04/A05) | Vite dev server (default LAN server) has no `MAX_SSE_CLIENTS` cap and no HTTP slowloris timeouts | `vite.config.mjs:364-392` | `NEW` |
| **P1** | **SEC-5** | Security (A01) | Same-origin `/bridge.html?...` auto-broadcasts URL query params over `BroadcastChannel` on load (cross-origin spoofing via iframe/popup, bypassing token & CORS) | `public/bridge.js:97-105`, `public/bridge.html:7` | `NEW` |
| **P1** | **HON-1** | Honesty (ADR-005/007/011) | `pass-document` overwrites `blocked`/`working`/`planning` poses & bubbles; `doSchedule` walks `working`/`planning`/`thinking`/`blocked` agents off desks | `src/components/AgentCharacter.jsx:1322-1391`, `src/systems/behaviorEngine.js:26-31` | `Extends AVO-264` |
| **P1** | **PERF-1** | Performance | `markIntegrationProbe` mutates `integrationHealth` every 1–10s waking all 7 global subscribers; `ControlPanel` subscribes to `Object.values(s.agents)` + dep-less `StripScroller` reflow | `src/systems/store.js:1728`, `src/components/ControlPanel.jsx:124-186` | `NEW` |

---

## 1. Bugs, Correctness & Honesty Leaks

### 1.1 AVO-250 Deep Trace: Why an Unanswered Request Turned Into `working` (`writing-notes`) at 310 s (`Extends AVO-250, AVO-231`)

`idleGapInfer.js` is **not** responsible (`src/inference/idleGapInfer.js:78` only transitions `working → thinking`). Two mechanisms converge at `300–313 s`:

1. **Hidden `file-watcher` resurrection at `300–310 s` (default Vite CLI launch):**
   - `vite.config.mjs:67` sets `HOOK_ACTIVE_MS = 10_000` (10 s), while `scanSessions.mjs:34` sets `STALE_MS = 300_000` (5 min).
   - After 10 s of silence on an open `PermissionRequest`, `fileWatcherFallbackPlugin`'s `writeStatus()` (`vite.config.mjs:774-789`) sees no recent slugged file, sees `ENOENT` on bare `office-status.json`, and writes `{ source: 'file-watcher', agents: [{ role: 'dev', task: 'Edit', status: 'working' }] }` on any file edit under Vite's root.
   - Until `t = 300 s`, `scanAndMerge`'s strict pass (`scanSessions.mjs:256-260`) keeps the hook file active and hides `file-watcher`. At `t = 300 s`, the hook file expires, `scanDir(false)` surfaces bare `office-status.json`, and the next 10 s heartbeat poll (`inferStatus.js:1165`) applies `dev: working (Edit)` → `classify.js:76,560` maps `Edit` to `behavior: 'writing-notes'`.
2. **Ambient idle roll at `305–313 s` (even without `file-watcher`):**
   - `inferStatus.js:1110-1126` expires `externalStatus[id]` at `300–305 s`, calling `clearExternalStatus(id)` (`status: 'idle'`).
   - `AgentCharacter.jsx:1322` (`doSchedule`) wakes from `WAITING_RECHECK_MS = 8000` (`behaviorEngine.js:244`), sees `status === 'idle'`, rolls `work: 68%`, and assigns `writing-notes` / `typing` (which renders the animated pencil even while `idle`).

**Fix:** Guard `fileWatcherFallbackPlugin` against any matching-project slugged hook file within `STALE_MS` (and stamp `_cwd` per AVO-231), and prevent fallback from surfacing a `file-watcher` file older than a just-expired hook session.

### 1.2 Signal, Hook & Transport Correctness

- **[BUG-1 · P1 · `NEW`] Direct `PermissionRequest` (`awaiting-approval`) never fires the 30 s desktop notification** — `src/inference/desktopNotifier.js:161-175`. `blockedSince` is only stamped when `a?.status === 'blocked'` (`:162`), left over from when `awaiting-approval` was only ever inferred after 90 s of `blocked`. Direct `PermissionRequest` leaves `blockedSince.has(id) === false`, so line `:174` always skips notification.
  - *Fix:* Stamp `blockedSince` for any `BLOCKED_FAMILY` member when absent (or seed from `externalStatus[id]?.changedAt`).
- **[BUG-2 · P1 · `Extends AVO-181, AVO-249`] Claude hook excludes `planning` & `awaiting-approval` from `activeCount`, re-arming `_stopped: true`** — `public/hooks/office-status-hook.js:1596,1902,1079`. Both lines count only `working || blocked`. When a role enters `planning` or `awaiting-approval` while `recheckStopped` is still set, `shouldCarryStoppedSignal` sees `activeCount === 0`, writes `_stopped: true` with a fresh `_stoppedAt`, and drops subsequent live tool events for 30 s.
  - *Fix:* Include `'planning'` and `'awaiting-approval'` in both `activeCount` filters.
- **[BUG-4 · P1 · `NEW · Extends R7`] Permanent lock wedge in `antigravityWatcher.mjs` and `office-status-gemini.js`** — `src/server/antigravityWatcher.mjs:121-147` (`withOutputLock`) and `public/hooks/office-status-gemini.js:187-202` (`acquireLock`) have **no stale-lock eviction** on `EEXIST`, and `src/server/sweepStatusDir.mjs:16-24` does not sweep `.antigravity-lock`, `.tmp-<uuid>`, or `office-status-gemini-*.json.lock`. A hard kill (`taskkill /T /F /PID` at `bin/cli.js:1443` or Gemini's 2000 ms hook timeout) leaves a lock file on disk permanently wedging that conversation/session.
  - *Fix:* Add identity-verified stale-lock reclaim (e.g. `LOCK_STALE_MS = 10_000`, matching `office-status-codex-hook.js:169-182`) to both writers and register all lock/temp patterns in `sweepStatusDir.mjs`.
- **[BUG-5 · P1 · `NEW`] `serveStatic` fails with 403 on symlinked `dist/` or Windows drive-case mismatch** — `server.mjs:46,584-586`. `dist` is never `realpathSync`'d, whereas `realTarget` is; on macOS (`/tmp` → `/private/tmp`, `/var` → `/private/var`), NixOS, or lowercase Windows drive letters, `realTarget.startsWith(dist + path.sep)` fails for every asset including `index.html`.
  - *Fix:* Resolve `const realDist = fs.realpathSync(dist)` once at startup and compare via `pathsEqual` (case-insensitive on `win32`).
- **[BUG-6 · P1 · `NEW`] `server.mjs` `fs.watch` missing `'error'` listener** — `server.mjs:744-760` vs `vite.config.mjs:428`. An `FSWatcher` error (Windows `EPERM` or deleted status dir) throws an uncaught EventEmitter error and crashes production `server.mjs`.
  - *Fix:* Attach `_watcherHandle.on('error', () => {})`.
- **[BUG-7 · P1 · `Extends R1`] `gemini-cli` and `antigravity` missing from `HOOK_ORIGIN` and `isSingleFileSnapshot`** — `src/inference/inferStatus.js:244,843`, `public/bridge.js:46`. Neither source receives hook-origin stale-drop protection or single-file snapshot ownership, and `bridge.js` allows spoofing both sources. *(Coordinate directly with R1's representative-retirement fix in `2026-12-23-audit.md`.)*
- **[BUG-8 · P1 · `Extends AVO-260`] Docker container skips every host hook file (`_cwd` mismatch)** — `Dockerfile:33,42-46`, `docker-compose.yml:13-37`. `WORKDIR /app` sets `PROJECT_ROOT = '/app'`, while `docker-compose.yml` mounts `~/.claude` without passing `OFFICE_PROJECT_ROOT`. Every host hook file carries `_cwd: "/home/user/repo"` ≠ `/app` and is silently skipped as `otherProject`. Also `Dockerfile` omits `public/hooks/office-status-hook.js` (`hook.packaged === null`, AVO-260).
  - *Fix:* Copy `public/hooks/office-status-hook.js` in `Dockerfile` and wire `OFFICE_PROJECT_ROOT` (plus `OFFICE_STATUS_DIR`, `OFFICE_ANTIGRAVITY_MODE`, `OFFICE_API_ALLOWED_ORIGINS`) in `docker-compose.yml`.
- **[BUG-9 · P2 · `NEW`] `generic-llm-bridge.js` cannot authenticate against `OFFICE_API_TOKEN`** — `public/hooks/generic-llm-bridge.js:121-147`. Line `:136` warns `"Check token configuration"` on 401, yet `postStatus()` never reads `process.env.OFFICE_API_TOKEN` or sends `X-Office-Token`. Also has an uncancelled 2 s `setTimeout` in `flushIdleThenDone` (`:236`) that wipes newer edits, cross-project `claudeWroteRecently` (`:152`), and blocking `execSync('git diff')` fabrication (`:176`).
- **[BUG-10 · P2 · `Extends AVO-260, R6`] `OFFICE_STATUS_DIR` ignored by `/api/lang` and 3 hooks/bridges** — `server.mjs:415`, `vite.config.mjs:517`, `public/hooks/office-status-hook.js:68,99-102,223,307,1030`, `public/hooks/office-status-codex.js:187,195` (also ignores its `cwd` arg in `getSessionSlug()`), `public/hooks/generic-llm-bridge.js:90,155`. Breaks read-only containers and leaks writes into real `~/.claude/office-lang` during tests.
- **[BUG-11 · P2 · `NEW`] `docs/deployment/nginx.conf` breaks HTTP/1.1 SSE on `location /api/`** — `docs/deployment/nginx.conf:72-100` omits `proxy_http_version 1.1` and `proxy_set_header Connection ''` (defaults upstream to HTTP/1.0) and applies `limit_req` + `30s` `proxy_read_timeout` to `/api/status/stream`.
  - *Fix:* Add a dedicated `location = /api/status/stream` block with HTTP/1.1, `Connection ''`, `proxy_buffering off`, and `proxy_read_timeout 3600s`.
- **[BUG-12 · P2 · `NEW`] `office-status-gemini.js` drops same-ms `AfterTool` events & rejects linked worktrees** — `public/hooks/office-status-gemini.js:154-157,178,294-296`. Both `BeforeTool` and `AfterTool` get `orderPriority: 2`, so same-millisecond `AfterTool` fails `!(mapped.orderPriority > oldPriority)`. Also `validPayload` requires exact `hookRoot === officeRoot` instead of `gitCommonDir`.
- **[BUG-13 · P2 · `NEW`] `office-status-codex-hook.js` lacks Windows `EBUSY`/`EPERM` rename retry & leaks `fd` on error** — `public/hooks/office-status-codex-hook.js:153-155,179,191,287-293`. Un-retried `renameSync` drops events under Windows AV/watcher contention, and displaced `.lock.stale.*` files are never swept.
- **[BUG-14 · P2 · `NEW`] `antigravityWatcher.mjs` unbinds active sessions on foreign reads & churns up to 8 MB/10 s** — `src/server/antigravityWatcher.mjs:331-343,436-455,563-567`. Reading any global file (e.g., `SKILL.md`) sets `explicitForeign = true` and clears `entry.bound = false`; when `brain/` has >32 conversations, alphabetical rotation re-reads 256 KB tails of archived conversations every 10 s; timers are not `.unref()`'d.
- **[BUG-15 · P2 · `NEW`] Production CSP `frame-ancestors 'none'` breaks documented iframe embedding** — `server.mjs:599`, `docs/deployment/nginx.conf:49,53` conflict with `public/bridge.html:103,121,130` (`<iframe src="...?mode=panel">`). Make `frame-ancestors` configurable via `OFFICE_FRAME_ANCESTORS` (default `'none'`).
- **[BUG-16 · P2 · `NEW`] Dev-vs-Prod API parity gaps (`vite.config.mjs` vs `server.mjs`)** — `vite.config.mjs:439` uses 30 s SSE heartbeat (races Nginx 30 s timeout; prod fixed to 15 s) and omits `req.socket?.setTimeout(0)`; Connect middleware prefix-matches `/api/health/foo` and `/api/event/bar`; `HEAD /api/health` writes a body in both servers; `server.mjs:672` lacks `try/catch` around `getSessionStats`.
- **[BUG-17 · P2 · `Extends AVO-221`] `bin/cli.js` hard-link failures, incomplete uninstalls & abrupt Windows dev shutdown** — `bin/cli.js:574,1112` fail on filesystems without hard links (`linkSync`); `uninstall --platform codex|gemini` leaves status/state/lock/backup files behind; `uninstall` omits symlink check on `hookDest` (`:1363`); dev `killVite()` (`:1554`) calls `process.exit(0)` immediately without Windows `taskkill /T /F` or awaiting Vite teardown (unlike `serve` at `:1438`).
- **[BUG-18 · P2 · `NEW`] Legacy `public/hooks/office-status-hook.sh` static tmpfile race & contract drift** — `:22,125-153,205,216` uses shared `${STATUS_FILE}.tmp` (corrupts under concurrency), omits `_cwd`/`_hookVersion`/slug/lock, misses 7 lifecycle events, and counts `idle` as active. Fix with `mktemp` or formally deprecate/remove.
- **[BUG-19 · P3 · `NEW`] `bridge.js` / `bridge-ui.js` lifecycle bugs** — `bridge-ui.js:141` stores arbitrary task strings as `state[k]` so Send emits invalid status; `bridge.js:122` `stop()` permanently closes `BroadcastChannel` (forced `location.reload()` hack in `bridge-ui.js:86`); `bridge.js:116` `postMessage(..., origin)` fails for cross-origin parents and throws on `'null'` origin.

### 1.3 Frontend Store, Inference & Honesty Leaks

- **[BUG-3 · P1 · `NEW`] `generateContextBubble` bypasses the 20% working-bubble gate & paints working bubbles on `idle` agents** — `src/systems/contextBubble.js:110-177`, `src/systems/store.js:1359-1363`. Because every one of the 11 roles has a non-empty `contextBubbles.<role>-working` array, Step 4 always returns a string: `_storeFallbackBubble` (AC-S1b `0.20` gate + anti-repeat) is never reached, Steps 5–6 (`gossip`, 33 strings × 2 locales) are dead code, and `status === 'idle'` falls straight into `${baseRole}-working` (ADR-007 D2 / ADR-008 N3/N5 violation).
- **[HON-1 · P1 · `Extends AVO-264`] `pass-document` overwrites tracked agents + `doSchedule` walks active agents off desks** — `src/components/AgentCharacter.jsx:1322-1391`, `src/systems/behaviorEngine.js:26-31`, `src/systems/constants.js:55-57`.
  - `pass-document` picks from ALL `others` (including tracked `working`/`blocked`/`planning` agents), draws a false cross-process handoff arrow (ADR-007 G7), and overwrites their pose & error bubble 1.5 s later (`keepsOwnBehavior` only checks `inGroupEvent || awaiting-approval`). Also picks two *different* random targets (`:1336` vs `:1382`) and strands `"handoff-received"` if the sender unmounts during the 3 s timer.
  - `doSchedule` runs `getNextBehavior` on `working` (18% out-trip), `planning`/`thinking` (26% out-trip, missing from `statusOverrides`), and `blocked` (40% out-trip), violating ADR-005 / ADR-011 R1.
  - *Fix:* Restrict `pass-document` targets to untracked idle agents; gate `doSchedule` out-trips for all `ACTIVE_SESSION_STATUSES`.
- **[HON-2 · P2 · `NEW`] Office Pet celebrates with confetti on blocker expiry/timeout (ADR-008 N3 & N5)** — `src/components/OfficePet.jsx:84-91`. `blockedCount === 0 && prev > 0` fires `CELEBRATE` even when a `blocked` / `awaiting-approval` entry simply expires after 5 min or disconnects.
  - *Fix:* Fire relief celebration only when a previously blocked/awaiting agent transitions to an explicit live `working` or `done` status in `externalStatus`.
- **[HON-3 · P3 · `NEW`] `OVERTIME` chip shows at 22:00 on an idle office** — `src/components/PixelOffice.jsx:1084` (`!offHoursEnabled || freshWork` shows `OVERTIME` with zero work because `offHoursEnabled` stays `false`). Always require `hasFreshExplicitWork`.
- **[BUG-20 · P2 · `NEW`] `awaiting-approval` never logged to `activityLog` / `eventFeed` + `_customProfiles` bugs** — `src/systems/store.js:1349` logs `done`, `blocked`, and labeled `working`, omitting `awaiting-approval`. Also `store.js:336` `{ name, ...(profiles[role] || {}) }` lets `__office_config__` overwrite `?agents=Alice:dev`, lacks length caps/sanitization on `?agents=`, and indexes a plain `{}` (use `Object.create(null)` + `VALID_ROLES` check + cap).
- **[BUG-21 · P2 · `NEW`] Worktree agents (`slug~role`) have no `homePosition` and abandon their `overflowSlot`** — `src/systems/store.js:1264-1315`, `src/systems/movementSystem.js:824-829`. `resolveClaimAwareHomePosition` returns `null` for dynamic IDs so worktree agents never return after walking, and `occupiedSlots` reads current `position` instead of a stored `overflowSlot`, allowing new worktrees to spawn onto an away agent's slot.
- **[BUG-22 · P2 · `NEW`] `pollFileStatusOnce` ignores `200 null` & retains stale `lastBody`; 150 ms single-slot debounce drops `done` transitions** — `src/inference/inferStatus.js:518-524,1016-1024`. Reset `lastBody`/`lastSeq` on `200 null` (and clear API-owned status); flush `pendingMsg` rather than overwriting when source changes or a terminal transition (`done`/`blocked`/`awaiting-approval`) would be lost. Also stop `es.onerror` (`:672`) from wiping `observedActivity` while GET polling is healthy.
- **[BUG-23 · P2 · `NEW`] `idleGapInfer.js` live Map leak + `;` signature corruption + 60 fps full-store work** — `src/inference/idleGapInfer.js:46,118,143-152,189-192`. `lastUpdatedAt` is never pruned during live `tick()` (only on stop), `;` in a `task` string splits `parseSig` and corrupts keys, and `store.subscribe` runs `computeSig` + `Object.keys` + string concat on every movement tick.
- **[BUG-24 · P2 · `NEW`] `ambientSound.js` AudioContext throw, dormant persisted-ON, idle 500 ms timer & double-init leak** — `src/systems/ambientSound.js:184,230-231,330-361`. `new AC()` is not `try/catch`'d; `{ once: true }` drops gesture listeners permanently if the first click happens during `officeCalm === 'quiet'` or hidden tab; `clatterTimer` loops every 500 ms forever at `teamPulse === 0`; `startAmbientSound` lacks re-init teardown.
- **[BUG-25 · P3 · `NEW`] `doorClaims` & multi-tab edge cases** — `AgentCharacter.jsx:1425` leaves `pendingDoorJourneyRef` queued when `groupTarget` hits `sameSpot`; `store.js:981-983` silently no-ops `abortAgentMovement(id, pos, null)` while a door claim is granted; `store.js:204,1820` clobbers `dailyDoneLedger`/`dailyBlockedLedger` last-writer-wins across multiple open tabs; `officeLife.js:749-750` `fireInteractionReaction` clears `ops`/`arch` bubbles after 2.6 s without checking bubble identity.

### 1.4 Visual & Rendering Bugs (Shipped `HEAD 7967639`)

- **[VIS-1 · P1 · `NEW`] `WhiteboardAnimation` & `EventJuice` (eureka) misaligned 18 SVG units above `Whiteboard` + ignore `reducedMotion`** — `src/components/PixelOffice.jsx:177-204,274` (`by = 282`) vs `PixelOffice.jsx:1397` (`<Whiteboard x={535} y={300} w={55} h={40} />`). Strokes and `"!"` float on the floor above the board; RAF loop ignores `reducedMotion`. Anchor to `by = 302` and gate on `reducedMotion`.
- **[VIS-2 · P1 · `NEW`] Widespread `prefers-reduced-motion` leaks + duplicate `NightSky` (~50 concurrent night SMIL timers)** — `PixelOffice.jsx:425-455,507-516,737-764,1599-1622` (`useVisitorWalk` ignores `reducedMotion` & `isPaused`, `OfficeDog`, `NightSky` duplicates entrance `WallWindow` stars, banners), `TopDownFurniture.jsx:72,75,326,480-487,549,635` (`WallWindow` ignores `reducedMotion` on its own stars; `CoffeeCup`, `CoffeeMachine`, `DeskLamp`, `ServerRack` run unconditional SMIL), `BehaviorBubble.jsx:57-61` inline CSS transition not overridden in `src/index.css`. Delete redundant `NightSky` and gate all SMIL/RAF on `!reducedMotion`.
- **[VIS-3 · P2 · `NEW`] `AgentInspector` dashed connector shoots through the card when clamped** — `src/components/AgentInspector.jsx:165-166`. Near top/side walls (`gate`, hallway worktrees), `py + Hs > pos.y - 40` draws the line upwards across the card body. Clamp `x1` to `[px + 8, px + Ws - 8]` and attach `y1` to the nearest edge (or omit when overlapping).
- **[VIS-4 · P2 · `NEW`] Idle worktree agent leaves an orphaned floating branch pill** — `src/components/AgentCharacter.jsx:1767-1785` (`{session && ...}` is not gated on `showName`, floating a badge 16 units above empty air when idle). Also `AgentCharacter.jsx:1773` & `NarrowRoster.jsx:103` tail-cut `session.slice(0, 16)` instead of `shortBranch` middle-truncation (`AVO-261`), and `AgentCharacter.jsx:1717` passes unsanitized `id` into `url(#seat-clip-${id})`.
- **[VIS-5 · P2 · `NEW`] `DailyCard` thunderstorm ~1.4:1 contrast + CJK `wrapText` overflow** — `src/systems/dailyCard.js:341,368,385-388`. Dark `moodWord` ink on `#474B66` thunderstorm sky is unreadable; `wrapText` skips CJK character-wrapping whenever `split(/\s+/)` yields ≥2 lines (broken by spaces around `{done}` in `zh-TW.json:375`); `blockedTail` has no `maxWidth`.
- **[VIS-6 · P2 · `NEW`] `NarrowRoster` shows `tokens.out` while `ControlPanel` shows `tokens.ctx`** — `src/components/NarrowRoster.jsx:316` vs `src/components/ControlPanel.jsx:364`. Unify on `tokens.ctx` (with localized tooltip).
- **[VIS-7 · P2 · `NEW`] Desk nameplate low contrast (`Research` ~1.1:1 on warm oak) & Banner/Hint collision** — `PixelOffice.jsx:556,767-776` (back labels with soft `CARD.paper` pill or darker inks); `PixelOffice.jsx:910-924,1591-1627` (event banner overlaps `ConnectionHint` and scales to 600 SVG units wide at `bannerScale = 2`, cross-ref `AVO-257`).
- **[VIS-8 · P2 · `NEW`] `VacuumSprite` bouncing ALERT LED & incomplete Rabbit/Bird/Hamster skins** — `src/components/petSprites.jsx:144,233-351`. `VacuumSprite` reuses `pet-snooze` (`translateY(-2px)`), detaching the LED above the chassis; Rabbit/Bird/Hamster ignore `reaction` and `reducedMotion` and lack distinct `ALERT`/`CELEBRATE` poses.

---

## 2. Performance, Bundle & Runtime Optimizations

1. **[PERF-1 · P1 · `NEW`] Eliminate continuous poll-driven re-render storm (`store.js` + `ControlPanel.jsx`)**
   - `store.js:1728` creates a new `integrationHealth` object on every 1–10 s `ok: true` poll (`lastSuccessAt: now`), firing all 7 `store.subscribe()` listeners (`persist`, `tabTitle`, `idleGapInfer`, `officeCalm`, `ControlPanel`).
   - `ControlPanel.jsx:163` uses `useShallow(s => Object.values(s.agents))`, which breaks on every agent movement/bubble spread, AND `StripScroller` (`ControlPanel.jsx:118-136`) runs a dependency-less `useLayoutEffect(update)` causing synchronous layout thrashing (`scrollWidth`/`clientWidth`) on every render.
   - *Fix:* Throttle `lastSuccessAt` updates when already `'online'` (e.g. ≥10 s, inside `officeCalm`'s 30 s freshness window); subscribe `ControlPanel` to `s.integrationHealth?.state` and a primitive agent signature (like `NarrowRoster.jsx:200`); add `[children]` dep to `StripScroller`.
2. **[PERF-2 · P2 · `NEW`] Eliminate hot-path per-tick allocations & timer storms**
   - **`idleGapInfer.js:107-118`**: Replace 60 fps string serialization in `store.subscribe` with reference-checked per-agent comparison (compare `agents` & `externalStatus` refs first).
   - **`tabTitle.js:23-29`** *(complements `2026-12-23-audit.md`)*: Guard with `(state, prev)` ref check on `agents`, `externalStatus`, and `integrationHealth?.state` before running `attentionStripState` / count-only pass.
   - **`store.js:1219-1220` & `:763`**: Check `getLocalDayKey(now)` before cloning both daily ledgers in `applyExternalStatus` (mirroring `updateTime` at `:1051`); return `s` unchanged in `setHelpers([])` when `s.helpers.length === 0`.
   - **`AgentCharacter.jsx:540,889,982,1651,1730`**: Replace 8–14 per-agent `600 ms` `BehaviorIndicator` intervals with one shared clock/CSS animation; remove impure `Date.now()` from `useOfficeStore` selector (`:889`); narrow `:982` effect deps from whole `agentState` to `agentState?.isMoving`.
   - **`PixelOffice.jsx:466,1194`**: Throttle `useVisitorWalk` & `reportVisitorFeet` to 30 fps; restrict the permanent 600 ms `getBoundingClientRect()` poll to embedded/webview platforms (`antigravity`/`embedded`).
   - **`BehaviorBubble.jsx:70` & `AgentCharacter.jsx:441-457`**: Replace `filter="url(#bubble-shadow)"` on walking bubbles with a crisp offset `<rect>` (eliminates per-frame GPU filter rasterization); RLE-compress Classic `PixelSprite` rows (`~180–220` → `~60` `<rect>` nodes per agent).
3. **[PERF-3 · P2 · `NEW`] Shrink >500 kB JS chunk & fix build/budget blind spots**
   - Current single JS chunk is **566 kB** (+3.45% vs 547 kB baseline, limit 602 kB; trips Vite's 500 kB warning).
   - Quick zero-risk trims: remove **56 runtime-unused SHA-256 hex strings (~4.5 kB)** from `PIXEL_V1_PACK` (`src/systems/characterAppearance.js:27-90`) into a test/provenance file; guard `src/systems/unknownLog.js:97-116` with `if (import.meta.env.DEV)`; remove unreachable `gossip` locale arrays if retired.
   - Keep `codeSplitting: false` (`vite.config.mjs:897`) only for single-file mode and allow `npm run build` (`server.mjs`) to lazy-load `zh-TW.json`, `dailyCard.js`/`CozyCardPreview`, `ambientSound.js`, and `NarrowRoster.jsx`.
   - **Broken `build:single` alias (`package.json:14`):** `vite build --outDir dist-single` emits a multi-file directory, contradicting `docs/ARCHITECTURE.md:463-465` ("inline CSS + JS + SVG"). Either wire a single-file plugin or remove `build:single` and correct the doc.
   - **`scripts/bundle-budget.mjs:27-28`**: Currently measures `dist/assets/*.js` only, blind to CSS (~40 kB), `pixel-v1` PNGs (337.8 kB across 56 512×512 RGBA files — lossless `oxipng`/indexed PNG saves ~40–65% without resizing), and `public/hooks/`.
4. **[PERF-4 · P2 · `NEW`] Server & hook synchronous I/O hot paths**
   - **`server.mjs:585-586`**: Cache `dist/` file contents + ETags + MIME in memory (total `dist/` is ~1–2 MB) instead of running sync `existsSync`/`statSync`/`realpathSync`/`readFileSync`/`md5` on every GET/304.
   - **`scanSessions.mjs:287-291`**: Single-pass `readdirSync` instead of scanning the status directory twice on fallback.
   - **`office-status-hook.js`**: Stop running `cleanupGhostAliases()` (`readdirSync('~/.claude')`) on every `PostToolUse`; eliminate triple read+parse of `getStatusFile()` within one event (`:1391`, `:1804`, `:1923`); skip 64 KB–1 MB transcript tail reads on events that carry no new usage (`UserPromptSubmit`, `PermissionRequest`).

---

## 3. Product Ideas & Feature Proposals (ADR-004..011 Compliant)

Every proposal below passes **ADR-006** (not an observability/cost dashboard), **ADR-007** (channel honesty), and **ADR-008** (N1–N7 no fabricated need):

1. **Keyboard Quick-Jump to Next Waiting Agent (`W` / `[` `]`)** *(P2 · quick-win)* — Cycles `blocked` → `awaiting-approval` agents directly into `AgentInspector` (and `[` / `]` across active agents), documented in `Help`. Zero chrome added; works in both Office and List views.
2. **One-Click Safe Branch Copy in `AgentInspector` & `NarrowRoster`** *(P2 · quick-win)* — Displays the full untruncated branch/session label (complementing `AVO-261`) with a small copy button copying only the branch/session identifier (never local filesystem paths — `AVO-255` safe). Turns "who is waiting" into immediate terminal wayfinding.
3. **Document Picture-in-Picture (`documentPictureInPicture`) Always-on-Top Mini-Dock** *(P2 · feature)* — Progressive-enhancement `"Pop out mini window"` button in `⚙` Settings (rendered only when supported in Chromium/Edge/Arc), opening a ~320×220 always-on-top `panel`/roster dock with ~40 lines of JS and zero native packaging.
4. **Honest Post-Ship & All-Clear Collective Exhale Beat** *(P3 · feature · honest successor to cancelled `AVO-112`)* — Fires *strictly* on verified real signals: a real `/ship` completion, or `blockedCount` resolving `N → 0` via explicit live `working`/`done` transitions after ≥2 min blocked (never on expiry — `HON-2`). Subtle warm-gold shimmer on the Sprint Kanban card + optional gentle chord when soundscape is opted in.
5. **Session-Local "Mute Alerts (30m)" DND Snooze** *(P3 · quick-win · complements `AVO-170`)* — Auto-expiring toggle in `⚙` Settings pausing desktop notification popups + soundscape during screen-shares/focus while keeping visual status rings and the attention strip 100% live and truthful.
6. **North-Wall Standing Hot-Desk Bar for Worktree Overflow Agents** *(P3 · feature · owner visual check)* — A slim static window-ledge laptop bar aligned with existing `OVERFLOW_POSITIONS` (`x≈260..540, y≈50..80`, zero changes to `movementSystem.js` Protected Surfaces) so extra worktree sessions code at a sunlit hot-desk instead of standing empty-handed in a corridor.
7. **"While You Were Away" Catch-Up Divider in Activity Feed** *(P3 · quick-win)* — Records `lastHiddenAt` via `document.visibilitychange` (pure local browser state, zero analytics) and renders one hairline divider (`— while you were away —`) above events that arrived while the tab was hidden.

---

## 4. Overlooked Surfaces: Accessibility, i18n, CI/Testing & Repo Hygiene

### 4.1 Accessibility (a11y) & i18n Gaps

- **[A11Y-1 · P1 · `NEW`] Three clickable office objects are completely keyboard-inaccessible** — Whiteboard (`PixelOffice.jsx:1396`), Coffee Machine (`:859`), and Ops Deploy Button (`:654`) have only `onClick` + `cursor: pointer`. Add `role="button"`, `tabIndex={0}`, localized `aria-label`, `onKeyDown` (`Enter`/`Space`, `!e.repeat`), invisible `≥28×28` hit rect, and `:focus-visible`.
- **[A11Y-2 · P1 · `NEW`] Global `Space` / `L` shortcuts leak inside `AgentInspector` & `Help` dialogs** — `src/App.jsx:23-41` excludes `button`/`[role="button"]` etc., but NOT `[role="dialog"]` / `[role="menu"]` / `[role="radio"]`. Pressing `Space` right after opening `AgentInspector` or `Help` pauses the office behind the dialog.
- **[A11Y-3 · P1 · `NEW`] `<html lang="en">` never synced on startup for `zh-TW` users** — `index.html:2`, `src/i18n.js:31-45`. `setLocale()` updates `document.documentElement.lang`, but initial `detectLang()` does not — breaking screen-reader voice selection and CJK Han glyph shaping on initial load.
- **[A11Y-4 · P1 · `NEW`] Missing `:focus-visible` rings & broken focus under `reduced-motion`** — `src/index.css:113-128,160` removes `[data-scene-cozy]:focus` outline and disables the `ScenePostcard` lift under `prefers-reduced-motion: reduce`, leaving zero keyboard focus indicator. `GateWaitingTray`, Inspector `✕`, `AppearanceSwitch`, `Pause`, and `Gear` also lack explicit `:focus-visible` rings.
- **[A11Y-5 · P2 · `NEW`] Invalid ARIA nesting, colorblindness, touch targets & untranslated strings**
  - `ControlPanel.jsx:391-504`: `role="menu"` illegally wraps `role="switch"` and `role="radiogroup"` → switch container to `role="dialog"` (`aria-haspopup="dialog"`). Add `aria-expanded` + `Escape` + click-outside to `ActivityFeed.jsx:57-75` and click-outside to `Help`.
  - `ControlPanel.jsx:321-329`: Panel-mode agent dots are color-only, non-focusable `<div>`s → make focusable `<button>`s with status text/symbol.
  - `AgentCharacter.jsx:1671-1709`: Add non-color stroke patterns on status rings (`planning` dotted, `awaiting-approval` dashed, `blocked` thicker + badge) for red-green colorblindness.
  - Expand undersized hit targets (`GateWaitingTray` `16×11`, `HealthDot` `10×10`), add `role="region"` + `aria-label` to root `<svg>`, add `role="alert"` + Reload button to `ErrorBoundary.jsx:20`, and raise `NarrowRoster.jsx:127,158` timestamp contrast (`opacity: 0.45` → `≥0.65`, `text-[10px]`).
  - `NarrowRoster.jsx:316,318`: Localize hardcoded `"tokens"`, `"tok"`, and raw English `health` enum tooltip.
  - Add `tests/localesParity.test.js` covering all **438** leaf keys + `{placeholder}` parity across `en.json` and `zh-TW.json` (currently only `contextBubbles` is tested).

### 4.2 CI, Test & Smoke Hermeticity Gaps

- **[CI-1 · P2 · `Extends AVO-260, AVO-236`] No `vitest.config.*` + smoke/soak hermeticity leaks**
  - Adding `vitest.config.mjs` lets Vitest exclude `.claude/worktrees/**`, avoid evaluating `vite.config.mjs`'s top-level OS/FS probes per run, and inject isolated temp `OFFICE_STATUS_DIR` + `OFFICE_ANTIGRAVITY_MODE=off` *(note `2026-12-23-audit.md`: isolate `HOME`/`USERPROFILE` rather than overriding `OFFICE_STATUS_DIR` globally so home-assumption tests stay valid)*.
  - `scripts/render-smoke.mjs:46` and `scripts/panel-features-verify.mjs:96` spawn servers against the developer's real `~/.claude` (running `startStatusSweep` and `antigravityWatcher` against real status files); `scripts/sim-soak.mjs:115` omits `OFFICE_ANTIGRAVITY_MODE=off`; `.github/workflows/sim-soak.yml:34` invokes `sim-soak.mjs` without `--spawn`.
- **[CI-2 · P2 · `NEW`] Workflow hardening (`security.yml`, `ci.yml`, `sim-soak.yml`)**
  - `.github/workflows/security.yml:3-7` has **no `schedule:` trigger** (advisories on `main` go unseen until a PR opens) and runs `semgrep --config auto .` **twice** back-to-back (`:40`, `:43`).
  - `ci.yml` and `sim-soak.yml` lack top-level `permissions: { contents: read }`, `concurrency: { cancel-in-progress: true }`, action SHA pins, and Playwright browser caching; `ci.yml:4-5` push trigger skips `fix/*`/`hotfix/*`/`chore/*`.
  - `docker-smoke` (`ci.yml:69`) skips `docker-compose.yml`'s `--read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true` and never verifies `/api/health` (`hook.packaged !== null`), `/api/status`, or `/assets/characters/pixel-v1/dev.png`.
  - `scripts/pack-smoke.mjs` skips `setup --platform gemini` and skips `uninstall` on all 3 platforms (also stale fail label `'assertion-3-hook'` at `:369`).
  - Add a focused `windows-latest` CLI/hook smoke job (`AVO-211`).

### 4.3 Repo Hygiene, Packaging & Local Working-Tree Notes

- **[HYG-1 · P2 · `NEW`] 14.1 MB (64% of the 22.13 MB repo) is non-runtime media & review artifacts** — `docs/reviews/` holds 6.60 MB (incl. 4 MP4s + 50+ PNGs); `docs/assets/marketing/` holds 3.80 MB across 2 PNGs; **orphaned unused PNGs** `docs/screenshot.png` (262 KB) and `docs/screenshot-zh-TW.png` (400 KB); **3 accidentally tracked Playwright PNGs** (`output/playwright/*.png`, 420 KB — `.gitignore:74` only ignores `/output/product-audit-*/`). This inflates every `npx github:KbWen/agent-virtual-office` cold clone.
- **[HYG-2 · P2 · `Extends AVO-260`] `public/` copies CLI hooks (191 KB) & `PROVENANCE.md` (19.7 KB) into `dist/` and serves them over HTTP** — Move `PROVENANCE.md` to `docs/assets/` and consider relocating `public/hooks/` to top-level `hooks/` (updating `bin/cli.js`, `scanSessions.mjs`, `package.json`, `Dockerfile`) so `server.mjs` stops serving CLI scripts over HTTP.
- **[HYG-3 · P2 · `NEW`] Three diverged copies of `deploy_brain.*` + `.gitignore` / `_product-backlog.md` / doc drift**
  - Delete obsolete tracked `scripts/deploy_brain.{cmd,ps1,sh}` (points to dead `agentcortex/bin/deploy.sh`, superseded by `installers/deploy_brain.*`).
  - Remove dead `overrides.esbuild` from `package.json:79` (0 entries in `package-lock.json` under Vite 8/Rolldown).
  - Deduplicate `.gitignore` (`:51-67` vs `:103-134`), add `output/playwright/` and `.tmp*/` to `.gitignore`, deduplicate `_product-backlog.md:207-221`, sync `README.zh-TW.md` (`OFFICE_ALLOWED_HOSTS` troubleshooting & Windows Firewall wording), update `docs/deployment/DEPLOYMENT.md:187-194` env table (`OFFICE_STATUS_DIR`, `OFFICE_ANTIGRAVITY_*`), and prune unreferenced `scripts/door-contention-check.mjs`.
- **Heads-up on uncommitted local WIP in `main` (not in `7967639`):** The owner's local `main` working tree has uncommitted visual upgrades to `PixelOffice.jsx` (`PersonalDesk`) and `TopDownFurniture.jsx`. Before committing those local WIP edits, fix 4 small defects spotted in the diff: (1) WIP `Whiteboard` sticky notes (`x+53`, `x+54`) overflow the `w=55` board right border by 7 units; (2) WIP `RoundTable` succulent/magazine collides directly beneath `<ScenePaperStar x={175} y={487} />`; (3) WIP Ops terminal adds an unconditional `<animate>` ignoring `reducedMotion`; (4) WIP ergonomic dark chair palette (`#232730`) diverges from seated `ChairBack` (`#3b3b44` in `CharacterBody.jsx:64-77`).

---

## 5. Visual & UX Elevation (Protected-Surface & Honesty Safe)

All upgrades keep viewBox `0 0 800 560`, `LABEL_SCALE_MAX = 1.5`, `movementSystem.js` coordinates, and `officePalette.test.js` R1–R5 intact; all require owner visual review before shipping:

1. **Cohesive Material & Architectural Depth Pass** — Bring the remaining 8 flat v0.1 landmark props (`GateBooth`, `CoffeeMachine`, `VendingMachine`, `Printer`, `WC`, `PhoneBooth`, `Rug`, `FramedArt`) up to the beveled wood/slate/shadow grammar (syncing `ChairBack`); replace the 103 black `<line>` nodes of `GRID_LINES` (`PixelOffice.jsx:790-799`) with a single warm oak wood-plank `<pattern>` (`opacity="0.035"`); add `3px` wall-base ambient occlusion along interior wall undersides.
2. **Weather-Aware Real-Time Daylight Shafts** — When `lightingEnabled && weather === 'clear' && hour ∈ [7..18]`, cast subtle (`opacity 0.05–0.08`) sunbeam trapezoids from the 10 exterior north windows shifting angle across morning → noon → golden hour, vanishing honestly in cloudy/rain/storm weather (rendered beneath agents so status rings stay crisp).
3. **Pixel-Mode Cohesion for `HelperHuddle` & All 6 Pet Skins** — Render a crisp pixel-block `HelperSprite` variant when `appearance === 'pixel'`, and complete distinct `ALERT` / `CELEBRATE` / click-reaction sprites for `Rabbit`, `Bird`, and `Hamster` in `petSprites.jsx`.
4. **Honest Seated-Only Desk Monitor Glow** — `AVO-125` dropped desk-fixed status glow before `isSeatedAtDesk()` (`src/systems/seating.js`) existed. Now, dimming unoccupied monitors and brightening the IDE screen + a neutral-cool glow (`opacity="0.08"`, never status hues) strictly while `isSeatedAtDesk()` holds provides instant, 100% honest workstation occupancy cues.
5. **Grounded Motion Micro-Polish** — Add a straight-line floor shadow ellipse sliding beneath `FlyingDocument` (shrinking at arc peak), swap `BehaviorBubble` `feDropShadow` for crisp pixel-style offset shadow rects, and tint `DailyCard` room windows by real local `hour` (alongside fixing `VIS-5`).

---

## 6. Architecture & Security Audit (OWASP A01–A10)

### 6.1 Security Findings Summary

| ID | Sev | OWASP | Location | Risk & Concrete Fix |
|---|---|---|---|---|
| **SEC-1** | **CRITICAL** | A03 Injection | `bin/cli.js:1265` | Claude `setup` writes unescaped POSIX double-quoted `node "${hookDest}"` (`$VAR`/`$(...)`/backtick expansion). **Fix:** Use `shellQuotePosix` (matching Codex/Gemini) and accept both legacy & quoted forms in `exactClaudeCommand` (`:317-325`). |
| **SEC-2** | **HIGH** | A01 / A02 | `bin/cli.js:1503`, `server.mjs:143,330,628,666`, `vite.config.mjs:279,364,679`, `scanSessions.mjs:319`, `office-status-hook.js:930-972` | Dev CLI binds `0.0.0.0` by default; GET `/api/status`, `/api/status/stream`, `/api/health` ignore `OFFICE_API_TOKEN`; single-session `/api/status` leaks internal `_`-prefixed hook fields (`_sessionOwnerHash`, `_promptId`, etc.); `extractContext` leaks `WebFetch.query` verbatim, `AskUserQuestion` text, `Grep` pattern, and Windows `Agent` paths (`C:\...`). **Fix:** Default dev CLI to `127.0.0.1` (require `--host` to expose LAN); allowlist public fields in `publicStatusJson` (strip internal `_` fields + `activeFile` basename/relative per `AVO-255`/`R4`); remove `WebFetch.query` passthrough & fix Windows `Agent` regex; add optional read-auth gate when `OFFICE_API_TOKEN` is set. |
| **SEC-3** | **HIGH** | A04 / A05 | `src/server/scanSessions.mjs:214-243` | `readSessionFileCached` uses `statSync` (follows symlinks) + unbounded `readFileSync` with no `isFile()` or size cap — symlink/FIFO in `STATUS_DIR` OOMs or hangs Node. **Fix:** `lstatSync`, require `st.isFile() && !st.isSymbolicLink()`, enforce `st.size <= 128 * 1024`. |
| **SEC-4** | **HIGH** | A04 / A05 | `vite.config.mjs:364-392` | Default LAN dev server has no `MAX_SSE_CLIENTS` ceiling and no HTTP slowloris timeouts (`headersTimeout`/`requestTimeout`/`maxHeadersCount`). **Fix:** Share `MAX_SSE_CLIENTS` and `httpServer` timeout hardening with `server.mjs`. |
| **SEC-5** | **HIGH** | A01 CSRF/Spoof | `public/bridge.js:97-105`, `public/bridge.html:7` | Same-origin `/bridge.html?dev=blocked...` auto-broadcasts query params over `BroadcastChannel` on load with no `frame-ancestors` in dev — any website can spoof office state via iframe/popup, bypassing token & CORS. **Fix:** Require explicit user click to send (no auto-send on query load) and emit `frame-ancestors 'none'` on `/bridge.html` (or exclude `bridge.html` from prod `dist/`). |
| **SEC-6** | **HIGH** | A04 / A02 | `public/hooks/office-status-hook.js:76,95-107,378`, `office-status-codex.js:206,229` | Unbounded stdin buffering (multi-MB `PostToolUse` `tool_response` spikes memory/parse cost); opt-in `office-hook-capture.jsonl` and status/launch/skill files written with default umask (`0644`) instead of `0o600`. **Fix:** Bound stdin read (extract header fields on oversized payloads) and pass `{ mode: 0o600 }` on all private hook/capture writes. |
| **SEC-7** | **MEDIUM** | A04 / A05 | `server.mjs:356,409,456`, `vite.config.mjs:320,508,608` | `413 Payload Too Large` calls `req.resume()` and drains arbitrarily large attacker streams until timeout. **Fix:** `res.setHeader('Connection', 'close')` + `res.end(..., () => req.destroy())`. |
| **SEC-8** | **MEDIUM** | A01 / A10 | `public/hooks/office-status-hook.js:1098`, `office-status-codex-hook.js:87` | `event.transcript_path` passed to `statSync`/`openSync` without blocking UNC/device paths (`\\server\share` NTLM disclosure on Windows) or non-regular files (FIFO hang). **Fix:** Enforce `path.isAbsolute`, reject `/^[\\/]{2}/` and `\0`, and require `st.isFile()`. |
| **SEC-9** | **MEDIUM** | A08 | `Dockerfile:5,29`, `bin/cli.js:1487` | Unpinned `FROM node:22-alpine` (no digest); `bin/cli.js` falls back to `npm install` instead of `npm ci` when lockfile exists. **Fix:** Pin base image digest; prefer `npm ci` when `package-lock.json` is present. |
| **SEC-10** | **LOW** | A05 | `server.mjs:184,238-241`, `public/bridge.html:47,130` | `net.isIP(host)` makes the `SERVER_IPS` loop dead code (permits arbitrary IP literals in `Host`); `SERVER_IPS` is never refreshed on VPN/DHCP change; `bridge.html:130` shows `postMessage(..., '*')` and omits `rel="noopener noreferrer"`. |

**Verified-Safe Controls (no action needed):** Constant-time SHA-256 + `timingSafeEqual` token check with non-short-circuiting header eval (`server.mjs:275-299`, `vite.config.mjs:126-178`); `safeParseUrl` crash guard (`server.mjs:136`); DOM-safe `createElement`/`textContent` in `bridge-ui.js`; server overwrites `_cwd = PROJECT_ROOT` on POST; ReDoS-safe hook regexes; identity-verified rename-steal lock in `office-status-hook.js`; `npm audit` = `0` vulnerabilities.

### 6.2 Architectural Improvements & AVO-222 Prerequisites

1. **[ARCH-1 · HIGH] Consolidate ~450 LOC duplicated API server into `src/server/officeApi.mjs`** — Almost every dev-vs-prod bug (`SEC-4`, `BUG-6`, `BUG-10`, `BUG-16`) comes from maintaining parallel HTTP/SSE/CORS/auth/rate-limit/watcher code in `server.mjs` (832 LOC) and `vite.config.mjs` (901 LOC). Extract `createOfficeApi({ statusDir, projectRoot, packagedHookVersion, env })` shared by both (no new public npm API — respects `ADR-009`).
2. **[ARCH-2 · MEDIUM] Break reverse layer imports (`systems/ → components/`) & isolate overlays with granular `ErrorBoundary`s**
   - `src/systems/ambientSound.js:23` imports `moodToWeather` from `../components/TopDownFurniture.jsx` (664-line React/SVG file) → use `classifyMood(mood).family` in `src/systems/classify.js:583`.
   - `src/systems/tabTitle.js:3` imports `attentionStripState` from `../components/controlPanelLabels.js` → move pure helper to `src/systems/rosterModel.js`.
   - Wrap optional overlays (`AgentInspector`, `ActivityFeed`, `CozyCardPreview`, `OfficePet`) in isolated `<ErrorBoundary>`s (`App.jsx:57,68`) and clear `selectedAgent` on Retry.
3. **[ARCH-3 · MEDIUM] Incremental decomposition of god-modules & contract deduplication (`Extends AVO-181`)**
   - Follow `docs/architecture/monolith-extraction-map.md` and `ADR-009`: move pure pixel matrices + `BehaviorIndicator` out of `AgentCharacter.jsx` (1,882 LOC); lift the 7 background controllers out of `PixelOffice.jsx` (1,655 LOC) into an `OfficeRuntime` hook in `App.jsx`; route `store.js`'s 14 raw `localStorage` calls through `safeStorage.js`.
   - Import `VALID_ROLES` from `statusContract.mjs` in `store.js:392` and `scanSessions.mjs:27,391` (both already import `statusContract.mjs`!); unify `baseRole()`, `getLocalDayKey()`, `recentSignal()`, and expand parity tests to cover all 5 `fileToRole` copies and `office-status-codex.js`.
4. **[ARCH-4 · AVO-222 Transcript-First Prerequisites]** Before implementing `AVO-222` (hybrid session-log reader + minimal blocked hook):
   1. Extract a shared async lock/atomic-write/watcher helper with stale-lock reclaim (`BUG-4`) and unified `sweepStatusDir.mjs` rules.
   2. Add `mtimeMs`-first pre-filtering before tail-probing (`BUG-14` prevents multi-MB churn across thousands of Claude/Codex JSONLs).
   3. Design a same-session merge key (`sessionOwnerHash`) in `scanSessions.mjs` so a server log reader + optional blocked hook for the same session merge into one agent instead of triggering `multi-session` duplicates.
   4. Replace hardcoded `HOOK_ORIGIN` / `isSingleFileSnapshot` source lists (`BUG-7` / `R1`) with a server-owned snapshot/contract metadata registry.
   5. Gate all server-side watchers behind `httpServer.once('listening')` (`AVO-260`) and document `~/.codex/sessions` + `OFFICE_PROJECT_ROOT` mounts for Docker (`BUG-8`).

---

## 7. Recommended Claude Cloud Execution Waves

Keep PRs small, focused, and failing-test-first (per `AGENTS.md`):

- **Wave 1 — Security & Alert Truth (highest urgency, pair with R1 & R2 from `2026-12-23-audit.md`):**
  1. `R1` + `R2` + `BUG-7` (Gemini/Antigravity representative retirement & delayed-poll generation guard).
  2. `SEC-1` + `SEC-3` + `SEC-5` + `SEC-6` + `SEC-7` + `SEC-8` (Claude hook quoting, `lstatSync`+size cap, `bridge.html` no-auto-send, hook stdin cap + `0600` perms, `413` socket destroy, `transcript_path` UNC guard).
  3. `BUG-0` (AVO-250 `HOOK_ACTIVE_MS` / stale fallback resurrection) + `BUG-1` (`desktopNotifier` `PermissionRequest`) + `BUG-2` (Claude hook `activeCount` / `_stopped`).
  4. `BUG-4` (stale-lock reclaim in `antigravityWatcher` & `office-status-gemini` + `sweepStatusDir` rules — pairs with `R7`).
  5. `SEC-2` + `R4` (public allowlist in `publicStatusJson`, `activeFile` basename/relative, `WebFetch.query` removal, default loopback or read-auth strategy).
- **Wave 2 — Server Consolidation, Honesty & Hot-Path Performance:**
  6. `ARCH-1` + `BUG-5` + `BUG-6` + `BUG-10` + `BUG-16` + `SEC-4` (shared `src/server/officeApi.mjs`, symlink-safe `realDist`, `fs.watch` `'error'` listener, `STATUS_DIR` in `/api/lang` + `R6`, dev `MAX_SSE_CLIENTS` + timeouts).
  7. `BUG-3` + `HON-1` + `HON-2` + `HON-3` (`contextBubble` `idle` guard & 20% gate, protect `ACTIVE_SESSION_STATUSES` from `pass-document` & `doSchedule`, stop pet celebrating on blocker expiry, `OVERTIME` guard).
  8. `PERF-1` + `PERF-2` + `BUG-20..24` (`integrationHealth` throttle, `ControlPanel` selector + `StripScroller` dep, `idleGapInfer` Map/sig fix, `ambientSound` guards, `worktree` `homePosition`, `awaiting-approval` feed logging).
- **Wave 3 — Visual Bugs, Accessibility, CI & Hygiene:**
  9. `VIS-1..8` + `A11Y-1..5` (Whiteboard offset, `reducedMotion` sweep + delete `NightSky`, inspector connector clamp, `DailyCard` contrast/CJK wrap, `NarrowRoster` `tokens.ctx`, keyboard-accessible objects, `<html lang>`, dialog shortcut guard, ARIA dialog fix, `tests/localesParity.test.js`). *(Any layout/appearance change touching Protected Surfaces requires owner visual approval.)*
  10. `CI-1..2` + `HYG-1..3` + `BUG-8` + `BUG-11` + `BUG-17` (`vitest.config.mjs`, `security.yml` cron + single Semgrep, `docker-smoke` `--read-only`, `Dockerfile` + `docker-compose.yml` `OFFICE_PROJECT_ROOT`, `nginx.conf` SSE block, `pack-smoke` Gemini/uninstall, Windows dev shutdown, remove obsolete `scripts/deploy_brain.*` / tracked `output/playwright/*.png` / orphaned `docs/screenshot*.png`).
- **Wave 4 — Owner-Selected Enhancements & AVO-222:**
  11. `PERF-3` (bundle slimming & `build:single` resolution), `ARCH-2..4` (reverse-import cleanup + AVO-222 prerequisites), and owner-approved picks from §3 (Product Ideas) & §5 (Visual Elevation).

---

## 8. Routing Actions

```yaml
routing_actions:
  - {finding: "SEC-1 Claude hook POSIX double-quote injection", target_doc: "docs/specs/hook-robustness-privacy.md", status: pending, owner: unassigned}
  - {finding: "SEC-2/R4 LAN exposure, read-auth boundary, internal _ fields & hook extractContext leaks", target_doc: "docs/specs/who-is-waiting-wave.md", status: pending, owner: unassigned}
  - {finding: "SEC-3/SEC-4/BUG-5/BUG-6/ARCH-1 server hardening & shared officeApi.mjs consolidation", target_doc: "docs/specs/engineering-audit-remediation.md", status: pending, owner: unassigned}
  - {finding: "BUG-0 AVO-250 310s working/writing-notes root cause (HOOK_ACTIVE_MS & ambient idle roll)", target_doc: "docs/specs/_product-backlog.md", status: pending, owner: unassigned}
  - {finding: "BUG-1 desktopNotifier misses direct PermissionRequest awaiting-approval", target_doc: "docs/specs/desktop-notifications.md", status: pending, owner: unassigned}
  - {finding: "BUG-2 Claude hook activeCount omits planning/awaiting-approval causing _stopped re-arm", target_doc: "docs/specs/who-is-waiting-wave.md", status: pending, owner: unassigned}
  - {finding: "BUG-3/HON-1/HON-2/HON-3 contextBubble idle/gate bypass, pass-document/doSchedule R1 leaks, pet expiry celebrate", target_doc: "docs/specs/dialogue-interaction-layer.md", status: pending, owner: unassigned}
  - {finding: "BUG-4/R7 permanent lock wedge in antigravityWatcher & office-status-gemini + sweepStatusDir coverage", target_doc: "docs/specs/antigravity-gemini-hook-integration.md", status: pending, owner: unassigned}
  - {finding: "PERF-1/PERF-2/PERF-3 ControlPanel/integrationHealth re-renders, idleGapInfer & bundle/build:single", target_doc: "docs/architecture/monolith-extraction-map.md", status: pending, owner: unassigned}
  - {finding: "VIS-1..8 & A11Y-1..5 Whiteboard offset, reduced-motion sweep, DailyCard contrast/CJK, keyboard/ARIA fixes", target_doc: "docs/specs/_product-backlog.md", status: pending, owner: unassigned}
  - {finding: "CI-1..2/HYG-1..3/BUG-8/BUG-11 vitest config, security.yml schedule, Docker/Nginx fixes & repo hygiene", target_doc: "docs/specs/_product-backlog.md", status: pending, owner: unassigned}
```

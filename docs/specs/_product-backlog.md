---
status: living
title: Agent Virtual Office — Product Backlog
created: 2026-05-29
last_updated: 2026-12-22
---

# Agent Virtual Office — Product Backlog

> Living index of planned features. Bootstrap reads this to detect ongoing product work.

> [!IMPORTANT]
> **Backlog hygiene rule (owner, 2026-06-15): there is no "Deferred" limbo state.** Every item is
> exactly one of: **DO** (open + actionable), **REFINE** (rewrite into a more precise item), or
> **CLOSE** (`Cancelled` — won't build; reason + decision record required). Items never linger as
> "maybe later". When closing, either delete or move to `## Closed` with a one-line reason.

> **Rotations:**
> - 2026-05-29 — prior backlog #1–#73 (~100% Done) rotated to `_shipped-log.md`.
> - 2026-06-15 — AVO-101+ wave (54 Done/Shipped rows) rotated to `_shipped-log.md`; 11 items
>   closed (7 off-mission per ADR-006 · 2 ADR-rejected · AVO-112 + AVO-137 closed on review).
>   `main` is the canonical product state (all waves merged).

---

## Feature Inventory — Open / On-Mission Work

> Priorities express impact. The approved visual sequence starts with AVO-205 preflight and
> AVO-204 measurement, then AVO-202 visitor work, AVO-204 forced runs, AVO-203 readability, and
> AVO-205 reconciliation. For the rollout, AVO-199 is delivered, followed by AVO-201 and AVO-200.

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-202 | Finish visitor lifecycle verification and size the foot-anchored boss | review-finding | game-feel | P1 | Draft pending publication | feature | Pending | Partial upstream delivery in PR #267: boss/dog shared navigation and lounge collision fix. The larger boss remains open. Reconcile the draft footprint, door contention, pause and lifecycle checks against v1.7.0 before changing routes. |
| AVO-205 | Accurate delivered-state resume pointers and planning-checkout provenance | review-finding | tech-debt | P2 | Draft pending publication | quick-win | Pending | Audit F-06; owner-aware correction using actual delivery evidence; preserve untracked approved AVO-199/200/201 bundle and manifest. |
| AVO-204 | Soak timing/report truth, forced visitor coverage and watcher-test stability | review-finding | ci-infra | P2 | Draft pending publication | feature | Pending | Audit F-04/F-05; measurement foundation first, forced rendered visitor scenarios after AVO-202; unchanged coverage thresholds. |
| AVO-203 | Procedural character action, direction and narrow-view readability | review-finding | vibe-rebalance | P2 | Draft pending publication | feature | Pending | Audit F-01/F-02/F-03; preserve scene geometry and existing quiet controls; draft design; follows stable visitor/test baseline, not dependent on PNG pipeline. |
| AVO-201 | Real-clock quiet night/weekend window and existing-light polish | product | vibe-rebalance | P3 | docs/specs/avo-201-real-clock-off-hours.md | feature | In Progress | Runtime delivered 2026-12-22 behind `offHoursEnabled` (default `false`, so today's office is unchanged): partial blinds and softer room glow only when the office is quiet at night or on a weekend, and the OVERTIME chip only with fresh real work. Remaining: the owner approves the captures in `docs/reviews/2026-12-22-wave/` before the flag is turned on (at normal zoom the treatment is very faint, so the approval may ask for a stronger one); with the flag on, the chip can outlive expired work by up to one clock tick (about 60 s). |
| AVO-200 | Signal-driven single planning seat in the existing meeting room | product | real-ai-behavior | P3 | docs/specs/avo-200-planning-pod-meeting-room.md | architecture-change | Pending | Plan frozen; ADR-011 and design accepted; after AVO-199 shared rollout config; runtime not started. |
| AVO-207 | Pixel gait cycles and further reviewed views | product | brand | P3 | docs/specs/avo-207-pixel-walk-cycles.md | feature | In Progress | Increment 1 shipped in PR #273 (2026-11-14): walk-cycle mechanism, derivation recipe (`scripts/pixel_walk_derive.py`, `--review` overlay required) and Res's cycle. Remaining: other roles' cycles after Gemini fix waves 5A/5B pass per-role review (frames must match the master natively; no resizing), then boss/dog/cat. Increment 2 shipped (2026-11-14/15, stacked on PR #273): all eight roles walk (PM/QA/Ops/Designer/Gate from 2x2 walk sheets, uniformly scaled; near/far tone swap), vertical walking reuses the side cycle, halo rule. Remaining: boss/dog/cat; optional sheet-based redo of back/action views. |
| AVO-124 | Agent appearance customization (sprite cosmetics — hats/accessories/outfits) | product | brand | P3 | — | feature | Pending | AVO-160 for PNG path |
| AVO-211 | Run a focused Windows CLI smoke job in CI | infra | ci-infra | P3 | — | quick-win | Pending | [CI](../../.github/workflows/ci.yml#L9) currently runs the product jobs on Ubuntu. The [pack smoke spec](npm-pack-install-smoke.md) scoped Windows to local verification. Reuse the existing Windows-aware setup, uninstall, and hook fixtures in a small `windows-latest` job with isolated temporary config directories. |
| AVO-221 | Keep a launch record intact on filesystems without hard links | review-finding | tech-debt | P3 | — | quick-win | Pending | Review 2026-12-22 of the v1.7.3/v1.7.4 hook changes: where hard links are unavailable the launch record is written in place, so a crash mid-write can leave a truncated record and that session stays hidden until the 30-day prune. Write to a temporary name and rename, and treat an unparseable record as missing. While there, confirm whether a reused session id can stay pinned to a deleted worktree. No report from a real install yet. |

---

## Recently Delivered

> Recent delivery records. Earlier waves are in [_shipped-log.md](_shipped-log.md).

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-215 | Fit long custom names inside the agent inspector header | review-finding | ui-rendering | P3 | docs/design/inspector-header-and-feed-bounds.md | quick-win | Shipped | Shipped 2026-12-22: the header name is cut by measured width in its own font (the speech-bubble fit) and ends in an ellipsis at least 4 units before the close target; the full name stays on the dialog label and a tooltip. Measured in headless Chrome, full and panel views: an 80-character Latin name ran 211 units past the close target before, and now stops 4 units short of it; CJK 13 units short. |
| AVO-216 | Keep the expanded Activity Feed scrollable in short windows | review-finding | ui-rendering | P3 | docs/design/inspector-header-and-feed-bounds.md | quick-win | Shipped | Shipped 2026-12-22: the list height is bounded by the space above the bottom control bar, sized for the bar with its "Waiting on you" strip. Measured with 20 entries: at 640x360 the panel covered the bar by 34 px before and now ends 9 px above it even with a blocked agent; at 320x300 the last row is reachable; unchanged at 1280x800. |
| AVO-218 | Do not treat Ctrl/Cmd/Alt chords as office shortcuts | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 (found in the review of v1.7.2-v1.7.4 changes): Ctrl+L (browser address bar) also switched the office language, and Ctrl/Alt+Space toggled pause. Chords with Ctrl, Cmd or Alt are now ignored. |
| AVO-219 | Poke a focused agent once per key press | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 (same review): holding Space or Enter on a focused agent re-poked or re-toggled the inspector on every key repeat. The first press acts; repeats are swallowed and do not scroll the page. |
| AVO-220 | Stop slow-machine timeouts from failing process and filesystem tests | review-finding | ci-infra | P3 | — | quick-win | Shipped | Shipped 2026-12-22: the long-standing "Windows tar" failure was two things in `tests/googleAdaptersServerIntegration.test.js`: `npm pack` passing its 20 s limit under load, and Git for Windows tar reading `C:` in the archive path as a remote host (exit 128). Extraction now uses a relative archive name; five other spawn-heavy files get a 60 s ceiling. No assertion changed. |
| AVO-214 | Prevent held keyboard shortcuts from toggling repeatedly | review-finding | info-density | P3 | — | quick-win | Shipped | v1.7.2: held Space and L act once per press; focused controls retain native Space behavior. |
| AVO-217 | Keep confirmed agent history visible after ambient activity | review-finding | real-ai-behavior | P3 | — | quick-win | Shipped | v1.7.2: confirmed inspector history survives 50 ambient entries; current behavior remains visible. |
| AVO-208 | Make the Settings gear toggle reliably and restore keyboard focus | review-finding | info-density | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): the gear counts as inside for click-outside, so its second click closes; open focuses the first menu item; Escape closes and returns focus to the gear and stops there, so an inspector underneath stays open. Verified in headless Chrome. |
| AVO-209 | Keep Settings visible and clickable in short windows | review-finding | info-density | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): inner scroll box bounded to `calc(100dvh - 6.5rem)` so its top (56 px) clears the collapsed Activity Feed toggle (52 px), popover `z-[60]`; at 640x360 and 320x300 every row hit-tests to itself at left/centre/right; menu unchanged at 1280x800. |
| AVO-210 | Keep the office usable when browser storage is unavailable | review-finding | tech-debt | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): `src/utils/safeStorage.js`; the four unguarded sites (i18n language read/write, onboarding read/write) now fall back; every other src/ storage site was already guarded. Verified with a throwing `localStorage` getter in headless Chrome. |
| AVO-212 | Show worktree agents and their blockers in list view | review-finding | real-ai-behavior | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): NarrowRoster no longer filters session agents; rows show the branch slug and waiting names read `Developer (feat-x)`. Tests fail on the old code. |
| AVO-213 | Give the agent inspector a predictable keyboard focus path | review-finding | info-density | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): inspector is `role="dialog"` named after the agent; open focuses it (preventScroll); close restores focus to the opener when focus would otherwise be stranded. |
| AVO-160 | Optional Classic/Pixel appearance and sprite-asset pipeline | product | brand | P3 | docs/specs/phased-pixel-character-refresh.md | feature | Shipped | v1.7.0, PR #267: eight reviewed masters, atomic preload, seated back views and honesty-gated poses. PR #268 refined the seated chair back. Gait frames continue in AVO-207. |
| AVO-141 | Comms / vertical (☰ roster) deeper optimization — "still lots of room" | product | vibe-rebalance | P2 | docs/specs/living-office-events.md | quick-win | Shipped | **Reframed by a 4-expert panel** to comms-feed honesty + dedup (the rail was already mature; "densify to fill room" rejected). Shipped: floating ActivityFeed → real-events `eventFeed` only + self-hide in roster mode. Idle-condense / adaptive-height / chrome-trim panel-rejected. |
| AVO-161 | Dialogue & interaction layer (台詞/文字) — Wave A & Wave B SHIPPED | product | game-feel | P1 | docs/specs/dialogue-interaction-layer.md | feature | Shipped | ADR-007. **Wave A SHIPPED 2026-06-15 (PR #166)**: S1 quiet-worker reduction + rng seam · S1b de-fabricate generateCrossReaction · S2 5 voice archetypes (en+zh) + open-ended pools + AC-O2 lint. **Wave B SHIPPED 2026-10-01**: Deepened 8 agent roles with distinct personalities, hobbies, life philosophies, and daily quirks; expanded contextBubbles and gossip pools with 1:1 en/zh parity and strict non-terminal honesty validation. |
| AVO-198 | Antigravity passive observer + independent Gemini CLI hook adapter | product | real-ai-behavior | P2 | docs/specs/antigravity-gemini-hook-integration.md | feature | Shipped | PR #258: isolated adapters and setup; full2809 PASS; owner-approved remaining live-validation limits documented. |
| AVO-199 | Honest all-quiet office: observed-idle state and calm presentation | product | game-feel | P2 | docs/specs/avo-199-all-quiet-calm-state.md | feature | Shipped | Delivered 2026-10-21: trusted source observation, transient calm and existing health/audio integration; actual visuals accepted; calm enabled; full2897PASS plus browser/build/smoke/governance evidence archived. PR merge is separate. |
| AVO-206 | Scene-native cozy gestures and duration-sensitive paper star / postcard export | product | game-feel | P3 | docs/specs/cozy-interactions.md | feature | Shipped | Owner-authorized agent verification;2972PASS/3existing skips; production preview/export,4viewport and panel checks PASS; preserves AVO-199 calm runtime. |
| AVO-187 | Door-crossing stack — agents pausing at a door are ALWAYS visually overlapped | product | office-runtime | **P1** | [Spec](avo-187-temporal-doorway-claim.md) | feature | Shipped | Atomic full-route physical-door claims now serialize both directions with stable FIFO tickets, fencing, and rendered-truth lifecycle release. Commit `018ef1e`; AC1–AC13 include all-door forced contention and a 10-minute visual cold-watch. |
| AVO-188 | Abort sites leave a stale `isMoving: true` on a standing agent | product | data-path | P2 | [Spec](avo-188-abort-movement-in-place.md) | quick-win | Shipped | Abort paths now atomically copy the last rendered position into `position` and `targetPosition`, clear motion/journey truth, and preserve live teardown restoration. Commit `ac07a4d`. |
| AVO-189 | `shouldRecordRafWatchdogRestart` is structurally dead — reads 0 on a broken build | product | ci-infra | P3 | [Spec](avo-189-reachable-raf-watchdog-diagnostic.md) | quick-win | Shipped | The first focused lost-chain restart is now observable while pending-frame and unfocused noise gates remain unchanged. Commit `feb23ef`. |
| AVO-190 | `sim-soak` blind-reuses ANY server on :5173 without verifying it is AVO | product | ci-infra | P2 | [Spec](avo-190-soak-target-identity.md) | quick-win | Shipped | Shared source-module identity probe now rejects unrelated or unproven targets before Playwright; only explicit connection refusal on the default origin permits spawning Vite. Commit `fec1086`. |
| AVO-191 | `pickParticipants` falls back to ALL agents when <2 are available — a genuinely-working agent can be taken over by an office event | review-finding | office-runtime | P2 | — | quick-win | Shipped | The roster fallback is gone: too few genuinely-idle agents now yields an EMPTY cast and the event simply does not happen. It was **four** sites, not the two this row recorded, and removing it needed an empty-cast guard at all six callers — `activeEvent` is the global event mutex, so a phantom one blocks every later event for its duration. Low blast radius for a measurable reason: `isAvailable` counts an untracked agent as available, so the fallback required ≥7 of 8 agents tracked working/blocked/in-event before it could fire. store.js's false R1-safe comment corrected in place. Commit `447b149`. |
| AVO-193 | A coffee-machine click on a fully-busy office gives no feedback at all | review-finding | game-feel | P3 | — | quick-win | Shipped | Filed out of AVO-191 rather than folded into it. With no honest cast, `triggerInteractiveEvent` falls through to `fireInteractionReaction`, which maps only `deploy-success`→ops and `eureka`→arch — so a `tea-break` click produces nothing. Strictly better than the relocation it replaces and nothing false is claimed (ADR-008 honest-neutral bar), but the click reads as broken. Closing it means a new reactor mapping, a locale key in en + zh-TW, and a design call about **who** reacts — content, not a bug fix. **Shipped 2026-09-20 (PR #241).** The machine answers for itself: screen `CAFE` -> `BUSY` plus three wisps of steam for 2s, chosen by the owner from rendered candidates. The refusal is untouched -- the feedback hangs off the falsy return of `triggerInteractiveEvent`, so nobody is moved and nothing is claimed; measured in a real browser, positions, statuses and the full id->bubble-text map are identical before and after. Steam is a CSS `@keyframes`, not SMIL (an `<animate begin="0s">` mounted after load renders already-finished). |
| AVO-194 | `lunch-nap` shows a genuinely-working agent as asleep — the second R1 hole, and it does not go through `pickParticipants` | review-finding | office-runtime | P2 | — | quick-win |  Shipped |  **Shipped 2026-09-02 (PR #220, squash `7cf428d`).** It was THREE sites, not the one this row recorded. Root cause was reachability rather than forgetfulness: the availability predicate was a closure INSIDE `pickParticipants`, so no time-linked handler could apply it even in principle. Now a module-scope `isAgentAvailable(id, agents, externalStatus)` shared by all three callers. (1) 12:00 lunch nap now draws from available agents only, and `setActiveEvent` moved BELOW the cast so an empty cast cannot arm the global event mutex for 45s with nobody asleep. (2) 14:00 post-lunch drowsiness was an unrecorded THIRD site with two harms — a fabricated `tired` expression AND a `null` bubble argument that CLEARS what the agent was saying; the ring and name-pill come from `externalStatus`, which bounds that to voice rather than state. The open product question in this row is answered: **one free agent IS a real cast** (`>0`, not `>=2`) — unlike `all` / `random-2-3` group fictions, a nap is per-agent and one person napping alone is honest, so the guard narrows the cast without disabling the beat. The pre-existing `Fix 1` test turned out to be asserting a PHANTOM lunch-nap (the old code armed `activeEvent` before computing the cast, and its Math.random accounting was wrong), and was corrected. 4 new tests, all mutation-verified; both sites additionally proven in a real headless browser.
| AVO-195 | `sim-soak` has no invariant for a STALE BEHAVIOUR LABEL — the office can say an agent is doing X for minutes while it is doing something else, and the gate cannot see it | review-finding | ci-infra | P2 | — | quick-win |  Shipped |  **Detection half shipped 2026-09-02.** `detectStaleLabels` lives in `soakInvariants.mjs` (the gate owns it; `officeRhythm` imports it, not the reverse) and surfaces as a NON-FAILING `warnings.staleLabel`, following the `groupStack` warn-then-promote precedent. Two designs were rejected on evidence first. A 90s threshold — set from control runs whose worst case was 74-78s — **false-positived on the very first real soak** at 94.9s and 100.5s. Restricting to event-set behaviours was **refuted by measurement**: `eat-snack` / `nap` / `stretch` / `chat` are all in the `doSchedule` pools, and of the twelve behaviours the event handlers set only `meeting` is event-only. The shipped threshold is derived from the ceiling instead — a behaviour lasts <=65s plus ~10-20s of walk, and `pickBehavior` CAN repeat because the anti-repeat ring guards messages not behaviours, so **180s** requires three consecutive identical picks to fire legitimately. `maxStaleLabelMs` prints every run regardless, because a binary verdict hides the trend: healthy `main` reads 57-99s against the 254s that motivated the check. Known limitation, documented in the module: an unchanged label cannot be distinguished from repeated identical picks, so this is a smoke signal rather than proof. Promotion to a failing violation remains open and should follow the same quiet-period route. |
| AVO-196 | Panel mode: a speaker just BELOW the crop (lounge / research) still shows its bubble inside the crop with no visible speaker | review-finding | ui-rendering | P3 | — | quick-win | Shipped | Found in the 2026-09-19 review round 2 (PR #236); pre-existing on `main`. Examples: lounge `stretch` at (180,490) puts its bubble at y 388–414, fully inside the wide and initial crops, speaker invisible; `coffee` at (80,475) likewise. PR #236 stopped the ABOVE / LEFT / RIGHT cases (an off-crop speaker's bubble is neither flipped nor clamped into view) and deliberately left this one: hiding the bubble collides with ADR-007 (voice is not suppressed), so it is a design decision, not a bug fix. Measure first with a staged panel capture (the round-2 reviewer's numbers are computed, not rendered). **Shipped 2026-09-20 (PR #240).** Owner chose the rule from rendered candidates: hide the bubble when the speaker's ANCHOR is outside the visible crop, except `blocked`/`awaiting-approval` (ADR-007 D1 licenses blocked to seize the bubble, and the panel control bar surfaces it anyway). The anchor is the same test the #236 flip and edge clamp use on the other three sides; a first cut allowed a head poking in above the bottom edge, which made the coffee spot (80,475) count as visible by 4 units. Correction to this row's earlier note: ADR-007 does NOT say voice is never suppressed. |
| AVO-197 | Every ONE-SHOT SMIL animation in the office is dead — a late-mounted `<animate>` snaps to its end value instead of playing | review-finding | game-feel | **P2** | — | feature | Shipped | Independent of AVO-193, which sidestepped this by using CSS. **Measured 2026-09-20** (headless Chromium, controlled experiment with a known-playing control): a one-shot SMIL element inserted after page load never animates — SMIL resolves `begin="0s"` against the DOCUMENT timeline, which is already in the past. AVO-135's done flash was mounted for **60 frames and visible on exactly 1** (opacity 0.393 on the mount frame, then 0.000 x59; radii 22.58 -> 30.00, i.e. a snap, not a ramp) — the celebratory flash is effectively invisible. Same defect, lower severity, at AVO-158 poke bob and AVO-136 desk-slam jitter (both end at `0 0`, so NO motion ever happens) and AVO-134 / AVO-110 entry pops (snap to the correct end state, so only the pop is lost). `repeatCount="indefinite"` animations are UNAFFECTED (always mid-cycle) and so is `<animateTransform additive="sum">` only insofar as it is also one-shot. Two fixes work: a CSS `@keyframes` (what AVO-193 shipped) or `begin="indefinite"` + `beginElement()` — both verified moving. Tier is `feature`, not quick-win: 5 shipped features' feel changes at once, so each needs owner sight before it lands. **Shipped 2026-09-20 (PR #244).** Fixed with `begin="indefinite"` + `beginElement()` on mount, NOT a CSS rewrite: AVO-136/158 are `additive="sum"` transforms on a root `<g>` already carrying `scale(CHAR_SCALE)`, where CSS `transform` replaces the base transform and CSS `translate` applies outside it, silently changing the bob distance. No duration, curve or `values` list was touched. All six verified in a real browser, same instrument both sides: DEAD (1-2 distinct values) -> PLAYS (19-43); the done flash went from 1 visible frame to 39. Shipped as `quick-win`, not the `feature` estimated here — the code is mechanical and the design was already approved per feature; the owner-sight requirement was kept as its own gate (frame strips approved before merge). |

---

## Optimization & Charm Backlog — Existing-Item Tuning (2026-06-19, must earn place)

> A 2026-06-19 internal research + code-audit pass produced these. All are framed in **AVO's own
> terms** (no external attribution). They are **candidates, NOT commitments** — each must self-justify
> via the per-visual-feature gate (chill/office-sim panel + automated legibility guard + adversarial
> verify of MERGED main) before it earns a Feature Inventory row. Owner lean = **optimize existing
> rhythm/pacing over net-new chrome.** Theme law: chill+fun, honest, REDUCE-not-add. Distinct tier
> from the committed Feature Inventory. Each row
> cites the file/lever so a future `/plan` can lift it directly; every "AVO lacks X" was confirmed by
> a read file:line (after the AVO-162 dup-proposal was caught same-session).

| # | Optimization (testable) | Honesty / R1 guard | REDUCE? | Key file / lever |
|---|---|---|---|---|
| AVO-163 | Static idle agents get a phase-desynced **breathing/blink micro-loop** (+ ease-out motion) so they read "alive" with zero new assets. | Fires ONLY in genuine idle; breathe is IDENTICAL regardless of status (never implies progress/emotion); distinct from the existing supervising-breathe / working-pulse rings. | ~ (polish on existing motion) | `AgentCharacter.jsx` `CharacterPixelSprite` (idle body is static today, ~L368-397) |
| AVO-164 | **Covered by AVO-199.** Observed-idle calm presentation delivered the actionable part of this proposal. | Calm depends on trusted observations and yields to live activity. | ✅ (reuses the existing office presentation) | [AVO-199 spec](avo-199-all-quiet-calm-state.md) |
| ✅ AVO-165 | **Walk-rhythm — concurrent out-trip soft-cap** (panel chose this over weight reduction: the felt "always walking" is a CONCURRENCY effect, 8×~32%≈94%, not a per-agent rate the two prior tunes could fix). `MAX_CONCURRENT_OUT_TRIPS=2`; at cap an ambient agent stays at its desk this cycle. | R1-safe (keeps agent AT desk, never relocates a working agent); `social` weight untouched; +4 tests. | ✅✅ (fewer simultaneous walkers) | `behaviorEngine.js` getNextBehavior + `AgentCharacter.jsx` journeyTarget count |
| ✅ AVO-166 | **DONE (ADR-008, 2026-06-19)** — codified the "no-fabricated-need" rule as an N1–N7 checklist that gates every future ambient/pet/companion/charm/notification feature (anti decay/streak/loot; pet hides on blocker; no unbound decorative channel; honest-neutral degrade; real-clock variety; no engagement notification). | enforceable honesty boundary | ✅ (a guard, not a feature) | `docs/adr/ADR-008-no-fabricated-need-ambient-honesty.md` |
| ✅ AVO-167 | **Shipped (PR #177).** The `awaiting-approval` state has a cyan ring and name pill. | Status remains based on real signals; contrast guarded. | ~ (one colour entry and ring branch) | `constants.js` STATUS_COLORS · `AgentCharacter.jsx` |
| AVO-168 | **Ambient events rarer + more rewarding**: widen the daily/rare event intervals and give a rare event a slightly bigger juice payload. | Juice stays gated on real signals (`eventEligible`); no new event types added. | ✅ (less churn) | `constants.js:53-54` intervals · `eventJuice.js:15-16` counts |
| ✅ AVO-169 | **Shipped (PR #177).** The inspector shows elapsed time for blocked and awaiting-approval states after 30 seconds. | Driven by real `changedAt` and shown in the inspector. | ✅ (reuses `formatTimeAgo`) | `agentInspectorModel.js` `stateDurationLabel` · `AgentInspector.jsx` |
| AVO-170 | **Notification etiquette**: make the OS blocked-alert chime a user preference (don't blind-silence a functional "come back" alert) + audit the 30s-notice vs recurring-pattern paths so one episode can't double-fire unintentionally. | Visual banner unchanged; only fires while tab hidden + permission granted. | ✅ (calmer default, no new surface) | `desktopNotifier.js:94/115` `silent` · `:30` threshold |
| ✅ AVO-186 | **DONE (2026-06-20)** — Cozy visual pass. (a) Declutter: plants 12→6 symmetric perimeter frame (dropped 4 redundant stacked pairs + the center crowder). (b) 5-expert design/game panel warm-palette restyle: lounge couch grey-blue→muted clay `#B97A4E` (4-tone ramp), CoffeeMachine body→espresso `#5A4A3E`, WaterCooler housing→putty `#D8CDBE`. Adversary lens pulled the group back from full terracotta to keep figure-ground. | Pure decoration/soft-furnishing only; NO signal-bearing colour touched (windows/monitors/gate/kanban/rug hues/clocks protected); plant count + desk-zone + no-cluster guarded. | ✅✅ (−6 specks; recolor adds nothing) | `PixelOffice.jsx` plants+Couch · `TopDownFurniture.jsx` Couch/CoffeeMachine/WaterCooler · guard `officeDecorationDensity.test.js` · `docs/reviews/2026-06-20-audit.md` |

> **AC-SEQ:** resolve the remaining candidates AVO-163, AVO-168 and AVO-170 to
> `do | refine | kill` with evidence when picked up. The recorded AVO-168 scope is rarity only.
>
> **Expert panel + build (2026-06-19, PR #177 — SHIPPED):** a 4-lens adversarial panel (cozy / honesty / REDUCE-skeptic
> / status-legibility) verdicted **AVO-165 + AVO-167 + AVO-169 → DO**; **AVO-168 → descope (rarity-only,
> drop the bigger-juice)**; **AVO-163 / AVO-164 → defer** (163 fights the owner's "calmer" goal; 164
> contested). The three DOs shipped (visually verified via headless render): AVO-167 cyan
> `awaiting-approval` ring + name-pill (contrast-guarded), AVO-169 inline "blocked · 3m" in the inspector
> (honest `changedAt`, ≥30s, hide-when-null), AVO-165 concurrent out-trip soft-cap (`MAX_CONCURRENT_OUT_TRIPS=2`).
>
> **Considered & declined 2026-06-19** (recorded so they are NOT re-proposed as actionable): auto-apply
> a calendar season tint (conflicts with AVO-123's deliberate manual opt-in; only ½ the year has
> tints) · a "stale-feed" glyph on idle agents (marginal; a new visual channel = clutter; unverified
> write path) · clamping office-pet wander cadence (pet liveliness is user-chosen) · tightening the
> time-of-day refresh below 60s (lighting changes hourly — no perceptible lag) · a spatial "error
> corner" zone for blocked agents (**violates R1** — never relocate a real agent; the in-place
> gate-desk tray AVO-107 is the honest equivalent).
>
> **Already-shipped — do NOT re-propose:** background push-ping (#8) · weather (#14) · soundscape
> (AVO-122) · seasonal tint (AVO-123) · blocked/await-you reasons (AVO-110/148/107) · zen far-view
> (AVO-137 closed) · time-of-day lighting (AVO-111 — `lighting.js`) · generative backstory/gossip +
> cost/DAG charts (ADR-006).
>
> **Codebase-verified 2026-06-19:** **AVO-162 RETRACTED** — duplicate of shipped AVO-111 (moved to
> `## Closed`). AVO-138 supervising-breathe / working-pulse rings already exist (AVO-163 must not
> stack on them). AVO-165 extends the 2026-06-14 walk-rhythm ship (−28% out-trips). AVO-164/166/167/
> 169/170 confirmed not present; AVO-168 tunes existing constants.

---

## Bugs & Correctness — Internal Audit (2026-06-19)

> A 2026-06-19 AVO-internal code audit (tech-debt + a11y + honesty edge-cases). Unlike the
> optimization tier above, several are **real defects** — AVO-171 violates a shipped honesty guarantee.
> HIGH-confidence items were re-verified by reading the cited file:line; lower-confidence ones carry a
> confirm step. AVO's own terms (no external attribution).
>
> **Status (branch `fix/avo-171-pet-await-honesty-a11y`, 2026-06-19):** ✅ FIXED — AVO-171 (pet honesty,
> +8 tests), AVO-172 (notifier recurring-prune + reset-helper, +1 test), **AVO-173** (idle-gap now reads
> `task` from externalStatus so a busy tool-using agent isn't mislabelled `thinking`; the old test used a
> non-production store shape — production-shape regression added + test-the-test verified, +1 test),
> AVO-175/176/177 (a11y). **AVO-174** (title-inference channel can no longer inject `blocked`/`done` —
> removed both conclusive patterns; channel capped to working role-hints; pure `classifyTitle` extracted
> + tested, test-the-test verified; PR #174). **AVO-178/179 CLOSED as audit false-positives** — both
> modules are already well-tested (movementSystem 54 cases / agentRouter 40 / contextBubble 27;
> re-grep 2026-06-19). See the tuning section above for the remaining candidate dispositions.
>
> **All 9 Bugs & Correctness items resolved**: AVO-171/172/173/174/175/176/177 fixed+merged (PR #173/#174);
> AVO-178/179 closed as false positives. Lesson: a subagent "no test coverage / glob-verified" claim must
> be re-verified by a direct `grep tests/` — the audit agent saw only 5 of 100 test files.

| # | Defect | Severity | Evidence (file:line) | Fix (small + reversible) | Verified |
|---|---|---|---|---|---|
| AVO-171 | **Pet hide-on-blocker guarantee misses `awaiting-approval`** — when an agent is stuck at a permission prompt (inferred `awaiting-approval` after 90s blocked), `blockedCount`=0, so the pet un-hides and a concurrent deploy/eureka can fire CELEBRATE/confetti while a real "needs-you" item is pending. | **P1 honesty** | `OfficePet.jsx:52-53` (count) + `:57-58` (point-at) only match `status==='blocked'`; `desktopNotifier.js:44` already treats `awaiting-approval` as blocked-derived | count `awaiting-approval` in both selectors (mirror `BLOCKED_DERIVED`) | ✅ read-verified |
| AVO-172 | `recurringNotifiedFor` not pruned on agent eviction → a re-spawned same-id agent never gets its recurring-failure OS notification (stale dedupe suppresses it). | P3 | `desktopNotifier.js:204-208` deletes `blockedSince`/`notifiedFor` but not `recurringNotifiedFor` (`:38`) | add `recurringNotifiedFor.delete(agentId)` to the cleanup loop | ✅ read-verified |
| AVO-173 | `idleGapInfer.computeSig` reads `agents[id].task`, but `task` lives on `externalStatus[id]` (not the agents slice) → a tool-busy agent (Read→Grep→Edit, status stays `working`) may be falsely inferred `working→thinking` after 45s. | P2 | `idleGapInfer.js:89-94` reads `a?.task`; `store.js:802,1017` put `task` on `externalStatus` only | point `computeSig` at `externalStatus[id]?.task` — **CONFIRM FIRST**: repro + reconcile with the SSoT "changedAt co-moves with idleGapInfer" claim | ◐ slice-location confirmed; impact needs a repro |
| AVO-174 | Title-inference channel can inject `blocked` for `dev` from non-agent signals (a browser tab titled "…failed/blocked") → most-alarming state from the weakest signal, persists 120s. | P3 | `inferStatus.js:651-687` (reported, not personally read) | cap this channel at `thinking`/`working`, never `blocked`; or gate it | ◌ unverified — read before acting |
| AVO-175 | Reduced-motion gaps: `animate-pulse` ungated on `reducedMotion` at the health-dot + activeEvent pill + connection-hint (HTML layer; the SVG layer is fully gated). | P2 a11y | `ControlPanel.jsx:47,424` · `PixelOffice.jsx:1255` | read `reducedMotion`, conditionally drop `animate-pulse` | ✅ pattern-verified |
| AVO-176 | Agent inspector ✕ close is a bare SVG `<text onClick>` — no keyboard path, no role/aria (Esc closes, but the visual target is keyboard/AT-invisible). | P2 a11y | `AgentInspector.jsx:150-152` | wrap in `role=button tabIndex=0 aria-label` + Enter/Space keydown | ✅ read-verified |
| AVO-177 | i18n/AT leaks: `aria-label="working"` hardcoded English (zh-TW AT hears English); `aria.showOffice`/`aria.showList` missing from both locales; ActivityFeed toggle has `title` but no `aria-label`. | P3 a11y | `NarrowRoster.jsx:28,30` · `ControlPanel.jsx:296` · `ActivityFeed.jsx:42-45` | route through `t()` / add the two locale keys / add `aria-label` | ✅ read-verified |
| ~~AVO-178~~ | **CLOSED — audit FALSE POSITIVE.** `movementSystem` is among the MOST-tested modules: `movementSystem.test.js` (54 cases, `calculatePath` ×18) · `lineHitsRect.test.js` (7) · `movementPathingDeep/Fuzz/Wedged` seeded suites. The audit's "no `movementSystem.test.js`" claim was wrong (it saw a stale 5-file glob). | — | none | no work — already covered | ❌ false positive (re-grep 2026-06-19) |
| ~~AVO-179~~ | **CLOSED — audit FALSE POSITIVE.** Honesty-path inference is well-tested: `agentRouter.test.js` (40 cases: routeTaskToAgent ×57 / routeExternalAgents / distributeFallbackCount) · `contextBubble.test.js` (27: extractContext ×29 / generateContextBubble / toolToAction) · `generateCrossReaction` in `dialogueS1.test.js`. | — | none | no work — already covered | ❌ false positive (re-grep 2026-06-19) |

> **Minor cleanups (low value — recorded, likely decline):** hour-14 drowsiness fires N sequential
> `setAgentBehavior` writes vs one `setMultipleAgentGroupEvents` batch (`officeLife.js:812-817`, once/day)
> · two parallel 60s `setInterval` loops could merge (`officeLife.js:746-753`) · possibly-stale `esbuild`
> override (`package.json:78`) · PixelOffice 600ms self-heal poll runs in non-panel mode too (`:980`,
> no-ops so harmless).
>
> **Confirmed SAFE (audit reassurance):** clickable-object work-claims fully `eventEligible`-gated · pet
> CELEBRATE suppressed on real `blocked` (AVO-171 is only the `awaiting-approval` sub-case) · done-counter
> dedupe airtight · `AGENT_CARRY_FIELDS` drift CI-guarded · blocked↔awaiting flap does not double-notify ·
> all clocks real (no accelerated/fake time). **Barrel signal:** honesty discipline is strong; AVO-171 is
> the one materially-visible leak — further auditing yields diminishing returns.

---

## Round-2 Sweep — verified LOW/MED items (2026-06-19)

> A second multi-agent bug/tech-debt sweep (owner: "多多測試檢查"). **No CRITICAL/HIGH bugs; the
> codebase is mature/healthy.** Every item below was re-verified by reading the cited file:line.
> Findings are PRE-EXISTING (the just-shipped AVO-165/167/169 passed a fresh adversarial review =
> clean). Dismissed FALSE POSITIVES (the agents only grepped `tests/`, missing co-located
> `src/systems/*.test.js`): "dailyCard/lighting/ambientSound have no tests" — all three DO have
> co-located tests (same class as the AVO-178/179 false positives). [[reference_agents_slice_vs_externalstatus]]

| # | Item | Sev | Evidence (file:line) | Fix |
|---|---|---|---|---|
| AVO-180 | **Eviction memory-leak** — `_recentPicks` (`behaviorEngine.js:210`), `_storeRecentPicks` (`store.js:24`), and per-agent `recurringFailureLog` keys are NOT pruned when a dynamic `slug~role` worktree agent is evicted (`store.js:~1141`). Slow unbounded growth in long multi-worktree sessions. **Owner-relevant** (runs many parallel worktree agents). | MED | grep: only `__clearRecentPicks()` (test-only); `idleGapInfer` DOES prune on eviction (precedent) | export `pruneRecentPicks(id)` + delete the 3 keys at the eviction site, mirroring `idleGapInfer` |
| ◑ AVO-181 | **Duplicated set/constant drift.** ✅ **blocked-family DONE** (PR #180 — single `BLOCKED_FAMILY` in `constants.js`, imported by petState/desktopNotifier/recurringFailure/agentInspectorModel; 4 copies → 1). **Remaining:** `VALID_ROLES` ×3 (mechanical hoist) · the "working\|blocked" active-count rule ×3 where **`planning` is silently excluded from all 3** — that's a SEMANTIC question (should planning count as active?) to resolve BEFORE consolidating, not a blind hoist. | MED | grep-confirmed | blocked-family done; VALID_ROLES + active-count are follow-ups |
| AVO-182 | **Defensive-guard gaps (latent)** — `charName(null)` has no guard (`i18n.js:96`); `darken()` returns `#NaNNaNNaN` and caches it for a non-`#RRGGBB` config color (`AgentCharacter.jsx:248`); `u[f] \|\| null` coerces a valid empty-string carry field to null (`store.js:980`, `agentRouter.js:128`); ambientSound gesture listeners use `{once:false}` (`ambientSound.js:292`); `validatePersistedDailyDoneLedger` has no upper cap. | LOW | all read-verified | add the cheap guards (nullish not falsy; hex validation; `{once:true}`) |
| AVO-183 | **RESOLVED (PR #181) after repro.** **183a `pushOutOfObstacle` = NOT A BUG** — the residual obstacle-clipping is a *known, documented, deliberately-accepted* trade-off (`movementSystem.js` OBSTACLE_RECTS comments: server-rack/gate-booth "accepted over trapping the gate", "no waypoint places agents there"). A "fix" (re-pass/spiral) would have undone that design decision; reverted. (The original fuzz also had a bug — `OBSTACLE_RECTS` isn't exported.) **183b shorthand-POST `activeFile` broadcast = REAL, FIXED** — a 2-role shorthand + top-level `activeFile` gave BOTH agents the same file → fabricated pair-huddle co-edit. Now `activeFile` is single-role-only in shorthand; +3 regression tests. | MED | repro-verified | 183a dismissed; 183b fixed |
| ◑ AVO-184 | **Complexity / dead code.** ✅ dead `MIN_AGENT_DIST` export removed (PR #182). ✅ **`applyExternalStatus` extraction DONE** (branch `refactor/avo-184-god-reducer-extraction`, Option 1): 3 pure file-local helpers hoisted (`buildExtEntry` / `resolveAgentVisual` / `assembleIntegrationPatch`), byte-identical, guarded by a 27-test equivalence harness (green on baseline AND head) + a fresh adversarial review (all PROVEN byte-equivalent). **Still DEFERRED** (off-mission tech-debt, not yet scheduled): `startStatusIntegration` 287-line closure (`inferStatus.js`, untouched — mostly irreducible timer/transport wiring; only the seq-gate decision is a clean extraction); batch B (ledger/overflow bookkeeping helpers); dynamic-create/eviction extraction. `package-lock.json` version skew (1.4.0 vs 1.6.0) is cosmetic — regenerates on the next `npm install`. | MED maint. | grep-confirmed | applyExternalStatus done; startStatusIntegration + batch B = future session |

> **Fix status (PR #179):** ✅ **AVO-180** (eviction prune — `pruneRecentPicks` + `_storeRecentPicks` +
> cloned-`rfLog` delete at the multi-session eviction site; +1 regression test) · ✅ **AVO-182** (the
> crash/corruption guards: `charName` null-guard +2 tests, `darken` non-`#RRGGBB` passthrough,
> ambientSound `{once:true}`) · ◑ **AVO-181** (PR #180 — blocked-family consolidated 4→1 in
> `constants.js`; VALID_ROLES + active-count remain as follow-ups, the latter has a `planning` semantic
> question) · ✅ **AVO-183** (PR #181 — 183b shorthand activeFile broadcast fixed +3 tests; 183a confirmed
> NOT a bug = a documented deliberately-accepted clipping trade-off, fix reverted) · ◑ **AVO-184**
> (PR #182 — dead `MIN_AGENT_DIST` export removed; `applyExternalStatus` 3-helper extraction DONE on
> branch `refactor/avo-184-god-reducer-extraction` via the planned `/plan` + equivalence-harness flow —
> startStatusIntegration + batch B/eviction extraction remain deferred as off-mission tech-debt).

---

## Closed

> Decided-out items, kept so they are not silently re-proposed. `Cancelled` = won't build. Each
> carries a reason + decision record. (No `Deferred` — see the hygiene rule above.)

| # | Feature | Status | Decision record | Why |
|---|---------|--------|-----------------|-----|
| AVO-116 | Per-agent cost attribution & daily $ trend | Cancelled | ADR-006 | $ dashboard; contradicts shipped README FAQ "not a cost dashboard" |
| AVO-113 | OpenTelemetry GenAI export (OTLP) | Cancelled | ADR-006 | developer telemetry infra; no chill/fun surface |
| AVO-114 | Event-stream replay scrubber | Cancelled | ADR-006 | observability DVR; the live ambient scene is the point |
| AVO-118 | Workflow graph minimap (DAG view) | Cancelled | ADR-006 | the spatial office (+AVO-105 arrows) IS the multi-agent view |
| AVO-119 | Language / file-type breakdown | Cancelled | ADR-006 | WakaTime-style stats donut; analytics not ambient |
| AVO-109 | Recent-files heatmap | Cancelled | ADR-006 | hot-path stats overlay; clutter vs REDUCE-not-add |
| AVO-120 | Daily MVP / productivity leaderboard | Cancelled | ADR-006 | ranking = fabrication hazard; already decided-closed mid-AVO-115 |
| AVO-112 | Eureka cascade (2+ eureka/10s → office-wide confetti) | Cancelled | 2026-06-15 review | honesty flaw — real eureka comes from a slow `mood→smooth` distillation (`officeLife.js`), so it structurally can't cluster within 10s; the cascade would only ever fire from whiteboard-click theater (the AVO-120 trap). AVO-136 already gives eureka a sparkle. A genuine collective beat would be a NEW item tied to a real done-cluster / `/ship` signal, not this |
| AVO-137 | Density-layer foundation / zen far-view | Cancelled | 2026-06-15 review | the glance-L1-default motivation already shipped (vibe-rebalance AVO-126/127/128 + declutter bubble-cap PR #81); the only unbuilt remainder was a wall-TV/streamer zen far-view, which is not a target use case |
| AVO-142 | Drag-to-move agents | Cancelled | ADR-005 (rejected) | position=state honesty; interaction redirected to AVO-158 Poke (shipped) |
| AVO-144 | Sustained per-frame inter-agent separation | Cancelled | ADR-004 (rejected) | doorway geometry + R1; target-time deconfliction is the mechanism |
| AVO-162 | Real-clock time-of-day light wash | Cancelled | 2026-06-19 research | DUPLICATE — already shipped as AVO-111 (`src/systems/lighting.js`, 15-keyframe 24h grade, `lightingEnabled` toggle, real-clock `getHours`; AVO-123/125 depend on it; `_shipped-log.md:172`). Proposed in error 2026-06-19; caught same-session by codebase grep. Lesson: grep code + `_shipped-log.md` before proposing "new" candidates (AVO-111 was not in the SSoT Spec Index). |

> **AVO-108 $ remainder cancelled** (ADR-006): the rolling-1h + $ cost + sparkline portion of the
> token meter is off-mission. AVO-108's honest core (🪙 ctx + model chip, in the inspector per
> AVO-127) stands as shipped.

---

## Status Key

- **Status**: `Pending` | `In Progress` | `Shipped` | `Cancelled` — **no `Deferred`** (banned by the hygiene rule).
- **Priority**: P0 (must) → P3 (nice to have)
- **Kind**: `product` (player-facing feature) | `infra` (developer-facing tooling/telemetry) | `chore` (hardening)
- **Tier**: expected classification when built (`feature` | `quick-win` | `architecture-change`)
- **Labels**: theme — `real-ai-behavior` · `multi-agent` · `info-density` · `game-feel` · `observability` · `brand` · `tech-debt` · `vibe-rebalance`

---

## Source Summary

### Review of the v1.7.2-v1.7.4 changes on 2026-12-22

Three read-only review passes (hooks/server/CLI, client, test health and docs) over the changes since v1.7.1, each finding re-checked against the source before acting. Fixed in the same wave: AVO-218, AVO-219, AVO-220, and the outdated multi-worktree section of `docs/INTEGRATIONS.md`. Recorded: AVO-221. One reported finding was wrong and dropped: status files are pruned (the server removes slugged status files older than one hour). PRs #279, #280 and #281 (v1.7.3 and v1.7.4) were hook and release deliveries without backlog rows; their record is the changelog.

### Worktree, inspector, and short-window sweep on 2026-11-11

Source-level Node fixtures reproduced the worktree omission, key repeat, unbounded name path and inspector history eviction. Keyboard focus and floating feed height were reviewed in source. The in-app browser could not reach the local preview, so this sweep has no new rendered measurements. Relevant code was checked against local `origin/main` at `3e0ddc8`.

### Small bug and visual polish sweep on 2026-11-11

Chromium checks used the existing 2026-10-30 production build with isolated status responses. The relevant Settings, Activity Feed, and storage code was also checked against local `origin/main` (`3e0ddc8`, v1.7.0). Pixel appearance and walk cycles already have AVO-160 and AVO-207 upstream. The new rows are backlog intake only.

### Complete remediation planning selected on 2026-10-23

The owner selected the complete 2026-10-23 audit follow-up scope and added visitor desk crossings and a visibly larger boss. AVO-202 through AVO-205 share a draft spec and design. PR #267 subsequently delivered visitor routing. The AVO-202 row records what still needs to be reconciled against the draft before implementation.

The planning draft records acceptance criteria, verification and rollback. Publish its references when the draft is ready to share.

The approved rollout and visual ordering are in the Feature Inventory. The asset track uses the shipped AVO-160 foundation, with AVO-207 for reviewed art batches and AVO-124 for cosmetics. The earlier unfreeze authorization covered the AVO-199/200/201 rollout scope.

## Implementation Notes

### AVO-207 Pixel art batches (P3, brand)
Use the v1.7.0 appearance manifest and the review checkpoints in
`docs/specs/phased-pixel-character-refresh.md`. The spec and the shipped assets are in `origin/main`.

### AVO-124 Agent appearance customization (P3, brand)
Name + color override already EXISTS and is documented (`?agents=` / `window.__office_config__`,
README) — that is identity color (inspector/roster/feed/idle name-pill), NOT pixel sprite
clothing. AVO-124 = the **sprite-cosmetic layer** (hats/accessories/outfits). Two impl paths:
(a) procedural — let users override `CHAR_STYLES` (hairStyle/clothes) per role, no asset pipeline;
(b) PNG sprite-assets via AVO-160. `characters.json` has an `accessory` field the renderer does
NOT consume (CHAR_STYLES is authoritative) — reconcile when building.

## Earlier Delivery Notes

### AVO-141 Comms / vertical roster optimization (P2) — SHIPPED (reframed)
The ☰ roster → living-presence rail (PR #44) left "still lots of room". A 4-expert design panel
REFRAMED this from "densify the rail" to **comms-feed honesty + dedup**: the rail itself is already
mature, and "fill the empty space" is the additive instinct to resist (empty calm-tech space is a
feature). Shipped (quick-win): the floating `ActivityFeed` now sources the real-events `eventFeed`
only (was the all-origins `activityLog` + a decorative `activeEvent` banner = fabricated liveliness,
ADR-008) and self-hides in roster mode (the inline rail feed already covers it). Panel-rejected /
deferred: idle-row condense, density-adaptive feed height, uniform card-chrome trim (touches protected
responsive/label/sprite surfaces). Decision record: Work Log `feat-avo-141-comms-rail-optimization` D-1.

### AVO-161 Dialogue layer — June 2026 design verdicts
Wave A shipped in PR #166. These are the June verdicts for the original AC-SEQ proposals. The
October content delivery is recorded in the shipped row above.
- **S5 (stale-working ring decay) → `kill`** (2026-06-15). Shipped `idleGapInfer`
  (`PixelOffice.jsx:851`, production) already reclassifies `working → thinking` after **45s** of no
  (status,task) change (`WORKING_GAP_MS=45000`); `changedAt` advances only on a real sig change
  (`store.js:993`) and co-moves with idleGapInfer's clock. So `{status==working ∧ changedAt age
  ≥120s}` is **unreachable** in production — S5 would render nothing; forcing it on a stable-sig
  long task violates S5's own kill-criterion ("never dim a genuine long task"). The honesty goal (a
  frozen agent must not keep showing a confident active ring) is already met earlier + better by
  idleGapInfer (45s→thinking) + the 120s staleness sweep (`inferStatus.js` clearExternalStatus). The `WATCHDOG_TIMEOUT=120000` the
  spec cites is the **animation-chain** restart timer (`AgentCharacter.jsx:1251`), not a status
  timer — a spec conflation.
- **S3 (≤7 status symbols) / S4 (banter) → open, GATED.** Per owner "先A後B": decide after
  cold-watching live A. Trigger = the S4 pre-build stop-question (is banter still wanted, judged vs
  the now-alive S2 baseline?); its outcome also sets whether S3 builds full or descopes to
  ring+prop-icon. No content/vocabulary authoring before that gate (AC-SEQ).

---

> History: 73 prior items shipped 2026-03–2026-05 and the 54-row AVO-101+ wave shipped
> 2026-05–2026-06 — both in `_shipped-log.md`. Off-mission scope boundary: `docs/adr/ADR-006`.

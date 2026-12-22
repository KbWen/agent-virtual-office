# UI Rendering Decision Log

### [ui-rendering][2026-04-08][main]
source_spec: docs/specs/codex-status-parity-and-done-count.md
cross_ref: docs/architecture/office-runtime.log.md

- [CROSS-REF] Inspector rendering stays source-agnostic because runtime inputs are normalized before UI consumption.
- [CROSS-REF] Durable same-day done counts replace capped activity-feed inference without changing the overall inspector surface contract.

### [ui-rendering][2026-05-29][main]
source_spec: docs/specs/weather-system.md, docs/specs/tool-inventory-label.md, docs/specs/workflow-handoff-arrows.md, docs/specs/csp-compatibility.md
cross_ref: docs/architecture/office-runtime.log.md, docs/DESIGN_SPEC.md

- [DECISION] Per-agent reactive subscriptions stay narrow. `AgentCharacter` reads `s.externalStatus[id]?.task ?? null` (one field, not the whole externalStatus object) so the tool inventory label re-renders only when the tool changes — not on every label/expiresAt tick.
- [DECISION] WallWindow weather overlays do NOT share clipPaths across 12 instances. The clip rect depends on per-window (x,y,w,h) so each gets its own `<clipPath id="weather-clip-{x}-{y}">`. The `<defs>` wrapper around each was redundant though, and was removed (12→1 DOM defs node).
- [DECISION] Workflow handoffs reuse the existing `FlyingDocument` SVG via a new `subtle` boolean prop. The component branches inside the same render function — no second component, no parallel pathway. Organic vs workflow handoff is one variable's flip.
- [DECISION] All new TextLabels and pills use monospace 7-10px text with low-opacity dark backgrounds (`fill="#1a1a1a"` @ 0.55). Consistent visual language across `✓N/✗M` metric chip, tool inventory label, and 🔔 button.
- [DECISION] `@keyframes` definitions migrate from inline `<style>` (CSP violation) to bundled `src/index.css`. Future SVG animations follow the same pattern; reach for index.css before reaching for `<style>`.
- [TRADEOFF] The tool inventory label sits at y=-29 in the inverse-scaled name-tag group — between the name tag and the head. There's only ~9 SVG units of clear space; we accepted the tight fit so the label doesnt overlap the agent's face during walking animations.
- [TRADEOFF] The mood-driven weather overlays add up to 60 raindrop `<line>` elements during frustrated / stuck states (5 per window × 12 windows). Tested at 30fps no jank, but if PixelOffice ever exceeds 30 simultaneous SVG animations a higher-level perf strategy is needed.
- [CONSTRAINT] `reducedMotion` (from `prefers-reduced-motion` or pause) MUST disable animations across the new visual surfaces — weather overlays drop every `animation` style prop, FlyingDocuments don't render, tool inventory label stays static (no animation anyway). New animated work must register the same gate.
- [CONSTRAINT] Lightning opacity caps at 0.35 with at most 2 flashes per 5-second cycle. Future flash effects must obey the same photosensitivity ceiling.
- [CONSTRAINT] Workflow handoff visual variant ("subtle") must coexist with the organic (flashier) variant in the same frame without visual clash. Tested live with simultaneous `arch→dev` workflow + `res→gate` organic handoffs.

### [ui-rendering][2026-06-05][main (merged via PR #44)]
source_spec: docs/specs/ux-vibe-rebalance.md, docs/specs/responsive-office-roster.md, docs/specs/living-office-events.md
cross_ref: docs/architecture/office-runtime.log.md, .agentcortex/context/current_state.md (Ship History feat-ux-vibe-rebalance-2026-06-03..06-05)
note: Routed from Ship History per audit routing_actions (docs/reviews/2026-06-05-audit.md). These decisions are MERGED to main via squash PR #44 (012d0f2, v1.2.0) — git-verified src/ byte-identical main↔feat; feat branch is superseded dev history. See office-runtime [MERGE STATE].

- [DECISION] The office SVG fills the full browser WIDTH at every pane shape via `aspect-ratio: 800/560` + center + clip on the svg element (NOT a fixed pixel width). This is the owner-required responsive proportion: no left/right whitespace, no crop of agents. The `0 0 800 560` viewBox is a Protected Surface — coordinate/layout changes risk re-breaking it (guarded by `tests/officeViewBox.test.js`).
- [DECISION] In-scene text readability below native scale is solved by `store.sceneScale` (measured `meet` scale via svgRef + ResizeObserver + a 600ms self-heal poll for throttled webviews) counter-scaling name/status/bubble (cap `LABEL_SCALE_MAX = 1.5`, anchor-preserving grow-in-place), the click-inspector popover (cap 2.5), event banner, and desk nameplates. Faint area-labels/decoration stay small by design.
- [DECISION] The ☰ roster is a living **presence rail + activity feed** (`rosterModel.js` pure logic), NOT a flat list. Salience is 2-tier: only `blocked` pins to top and reorders; idle dims in place (a 3-tier active/idle sort thrashed under live churn — collapsed to 2 tiers). The feed is real-events-only with an `origin`-tagged `activityLog`.
- [DECISION] The real-event feed uses a SEPARATE bounded `eventFeed` store field, distinct from `activityLog`'s write-time 50-cap. Without this, organic-theater events could evict real events from the shared log (review HIGH-1). `FEED_ORIGINS` is the single shared source of which origins surface.
- [DECISION] Top-row agents' speech bubbles flip BELOW the head (`BehaviorBubble` `below` prop) when they would clip the office top edge — measured via getBoundingClientRect across window sizes.
- [CONSTRAINT] Per the "畫面清楚好懂、不過分花俏" brief, new in-scene tells stay sub-dominant to the pixel scene. The reluctant-participant ⏳ is a PURE OVERLAY (`store.reluctant`) — it never touches status/behavior/bubble/position and real bubbles preempt it. Any future overlay must follow this never-touch-live-channels rule (cross-ref office-runtime).
- [CONSTRAINT] Pixel/visual correctness is owner-confirm only in this env (`preview_screenshot` hangs; `preview_eval` can't reach the running store due to module duplication). Behavioral correctness is test-authoritative (vitest = real modules). Verify layout/scale changes by getBoundingClientRect/computed-font measurement AND owner visual confirm — never claim "works" from code/tests alone. (SSoT Protected Surfaces.)
- [TODO/AC-3] Pixel-dominance + keep-out routing for set-piece overlays is design-asserted + structurally tested (overlay never touches live channels) but still needs owner visual confirmation — open at routing time.

### [ui-rendering][2026-06-14][feat/shareable-daily-card]
source_spec: docs/specs/shareable-daily-card.md
source_sha: 36ddafb

- [CONSTRAINT] The shareable daily card is a cozy pixel-art postcard, NEVER a stats/power-level/sports card: no bars/gauges/grids/rankings, weather/mood is the hero, ≤2 numbers total in body copy (guarded by `safeCount()` + numericTokenCount). Owner hard steer; same anti-pattern that closed AVO-120.
- [DECISION] Card rendering is 100% client-side canvas → PNG (`src/systems/dailyCard.js`), local-only (no upload) — zero backend/privacy surface. Pure `buildCardModel` (vitest-testable) is split from the DOM-only `renderDailyCard`/`drawCard` (Playwright-verified, since vitest has no jsdom/canvas).
- [DECISION] No event counting: the only frontend eureka/deploy signals are office theater + demo clicks, and real CI deploys arrive as agent status (not activeEvent), so counting them would fabricate activity. The highlight is derived purely from the honest done+mood signals. (Owner Option C, 2026-06-14.)
- [CONSTRAINT] Share is opt-in (⚙ menu), never in the default glance layer or resting bar — preserves the REDUCE-not-add discipline. New share/export surfaces follow the same opt-in placement.
- [CONSTRAINT] Card text legibility across en + zh-TW relies on `wrapText` (word-wrap + zh-TW char-wrap fallback); verify new card copy live (Playwright) — canvas measurement is unavailable in vitest.

### [ui-rendering][2026-06-14][feat/avo-158-poke]
source_spec: docs/specs/poke-acknowledge.md
source_sha: 09478fc

- [CONSTRAINT] User interaction with agents is OBSERVE/ACKNOWLEDGE, never CONTROL: a poke reaction NEVER writes position or status, and quips derive ONLY from the agent's real status (pure pickPokeReaction, idle fallback, no cross-status leak). Guarded by a store-level no-mutation test. Any future agent-interaction must keep this (ADR-005).
- [DECISION] Poke uses Model A (layered onto the existing click — no new gesture): click = inspector + in-place bob + real-status quip bubble; re-click while inspector open = reaction only; Space = poke-only; right-click = poke + preventDefault. Long-press/right-click-primary rejected (input trap on small auto-moving sprites + undiscoverable + keyboard-hostile). Full rationale: ADR-005.
- [CONSTRAINT] The poke bob reuses the AVO-136 `<animateTransform>` additive idiom (key=seq to replay per poke), is reduced-motion-gated, and is `aria-hidden`; the quip bubble is `role=status aria-live=polite` and preempts the ambient BehaviorBubble slot (no overlap). New in-scene reactions follow this animate-additive + a11y pattern.
- [TRADEOFF] v1 reaction is a bob + bubble (not a literal sprite-facing turn); the inspector popover can occlude the quip bubble on the just-clicked agent (bob stays visible). Accepted; richer facing / non-occluding placement is a later refinement.

### [ui-rendering][2026-09-08][fix/audit-2026-09-08 (audit remediation)]
cross-ref: See [hook-integration][2026-09-08][fix/audit-2026-09-08 (audit remediation)] in docs/architecture/hook-integration.log.md

- [DECISION] `awaiting-approval` gets its own desk-bound behavior (`await-approval`, hourglass glyph) instead of reusing an idle one. `check-phone` and `stretch` are lounge DESTINATIONS in `movementSystem.js`'s `BEHAVIOR_LOCATIONS`, so mapping a status signal to either would have WALKED the agent to the sofa -- position is state in this product. Reusing `scratch-head` was also rejected: it is `blocked`'s, and AVO-167 deliberately separates the alarm-fast block ring from the calm cyan wait ring.
- [CONSTRAINT] A status that arrives with NO task (everything `idleGapInfer` produces) needs an explicit branch in BOTH `decideBehavior` and `generateContextBubble`. Without one it falls through to the task-family default and the role `-working` bubble pool -- an agent waiting on a human permission prompt animated a typing keyboard and said "almost... almost~", a work claim over the exact absence of work (ADR-007 honesty gate).

### [ui-rendering][2026-09-13][feat/calm-stationery-palette]
source_spec: docs/specs/calm-stationery-palette.md
source_sha: 0cbe3c1

- [DECISION] Status colour is a graphic channel, never a text colour: in the inspector it lives on the status dot and the scene ring, and all text is ink/muted ink, because no `STATUS_COLORS` value reaches 4.5:1 as text.
- [DECISION] Scene palette changes are static fills beneath the agent layer only; room readability (walls vs neighbouring floors) and ring contrast are measured before a token is accepted.
- [DECISION] Taste calls on how the office looks are made by the owner from same-state rendered candidates, not delegated through a design packet.

### [ui-rendering][2026-09-19][fix/review-2026-09-19]
source_spec: docs/specs/review-2026-09-19-remediation.md
source_sha: 94e3d5a

- [DECISION] Overlays that must stay on-screen (inspector card, speech bubble) clamp against the LIVE viewBox bounds published in `store.sceneBounds`, never against literal 800×560 numbers — panel mode crops the scene, so a literal is a clip waiting to happen.
- [CONSTRAINT] A bubble may be moved to stay visible, but never into view for a speaker who is not visible (orphan guard). Relocating speech without its speaker would detach the voice channel (ADR-007) from its source.
- [TRADEOFF] The inspector's counter-scale is sacrificed before visibility: when the card cannot fit at its readable size it shrinks to fit rather than clipping. Smaller text beats a missing close button.
- [DECISION] The document-title status channel is deleted, not flag-gated: a page can only see its own title, the office never sets it, so the channel is dead code whose only reachable behaviour is self-feedback into a fabricated `working`.
- [CONSTRAINT] A relative-time label must not outlive its truth by more than one tick (10 s); a component that renders "ago"/"since" text owns a clock tick instead of relying on unrelated store churn to re-render it.

### [ui-rendering][2026-09-19][fix/bubble-truncation-width]
source: PR #237 (quick-win, REV-07)

- [CONSTRAINT] Speech-bubble text is fitted by WIDTH (budget 140, `BUBBLE_TEXT_BUDGET`), measured with canvas `measureText` in the exact font the `<text>` renders (one shared constant, pinned by a test) — never by character count. Character caps are script-biased: 16 CJK ≈ 1.7× the width of 16 Latin. Change the budget only from a re-run of the per-line simulation (whole-line % and mean/max box per locale), not by feel.


### [ui-rendering][2026-10-21][codex/avo-199-all-quiet]
source_spec: docs/specs/avo-199-all-quiet-calm-state.md
source_sha: 41b81c7c8b9f72ec24366ab9d2d7c4e385c043ef

- Cross-reference: docs/architecture/office-runtime.log.md, AVO-199 entry dated 2026-10-21; authoritative decisions are consolidated there.

### [ui-rendering][2026-12-22][claude/hopeful-mahavira-1c200c]
source_spec: docs/specs/avo-201-real-clock-off-hours.md
source: docs/design/inspector-header-and-feed-bounds.md (AVO-215, AVO-216)

- [CONSTRAINT] Every single-line SVG label that can carry user text is fitted by measured width in its own font through the shared `fitBubbleText`; the inspector header name now follows the speech-bubble rule. A per-character width table was tried first and dropped: it has to be calibrated per font and still needs a clip.
- [CONSTRAINT] A floating panel's height budget reserves the tallest form of what it must not cover. The Activity Feed reserves the control bar WITH its "Waiting on you" strip (68 px), because the bare bar (39 px) is the less important case to keep clear.
- [DECISION] Off-hours treatment (AVO-201) is a pure function of `{hour, weekday, calm mode, flag, accessibility}` drawn beneath the agent layer: blinds are clipped inside each existing window and glow scaling wraps only room lights. Monitor glow and desk lamps are never scaled, because they read as work.
- [CONSTRAINT] A media-query preference that must remove a visual treatment at once owns a change listener; reading `matchMedia` during render only updates at the next unrelated re-render.
- [TRADEOFF] With the off-hours flag on, the OVERTIME chip may outlive expired work by up to one clock tick (about 60 s); no dedicated expiry timer was added for a decorative chip.

### [ui-rendering][2026-12-22][claude/sharp-heisenberg-cv7r7f]
source_spec: docs/specs/who-is-waiting-wave.md
source_sha: f7316ce8e43c00e889f6288449cdd19dda68db9b

- [DECISION] `agentDisplayName(id)` in `src/i18n.js` is the one way to name an agent outside the scene: `Name (branch)` for a worktree agent, a branch over 16 characters cut in its middle. A custom name gets no suffix.
- [DECISION] Wherever waiting agents are listed (bar, strip, list view, tab title) blocked comes before awaiting-approval, and the state is given in words as well as colour.
- [CONSTRAINT] A list of waiting agents is never silently cut: the strip shows a count and scrolls; the gate tray wraps a name that is too wide instead of cutting it. Any cut can make two agents read the same.
- [CONSTRAINT] A notice added to the bottom bar must not take width from the agent row in a narrow window (the hook notice once shrank it to 0 px); below `sm` it gets its own line.
- [DECISION] The tab title is write-only (`src/systems/tabTitle.js`); nothing under `src/` reads it back (`tests/noTitleStatusChannel.test.js`).
- [TRADEOFF] The gate tray's "inferred" marker is in its header once instead of on every line, to give names the whole line.
- [CONSTRAINT] A status that `decideBehavior` pins must also be held by `getNextBehavior`: the ambient schedule runs seconds later and overwrites it. `awaiting-approval` is held (v1.8.0); `blocked` and `planning` are not (AVO-264). The schedule's side writes to an agent (a behaviour queued before a walk, the pass-document target's pose) go through `keepsOwnBehavior` in `constants.js`.
- [CONSTRAINT] A list-view card for an agent that waits on the user states the status in words before anything the agent says; the speech line never replaces it.
- [DECISION] Check a release end to end at least once: the installed hook script writes the status, the default launch serves it, a browser shows it. State put straight into the store, or hand-written status files, did not show either fault above.

---
status: reference
title: 2026-12-22 wave — rendered verification
created: 2026-12-22
---

# 2026-12-22 wave — rendered verification

Measured in headless Chrome against the dev server, before (`2e62a75`, v1.7.4) and after (this
branch). Units for the inspector are SVG user units; the feed is in CSS pixels.

## AVO-215: long name in the inspector header

| Name | Before | After |
|---|---|---|
| 80 Latin characters | 382 wide, 211 past the close target, 192 past the card edge | cut with `…`, ends 4 short of the close target |
| 40 CJK characters | 400 wide | cut with `…`, ends 13 short |
| 80 × `W` | 773 wide | cut with `…`, ends 9 short |
| `Alice`, a 26-character name | fits | unchanged, not cut |

Same numbers in panel mode. The full name is on the dialog label and a hover tooltip.
Images: `before-inspector-full-latin80.png` / `after-inspector-full-latin80.png`,
`before-inspector-full-cjk40.png` / `after-inspector-full-cjk40.png`.

## AVO-216: expanded Activity Feed in a short window (20 entries)

| Window | Before | After | After, one agent blocked |
|---|---|---|---|
| 640×360 | list 256, panel ends 34 below the control bar's top | list 184, ends 38 above it | ends 9 above the taller bar |
| 320×300 | list 256, covers the bar, last row unreachable | list 124, last row reachable | ends 9 above the taller bar |
| 1280×800 | list 256 | list 256 (unchanged) | unchanged |

Images: `before-feed-640x360.png`, `after-feed-640x360.png`, `after-feed-640x360-blocked.png`.

## AVO-201: off-hours treatment (flag off by default)

`node scripts/verify-off-hours.mjs` passes for weekday/weekend × day/night in full, panel, narrow
and reduced-motion views: with the flag off nothing is added; with it on, a quiet office at night
gets blinds over the top 22% of each window and room glow at 0.70, a quiet weekend day 10% and
0.85; a working agent removes the treatment at once.

How it looks: `offhours-night-window-zoom.png` and `offhours-weekend-window-zoom.png` are enlarged
window crops. At normal size the blinds are two faint bands and the glow change is hard to see.
The flag stays off until the owner has looked at these and decided whether the treatment is
strong enough to be worth enabling.

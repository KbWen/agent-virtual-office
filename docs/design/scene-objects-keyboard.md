---
title: "Scene objects by keyboard: coffee machine, whiteboard, deploy button"
status: draft
created: 2026-12-23
---
# Scene objects by keyboard

Fixes A11Y-1. Nothing changes at rest: no new art, no moved object.

```text
Tab order (scene reading order):  postcard -> deploy -> whiteboard -> paper star -> coffee -> agents
Keyboard focus:                   +-----------+
                                  |  [object] |   2px outline #B87C31, offset 2px
                                  +-----------+   (system Highlight in forced colors)
```

- Each is a button with a localized name that says what it does; the deploy one says it deploys nothing.
- Enter or Space acts once per press (no auto-repeat) and does not reach the pause shortcut.
- A mouse press does not move focus, so Space still pauses after clicking.
- Outline only for keyboard focus; no motion, so reduced motion is the same.

| Object | Visual bounds (scene units) | Hit area |
|---|---|---|
| Coffee machine | 20,445 18x26 | 16,442 26x32 |
| Whiteboard | 535,300 55x44 | as drawn (stickers included) |
| Deploy button | circle (480,344) r7 | circle r11 |

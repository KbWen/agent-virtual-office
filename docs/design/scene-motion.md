---
title: "Scene motion: eureka board, reduced motion, pet poses"
status: draft
created: 2026-12-23
---
# Scene motion: eureka board, reduced motion, pet poses

Fixes VIS-1, VIS-2 and VIS-8. No layout, position, viewBox or event-timing change. With reduced
motion off the office looks the same at rest.

## 1. Eureka drawing sits on the whiteboard

One constant holds the board bounds: `x=535 y=300 w=55 h=40`. The board, the drawn strokes, the
"!" and the sparkle ring all derive from it.

```text
+------------------------------- 55 ------------------------------+
| blue / red / green strokes, yellow circle, "!"        sparkles  | 40
+-----------------------------------------------------------------+
```

- Sparkle ring: centred on the board, radii 15 x 12; each mark scales around its own centre.
- Reduced motion: no drawing and no sparkles (same as the other event juice; bubbles still say it).

## 2. Reduced motion: nothing moves or blinks

| Source | Steady frame |
|---|---|
| Cup steam | opacity 0.4 / 0.25 |
| Coffee LED / desk lamp / rack LEDs | opacity 0.8 / 0.9 / 0.7 |
| Window stars | opacity 0.65 / 0.5 / 0.65 |
| Entrance stars (night layer) | opacity 0.35 / 0.25 / 0.4 |
| Banner: fade-in, dot, mic waves | shown at once; dot r=4; waves 0.4 / 0.25 |
| Boss visitor | stands in the mid aisle (300, 290) |
| Dog visitor | stands by the lounge table (228, 488), tail and legs still |
| Speech bubbles | appear and leave without sliding or fading |
| Activity feed open/close | instant |

Status rings and colours stay. Walking agents are unchanged (movement system).

## 3. Pet poses

Static shapes in each pet's own palette. No label or text changes; poses are cosmetic.

| Pet | Alert | Celebrate |
|---|---|---|
| Rabbit | sits tall, ears straight up, wide eyes | ears out, closed happy eyes, paws up |
| Bird | head up, crest, beak open | wings up, closed happy eye, feet off the floor |
| Hamster | stands tall, ears up, wide eyes, paws to chest | arms up, closed happy eyes, open mouth |
| Vacuum | light blinks in place (brightness only); steady under reduced motion | unchanged |

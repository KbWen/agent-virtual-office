---
title: "Labels that fit, and a connector that stays off the card"
status: draft
created: 2026-12-23
---
# Labels that fit, and a connector that stays off the card

Wireframes for VIS-3, VIS-4 and VIS-6. Scene geometry, agent positions, the viewBox and
`LABEL_SCALE_MAX` are not touched.

## 1. Inspector connector

```text
card above agent     card beside agent          card over agent (top wall)
 +--------+          +--------+                  +--------+
 |  card  |          |  card  |- - - o           |  card  |   no line
 +---+----+          +--------+      agent       |   o    |
     :                                           +--------+
     o
```

The line starts on the card edge that faces the agent (never inside a rounded corner), ends at the
edge of the agent, and never crosses the card. If the card covers any part of the agent, there is
no line.

## 2. Worktree branch badge and name

```text
active or hovered:   [feature-c...y-flow]     idle at rest:
                     [    Developer     ]                     [feature-c...y-flow]
                           o                                        o
```

- At rest the name is hidden (`ux-vibe-rebalance.md` AC-3) and the badge stays, so it takes the
  name's place on the agent instead of floating one row above empty space.
- The badge and the list chip cut a long branch in the middle, like every other branch name.
- The badge is as wide as its text. A long custom name is cut by measured width inside the name tag;
  the full name is in the tooltip.

## 3. Long text

- Inspector: the task line, the history rows and the detail values are cut by measured width, so
  nothing leaves the card and a value never runs into its label. The full text is in the tooltip.
- Pair-link file name: cut by measured width; the full name stays in the link's `aria-label`.

## 4. Token meters

```text
Help popover (bottom bar):  🪙 Context 169k        /  🪙 上下文 169k
List view header:           Last output 163 tokens /  最近輸出 163 tokens
```

Both tooltips and screen-reader texts say which number it is, that it is the latest request, and
that it comes from the most recently active session. The two numbers stay different numbers.

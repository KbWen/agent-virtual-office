---
title: "Inspector header name fit and Activity Feed bounds"
status: draft
created: 2026-12-22
---
# Inspector header name fit (AVO-215) and Activity Feed bounds (AVO-216)

Two layout fixes for states that are broken today. Nothing changes for names that already fit or for
windows tall enough to show the whole feed.

## AVO-215: long custom name in the inspector header

```text
card, 200 local units wide (unchanged)
+--------------------------------------------------+
| Name that is far too long for the car…       [x] |   header, unchanged height and tint
+--------------------------------------------------+
| o status · since                                 |
```

- The name is drawn on one line and ends before the close target with a 4-unit gap. A name that does
  not fit is cut and ends in `…`. Font size, weight, colour and position are unchanged.
- The cut is by measured width in the header's own font (the same fit the speech bubbles use), never
  by character count, so a CJK or all-capitals name is cut earlier than a narrow Latin name of the
  same length, and an emoji sequence is never split. A clip at the same edge is the hard stop where
  no measurement is available.
- The full name stays on the dialog's accessible name and is added as a `<title>` on the header text
  (hover tooltip). The close target keeps its size and position.
- A name that fits is rendered exactly as before, character for character.

## AVO-216: expanded Activity Feed in a short window

```text
window (any height)
+----------------------------------+
|                           [feed] |  toggle, fixed top-right (unchanged)
|                  +-------------+ |
|                  | Activity  n | |  header (unchanged)
|                  | row         | |
|                  | row         | |  list: scrolls inside the space that is left
|                  | row       v | |
|                  +-------------+ |
| [ bottom control bar           ] |  never covered by the feed
+----------------------------------+
```

- The list height is the smaller of today's 16rem and the height left between the feed header and
  the bottom control bar. It never drops below one and a half rows, so a row and the hint of a next
  one stay visible.
- In a window tall enough for 16rem the feed looks exactly as it does today.
- The space reserved for the bottom control bar is its taller form, with the "Waiting on you" strip
  that appears while an agent is blocked.
- Checks: with 20 entries at 640x360 and 320x300 the last row can be scrolled into view and the feed
  panel's bottom edge stays above the bottom control bar, with and without a blocked agent.

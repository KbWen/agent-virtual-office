---
title: "Who is waiting on you, and an honest first run"
status: draft
created: 2026-12-22
---
# Who is waiting on you, and an honest first run (v1.8.0 wave)

Wireframes for the user-visible parts of `docs/specs/who-is-waiting-wave.md`. Scene geometry, agent
positions, the 800x560 viewBox and `LABEL_SCALE_MAX` are not touched.

> Built in v1.8.0 (#285). The owner's review of the look is pending, so the status stays `draft`.
> Rendered captures: `docs/reviews/2026-12-22-who-is-waiting/`.

## 1. Agent names carry the branch (AVO-223)

One helper returns the display name. A base-roster agent keeps its name. A worktree agent
(`<branch>~<role>`) reads `Name (branch)`.

```text
before:  ⚠ Waiting on you: Developer, Developer
after:   ⚠ Waiting on you: Developer (feat-login), Developer (fix-cart)
```

- Used in: the "Waiting on you" strip, the bottom-bar rows, the Activity Feed rows, the inspector's
  dialog label and tooltip, the gate tray line, each agent's `aria-label`, the pair-link label and
  the desktop notification text.
- Gate tray: the "inferred" marker is in the tray's header once ("Needs your attention · inferred"),
  so each name has the whole line. A name that is still too wide (a CJK branch is twice as wide)
  wraps: the role on one line, the whole `(branch)` on the next. The tray is 68 units wide so the
  longest branch the app shows (16 full-width characters) fits uncut. No name the hooks can produce is cut by the tray (their branch slugs are ASCII).
- Not used in: the in-scene name pill (the branch badge above it already shows the branch) and the
  inspector header text (the header shows the name only; the inspector's dialog label and tooltip
  carry the branch, and the selected character's branch badge is visible in the scene).
- A custom name set by the user wins and gets no suffix. A branch longer than 16 characters is cut
  in the middle with `…` (start and tail both kept, 16 characters in all), so branches that differ
  only at the end still read differently.

## 2. Bottom bar: who needs you comes first (AVO-238, colour part of AVO-226)

```text
before (360 px wide, DevOps blocked, Architect awaiting approval):
11:58  ● PM · /plan ●  ●|                      [Classic|Pixel] [▶] [⚙]
                         ^ blocked DevOps is scrolled off-screen

after:
11:58  ● DevOps · 🛠️ Build ●  ● Architect · Waiting for approval ●  ● PM · /plan ●
         red label              blue label                            green label (unchanged)
```

- Row order: `blocked` first, then `awaiting-approval`, then every other row in today's order.
  The order within each group is today's order (stable sort).
- Label colour follows the status: blocked red (`text-red-600` / dark `text-red-400`),
  awaiting-approval blue (`text-blue-600` / dark `text-blue-400`), everything else stays emerald.
- An awaiting-approval row shows the localized status words ("Waiting for approval" / 「等你核准」)
  instead of the tool chip. The tool name stays in the row's tooltip.
- The status dot, the role dot, the reason glyph and the `sr-only` status text are unchanged, so
  the state is never carried by colour alone.

## 3. "Waiting on you" names open that agent (AVO-239)

```text
+---------------------------------------------------------------+
| ⚠ Waiting on you (2): [Developer (feat-login)], [Architect]   |
+---------------------------------------------------------------+
     each name is a button; click or Enter/Space selects that agent (opens its inspector)
```

- Each name is a real `<button>` with the strip's text style (underline on hover and focus-visible).
  The strip keeps its size, colour, `aria-live="polite"` and position.
- Activating a name selects the agent when it is not selected; it never deselects (a second click
  leaves the inspector open). It writes nothing but the existing selection.
- With more than one waiting the label carries the count, and blocked agents are listed before
  awaiting-approval ones (stable within each group). The line scrolls sideways (a vertical wheel
  scrolls it too) and fades the edge that has more names past it.

## 4. Tab title says how many are waiting (AVO-246)

```text
nobody waiting:   Agent Virtual Office              (the page's own title, untouched)
two waiting:      ⚠ 2 · Agent Virtual Office
```

- Bound to the same blocked / awaiting-approval list as the strip. When the list is empty, or the
  status API is offline, the title is exactly the page's original title.
- Write-only: nothing under `src/` reads `document.title` (guarded by
  `tests/noTitleStatusChannel.test.js`); the original title is captured from the `<title>` text
  once through a constant, not read back from the document.

## 5. Help popover (AVO-226) and the feed button (AVO-247)

- The Help / first-run popover gets the Settings popover's rules: `role="dialog"` with a label,
  Escape closes it and returns focus to its button, `max-height` bounded by the space above the
  bar with internal scrolling.
- While the Settings popover is open, the floating feed button does not sit on top of it: the
  popover is above the button in stacking order (the button stays where it is).

## 6. List view (AVO-224 part 1, AVO-240)

```text
+--------------------------+
| roster rows (scroll)     |   takes the space it needs, at most the space above the feed
| ...                      |
+--------------------------+
| ACTIVITY · Developer  ×  |   feed header, always visible
| row                      |   feed list: at least 96 px tall, scrolls inside
| row                      |
+--------------------------+
| bottom bar               |
+--------------------------+
```

- The feed block always has a visible list above the bottom bar: at least 96 px (two full rows),
  or one to two rows in a window 480 px tall or less, where the waiting cards get their room first.
  The roster scrolls in what is left.
- When the agent the feed is filtered to leaves the roster, the filter is dropped and the feed
  shows everything again.

## 7. First-run hint tells the truth about why the office is empty (AVO-241, AVO-243)

The hint box keeps its place, size and style (two lines, top centre, shown only until the first
status arrives). Only the text changes.

```text
no signal at all:
  No agent signal yet
  Run: npx github:KbWen/agent-virtual-office setup

signals exist, but from another folder:
  Agent signals are coming from another folder
  This office watches: my-project

a session's clock is ahead of this machine:
  A session's clock is ahead of this computer
  Its status is hidden until the clocks agree
```

- The command names the GitHub install. The bare `npx agent-virtual-office` form is never shown
  anywhere, because that npm name belongs to an unrelated package.
- Only the watched folder's base name is shown, never a full path and never another project's name.
- Long folder names are fitted by measured width (the shared bubble fit), ending in `…`.

## 8. Outdated hook (AVO-227)

```text
health dot detail (bottom bar, existing place):
  ● Live · Hook outdated: run setup again
```

- Shown only when a fresh session of this project was written by a hook older than the packaged
  one. No fresh session, or an equal version: nothing is added.
- The dot keeps its colour and severity; only the detail text grows. The detail is shown without
  hover while the hook is outdated, like the other trouble states.

## Approval row (activity list, added 2026-12-23: owner decision)

- One ordinary status row in the floating Activity Feed, the list view's feed and the inspector
  history; no new layout or icon.
- Text: "Asked for your approval: Bash" / "請你核准：Bash"; without a tool name, "Asked for your
  approval" / "請你核准". The tool name is the collapsed chip form used elsewhere.
- List view tone: the awaiting-approval blue of the bottom bar (the words carry the meaning).
- Long text truncates like other rows; the full tool name is in the hover title.

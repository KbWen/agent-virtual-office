---
title: "Keyboard, screen reader and touch access to the office controls"
status: draft
created: 2026-12-23
---
# Panel accessibility

Rules: `docs/specs/panel-accessibility.md`. Nothing moves; scene geometry, the 800x560 viewBox and
`LABEL_SCALE_MAX` are not touched.

## 1. Focus

Where a control showed only a shadow ring, Windows high-contrast (forced colors) showed nothing:
forced colors removes shadows. List cards, the health dot and the cozy popover buttons now keep a
transparent outline that forced colors paints. No change in normal colors.

## 2. Dismissal

```text
Settings   role=dialog   Escape -> gear          click outside closes
Activity   aria-expanded Escape -> feed button   click outside closes
Help       role=dialog   Escape -> gear          (unchanged)
```

Escape in the feed acts only when focus is in the feed or nowhere, so it never takes the key from
another open panel.

## 3. Panel-mode agent dots

Same two dots. Each pair reads, to a screen reader and in its tooltip, `Developer: Working · code`.
The dots do nothing on click, so they are not buttons.

## 4. Touch targets

```text
health dot   visible 6px    hit 24x24, centred
gate tray    visible ~18x11 hit square: 24 units, up to 40 in a small office; grows up and right
```

## 5. Error screen

```text
          Something went wrong
          <message>
        [ Retry ]  [ Reload page ]
```

`role=alert`. If the translation lookup itself fails, built-in English or Traditional Chinese text
is shown.

## 6. List view timestamps

Light theme: darker grey (at least 4.5:1). Older activity rows still fade, but the time stays at
full strength.

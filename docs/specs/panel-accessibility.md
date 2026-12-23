---
title: "Keyboard, screen reader and touch access to the office controls"
status: shipped
created: 2026-12-23
---
# Panel accessibility

## Goal

Every office control can be seen when focused, is announced correctly and can be hit by a finger.

## Rules

1. A focused control shows a visible indicator, also in forced colors.
2. The Settings popover is a dialog. Escape closes it and focus returns to the gear.
3. The Activity Feed button says whether the feed is open. Escape (focus in the feed, or nowhere)
   closes it and focus returns to the button. A click outside closes it.
4. In panel mode each agent's dots have a text alternative: name, status and task or block reason.
5. The health dot and the gate tray have a hit area of at least 24x24 CSS px. For the gate tray
   this holds down to an office scale of 0.6.
6. The office drawing is a labelled region. The list view's health dot says its state in words.
7. The error screen is an alert with Retry and a Reload button, readable even if translation fails.
8. List view timestamps have a contrast of at least 4.5:1 in light and dark.
9. English and Traditional Chinese have the same keys and `{placeholders}`.

## Interface

No API or stored data changes. Wireframes: `docs/design/panel-accessibility.md`.

## Not included

Status ring stroke patterns; global keyboard shortcuts; the three clickable office objects.

## Open questions

- Should the status rings differ by stroke pattern as well as colour? Default: no. Text labels,
  badges and icons already carry the state.

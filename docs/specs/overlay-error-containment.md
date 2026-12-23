---
status: shipped
title: Optional Overlay Error Containment
created: 2026-12-23
---

# Optional Overlay Error Containment

## Goal
An optional overlay that fails to draw never takes the office, the status display or the attention bar down with it.

## Rules
1. A failing agent inspector, office postcard or activity feed shows a small notice naming what failed, with Retry and Close.
2. For the inspector and postcard the notice takes keyboard focus and Escape closes it. The feed's notice takes focus only when nothing else has it.
3. Close on the inspector notice also deselects the agent. Selecting another agent tries the inspector again.
4. After a successful Retry or a Close, focus returns to the control that opened the overlay, when it still exists.
5. Decorative overlays (office pet, helper figures, pair link, flying documents, whiteboard animation, event effects) just disappear. Switching the pet off or on tries it again; the others return on reload.
6. A failure anywhere else still shows the full-page error with Retry.

## Interface
Notice texts exist in English and Traditional Chinese.

## Not included
Errors in click handlers or timers, which do not blank the page. The review-gate waiting tray, which is status rather than decoration.

## Open questions
- Should the decorative overlays retry by themselves? Default: no.

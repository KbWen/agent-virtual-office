---
title: Custom agent names and colors
status: shipped
created: 2026-12-23
primary_files: [src/systems/store.js]
test_file: tests/customProfiles.test.js
---

# Custom agent names and colors

## Goal

A user can rename, and optionally recolor, the existing characters without changing the code.

## Rules

1. `?agents=Name:role,Name:role` sets names. `window.__office_config__.agents` (set before the app
   loads) sets `name` and `color` per role.
2. When both name the same role, the URL name wins. The config color still applies.
3. A key counts only if it is a role of some roster (`pm`, `arch`, `dev`, `qa`, `ops`, `res`, `gate`,
   `designer`, `planner`, `worker`, `checker`), or `<branch>~<role>`. Any other key is ignored.
4. A name or color that is not text, or an empty name, leaves the default. A bad entry never stops
   the office from loading.
5. A name longer than 40 characters (code points) is shown as its first 39 plus `…`.

## Interface

The URL parameter and the config object above. Nothing is saved.

## Not included

Sprite appearance (hats, clothes, accessories).

## Open questions

- Should the embedded config win over the URL for a locked-down host page? Default: no, the URL wins.

---
title: "Notice when a language switch is not saved for hooks"
status: draft
created: 2026-12-23
---
# Notice when a language switch is not saved for hooks (R6)

Shown only after the server refused or did not answer a language switch. The rule is AC10 in
`docs/specs/client-runtime-hygiene.md`.

```text
Settings open                               Settings closed (and panel mode)
+--------------------------------+          +------------------------------------------+
| Language                 [ZH]  |          | Only this browser changed language. ...  |
| Only this browser changed      |          | 14:20  o 8 quiet                   [gear] |
| language. Hook messages ...    |          +------------------------------------------+
| View mode              [List]  |
+--------------------------------+
```

- One line in the existing amber notice colour, 10 px like the other control-bar notices. No icon,
  button, animation or dialog.
- It is in one place at a time: under the Language row while Settings is open, otherwise on the bar.
- It is announced once (`role="status"`), stays until the next successful save, and never takes focus.
- On success nothing is shown, as before.

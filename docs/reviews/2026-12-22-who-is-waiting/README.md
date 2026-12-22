# Who is waiting wave: rendered UI review (independent reviewer)

Before: `e6b05b8` (v1.7.5). After: `e99a6f0` (archived snapshot, committed files only).
Headless Chromium, device scale 1, isolated status folder, file watcher off. File names are
`<before|after>-<scene>-<window>-<language>.png`. Verdict at capture time: NOT READY.

| Scene | Files | What it shows |
|---|---|---|
| Triage | `before-A-360x600-en`, `after-A-360x600-en`, `after-A-640x360-en`, `after-A-1280x800-zh-TW` | Two worktree developers in the strip and bar |
| Three waiting | `after-K3-360x600-en` | Blocked developer's name is cut off the strip (9 of 104 px) |
| Long branches | `after-Klong-1280x800-en` | Two branches read identically |
| List view | `before-Alist-640x360-en`, `after-Alist-640x360-en` | The blocked card is squeezed to 10 of 82 px |
| List feed | `after-E-360x600-en` | Feed rows lack the branch |
| First run | `after-none-…`, `after-other-…`, `after-ahead-…` | The three hint variants |
| Outdated hook | `after-outdated-1280x800-zh-TW`, `before-/after-outdatedBlocked-360x600-en` | Presence row lost at 360 px |
| Popovers | `after-help-640x260-zh-TW-strip`, `after-settings-640x360-en-strip` | Help and Settings |
| AVO-203 | `after-walk-classic-…`, `after-walk-pixel-…` | Walking, Classic and Pixel |

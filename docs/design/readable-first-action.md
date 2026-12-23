---
title: "Readable first action: first-run message, one waiting row, desk names"
status: draft
created: 2026-12-23
---
# Readable first action (proposal, waits for the owner's look)

AVO-257, AVO-256, AVO-258 and the desk-name / banner cross-check. Scene geometry, the viewBox and
svg fit, `LABEL_SCALE_MAX`, agent positions and event cadence are not touched. If approved, section 1
replaces the box of `who-is-waiting-and-first-run.md` §7; its three reasons stay.

## 1. First-run message is page text, above the office (AVO-257)

Today it is SVG text: 4.3 and 3.6 CSS px at 360x600. Proposed: an HTML block in the page flow above
the scene. The office takes the height that is left, so nothing covers the room, and the event banner
(drawn inside the scene) cannot overlap it.

```text
360 wide                                  wide
+----------------------------------+      +-------------------------------------------------+
| No agent signal yet         (📋) |      |  No agent signal yet                        (📋) |
| Run this in your project folder: |      |  Run this in your project folder:               |
| +------------------------------+ |      |  [ npx github:KbWen/...-office setup ]  [Copy]  |
| | npx github:KbWen/agent-      | |      +-------------------------------------------------+
| | virtual-office setup         | |      |                 office scene                    |
| +------------------------------+ |
| [Copy command]                   |
+----------------------------------+
|           office scene           |
```

| | English | 繁體中文 |
|---|---|---|
| title | No agent signal yet | 還沒收到 Agent 訊號 |
| detail | Run this in your project folder: | 在你的專案資料夾執行： |
| button | Copy command | 複製指令 |
| copied | Copied | 已複製 |
| copy failed | Could not copy. The command is selected: copy it by hand. | 無法自動複製。指令已選取，請手動複製。 |

- Title 14 px bold, detail 14 px, command 12 px monospace, selectable.
- The other two reasons (signals from another folder, a session clock ahead) keep today's words and
  show no command. The folder name wraps and is not cut.
- The first verified activity (a real signal, not the file watcher) removes the block and closes the
  Help that opened by itself. Help opened from ⚙, or holding keyboard focus, stays.
- If the focus was on the block when it goes, the focus moves to the office area.
- Help and Settings stop below the block and scroll inside.

## 2. Narrow bar: one waiting agent per row (AVO-256, AVO-258)

Below 768 px wide.

```text
today (scrolling strip + cut rows):
| ⚠ Needs your attention (2): QA (beta), Devel▒▒ |
| 14:05 ● QA · 🛠️ Build ●  ● Dev▒   ● [Classic|Pixel][⏸][⚙] |

proposed:
| ⚠ QA (beta)                          1 of 2  [›] |
|   🛠️ Blocked · Build                             |
| 14:05 (other agents)        ● [Classic|Pixel][⏸][⚙] |
```

- One agent: name, status in words, position. The row is a button that opens that agent's inspector
  (it never closes it). `›` shows the next one and wraps around.
- Order: blocked, then waiting for approval (as today). The first is shown until `›` is used; the
  picked agent then stays until it stops waiting.
- Screen readers get every waiting name with its status.
- The bar below leaves out the waiting agents, so no name is shown cut in half.
- 繁體中文: 「卡住了 · 建置」, 「等你核准」, 「第 1／2 位」, `›` 「下一位」.

Against today's strip: the strip shows several names at once but no status, and the rest is behind a
sideways scroll. The proposed row shows one agent with its status and costs about 16 px more height.

768 px and wider: the strip stays; the blocked row in the bar says `🛠️ Blocked · Build`.

## 3. Desk names

Today the name is the role colour at 70 % on the floor. Proposed: the same hue, darker, at full
strength (at least 4.5:1 on the warm-oak floor). Size and place unchanged.

Measured: 1.1 to 1.8 today, 5.0 to 5.1 proposed, in daylight. The night lighting tint lies over floor
and name alike, so at 22:00 it is 1.1 to 1.6 today and 3.0 to 3.2 proposed: better, still under 4.5.

## Choices for the owner

| # | Question | Default (built in the preview) | Alternative |
|---|---|---|---|
| 1 | Where does the first-run message sit? | Above the office; the office is a little smaller until the first signal | Floating over the top wall: full-size office, but it covers the room and the banner |
| 2 | Help that opens by itself, after the first signal | Closes and counts as seen | Closes now, opens again on the next load |
| 3 | Narrow bar | One waiting agent with `›` | Keep the scrolling strip |
| 4 | Waiting agents in the narrow bar below the row | Left out | Keep them (cut off as today) |
| 5 | Desk names | Darker shade of each role colour | One dark ink for all; or a paper pill behind the name |
| 6 | First-run block colours | Today's dark card in light and dark mode | Follow the light/dark theme |
| 7 | How narrow is "narrow" | Below 768 px (at 640 the second waiting name is cut) | Below 640 px: the strip stays at 640x360 and costs 17 px less height |
| 8 | Desk names at night (3:1) | Accept: the room is meant to dim | A paper pill behind each name, or names drawn above the lighting tint with their own backing |

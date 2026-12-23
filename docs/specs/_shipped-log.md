---
status: living
title: Agent Virtual Office — Shipped Log
created: 2026-05-29
last_updated: 2026-12-23
---

# Agent Virtual Office — Shipped Log

> Historical archive of shipped backlog items. Rotated out of `_product-backlog.md`
> on 2026-05-29 after the v0.10 + classifier + observability feature wave brought
> the active backlog to ~100% Done. New items continue to live in `_product-backlog.md`;
> when they ship, the entry rotates here.
>
> Read order: see `_product-backlog.md` for current/pending work; this file is
> reference-only for tracing shipped feature provenance.

---

## 🎭 辦公室生命感

| # | Feature | Priority | Status | Notes |
|---|---------|----------|--------|-------|
| 1 | **角色成長系統** — `done` 事件累積工作量，桌上咖啡杯 / 便利貼 / 書堆跟真實 tool call 次數連動 | P1 | Done | shipped 2026-05-16; spec: docs/specs/character-growth-system.md |
| 2 | **角色間關係動態** — dev×arch「設計不對」、ops×dev「能不能 deploy」、pm×全員「開個小會被翻白眼」等新對話事件 | P2 | Done | shipped via PR #19; `officeLife.js:104–458` 含 dev-arch-disagree、ops-dev-deploy-check、pm-all-meeting 等 15 個多角色事件；stateless（無跨 session 關係記憶） |
| 3 | **時間感豐富化** — 週五 happy hour、月底 deadline 週（rushing 鎖定 + 便利貼爆炸）、早上有人遲到走進辦公室 | P2 | Done | shipped via PR #19; `officeLife.js:587–682` 含午休、下午茶、週五 social boost；`behaviorEngine.js:203–208` 依時段調整行為權重 |

---

## 📊 資訊密度

| # | Feature | Priority | Status | Notes |
|---|---------|----------|--------|-------|
| 4 | **Sprint 進度看板** — 辦公室牆上小 Kanban，格子隨 `done` 事件填滿 | P2 | Done | shipped via PR #19; `PixelOffice.jsx:18–60` SVG kanban on north wall，動態顯示 `totalDoneToday`，最多 6 格 + overflow indicator |
| 5 | **Inspector 資訊加強** — 顯示今日完成數、當前 mood 指示、`activeWorkflow` 名稱 | P1 | Done | shipped with durable same-day count + Codex parity follow-up; specs: `docs/specs/agent-inspector-info-enhancement.md`, `docs/specs/codex-status-parity-and-done-count.md` |
| 6 | **底部效能指標** — status bar 顯示今日 done / blocked 比率 | P3 | Done | shipped 2026-05-29; `store.js` 新增 `dailyBlockedLedger` (transition counter，與 `dailyDoneLedger` 平行)；`ControlPanel.jsx` Full + Panel 模式各加 `✓N / ✗M` chip，i18n + sr-only + tooltip 齊備 |

---

## 🎪 互動性

| # | Feature | Priority | Status | Notes |
|---|---------|----------|--------|-------|
| 7 | **可點擊辦公室物件** — 點咖啡機觸發角色走去拿咖啡、點白板觸發 eureka、點紅色按鈕觸發 deploy-success | P1 | Done | shipped in v0.10 (commit 5b79616); spec: docs/specs/clickable-office-objects.md |
| 8 | **桌面通知** — blocked 超過 30s 發瀏覽器 Notification | P2 | Done | shipped 2026-05-29; `src/inference/desktopNotifier.js` polls 5s, fires Notification at 30s blocked + tab hidden + permission granted; per-episode dedupe (tag=`office-blocked-<id>`); ControlPanel 🔔 button requests permission on user gesture; i18n + sr-only |
| 9 | **辦公室廣播 Workflow Banner** — `activeWorkflow` 觸發牆上大字動畫 + PM 拿麥克風 | P2 | Done | shipped via PR #19; `PixelOffice.jsx:1056–1089` 含 pulse 動畫 + broadcast tower icon，訂閱 `store.activeWorkflow` |

---

## 🔌 整合延伸

| # | Feature | Priority | Status | Notes |
|---|---------|----------|--------|-------|
| 10 | **智能 file_path 路由** — `*.test.*` → qa、`*.yml/Dockerfile` → ops、`*.md` → res | P1 | Done | ✅ fileToRole() in hook, 含 designer 路由 |
| 11 | **多 worktree 支援** — `?session=foo` 讓不同 worktree 的 agent 同時出現 | P3 | Done | ✅ session 用 branch slug 命名檔案，merge 時 1 session = 1 代表角色 |
| 12 | **Webhook 事件端點** — `POST /api/event` 接受一次性事件（PR merged → deploy-success），CI/CD 可推資料 | P2 | Done | ✅ /api/event 支援 11 種事件 + custom，含 role/status 驗證 |

---

## 🎨 視覺升級

| # | Feature | Priority | Status | Notes |
|---|---------|----------|--------|-------|
| 13 | **夜間模式辦公室** — 22:00+ 燈光變暗、部分角色加班、窗外月亮 | P2 | Done | shipped via PR #19; `PixelOffice.jsx:215–223` 6 層光線 overlay（早晨→黃昏→深夜），`NightSky` 元件含星星 + 月亮，`WallWindow` 依時段調整亮度 |
| 14 | **天氣系統** — 窗外晴/雨/雷雨跟 mood 呼應（`frustrated` → 下雨） | P3 | Done | shipped 2026-05-29; `TopDownFurniture.jsx` 加 `moodToWeather()` + `WeatherOverlay`（rain/cloudy/thunderstorm）；`PixelOffice.jsx` subscribe `mood`+`reducedMotion`，inject keyframes 一次；`stuck`→thunderstorm, `frustrated`→rain, `rushing`→cloudy；lightning capped 0.35/5s 防 photosensitivity |
| 15 | **白板手寫動畫** — eureka 事件時線條慢慢出現 | P2 | Done | confirmed pre-existing on 2026-05-29 — `PixelOffice.jsx:146` `WhiteboardAnimation` subscribes `activeEvent`, triggers on `eureka`, animates 3 lines + circle + `!` over 3000ms via `stroke-dashoffset`；closure-documented at #14 ship time (similar to #7 closure pattern) |

---

## 🛡️ 安裝穩定性 / DX

| # | Feature | Priority | Status | Notes |
|---|---------|----------|--------|-------|
| 16 | **靜態部署無 /api/status** — `npm run build` → dist/ 部署到 S3/Nginx 後，/api/status 不存在，hook 整合全斷。需要 standalone API server 或改用純 hash/postMessage 模式 | P1 | Done | ✅ `server.mjs` 純 Node.js built-in 實作，`npx agent-virtual-office serve` 或 `npm run serve`，自動 build 若 dist/ 不存在 |
| 17 | **file:// 協定下 fetch 失敗** — 直接開 dist/index.html 時 fetch('/api/status') 報 CORS。偵測 file:// 並跳過 polling | P2 | Done | ✅ `inferStatus.js` 加 protocol guard，file:// 和 HTTPS cross-origin 自動跳過 polling |
| 18 | **README 缺 Troubleshooting 章節** — port 衝突、npm install 失敗、git 未安裝、瀏覽器沒打開等常見問題無文件 | P1 | Done | ✅ README 加 Troubleshooting `<details>` 段落 |
| 19 | **README 缺 Gemini CLI 具體整合步驟** — 標題寫支援 Gemini 但沒有實際整合教學 | P1 | Done | ✅ README 加 Gemini CLI Integration 子段落含 curl + generic-llm-bridge 範例 |
| 20 | **Hook read-modify-write 非完全 atomic** — 已用 PID 隔離 tmp + rename fallback 降低風險，但高並行 subagent 仍可能丟狀態。需 file lock 或 append-only 設計 | P3 | Deferred | 目前 PID 隔離 + direct write fallback 已大幅降低風險，完美方案複雜度高 |
| 21 | **Hook 語音泡泡永遠是中文** — hook 讀 `~/.claude/office-lang` 切換語系，前端切語言時寫入偏好檔 | P1 | Done | ✅ hook 加 `detectHookLang()` 雙語標籤；`i18n.js` 寫 lang 到 `/api/lang`；`vite.config.js` 加 `/api/lang` endpoint |
| 22 | **CORS 擋 LAN 存取** — 自動偵測本機 LAN IP 加入 CORS 允許清單 | P1 | Done | ✅ `vite.config.js` 加 `getServerIPs()` + `SERVER_IPS` 自動允許本機所有 IP |
| 23 | **Async 錯誤逃逸 ErrorBoundary** — 加全域錯誤處理器 | P2 | Done | ✅ `main.jsx` 加 `window.addEventListener('unhandledrejection'/'error')` |
| 24 | **HTTPS 混合內容阻擋** — 偵測 file:///HTTPS 環境時跳過 polling | P2 | Done | ✅ `inferStatus.js` `startFilePolling` 加 protocol guard |
| 25 | **`--host` 預設開啟的防火牆問題** — 加網路暴露警告和 Windows 防火牆提示 | P2 | Done | ✅ `cli.js` 啟動時印出 LAN 模式警告 + Windows Firewall 提示 |
| 26 | **企業 Proxy 環境 npm install 失敗無文件** — README Troubleshooting 含 proxy 設定 | P2 | Done | ✅ README Troubleshooting 段落含 npm proxy config 範例 |
| 27 | **CSP 相容性** — 嵌入嚴格 CSP 的企業內網時，inline styles 可能被擋導致排版崩壞 | P3 | Done | shipped 2026-05-29; weather keyframes 從 inline `<style>` 移到 `src/index.css` 由 Vite bundle 進去；production JS 內已無 `@keyframes`；README Troubleshooting 加上 CSP 章節說明推薦 `style-src 'self' 'unsafe-inline'` 並列出進階 nonce 方案 |
| 28 | **`_cwd` 路徑洩漏** — 從 API 回應中移除 `_cwd` | P2 | Done | ✅ 單 session 路徑 shallow copy + delete `_cwd` |
| 29 | **Hook 自動更新** — `setup` 每次比對內容，自動覆蓋舊版 hook | P1 | Done | ✅ hook 加 `HOOK_VERSION`，cli.js setup 比對後覆蓋，顯示 installed/updated/up-to-date |
| 30 | **prefers-reduced-motion 支援** — 偵測用戶偏好，停止動畫 | P1 | Done | ✅ store 加 `reducedMotion`，AgentCharacter 跳過 interval，FlyingDocuments return null |
| 31 | **色盲友善狀態指示** — 顏色旁加 sr-only 文字標籤 | P1 | Done | ✅ ControlPanel 加 `<span className="sr-only">{agent.status}</span>` |
| 32 | **ARIA 標籤** — 互動元素加 role/aria-label/tabIndex/onKeyDown | P2 | Done | ✅ 按鈕加 aria-label，agent `<g>` 加 role="button" + 鍵盤支援 |
| 33 | **手機可用性** — SVG 加 minWidth + 外層 overflow-auto | P2 | Done | ✅ 手機可水平捲動查看完整辦公室 |
| 34 | **handoffs 陣列上限** — cap 20 | P2 | Done | ✅ `addHandoff` 加 `slice(-20)` |
| 35 | **Rate limiter 記憶體清理** — 過期 IP 清掃 | P3 | Done | ✅ `checkRateLimit` 加 stale sweep when >50 entries |
| 36 | **CRLF 換行符導致 hook 比對失敗** — Windows `autocrlf=true` 使 hookSrc/hookDest 內容不同，每次 setup 都覆蓋 | P2 | Done | ✅ `cli.js` 比對前 `.replace(/\r\n/g, '\n')` 正規化 |
| 37 | **`preventDefault()` 壓制 console 錯誤** — `unhandledrejection` handler 吃掉瀏覽器紅色錯誤，開發時難 debug | P2 | Done | ✅ `main.jsx` 移除 `e.preventDefault()` |
| 38 | **`_seq` 同毫秒碰撞** — 兩個 hook 同時觸發 `Date.now()` 相同，第二筆被 polling 當重複跳過 | P2 | Done | ✅ hook 加 `_seqCounter` 單調遞增，`_seq` 格式改為 `${Date.now()}-${++counter}` |
| 39 | **跨 tab 暫停狀態不同步** — 一個 tab 暫停，另一個繼續動畫 | P2 | Done | ✅ `store.js` 加 `window.addEventListener('storage')` 監聯 `office-paused` 跨 tab 同步 |
| 40 | **settings.json 無效 JSON 靜默覆蓋** — parse 失敗時 `settings={}` 覆蓋用戶所有設定 | P1 | Done | ✅ `cli.js` 改為 abort + 清楚錯誤訊息 |
| 41 | **hooks 非陣列 `.some()` TypeError** — 其他工具寫入物件格式 hooks 導致 setup 崩潰 | P1 | Done | ✅ `cli.js` 改用 `Array.isArray()` 檢查 |
| 42 | **`UserPromptSubmit`/`Stop` 未註冊** — hook 有 handler 但 setup 未註冊這兩個事件 | P1 | Done | ✅ `cli.js` setup/uninstall 加入 `UserPromptSubmit` + `Stop` |
| 43 | **Windows Ctrl+C 留下 zombie vite** — `shell:true` + SIGINT 不殺子進程樹 | P2 | Done | ✅ `cli.js` Windows 用 `taskkill /T /F`，其他平台用 SIGTERM |
| 44 | **`strictPort:false` 開錯瀏覽器** — port 被佔時 Vite 靜默換 port，CLI 開舊 URL | P2 | Done | ✅ `vite.config.js` 改 `strictPort: true` |
| 45 | **NaN `_seq` 繞過 staleness filter** — 無 `_seq` 的檔案永遠不被過濾 | P2 | Done | ✅ `vite.config.js` 改 `!seq \|\| now - seq > 300000` |
| 46 | **~/.claude/ 累積 stale 檔案** — 舊 branch 的 status 檔永遠不刪 | P2 | Done | ✅ GET handler 掃到 >1hr stale 檔自動 `unlinkSync` |
| 47 | **Codex hook 缺 EBUSY fallback** — Windows 防毒鎖檔時 renameSync 崩潰 | P2 | Done | ✅ `office-status-codex.js` 加 try/catch + direct write fallback |
| 48 | **"No connection" 提示不可見** — 8px/0.6 opacity 在暗背景上幾乎看不到 | P2 | Done | ✅ `PixelOffice.jsx` 改 11px/0.85 opacity/#d4c8a0 暖色 |
| 49 | **file-watcher 過早清除 setup 提示** — 編輯檔案觸發 file-watcher 就消掉提示 | P2 | Done | ✅ `inferStatus.js` 加 `skipHintDismiss`，file-watcher 不觸發 |
| 50 | **settings.json 寫入無 try/catch** — 權限不足時 unhandled crash | P2 | Done | ✅ `cli.js` writeFileSync 加 try/catch + 權限錯誤訊息 |
| 51 | **port 參數未驗證** — `--port=abc` 或注入字串可透過 shell 執行 | P2 | Done | ✅ `cli.js` 加數字驗證 1-65535 |
| 52 | **`--include=dev` global install 失敗** — 系統目錄 EACCES | P2 | Done | ✅ `cli.js` 改為 `npm install`（不含 --include=dev） |
| 53 | **hook mkdirSync 在 try 外** — 權限錯誤無 catch + 無 stderr 輸出 | P2 | Done | ✅ hook mkdirSync 移入 try，外層 catch 加 stderr log |
| 54 | **CWD fallback slug 可能空字串** — 非英數目錄名產生 `office-status-.json` | P2 | Done | ✅ hook slug 加 `replace(/^-+\|-+$/g,'')` + `\|\| 'default'` |
| 55 | **`/api/lang` POST 無 body size limit** — 可傳送任意大 body | P3 | Done | ✅ `vite.config.js` 加 16 byte `MAX_LANG_BODY` 限制 |
| 56 | **`spawn('npx','vite')` 不可靠** — npx 解析可能找到全域 vite 或跨版本衝突 | P1 | Done | ✅ `cli.js` 改為直接呼叫 `node_modules/.bin/vite` |
| 57 | **首次 `npm install` 慢且無優化** — 每次都跑完整 audit + fund | P2 | Done | ✅ `cli.js` 加 `--prefer-offline --no-audit --no-fund` |
| 58 | **同 branch 名兩專案寫同一檔** — `main` slug 碰撞導致狀態互相覆蓋 | P1 | Done | ✅ hook slug 加 CWD 4-char MD5 hash 區分專案 |
| 59 | **`Stop` 事件首次無檔靜默失敗** — 角色卡 working 15 秒才消 | P1 | Done | ✅ hook Stop catch 寫入空 agents idle 狀態 |
| 60 | **`dist/` 在 npm files 浪費 444KB** — dev mode 不用 dist | P2 | Done | ✅ `package.json` files 移除 `dist/` |
| 61 | **uninstall 殘留 status/lang/skill 檔** — `~/.claude/` 垃圾累積 | P2 | Done | ✅ `cli.js` uninstall 掃描刪除 `office-*` 系列檔案 |
| 62 | **`STATUS_POLL_INTERVAL` 死碼** — 匯出 2000 但實際用 1000 | P3 | Done | ✅ 統一為 1000 且 inferStatus.js 改用常數 |
| 63 | **extensionless import 脆弱** — `normalizePost.js` 匯入 constants 沒 .js 副檔名 | P2 | Done | ✅ 加 `.js` 副檔名 |
| 64 | **hooks-config.json 缺 2 事件** — 手動安裝用戶漏 UserPromptSubmit/Stop | P2 | Done | ✅ 加入 6 事件完整設定 |
| 65 | **setup 沒提示需 Claude Code** — 新用戶不知為何辦公室沒動靜 | P2 | Done | ✅ setup 成功訊息加 Claude Code 安裝連結 |
| 66 | **`strictPort:true` 報錯無引導** — port 被佔只有 Vite 錯誤 | P2 | Done | ✅ `cli.js` vite exit 時印出 `--port=` 建議 |
| 67 | **`normalizePost` 透傳未知 JSON 屬性** — 任意 key 寫入磁碟並回傳客戶端 | P1 | Done | ✅ 重建乾淨物件，僅保留已知屬性；字串加 200 字元上限；agents 上限 50 |
| 68 | **`/api/event` label/workflow 無長度限制** — 可灌大量資料到磁碟 | P2 | Done | ✅ label/workflow 加 `.slice(0, 200)` 上限 |
| 69 | **`/api/event` aborted 檢查順序錯** — body 可暫時超過 8KB | P2 | Done | ✅ `if (aborted) return` 移到 `body += chunk` 之前 |
| 70 | **worker/planner/checker 沒有 contextBubbles** — 永遠顯示通用泡泡 | P2 | Done | ✅ 兩語系加入 worker/planner/checker 8 組泡泡文字 |
| 71 | **`officeEvents.json` fallback 全中文** — bubbleMessages 中文 fallback 給英文用戶看 | P2 | Done | ✅ 移除 `bubbleMessages`（i18n 已完整覆蓋所有 key） |
| 72 | **6 個死翻譯 key** — inspector.recentActivity/noActivity、standup-lead/agree、gate-block、toilet-return | P3 | Done | ✅ 從 en.json/zh-TW.json 移除 |
| 73 | **`PixelOffice` useMemo 讀 stale getState()** — 新 agent 短暫消失數秒 | P2 | Done | ✅ 改用 reactive `agents` subscription 取代 `getState()` |

---

## 已完成

| Feature | Done Date | Branch |
|---------|-----------|--------|
| hooks crash fix (useMemo before early return) | 2026-03-xx | `fix/agent-inspector-hooks-crash` |
| STATUS_COLORS / VALID_STATUSES 集中化 | 2026-04-02 | `fix/agent-inspector-hooks-crash` |
| TTL expiry 競態修復 | 2026-04-02 | `fix/agent-inspector-hooks-crash` |
| AgentInspector 移動中 position lag 修復 | 2026-04-02 | `fix/agent-inspector-hooks-crash` |
| **#10 智能 file_path 路由** — *.test.* → qa、*.css/svg → designer、Dockerfile → ops | 2026-04-02 | `fix/agent-inspector-hooks-crash` |
| **#12 Webhook 事件端點** — POST /api/event 接受 12 種 CI/CD 事件 | 2026-04-02 | `fix/agent-inspector-hooks-crash` |
| **設計師角色** — 粉色女生角色，設計角落，對 CSS/SVG/設計檔案有感 | 2026-04-02 | `fix/agent-inspector-hooks-crash` |
| **#11 多 worktree 支援** — 每個 session 寫獨立 JSON，merge 時 1 session = 1 代表角色，入口大廳展示訪客 | 2026-04-02 | `fix/agent-inspector-hooks-crash` |
| **#5 Inspector 資訊加強** — durable done count、mood / workflow rows、Codex CLI/App parity | 2026-04-08 | `main` |

---

## 🚀 AVO-101+ Wave (rotated 2026-06-15)

> 54 Done/Shipped rows rotated out of `_product-backlog.md` on 2026-06-15, plus AVO-156 and
> AVO-157 (shipped earlier but tracked only in the SSoT Spec Index) folded in for a complete
> wave archive — 56 rows total. Covers the real-AI-behavior / multi-agent / info-density /
> game-feel / vibe-rebalance / chill-fun waves plus the hardening (H1–H6), stability (W1–W5),
> and tech-debt audit (#120–#128) waves. Full detail lives in each item's spec + the SSoT Spec
> Index + Ship History (`current_state.md`). Off-mission items closed in the same cleanup are in
> `_product-backlog.md → Deferred / Closed` (ADR-006), not here.

| # | Feature | Tier | Ship ref / note |
|---|---------|------|-----------------|
| AVO-101 | Plan-Mode visualization | feature | `92198e5` — hook emits `status:'planning'` on plan mode; scrolling-outline polish deferred |
| AVO-102 | Extended-thinking aura | feature | `a62cd14` — violet aura from `effort.level` |
| AVO-103 | Tool inventory label | feature | 2026-05-29; `AgentCharacter` TaskLabel; spec `tool-inventory-label.md` |
| AVO-104 | Skill activation badge | feature | #30; transient skill bubble (panel Option B); spec `skill-activation-badge.md` |
| AVO-105 | Handoff arrows | feature | 2026-05-29; `workflowHandoff.js`; spec `workflow-handoff-arrows.md` |
| AVO-106 | Pair-programming huddle | feature | PR #80; co-editing pair overlay; spec `pair-programming-huddle.md` |
| AVO-107 | Review-gate queue | feature | #112; honest gate-desk "waiting" in-tray; spec `review-gate-waiting.md` |
| AVO-108 | Token & cost meter (honest core) | feature | `11c73f8` — 🪙 ctx + model chip (demoted to inspector per AVO-127). $/rolling/sparkline remainder descoped (ADR-006) |
| AVO-110 | Blocked-reason tags | feature | spec `blocked-reason-tags.md`; unblocks AVO-117 |
| AVO-111 | Time-of-day lighting | quick-win | chill-fun wave; `src/systems/lighting.js` (smooth 24h grade) |
| AVO-115 | Shareable daily card | feature | #31; cozy pixel-art postcard; spec `shareable-daily-card.md` |
| AVO-117 | Recurring failure-mode detection | feature | spec `recurring-failure-detection.md` (downstream of AVO-110) |
| AVO-121 | Office pet (signal-driven barometer) | feature | PR #62; spec `office-pet-barometer.md` |
| AVO-122 | Ambient soundscape (toggle) | feature | chill-fun wave; 0-KB procedural Web Audio; spec `ambient-soundscape.md` |
| AVO-123 | Office theme / skin selector | feature | #41; light overlay tints; spec `office-theme-selector.md` |
| AVO-125 | Cozy micro-interactions | feature | chill-fun wave; spec `cozy-micro-interactions.md` |
| AVO-126 | Bubble register unification | quick-win | spec `ux-vibe-rebalance.md` |
| AVO-127 | Token meter off the default view | quick-win | spec `ux-vibe-rebalance.md` (amends AVO-108) |
| AVO-128 | Name pills → reveal-on-active | feature | spec `ux-vibe-rebalance.md` |
| AVO-129 | Done/blocked KPI off the persistent bar | quick-win | spec `ux-vibe-rebalance.md` |
| AVO-130 | Control-bar reduction (gear menu + single health dot) | feature | #116; spec `control-bar-reduction.md` |
| AVO-131 | TaskLabel pill → inspector-only | quick-win | spec `ux-vibe-rebalance.md` (amends AVO-103) |
| AVO-132 | ThinkingAura → fold into glow ring | quick-win | spec `ux-vibe-rebalance.md` (amends AVO-102) |
| AVO-133 | Blocked reads from posture | quick-win | physical legibility (relates AVO-110) |
| AVO-134 | BehaviorIndicator micro-telegraphs | quick-win | anticipation pop-in / squash |
| AVO-135 | Status-ring distance encoding (breathe/flash) | quick-win | pre-attentive far-read |
| AVO-136 | Event juice pass (confetti / sparkle / desk-slam shake) | feature | #117; spec `event-juice-pass.md` |
| AVO-138 | Subagent helper huddle | feature | spec `subagent-helper-huddle.md` (downstream of AVO-106) |
| AVO-139 | Responsive office width-fill + readable labels | feature | spec `responsive-office-roster.md` |
| AVO-140 | Living-office honest events (L2 team-affect + honesty gating) | feature | spec `living-office-events.md` |
| AVO-143 | applyExternalStatus: skip no-op agent re-allocation | quick-win | hardening H6a; 2026-06-10 |
| AVO-145 | CI render-smoke gate | feature | hardening H1; spec `ci-render-smoke.md` |
| AVO-146 | Transport field-whitelist unification | feature | hardening H2; spec `status-field-schema-unification.md` |
| AVO-147 | Validator zero-noise + repo hygiene | quick-win | hardening H4; 2026-06-10 (branch `chore/hardening-h4-zero-noise`) — was stale-"In Progress", reconciled to Done 2026-06-15 |
| AVO-148 | Structured error payload for blocked reasons | feature | hardening H5; spec `structured-error-reasons.md` |
| AVO-149 | CI reproducibility: npm install → npm ci | quick-win | stability W1; 2026-06-10 |
| AVO-150 | Transport-spine e2e in CI | feature | stability W2; spec `transport-spine-e2e.md` |
| AVO-151 | npm-pack install smoke | feature | stability W3; spec `npm-pack-install-smoke.md` |
| AVO-152 | Bundle-size budget gate in CI | quick-win | stability W5; baseline 450069 B |
| AVO-153 | Hook-runtime payload fixture corpus | feature | stability W4; spec `hook-runtime-contract.md` (found AVO-154) |
| AVO-154 | Reconcile hook result-field reads with runtime truth | quick-win | 2026-06-11; `tool_response`/`tool_result` divergence + 26-fixture corpus |
| AVO-155 | Same-pick guarantee test for socialTargetOverride | quick-win | #131; de-flaked #148, BOM-stripped #147 |
| AVO-156 | Standing-overlap deconfliction (5-channel root cause) | feature | PR #105; spec `standing-overlap-deconfliction.md` |
| AVO-157 | Sim-soak gate (nightly world-invariant soak) | infra | spec `sim-soak-gate.md` |
| AVO-158 | Poke / acknowledge micro-interaction | feature | #158; spec `poke-acknowledge.md` (replaces rejected AVO-142 per ADR-005) |
| AVO-159 | Render-path perf: bubble memo + order-signature + tray narrow | feature | 2026-06-14 perf audit; +10 bubbleVisibility tests |
| #20 | Hook read-modify-write atomic | quick-win | hardening H3; spec `hook-status-write-lock.md` |
| #120 | Prepublish build-before-test contract | quick-win | `0a1aa93`; `prepublishOnly` runs build before test |
| #121 | Monolith extraction map | quick-win | doc-only; `docs/architecture/monolith-extraction-map.md` |
| #122 | normalizePost.mjs runtime mirror → statusContract.mjs single source | feature | PR #163; node-safe single source; −224 lines |
| #123 | Bridge dynamic rendering hardening | quick-win | `0a1aa93`; external `bridge-ui.js`, no inline handlers |
| #124 | Silent catch observability classification | quick-win | `docs/architecture/silent-catch-policy.md` |
| #125 | Dependency maintenance wave | quick-win | vite 6→8 + plugin-react 6 + vitest 4 (clears esbuild RCE advisory) |
| #126 | Semgrep baseline + fail-on-new serious findings | feature | #136; security.yml two-pass (ERROR-severity blocks) |
| #127 | Architecture overview refresh | quick-win | `docs/ARCHITECTURE.md` |
| #128 | Resolve audit routing_actions | quick-win | audit findings routed to backlog + architecture decision logs |

---

## Rotated 2026-12-22 — delivered June to December 2026

> Rows and sections moved verbatim from `_product-backlog.md`. Rows keep the backlog's nine columns.
> Dispositions made at rotation: AVO-168, AVO-170 and the AVO-181 remainder continue as open backlog
> rows; AVO-163 and the AVO-184 remainder are in the backlog's Closed table; the open half of AVO-195
> (promote the stale-label warning to a failing check) is carried by AVO-204.

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-214 | Prevent held keyboard shortcuts from toggling repeatedly | review-finding | info-density | P3 | — | quick-win | Shipped | v1.7.2: held Space and L act once per press; focused controls retain native Space behavior. |
| AVO-217 | Keep confirmed agent history visible after ambient activity | review-finding | real-ai-behavior | P3 | — | quick-win | Shipped | v1.7.2: confirmed inspector history survives 50 ambient entries; current behavior remains visible. |
| AVO-208 | Make the Settings gear toggle reliably and restore keyboard focus | review-finding | info-density | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): the gear counts as inside for click-outside, so its second click closes; open focuses the first menu item; Escape closes and returns focus to the gear and stops there, so an inspector underneath stays open. Verified in headless Chrome. |
| AVO-209 | Keep Settings visible and clickable in short windows | review-finding | info-density | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): inner scroll box bounded to `calc(100dvh - 6.5rem)` so its top (56 px) clears the collapsed Activity Feed toggle (52 px), popover `z-[60]`; at 640x360 and 320x300 every row hit-tests to itself at left/centre/right; menu unchanged at 1280x800. |
| AVO-210 | Keep the office usable when browser storage is unavailable | review-finding | tech-debt | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): `src/utils/safeStorage.js`; the four unguarded sites (i18n language read/write, onboarding read/write) now fall back; every other src/ storage site was already guarded. Verified with a throwing `localStorage` getter in headless Chrome. |
| AVO-212 | Show worktree agents and their blockers in list view | review-finding | real-ai-behavior | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): NarrowRoster no longer filters session agents; rows show the branch slug and waiting names read `Developer (feat-x)`. Tests fail on the old code. |
| AVO-213 | Give the agent inspector a predictable keyboard focus path | review-finding | info-density | P2 | — | quick-win | Shipped | Shipped 2026-11-22 (PR #276): inspector is `role="dialog"` named after the agent; open focuses it (preventScroll); close restores focus to the opener when focus would otherwise be stranded. |
| AVO-160 | Optional Classic/Pixel appearance and sprite-asset pipeline | product | brand | P3 | docs/specs/phased-pixel-character-refresh.md | feature | Shipped | v1.7.0, PR #267: eight reviewed masters, atomic preload, seated back views and honesty-gated poses. PR #268 refined the seated chair back. Gait frames continue in AVO-207. |
| AVO-141 | Comms / vertical (☰ roster) deeper optimization — "still lots of room" | product | vibe-rebalance | P2 | docs/specs/living-office-events.md | quick-win | Shipped | **Reframed by a 4-expert panel** to comms-feed honesty + dedup (the rail was already mature; "densify to fill room" rejected). Shipped: floating ActivityFeed → real-events `eventFeed` only + self-hide in roster mode. Idle-condense / adaptive-height / chrome-trim panel-rejected. |
| AVO-161 | Dialogue & interaction layer (台詞/文字) — Wave A & Wave B SHIPPED | product | game-feel | P1 | docs/specs/dialogue-interaction-layer.md | feature | Shipped | ADR-007. **Wave A SHIPPED 2026-06-15 (PR #166)**: S1 quiet-worker reduction + rng seam · S1b de-fabricate generateCrossReaction · S2 5 voice archetypes (en+zh) + open-ended pools + AC-O2 lint. **Wave B SHIPPED 2026-10-01**: Deepened 8 agent roles with distinct personalities, hobbies, life philosophies, and daily quirks; expanded contextBubbles and gossip pools with 1:1 en/zh parity and strict non-terminal honesty validation. |
| AVO-198 | Antigravity passive observer + independent Gemini CLI hook adapter | product | real-ai-behavior | P2 | docs/specs/antigravity-gemini-hook-integration.md | feature | Shipped | PR #258: isolated adapters and setup; full2809 PASS; owner-approved remaining live-validation limits documented. |
| AVO-199 | Honest all-quiet office: observed-idle state and calm presentation | product | game-feel | P2 | docs/specs/avo-199-all-quiet-calm-state.md | feature | Shipped | Delivered 2026-10-21: trusted source observation, transient calm and existing health/audio integration; actual visuals accepted; calm enabled; full2897PASS plus browser/build/smoke/governance evidence archived. PR merge is separate. |
| AVO-206 | Scene-native cozy gestures and duration-sensitive paper star / postcard export | product | game-feel | P3 | docs/specs/cozy-interactions.md | feature | Shipped | Owner-authorized agent verification;2972PASS/3existing skips; production preview/export,4viewport and panel checks PASS; preserves AVO-199 calm runtime. |
| AVO-187 | Door-crossing stack — agents pausing at a door are ALWAYS visually overlapped | product | office-runtime | **P1** | [Spec](avo-187-temporal-doorway-claim.md) | feature | Shipped | Atomic full-route physical-door claims now serialize both directions with stable FIFO tickets, fencing, and rendered-truth lifecycle release. Commit `018ef1e`; AC1–AC13 include all-door forced contention and a 10-minute visual cold-watch. |
| AVO-188 | Abort sites leave a stale `isMoving: true` on a standing agent | product | data-path | P2 | [Spec](avo-188-abort-movement-in-place.md) | quick-win | Shipped | Abort paths now atomically copy the last rendered position into `position` and `targetPosition`, clear motion/journey truth, and preserve live teardown restoration. Commit `ac07a4d`. |
| AVO-189 | `shouldRecordRafWatchdogRestart` is structurally dead — reads 0 on a broken build | product | ci-infra | P3 | [Spec](avo-189-reachable-raf-watchdog-diagnostic.md) | quick-win | Shipped | The first focused lost-chain restart is now observable while pending-frame and unfocused noise gates remain unchanged. Commit `feb23ef`. |
| AVO-190 | `sim-soak` blind-reuses ANY server on :5173 without verifying it is AVO | product | ci-infra | P2 | [Spec](avo-190-soak-target-identity.md) | quick-win | Shipped | Shared source-module identity probe now rejects unrelated or unproven targets before Playwright; only explicit connection refusal on the default origin permits spawning Vite. Commit `fec1086`. |
| AVO-191 | `pickParticipants` falls back to ALL agents when <2 are available — a genuinely-working agent can be taken over by an office event | review-finding | office-runtime | P2 | — | quick-win | Shipped | The roster fallback is gone: too few genuinely-idle agents now yields an EMPTY cast and the event simply does not happen. It was **four** sites, not the two this row recorded, and removing it needed an empty-cast guard at all six callers — `activeEvent` is the global event mutex, so a phantom one blocks every later event for its duration. Low blast radius for a measurable reason: `isAvailable` counts an untracked agent as available, so the fallback required ≥7 of 8 agents tracked working/blocked/in-event before it could fire. store.js's false R1-safe comment corrected in place. Commit `447b149`. |
| AVO-193 | A coffee-machine click on a fully-busy office gives no feedback at all | review-finding | game-feel | P3 | — | quick-win | Shipped | Filed out of AVO-191 rather than folded into it. With no honest cast, `triggerInteractiveEvent` falls through to `fireInteractionReaction`, which maps only `deploy-success`→ops and `eureka`→arch — so a `tea-break` click produces nothing. Strictly better than the relocation it replaces and nothing false is claimed (ADR-008 honest-neutral bar), but the click reads as broken. Closing it means a new reactor mapping, a locale key in en + zh-TW, and a design call about **who** reacts — content, not a bug fix. **Shipped 2026-09-20 (PR #241).** The machine answers for itself: screen `CAFE` -> `BUSY` plus three wisps of steam for 2s, chosen by the owner from rendered candidates. The refusal is untouched -- the feedback hangs off the falsy return of `triggerInteractiveEvent`, so nobody is moved and nothing is claimed; measured in a real browser, positions, statuses and the full id->bubble-text map are identical before and after. Steam is a CSS `@keyframes`, not SMIL (an `<animate begin="0s">` mounted after load renders already-finished). |
| AVO-194 | `lunch-nap` shows a genuinely-working agent as asleep — the second R1 hole, and it does not go through `pickParticipants` | review-finding | office-runtime | P2 | — | quick-win |  Shipped |  **Shipped 2026-09-02 (PR #220, squash `7cf428d`).** It was THREE sites, not the one this row recorded. Root cause was reachability rather than forgetfulness: the availability predicate was a closure INSIDE `pickParticipants`, so no time-linked handler could apply it even in principle. Now a module-scope `isAgentAvailable(id, agents, externalStatus)` shared by all three callers. (1) 12:00 lunch nap now draws from available agents only, and `setActiveEvent` moved BELOW the cast so an empty cast cannot arm the global event mutex for 45s with nobody asleep. (2) 14:00 post-lunch drowsiness was an unrecorded THIRD site with two harms — a fabricated `tired` expression AND a `null` bubble argument that CLEARS what the agent was saying; the ring and name-pill come from `externalStatus`, which bounds that to voice rather than state. The open product question in this row is answered: **one free agent IS a real cast** (`>0`, not `>=2`) — unlike `all` / `random-2-3` group fictions, a nap is per-agent and one person napping alone is honest, so the guard narrows the cast without disabling the beat. The pre-existing `Fix 1` test turned out to be asserting a PHANTOM lunch-nap (the old code armed `activeEvent` before computing the cast, and its Math.random accounting was wrong), and was corrected. 4 new tests, all mutation-verified; both sites additionally proven in a real headless browser.
| AVO-195 | `sim-soak` has no invariant for a STALE BEHAVIOUR LABEL — the office can say an agent is doing X for minutes while it is doing something else, and the gate cannot see it | review-finding | ci-infra | P2 | — | quick-win |  Shipped |  **Detection half shipped 2026-09-02.** `detectStaleLabels` lives in `soakInvariants.mjs` (the gate owns it; `officeRhythm` imports it, not the reverse) and surfaces as a NON-FAILING `warnings.staleLabel`, following the `groupStack` warn-then-promote precedent. Two designs were rejected on evidence first. A 90s threshold — set from control runs whose worst case was 74-78s — **false-positived on the very first real soak** at 94.9s and 100.5s. Restricting to event-set behaviours was **refuted by measurement**: `eat-snack` / `nap` / `stretch` / `chat` are all in the `doSchedule` pools, and of the twelve behaviours the event handlers set only `meeting` is event-only. The shipped threshold is derived from the ceiling instead — a behaviour lasts <=65s plus ~10-20s of walk, and `pickBehavior` CAN repeat because the anti-repeat ring guards messages not behaviours, so **180s** requires three consecutive identical picks to fire legitimately. `maxStaleLabelMs` prints every run regardless, because a binary verdict hides the trend: healthy `main` reads 57-99s against the 254s that motivated the check. Known limitation, documented in the module: an unchanged label cannot be distinguished from repeated identical picks, so this is a smoke signal rather than proof. Promotion to a failing violation remains open and should follow the same quiet-period route. |
| AVO-196 | Panel mode: a speaker just BELOW the crop (lounge / research) still shows its bubble inside the crop with no visible speaker | review-finding | ui-rendering | P3 | — | quick-win | Shipped | Found in the 2026-09-19 review round 2 (PR #236); pre-existing on `main`. Examples: lounge `stretch` at (180,490) puts its bubble at y 388–414, fully inside the wide and initial crops, speaker invisible; `coffee` at (80,475) likewise. PR #236 stopped the ABOVE / LEFT / RIGHT cases (an off-crop speaker's bubble is neither flipped nor clamped into view) and deliberately left this one: hiding the bubble collides with ADR-007 (voice is not suppressed), so it is a design decision, not a bug fix. Measure first with a staged panel capture (the round-2 reviewer's numbers are computed, not rendered). **Shipped 2026-09-20 (PR #240).** Owner chose the rule from rendered candidates: hide the bubble when the speaker's ANCHOR is outside the visible crop, except `blocked`/`awaiting-approval` (ADR-007 D1 licenses blocked to seize the bubble, and the panel control bar surfaces it anyway). The anchor is the same test the #236 flip and edge clamp use on the other three sides; a first cut allowed a head poking in above the bottom edge, which made the coffee spot (80,475) count as visible by 4 units. Correction to this row's earlier note: ADR-007 does NOT say voice is never suppressed. |
| AVO-197 | Every ONE-SHOT SMIL animation in the office is dead — a late-mounted `<animate>` snaps to its end value instead of playing | review-finding | game-feel | **P2** | — | feature | Shipped | Independent of AVO-193, which sidestepped this by using CSS. **Measured 2026-09-20** (headless Chromium, controlled experiment with a known-playing control): a one-shot SMIL element inserted after page load never animates — SMIL resolves `begin="0s"` against the DOCUMENT timeline, which is already in the past. AVO-135's done flash was mounted for **60 frames and visible on exactly 1** (opacity 0.393 on the mount frame, then 0.000 x59; radii 22.58 -> 30.00, i.e. a snap, not a ramp) — the celebratory flash is effectively invisible. Same defect, lower severity, at AVO-158 poke bob and AVO-136 desk-slam jitter (both end at `0 0`, so NO motion ever happens) and AVO-134 / AVO-110 entry pops (snap to the correct end state, so only the pop is lost). `repeatCount="indefinite"` animations are UNAFFECTED (always mid-cycle) and so is `<animateTransform additive="sum">` only insofar as it is also one-shot. Two fixes work: a CSS `@keyframes` (what AVO-193 shipped) or `begin="indefinite"` + `beginElement()` — both verified moving. Tier is `feature`, not quick-win: 5 shipped features' feel changes at once, so each needs owner sight before it lands. **Shipped 2026-09-20 (PR #244).** Fixed with `begin="indefinite"` + `beginElement()` on mount, NOT a CSS rewrite: AVO-136/158 are `additive="sum"` transforms on a root `<g>` already carrying `scale(CHAR_SCALE)`, where CSS `transform` replaces the base transform and CSS `translate` applies outside it, silently changing the bob distance. No duration, curve or `values` list was touched. All six verified in a real browser, same instrument both sides: DEAD (1-2 distinct values) -> PLAYS (19-43); the done flash went from 1 visible frame to 39. Shipped as `quick-win`, not the `feature` estimated here — the code is mechanical and the design was already approved per feature; the owner-sight requirement was kept as its own gate (frame strips approved before merge). |

### Optimization & Charm Backlog — Existing-Item Tuning (2026-06-19, must earn place)

> A 2026-06-19 internal research + code-audit pass produced these. All are framed in **AVO's own
> terms** (no external attribution). They are **candidates, NOT commitments** — each must self-justify
> via the per-visual-feature gate (chill/office-sim panel + automated legibility guard + adversarial
> verify of MERGED main) before it earns a Feature Inventory row. Owner lean = **optimize existing
> rhythm/pacing over net-new chrome.** Theme law: chill+fun, honest, REDUCE-not-add. Distinct tier
> from the committed Feature Inventory. Each row
> cites the file/lever so a future `/plan` can lift it directly; every "AVO lacks X" was confirmed by
> a read file:line (after the AVO-162 dup-proposal was caught same-session).

| # | Optimization (testable) | Honesty / R1 guard | REDUCE? | Key file / lever |
|---|---|---|---|---|
| AVO-163 | Static idle agents get a phase-desynced **breathing/blink micro-loop** (+ ease-out motion) so they read "alive" with zero new assets. | Fires ONLY in genuine idle; breathe is IDENTICAL regardless of status (never implies progress/emotion); distinct from the existing supervising-breathe / working-pulse rings. | ~ (polish on existing motion) | `AgentCharacter.jsx` `CharacterPixelSprite` (idle body is static today, ~L368-397) |
| AVO-164 | **Covered by AVO-199.** Observed-idle calm presentation delivered the actionable part of this proposal. | Calm depends on trusted observations and yields to live activity. | ✅ (reuses the existing office presentation) | [AVO-199 spec](avo-199-all-quiet-calm-state.md) |
| ✅ AVO-165 | **Walk-rhythm — concurrent out-trip soft-cap** (panel chose this over weight reduction: the felt "always walking" is a CONCURRENCY effect, 8×~32%≈94%, not a per-agent rate the two prior tunes could fix). `MAX_CONCURRENT_OUT_TRIPS=2`; at cap an ambient agent stays at its desk this cycle. | R1-safe (keeps agent AT desk, never relocates a working agent); `social` weight untouched; +4 tests. | ✅✅ (fewer simultaneous walkers) | `behaviorEngine.js` getNextBehavior + `AgentCharacter.jsx` journeyTarget count |
| ✅ AVO-166 | **DONE (ADR-008, 2026-06-19)** — codified the "no-fabricated-need" rule as an N1–N7 checklist that gates every future ambient/pet/companion/charm/notification feature (anti decay/streak/loot; pet hides on blocker; no unbound decorative channel; honest-neutral degrade; real-clock variety; no engagement notification). | enforceable honesty boundary | ✅ (a guard, not a feature) | `docs/adr/ADR-008-no-fabricated-need-ambient-honesty.md` |
| ✅ AVO-167 | **Shipped (PR #177).** The `awaiting-approval` state has a cyan ring and name pill. | Status remains based on real signals; contrast guarded. | ~ (one colour entry and ring branch) | `constants.js` STATUS_COLORS · `AgentCharacter.jsx` |
| AVO-168 | **Ambient events rarer + more rewarding**: widen the daily/rare event intervals and give a rare event a slightly bigger juice payload. | Juice stays gated on real signals (`eventEligible`); no new event types added. | ✅ (less churn) | `constants.js:53-54` intervals · `eventJuice.js:15-16` counts |
| ✅ AVO-169 | **Shipped (PR #177).** The inspector shows elapsed time for blocked and awaiting-approval states after 30 seconds. | Driven by real `changedAt` and shown in the inspector. | ✅ (reuses `formatTimeAgo`) | `agentInspectorModel.js` `stateDurationLabel` · `AgentInspector.jsx` |
| AVO-170 | **Notification etiquette**: make the OS blocked-alert chime a user preference (don't blind-silence a functional "come back" alert) + audit the 30s-notice vs recurring-pattern paths so one episode can't double-fire unintentionally. | Visual banner unchanged; only fires while tab hidden + permission granted. | ✅ (calmer default, no new surface) | `desktopNotifier.js:94/115` `silent` · `:30` threshold |
| ✅ AVO-186 | **DONE (2026-06-20)** — Cozy visual pass. (a) Declutter: plants 12→6 symmetric perimeter frame (dropped 4 redundant stacked pairs + the center crowder). (b) 5-expert design/game panel warm-palette restyle: lounge couch grey-blue→muted clay `#B97A4E` (4-tone ramp), CoffeeMachine body→espresso `#5A4A3E`, WaterCooler housing→putty `#D8CDBE`. Adversary lens pulled the group back from full terracotta to keep figure-ground. | Pure decoration/soft-furnishing only; NO signal-bearing colour touched (windows/monitors/gate/kanban/rug hues/clocks protected); plant count + desk-zone + no-cluster guarded. | ✅✅ (−6 specks; recolor adds nothing) | `PixelOffice.jsx` plants+Couch · `TopDownFurniture.jsx` Couch/CoffeeMachine/WaterCooler · guard `officeDecorationDensity.test.js` · `docs/reviews/2026-06-20-audit.md` |

> **AC-SEQ:** resolve the remaining candidates AVO-163, AVO-168 and AVO-170 to
> `do | refine | kill` with evidence when picked up. The recorded AVO-168 scope is rarity only.
>
> **Expert panel + build (2026-06-19, PR #177 — SHIPPED):** a 4-lens adversarial panel (cozy / honesty / REDUCE-skeptic
> / status-legibility) verdicted **AVO-165 + AVO-167 + AVO-169 → DO**; **AVO-168 → descope (rarity-only,
> drop the bigger-juice)**; **AVO-163 / AVO-164 → defer** (163 fights the owner's "calmer" goal; 164
> contested). The three DOs shipped (visually verified via headless render): AVO-167 cyan
> `awaiting-approval` ring + name-pill (contrast-guarded), AVO-169 inline "blocked · 3m" in the inspector
> (honest `changedAt`, ≥30s, hide-when-null), AVO-165 concurrent out-trip soft-cap (`MAX_CONCURRENT_OUT_TRIPS=2`).
>
> **Considered & declined 2026-06-19** (recorded so they are NOT re-proposed as actionable): auto-apply
> a calendar season tint (conflicts with AVO-123's deliberate manual opt-in; only ½ the year has
> tints) · a "stale-feed" glyph on idle agents (marginal; a new visual channel = clutter; unverified
> write path) · clamping office-pet wander cadence (pet liveliness is user-chosen) · tightening the
> time-of-day refresh below 60s (lighting changes hourly — no perceptible lag) · a spatial "error
> corner" zone for blocked agents (**violates R1** — never relocate a real agent; the in-place
> gate-desk tray AVO-107 is the honest equivalent).
>
> **Already-shipped — do NOT re-propose:** background push-ping (#8) · weather (#14) · soundscape
> (AVO-122) · seasonal tint (AVO-123) · blocked/await-you reasons (AVO-110/148/107) · zen far-view
> (AVO-137 closed) · time-of-day lighting (AVO-111 — `lighting.js`) · generative backstory/gossip +
> cost/DAG charts (ADR-006).
>
> **Codebase-verified 2026-06-19:** **AVO-162 RETRACTED** — duplicate of shipped AVO-111 (moved to
> `## Closed`). AVO-138 supervising-breathe / working-pulse rings already exist (AVO-163 must not
> stack on them). AVO-165 extends the 2026-06-14 walk-rhythm ship (−28% out-trips). AVO-164/166/167/
> 169/170 confirmed not present; AVO-168 tunes existing constants.

### Bugs & Correctness — Internal Audit (2026-06-19)

> A 2026-06-19 AVO-internal code audit (tech-debt + a11y + honesty edge-cases). Unlike the
> optimization tier above, several are **real defects** — AVO-171 violates a shipped honesty guarantee.
> HIGH-confidence items were re-verified by reading the cited file:line; lower-confidence ones carry a
> confirm step. AVO's own terms (no external attribution).
>
> **Status (branch `fix/avo-171-pet-await-honesty-a11y`, 2026-06-19):** ✅ FIXED — AVO-171 (pet honesty,
> +8 tests), AVO-172 (notifier recurring-prune + reset-helper, +1 test), **AVO-173** (idle-gap now reads
> `task` from externalStatus so a busy tool-using agent isn't mislabelled `thinking`; the old test used a
> non-production store shape — production-shape regression added + test-the-test verified, +1 test),
> AVO-175/176/177 (a11y). **AVO-174** (title-inference channel can no longer inject `blocked`/`done` —
> removed both conclusive patterns; channel capped to working role-hints; pure `classifyTitle` extracted
> + tested, test-the-test verified; PR #174). **AVO-178/179 CLOSED as audit false-positives** — both
> modules are already well-tested (movementSystem 54 cases / agentRouter 40 / contextBubble 27;
> re-grep 2026-06-19). See the tuning section above for the remaining candidate dispositions.
>
> **All 9 Bugs & Correctness items resolved**: AVO-171/172/173/174/175/176/177 fixed+merged (PR #173/#174);
> AVO-178/179 closed as false positives. Lesson: a subagent "no test coverage / glob-verified" claim must
> be re-verified by a direct `grep tests/` — the audit agent saw only 5 of 100 test files.

| # | Defect | Severity | Evidence (file:line) | Fix (small + reversible) | Verified |
|---|---|---|---|---|---|
| AVO-171 | **Pet hide-on-blocker guarantee misses `awaiting-approval`** — when an agent is stuck at a permission prompt (inferred `awaiting-approval` after 90s blocked), `blockedCount`=0, so the pet un-hides and a concurrent deploy/eureka can fire CELEBRATE/confetti while a real "needs-you" item is pending. | **P1 honesty** | `OfficePet.jsx:52-53` (count) + `:57-58` (point-at) only match `status==='blocked'`; `desktopNotifier.js:44` already treats `awaiting-approval` as blocked-derived | count `awaiting-approval` in both selectors (mirror `BLOCKED_DERIVED`) | ✅ read-verified |
| AVO-172 | `recurringNotifiedFor` not pruned on agent eviction → a re-spawned same-id agent never gets its recurring-failure OS notification (stale dedupe suppresses it). | P3 | `desktopNotifier.js:204-208` deletes `blockedSince`/`notifiedFor` but not `recurringNotifiedFor` (`:38`) | add `recurringNotifiedFor.delete(agentId)` to the cleanup loop | ✅ read-verified |
| AVO-173 | `idleGapInfer.computeSig` reads `agents[id].task`, but `task` lives on `externalStatus[id]` (not the agents slice) → a tool-busy agent (Read→Grep→Edit, status stays `working`) may be falsely inferred `working→thinking` after 45s. | P2 | `idleGapInfer.js:89-94` reads `a?.task`; `store.js:802,1017` put `task` on `externalStatus` only | point `computeSig` at `externalStatus[id]?.task` — **CONFIRM FIRST**: repro + reconcile with the SSoT "changedAt co-moves with idleGapInfer" claim | ◐ slice-location confirmed; impact needs a repro |
| AVO-174 | Title-inference channel can inject `blocked` for `dev` from non-agent signals (a browser tab titled "…failed/blocked") → most-alarming state from the weakest signal, persists 120s. | P3 | `inferStatus.js:651-687` (reported, not personally read) | cap this channel at `thinking`/`working`, never `blocked`; or gate it | ◌ unverified — read before acting |
| AVO-175 | Reduced-motion gaps: `animate-pulse` ungated on `reducedMotion` at the health-dot + activeEvent pill + connection-hint (HTML layer; the SVG layer is fully gated). | P2 a11y | `ControlPanel.jsx:47,424` · `PixelOffice.jsx:1255` | read `reducedMotion`, conditionally drop `animate-pulse` | ✅ pattern-verified |
| AVO-176 | Agent inspector ✕ close is a bare SVG `<text onClick>` — no keyboard path, no role/aria (Esc closes, but the visual target is keyboard/AT-invisible). | P2 a11y | `AgentInspector.jsx:150-152` | wrap in `role=button tabIndex=0 aria-label` + Enter/Space keydown | ✅ read-verified |
| AVO-177 | i18n/AT leaks: `aria-label="working"` hardcoded English (zh-TW AT hears English); `aria.showOffice`/`aria.showList` missing from both locales; ActivityFeed toggle has `title` but no `aria-label`. | P3 a11y | `NarrowRoster.jsx:28,30` · `ControlPanel.jsx:296` · `ActivityFeed.jsx:42-45` | route through `t()` / add the two locale keys / add `aria-label` | ✅ read-verified |
| ~~AVO-178~~ | **CLOSED — audit FALSE POSITIVE.** `movementSystem` is among the MOST-tested modules: `movementSystem.test.js` (54 cases, `calculatePath` ×18) · `lineHitsRect.test.js` (7) · `movementPathingDeep/Fuzz/Wedged` seeded suites. The audit's "no `movementSystem.test.js`" claim was wrong (it saw a stale 5-file glob). | — | none | no work — already covered | ❌ false positive (re-grep 2026-06-19) |
| ~~AVO-179~~ | **CLOSED — audit FALSE POSITIVE.** Honesty-path inference is well-tested: `agentRouter.test.js` (40 cases: routeTaskToAgent ×57 / routeExternalAgents / distributeFallbackCount) · `contextBubble.test.js` (27: extractContext ×29 / generateContextBubble / toolToAction) · `generateCrossReaction` in `dialogueS1.test.js`. | — | none | no work — already covered | ❌ false positive (re-grep 2026-06-19) |

> **Minor cleanups (low value — recorded, likely decline):** hour-14 drowsiness fires N sequential
> `setAgentBehavior` writes vs one `setMultipleAgentGroupEvents` batch (`officeLife.js:812-817`, once/day)
> · two parallel 60s `setInterval` loops could merge (`officeLife.js:746-753`) · possibly-stale `esbuild`
> override (`package.json:78`) · PixelOffice 600ms self-heal poll runs in non-panel mode too (`:980`,
> no-ops so harmless).
>
> **Confirmed SAFE (audit reassurance):** clickable-object work-claims fully `eventEligible`-gated · pet
> CELEBRATE suppressed on real `blocked` (AVO-171 is only the `awaiting-approval` sub-case) · done-counter
> dedupe airtight · `AGENT_CARRY_FIELDS` drift CI-guarded · blocked↔awaiting flap does not double-notify ·
> all clocks real (no accelerated/fake time). **Barrel signal:** honesty discipline is strong; AVO-171 is
> the one materially-visible leak — further auditing yields diminishing returns.

### Round-2 Sweep — verified LOW/MED items (2026-06-19)

> A second multi-agent bug/tech-debt sweep (owner: "多多測試檢查"). **No CRITICAL/HIGH bugs; the
> codebase is mature/healthy.** Every item below was re-verified by reading the cited file:line.
> Findings are PRE-EXISTING (the just-shipped AVO-165/167/169 passed a fresh adversarial review =
> clean). Dismissed FALSE POSITIVES (the agents only grepped `tests/`, missing co-located
> `src/systems/*.test.js`): "dailyCard/lighting/ambientSound have no tests" — all three DO have
> co-located tests (same class as the AVO-178/179 false positives). [[reference_agents_slice_vs_externalstatus]]

| # | Item | Sev | Evidence (file:line) | Fix |
|---|---|---|---|---|
| AVO-180 | **Eviction memory-leak** — `_recentPicks` (`behaviorEngine.js:210`), `_storeRecentPicks` (`store.js:24`), and per-agent `recurringFailureLog` keys are NOT pruned when a dynamic `slug~role` worktree agent is evicted (`store.js:~1141`). Slow unbounded growth in long multi-worktree sessions. **Owner-relevant** (runs many parallel worktree agents). | MED | grep: only `__clearRecentPicks()` (test-only); `idleGapInfer` DOES prune on eviction (precedent) | export `pruneRecentPicks(id)` + delete the 3 keys at the eviction site, mirroring `idleGapInfer` |
| ◑ AVO-181 | **Duplicated set/constant drift.** ✅ **blocked-family DONE** (PR #180 — single `BLOCKED_FAMILY` in `constants.js`, imported by petState/desktopNotifier/recurringFailure/agentInspectorModel; 4 copies → 1). **Remaining:** `VALID_ROLES` ×3 (mechanical hoist) · the "working\|blocked" active-count rule ×3 where **`planning` is silently excluded from all 3** — that's a SEMANTIC question (should planning count as active?) to resolve BEFORE consolidating, not a blind hoist. | MED | grep-confirmed | blocked-family done; VALID_ROLES + active-count are follow-ups |
| AVO-182 | **Defensive-guard gaps (latent)** — `charName(null)` has no guard (`i18n.js:96`); `darken()` returns `#NaNNaNNaN` and caches it for a non-`#RRGGBB` config color (`AgentCharacter.jsx:248`); `u[f] \|\| null` coerces a valid empty-string carry field to null (`store.js:980`, `agentRouter.js:128`); ambientSound gesture listeners use `{once:false}` (`ambientSound.js:292`); `validatePersistedDailyDoneLedger` has no upper cap. | LOW | all read-verified | add the cheap guards (nullish not falsy; hex validation; `{once:true}`) |
| AVO-183 | **RESOLVED (PR #181) after repro.** **183a `pushOutOfObstacle` = NOT A BUG** — the residual obstacle-clipping is a *known, documented, deliberately-accepted* trade-off (`movementSystem.js` OBSTACLE_RECTS comments: server-rack/gate-booth "accepted over trapping the gate", "no waypoint places agents there"). A "fix" (re-pass/spiral) would have undone that design decision; reverted. (The original fuzz also had a bug — `OBSTACLE_RECTS` isn't exported.) **183b shorthand-POST `activeFile` broadcast = REAL, FIXED** — a 2-role shorthand + top-level `activeFile` gave BOTH agents the same file → fabricated pair-huddle co-edit. Now `activeFile` is single-role-only in shorthand; +3 regression tests. | MED | repro-verified | 183a dismissed; 183b fixed |
| ◑ AVO-184 | **Complexity / dead code.** ✅ dead `MIN_AGENT_DIST` export removed (PR #182). ✅ **`applyExternalStatus` extraction DONE** (branch `refactor/avo-184-god-reducer-extraction`, Option 1): 3 pure file-local helpers hoisted (`buildExtEntry` / `resolveAgentVisual` / `assembleIntegrationPatch`), byte-identical, guarded by a 27-test equivalence harness (green on baseline AND head) + a fresh adversarial review (all PROVEN byte-equivalent). **Still DEFERRED** (off-mission tech-debt, not yet scheduled): `startStatusIntegration` 287-line closure (`inferStatus.js`, untouched — mostly irreducible timer/transport wiring; only the seq-gate decision is a clean extraction); batch B (ledger/overflow bookkeeping helpers); dynamic-create/eviction extraction. `package-lock.json` version skew (1.4.0 vs 1.6.0) is cosmetic — regenerates on the next `npm install`. | MED maint. | grep-confirmed | applyExternalStatus done; startStatusIntegration + batch B = future session |

> **Fix status (PR #179):** ✅ **AVO-180** (eviction prune — `pruneRecentPicks` + `_storeRecentPicks` +
> cloned-`rfLog` delete at the multi-session eviction site; +1 regression test) · ✅ **AVO-182** (the
> crash/corruption guards: `charName` null-guard +2 tests, `darken` non-`#RRGGBB` passthrough,
> ambientSound `{once:true}`) · ◑ **AVO-181** (PR #180 — blocked-family consolidated 4→1 in
> `constants.js`; VALID_ROLES + active-count remain as follow-ups, the latter has a `planning` semantic
> question) · ✅ **AVO-183** (PR #181 — 183b shorthand activeFile broadcast fixed +3 tests; 183a confirmed
> NOT a bug = a documented deliberately-accepted clipping trade-off, fix reverted) · ◑ **AVO-184**
> (PR #182 — dead `MIN_AGENT_DIST` export removed; `applyExternalStatus` 3-helper extraction DONE on
> branch `refactor/avo-184-god-reducer-extraction` via the planned `/plan` + equivalence-harness flow —
> startStatusIntegration + batch B/eviction extraction remain deferred as off-mission tech-debt).

### Earlier Delivery Notes

#### AVO-141 Comms / vertical roster optimization (P2) — SHIPPED (reframed)
The ☰ roster → living-presence rail (PR #44) left "still lots of room". A 4-expert design panel
REFRAMED this from "densify the rail" to **comms-feed honesty + dedup**: the rail itself is already
mature, and "fill the empty space" is the additive instinct to resist (empty calm-tech space is a
feature). Shipped (quick-win): the floating `ActivityFeed` now sources the real-events `eventFeed`
only (was the all-origins `activityLog` + a decorative `activeEvent` banner = fabricated liveliness,
ADR-008) and self-hides in roster mode (the inline rail feed already covers it). Panel-rejected /
deferred: idle-row condense, density-adaptive feed height, uniform card-chrome trim (touches protected
responsive/label/sprite surfaces). Decision record: Work Log `feat-avo-141-comms-rail-optimization` D-1.

#### AVO-161 Dialogue layer — June 2026 design verdicts
Wave A shipped in PR #166. These are the June verdicts for the original AC-SEQ proposals. The
October content delivery is recorded in the shipped row above.
- **S5 (stale-working ring decay) → `kill`** (2026-06-15). Shipped `idleGapInfer`
  (`PixelOffice.jsx:851`, production) already reclassifies `working → thinking` after **45s** of no
  (status,task) change (`WORKING_GAP_MS=45000`); `changedAt` advances only on a real sig change
  (`store.js:993`) and co-moves with idleGapInfer's clock. So `{status==working ∧ changedAt age
  ≥120s}` is **unreachable** in production — S5 would render nothing; forcing it on a stable-sig
  long task violates S5's own kill-criterion ("never dim a genuine long task"). The honesty goal (a
  frozen agent must not keep showing a confident active ring) is already met earlier + better by
  idleGapInfer (45s→thinking) + the 120s staleness sweep (`inferStatus.js` clearExternalStatus). The `WATCHDOG_TIMEOUT=120000` the
  spec cites is the **animation-chain** restart timer (`AgentCharacter.jsx:1251`), not a status
  timer — a spec conflation.
- **S3 (≤7 status symbols) / S4 (banter) → open, GATED.** Per owner "先A後B": decide after
  cold-watching live A. Trigger = the S4 pre-build stop-question (is banter still wanted, judged vs
  the now-alive S2 baseline?); its outcome also sets whether S3 builds full or descopes to
  ring+prop-icon. No content/vocabulary authoring before that gate (AC-SEQ).

---

## Rotated 2026-12-22 (v1.8.0 ship): the v1.7.5 and inspector/feed wave

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-215 | Fit long custom names inside the agent inspector header | review-finding | ui-rendering | P3 | docs/design/inspector-header-and-feed-bounds.md | quick-win | Shipped | Shipped 2026-12-22: the header name is cut by measured width in its own font (the speech-bubble fit) and ends in an ellipsis at least 4 units before the close target; the full name stays on the dialog label and a tooltip. Measured in headless Chrome, full and panel views: an 80-character Latin name ran 211 units past the close target before, and now stops 4 units short of it; CJK 13 units short. |
| AVO-216 | Keep the expanded Activity Feed scrollable in short windows | review-finding | ui-rendering | P3 | docs/design/inspector-header-and-feed-bounds.md | quick-win | Shipped | Shipped 2026-12-22: the list height is bounded by the space above the bottom control bar, sized for the bar with its "Waiting on you" strip. Measured with 20 entries: at 640x360 the panel covered the bar by 34 px before and now ends 9 px above it even with a blocked agent; at 320x300 the last row is reachable; unchanged at 1280x800. |
| AVO-218 | Do not treat Ctrl/Cmd/Alt chords as office shortcuts | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 (found in the review of v1.7.2-v1.7.4 changes): Ctrl+L (browser address bar) also switched the office language, and Ctrl/Alt+Space toggled pause. Chords with Ctrl, Cmd or Alt are now ignored. |
| AVO-219 | Poke a focused agent once per key press | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 (same review): holding Space or Enter on a focused agent re-poked or re-toggled the inspector on every key repeat. The first press acts; repeats are swallowed and do not scroll the page. |
| AVO-220 | Stop slow-machine timeouts from failing process and filesystem tests | review-finding | ci-infra | P3 | — | quick-win | Shipped | Shipped 2026-12-22: the long-standing "Windows tar" failure was two things in `tests/googleAdaptersServerIntegration.test.js`: `npm pack` passing its 20 s limit under load, and Git for Windows tar reading `C:` in the archive path as a remote host (exit 128). Extraction now uses a relative archive name; five other spawn-heavy files get a 60 s ceiling. No assertion changed. |
| AVO-232 | Update Vite and Vitest past the advisories reported by `npm audit` | chore | tech-debt | P0 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.7.5 (#284), as a hotfix. Vite 8.2.4 to 8.2.6 clears the critical dev-server advisory GHSA-p4f5-76q4-ffq7 (the default launch runs that server); Vitest 4.1.11 to 4.1.12 clears two moderate ones that affect only the project's own tests. `npm audit` reports 0. The range is held on the 8.2 line (`~8.2.6`) on purpose: see AVO-235. |
| AVO-233 | Stop the default launch stalling at startup on a large `~/.claude` | review-finding | office-runtime | P1 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.7.5 (#284). Found while checking AVO-232: the dev server, which the default launch runs, added the whole status dir to Vite's recursive watcher. Measured with 6,612 directories and 32,507 files under `~/.claude`: listening after 25.8 s, longest event-loop stall 62.8 s, all five probe requests timed out; Vite 8.2.4 behaved the same (the probe did not finish in 170 s). Now a non-recursive `fs.watch`, as in `server.mjs`: listening after 1.3 s, longest stall 1.1 s, every request answered, equal to an isolated empty dir. Guarded by test F-5 in `tests/viteDevServerParity.test.js`, which fails on the old code. Another process held the CPU at 100% during all runs, so the absolute numbers are high; the contrast is the finding. |

---

## Rotated 2026-12-23 (v2.0.0 ship): the v1.8.0 "who is waiting" wave

| # | Feature | Kind | Labels | Priority | Spec File | Tier | Status | Dependencies |
|---|---------|------|--------|----------|-----------|------|--------|--------------|
| AVO-223 | Show the branch wherever a worktree agent is named, so "who is blocked" is answerable | review-finding | real-ai-behavior | P2 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): every site that names a worktree agent reads `Name (branch)`; a long branch is cut in the middle so the tail survives. |
| AVO-227 | Tell the user when the installed hook is older than the packaged one | review-finding | real-ai-behavior | P2 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the hook stamps `_hookVersion` (1.2.0), `/api/health` reports `hook.outdated`, and the health dot says so. In a narrow bar the notice has its own line. |
| AVO-228 | Uninstall: remove the registrations first, fail loudly, and clean up what it leaves behind | review-finding | tech-debt | P2 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): registrations go first; a script still named by any hook entry is kept and listed, exit 1, on all three platforms; failed removals are listed; leftovers in `~/.claude` are removed. Forms it cannot detect are AVO-259. |
| AVO-234 | Prune stale status files when the office runs from the default launch | review-finding | office-runtime | P2 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): one shared sweep in both servers (status and skill files after 1 h, temp files after 10 min, Codex hook state after 7 days); it starts with the server, never on config load. Includes AVO-229. |
| AVO-224 | List view: drop the feed focus when its agent leaves, and keep the last row clear of the bottom bar | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the feed filter is dropped when its agent leaves, and the roster keeps a bottom reserve clear of the bar. |
| AVO-226 | Bottom bar: bound the Help popover and colour a blocked agent's label by status | review-finding | info-density | P3 | — | quick-win | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the Help popover is a dialog, closes with Escape, and is bounded by the window; a blocked label is red. |
| AVO-237 | Clear a stale "blocked" or "waiting on you" when the user answers or the turn ends | review-finding | real-ai-behavior | P1 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the next prompt clears a stale blocked or awaiting-approval role; Stop clears awaiting-approval unless a helper may still have its prompt open. |
| AVO-238 | Bottom bar: agents who need you come first, with a status word and colour | review-finding | info-density | P1 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): bar order is blocked, awaiting, the rest; awaiting shows its status words; red and blue labels. |
| AVO-239 | "Waiting on you" names open that agent | review-finding | info-density | P2 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): each name in the strip is a button; the strip lists blocked first, shows the count, and scrolls sideways. |
| AVO-240 | List view: give the Activity feed a visible height | review-finding | info-density | P2 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the list-view feed keeps 96 px (32 px in a short window, where the waiting cards come first). |
| AVO-241 | Name the GitHub install, never the bare npm name, in every hint and message | review-finding | real-ai-behavior | P1 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): no user-visible text names the bare npm package; a guard test scans for it. |
| AVO-242 | `--help` never runs setup or uninstall; add `--version`; reject unknown subcommands | review-finding | tech-debt | P1 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): `--help` and `--version` print and exit; an unknown or misplaced command is an error. |
| AVO-243 | First run: say which folder is watched and why nothing shows | review-finding | real-ai-behavior | P2 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the first-run hint says when signals come from another folder or a session clock is ahead; `/api/health` gained `watching` and `skipped`. |
| AVO-244 | Idle-gap inference must not extend a status past its real expiry | review-finding | real-ai-behavior | P3 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): an inferred update keeps the expiry the status already had. |
| AVO-245 | Do not print an Antigravity warning on machines without Antigravity | review-finding | tech-debt | P3 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): an absent default Antigravity folder is silent; a configured one that fails still logs. |
| AVO-246 | Tab title shows how many agents are waiting on you | product | info-density | P2 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the tab title starts with the count of waiting agents; write-only. |
| AVO-247 | Keep the feed button from covering the Settings popover in a short window | review-finding | ui-rendering | P3 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): the bar outranks the feed button while Settings is open. |
| AVO-248 | README: a current "Updating" note, and the missing zh-TW Antigravity and Gemini section | review-finding | tech-debt | P3 | docs/specs/who-is-waiting-wave.md | feature | Shipped | Shipped 2026-12-22 in v1.8.0 (#285): README "Updating" note; zh-TW Antigravity and Gemini CLI section. |

## Moved 2026-12-23 (backlog tidy after v2.0.0): notes, not deliveries

### Roundtable results of 2026-12-22

> Earlier decisions: on 2026-12-22 the owner delegated the open decisions to a quick roundtable (chat that
> day): a daily-user seat, a signal-honesty seat and a tenth man required to argue against each
> default. Results:

1. **AVO-201 look: closed.** All three seats: the treatment is barely visible even enlarged. The runtime stays merged behind `offHoursEnabled=false`; no more work goes into it.
2. **AVO-222: P1 confirmed.** Its measurement step is the first work after v1.8.0.
3. **AVO-124, AVO-168 and the AVO-161 S3/S4 remainder: closed.** No seat objected.
4. **AVO-221: kept open (P3).** Two of three seats: it hides a live session silently.
5. **AVO-203: closed** after the rendered look in the v1.8.0 review.
6. **AVO-250: one hour for `awaiting-approval`, with guards, after measurement.** The daily-user seat wanted it in v1.8.0; the signal-honesty seat and the tenth man showed it would lengthen two known false waits (AVO-249, and a prompt answered with No or Esc). The guards are in the row.

### v1.7.5 hotfix on 2026-12-22

The `npm audit` check on PR #283 reported a critical Vite advisory, already present on `main`. Fixing it (AVO-232) meant loading the dev server against the real status dir, which exposed a startup stall (AVO-233, fixed in the same PR) and three follow-ups recorded as AVO-234 to AVO-236. Each number in those rows was measured on 2026-12-22; the rows say what was not tried.

### Second sweep and backlog tidy on 2026-12-22

Three more read-only passes after the wave: client, status pipeline with CLI and install, and a backlog audit. Every finding was re-checked against the source before it became a row; none was rendered or run, and each row says so. New rows: AVO-223 to AVO-231 (nineteen findings grouped into nine rows) and AVO-222 for the session-log direction evaluated in PR #282. The audit found that the shared draft behind AVO-202 to AVO-205 and the 2026-10-23 audit they cite were never committed, that 23 shipped rows and three finished sections were still in this file, and that AVO-163, 168, 170, 181 and 184 had no do/refine/cancel decision; all of that is resolved in this edit.

### Review of the v1.7.2-v1.7.4 changes on 2026-12-22

Three read-only review passes (hooks/server/CLI, client, test health and docs) over the changes since v1.7.1, each finding re-checked against the source before acting. Fixed in the same wave: AVO-218, AVO-219, AVO-220, and the outdated multi-worktree section of `docs/INTEGRATIONS.md`. Recorded: AVO-221. One reported finding was wrong and dropped: status files are pruned (the server removes slugged status files older than one hour). PRs #279, #280 and #281 (v1.7.3 and v1.7.4) were hook and release deliveries without backlog rows; their record is the changelog.

### Worktree, inspector, and short-window sweep on 2026-11-11

Source-level Node fixtures reproduced the worktree omission, key repeat, unbounded name path and inspector history eviction. Keyboard focus and floating feed height were reviewed in source. The in-app browser could not reach the local preview, so this sweep has no new rendered measurements. Relevant code was checked against local `origin/main` at `3e0ddc8`.

### Small bug and visual polish sweep on 2026-11-11

Chromium checks used the existing 2026-10-30 production build with isolated status responses. The relevant Settings, Activity Feed, and storage code was also checked against local `origin/main` (`3e0ddc8`, v1.7.0). Pixel appearance and walk cycles already have AVO-160 and AVO-207 upstream. The new rows are backlog intake only.

### Complete remediation planning selected on 2026-10-23

The owner selected the complete 2026-10-23 audit follow-up scope and added visitor desk crossings and a visibly larger boss. AVO-202 through AVO-205 share a draft spec and design. PR #267 subsequently delivered visitor routing. The AVO-202 row records what still needs to be reconciled against the draft before implementation.

The planning draft records acceptance criteria, verification and rollback. Publish its references when the draft is ready to share. Correction 2026-12-22: that draft and the 2026-10-23 audit were never committed, so AVO-202 to AVO-205 now say "spec to write" and restate their scope in the rows.

The approved rollout and visual ordering are in the Feature Inventory. The asset track uses the shipped AVO-160 foundation, with AVO-207 for reviewed art batches and AVO-124 for cosmetics. The earlier unfreeze authorization covered the AVO-199/200/201 rollout scope.

### AVO-207 Pixel art batches (P3, brand)
Use the v1.7.0 appearance manifest and the review checkpoints in
`docs/specs/phased-pixel-character-refresh.md`. The spec and the shipped assets are in `origin/main`.

### AVO-124 Agent appearance customization (P3, brand)
Name + color override already EXISTS and is documented (`?agents=` / `window.__office_config__`,
README) — that is identity color (inspector/roster/feed/idle name-pill), NOT pixel sprite
clothing. AVO-124 = the **sprite-cosmetic layer** (hats/accessories/outfits). Two impl paths:
(a) procedural — let users override `CHAR_STYLES` (hairStyle/clothes) per role, no asset pipeline;
(b) PNG sprite-assets via AVO-160. `characters.json` has an `accessory` field the renderer does
NOT consume (CHAR_STYLES is authoritative) — reconcile when building.

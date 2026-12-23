<div align="center">

# Agent Virtual Office

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](https://nodejs.org)
[![React 19](https://img.shields.io/badge/react-19-61dafb.svg)](https://react.dev)

**你的 coding agents 有間小辦公室了。**

忙自己的事時，也能順手看看大家的動靜。

![像素畫風的辦公室，有些角色坐在桌前工作，其他人站在一旁](https://raw.githubusercontent.com/KbWen/agent-virtual-office/main/docs/assets/pixel/office-pixel-zh-TW.jpg)

<sub><i>像素畫風實拍，畫面為示範狀態。</i></sub>

[**啟動辦公室**](#快速開始) · [他們在幹嘛](#他們在幹嘛) · [常見問答](#常見問答) · [English](README.md)

</div>

---

## ✨ 隨手看看

在畫面底部，從預設的**經典**切到手繪感的**像素**。瀏覽器會記住畫風，大家照常上班。

| 換個畫風 | 戳一下看看 |
| :---: | :---: |
| ![經典與像素畫風交替，角色留在原位](https://raw.githubusercontent.com/KbWen/agent-virtual-office/main/docs/assets/pixel/appearance-switch.gif) | ![角色被戳一下會晃動，並顯示目前狀態](https://raw.githubusercontent.com/KbWen/agent-virtual-office/main/docs/assets/office-poke.gif) |
| **捏捏紙星星** | **寄張辦公室明信片** |
| ![長按紙星星，再看它彈回來](https://raw.githubusercontent.com/KbWen/agent-virtual-office/main/docs/assets/marketing/paper-star.gif) | ![打開明信片、選小貓貼紙，再關閉預覽](https://raw.githubusercontent.com/KbWen/agent-virtual-office/main/docs/assets/marketing/postcard.gif) |
| **在忙？就會坐下** | **也有英文介面** |
| ![特寫：PM 面向你打字，建築師坐在椅背後面工作](https://raw.githubusercontent.com/KbWen/agent-virtual-office/main/docs/assets/pixel/desk-closeup.jpg) | ![經典畫風的夜晚辦公室，英文介面](https://raw.githubusercontent.com/KbWen/agent-virtual-office/main/docs/screenshot.jpg) |

[兩種畫風並排看](https://raw.githubusercontent.com/KbWen/agent-virtual-office/main/docs/assets/pixel/classic-vs-pixel.jpg) · [宣傳圖與 GIF 素材](docs/assets/marketing/README.md)

## 他們在幹嘛？

| 角色 | 小小個性 |
|------|----------|
| **PM** | 把根本不用調的甘特圖再調一次 |
| **建築師** | 貝雷帽，意見很多，講到一半就衝去白板 |
| **開發者** | 雙馬尾，五個空杯，正在沖第六杯咖啡 |
| **QA** | 放大鏡一拿：這個 bug 千真萬確 |
| **DevOps** | 戴好安全帽，深呼吸，再按下大紅按鈕 |
| **研究員** | 躲在書堆後面，再添一本書 |
| **門神** | 盾牌一舉：「前置條件不夠。」重來。 |
| **設計師** | 對 padding 很有意見，色票再往左兩格 |

## 辦公室日常

狀態環跟著工具回報更新。兩種畫風裡，在桌前工作的人都會面向螢幕坐下。切成像素，還能看到忙著打字的 PM 和拿起放大鏡的 QA。

空檔有人喝咖啡、聊兩句，偶爾在白板前集合。即使在 IDE 側欄，也能按 **☰** 查看名冊和最近活動。

## 場景互動

- **角色** — 點一下看動作，按 `Space` 再戳一次，也能用右鍵直接戳。
- **紙星星** — 捏住休息區桌上的紙星星，放開看它彈回來。
- **明信片** — 從佈告欄拿下來，可以加張貼紙再下載 PNG。

摸摸小夥伴、盆栽互動與閒置揮手都是選用功能，預設關閉，可在設定中開啟。

[辦公室怎麼運作](docs/ARCHITECTURE.md)

---

## 快速開始

```bash
# 直接從公開的 GitHub repo 跑 —— 不用 clone、不用安裝：
npx github:KbWen/agent-virtual-office

# 用 Claude Code？一行指令接好自動狀態：
npx github:KbWen/agent-virtual-office setup
```

本專案由此 GitHub repository 發行。同名的 npm registry 套件屬於另一個 repository
（`shahwaiz90/virtual-office`）；使用上方 GitHub 指令執行 Agent Virtual Office。

打開它彈出的瀏覽器分頁即可。辦公室已準備好接收真實來源；連線來源回報狀態後才會顯示即時工作。場景動畫只是裝飾，不代表 agent 正在工作。沒有託管後端、資料庫或 WebSocket。

**用手機或另一台電腦看辦公室。** 預設只有這台電腦連得到。要開放給區域網路，啟動時加上 `--host`，再從另一台裝置打開
`http://<這台電腦的 IP>:5174`：

```bash
OFFICE_API_TOKEN=<secret> npx github:KbWen/agent-virtual-office --host
```

設了 `OFFICE_API_TOKEN` 之後，API 寫入一定要帶 token；PowerShell 請先執行 `$env:OFFICE_API_TOKEN="<secret>"`。
它不保護讀取：同一網路上的任何人都看得到名稱、任務與分支，請只在信任的網路使用 `--host`。

<details>
<summary>想用 clone，或需要更多選項？</summary>

```bash
git clone https://github.com/KbWen/agent-virtual-office.git
cd agent-virtual-office
npm install
npm run dev
```

要架 production 伺服器，請在 clone 下來的專案裡執行 `npm run build`，再執行 `node server.mjs`。GitHub `npx` 安裝不含建置好的 bundle，因此 `serve` 需要先 clone。

CLI 旗標：`--port=PORT` · `--lang=en|zh-TW` · `--no-open` · `--host`（開放給區域網路）· `--no-host`（只限本機，即預設值；同時給兩者時以它為準）。

> GitHub dev 啟動器、`npm run dev` 與 production `serve` 預設都只有本機連得到，`--host` 才會開放 LAN。讀取沒有驗證：`OFFICE_API_TOKEN` 只保護 API 寫入，不保護狀態讀取或 SSE。若狀態需要保持私密，請勿對不可信網路使用 `--host`。

**架給團隊用**（production build、Docker、Nginx、PM2、TLS）→ **[docs/deployment/DEPLOYMENT.md](docs/deployment/DEPLOYMENT.md)**。

</details>

## 接上你的 Agent

任何能發 HTTP 請求的工具都能驅動辦公室：

```bash
# 告訴辦公室某個 agent 正在工作：
curl -X POST http://localhost:5174/api/status \
  -H "Content-Type: application/json" \
  -d '{"dev":"working","workflow":"Sprint 42"}'

# 或推一個一次性的 CI 時刻：
curl -X POST http://localhost:5174/api/event -d '{"event":"deploy-success"}'
```

- **Claude Code** → `npx github:KbWen/agent-virtual-office setup` 註冊支援的 lifecycle hooks；狀態依 hook 實際觀察到的 callback 更新，未支援或缺少的事件仍有缺口。
- **選擇性的 Codex 桌面版 hooks** → 在每個目標專案根目錄執行 `npx github:KbWen/agent-virtual-office setup --platform codex`。若出現 **Review hook**，展開六個項目，確認都指向這個專案的 adapter，再選 **Allow selected items**。安裝會保留 `notify` 與 trust records；定義變更後可能需要重新核准。選 **Not now** 會讓 Codex 自動觀察保持停用。手動替代方式：[bridge、Status API 或 status helper](docs/INTEGRATIONS.md#native-codex-lifecycle-hooks)。
- **Codex CLI** → 使用相同的專案本機安裝方式，並以 `/hooks` 檢查與核准。
- **Gemini CLI** → 在與辦公室相同的專案根目錄執行 `npx github:KbWen/agent-virtual-office setup --platform gemini`。這會安裝專案本機 hooks；需求見下方。
- **Antigravity 桌面版** → 辦公室被動觀察相容的本機 transcript；限制見下方。
- **Codex App bridge / GitHub Actions / 任何 CI** → 見 **[整合指南](docs/INTEGRATIONS.md)**。

手動狀態回報反映呼叫者提供的內容；檔案監看只反映觀察到的檔案變化，兩者都不能證明 Codex 執行過工具。核准原生 hook 代表允許本機 adapter 程式碼執行，請先檢查 adapter 與 helper；定義的 hash 不會驗證參照腳本的內容。Codex 原生 adapter 不保留原始 prompt、參數或輸出，但會把狀態中繼資料寫入本機檔案並由辦公室 API 提供；GitHub dev 啟動器預設對 LAN 開放，`npm run dev` 預設 localhost；production `serve` 預設只綁 localhost。`OFFICE_API_TOKEN` 只保護寫入，不保護狀態讀取或 SSE。Claude 另有可選的原始事件擷取模式，可能包含 prompt 與工具內容，預設關閉；平常請勿建立擷取標記，也不要分享未清理的擷取檔。見[擷取模式](#選擇性開啟的事件擷取模式-avo-153)與[整合指南](docs/INTEGRATIONS.md#native-codex-lifecycle-hooks)。

**更新：**更新後請重新執行 `npx github:KbWen/agent-virtual-office setup`，讓已安裝的 hook 一併更新。若使用 Codex 或 Gemini hooks，也請在各專案根目錄重新執行 `setup --platform codex` 或 `setup --platform gemini`。`npx github:KbWen/agent-virtual-office --version` 印出的是這次指令所執行的 CLI 版本（npx 會抓取目前版本），不是已安裝的 hook 或執行中辦公室的版本。

### Codex 原生 hooks 能顯示什麼

六個核准的 callback 回報 prompt 送出、工具開始／回呼完成、等待核准、回合停止與 session 結束。`PostToolUse` 只代表 callback 完成，不代表任務成功；`Stop` 會把觀察中的 agent 設為 idle，不代表 done。子代理事件不會成為獨立角色；thinking 標籤是依經過時間推估，不是直接觀察。若有送達 `Interrupt` payload，adapter 會設為 idle，但此安裝不會註冊 Interrupt；沒有 callback 的取消／中斷仍無法觀察。Claude 的獨立事件範圍列於下方。

### Antigravity 與 Gemini CLI adapters

兩個 adapter 都需要 Node.js ≥ 22，並寫入既有的專案範圍狀態路徑。它們使用通用的動作標籤，不會公開 prompt、回應、指令文字、搜尋文字或檔案內容。兩者都不回報成功完成；idle 只代表目前沒有觀察到活動。

**Antigravity 桌面版：**`serve` 與 Vite dev 伺服器都會以唯讀模式觀察相容的本機 `~/.gemini/antigravity/brain/<session>/.system_generated/logs/transcript.jsonl` 目錄結構。設定 `OFFICE_ANTIGRAVITY_MODE=off` 可停用，或用 `OFFICE_ANTIGRAVITY_ROOT` 指定確實可用的資料根目錄。不會在 Antigravity 裡安裝任何 hook。開啟辦公室時會以檔案結尾（EOF）為起點，因此已在進行中的工作一開始可能看不到。只計入新鮮且綁定本專案的工具紀錄；超過 15 秒沒有另一筆被接受的紀錄，會產生一次中性的 idle 更新，所以長時間沒有輸出的工作可能顯示為 idle。來源不存在或不相容時，就是沒有觀察。檔案工具接受絕對路徑的 `TargetFile`、`AbsolutePath`、`Path` 或 `path`（含一層 JSON 字串）。檔案證據只適用於該筆紀錄；沒有 `Cwd` 的指令需要先前有完全相符根目錄的指令綁定，否則維持未觀察。
Transcript 格式是私有的且隨版本而異；不宣稱支援任何版本範圍。
Docker／遠端使用需要明確掛載相容的根目錄；觀察器不會自行尋找遠端資料。

**Gemini CLI：**在你的專案根目錄執行：

```bash
npx github:KbWen/agent-virtual-office setup --platform gemini
# 只移除本工具擁有的專案註冊項目與未修改過的腳本：
npx github:KbWen/agent-virtual-office uninstall --platform gemini
```

安裝會把六個各自命名的 lifecycle／工具 hook 合併到 `.gemini/settings.json`，並把獨立腳本複製到 `.gemini/hooks/`。還原設定前，請先檢查本機的安裝前備份。專案必須在 Gemini CLI 中受信任且啟用 hooks；停用專案 hooks 是支援的「無觀察」狀態。請從同一個根目錄啟動 Gemini 與辦公室；刻意不把模糊的子目錄啟動對應到猜測的上層專案。參見官方的 [hook 參考文件](https://geminicli.com/docs/hooks/reference/)與[受信任資料夾說明](https://geminicli.com/docs/cli/trusted-folders/)。

Hook 的處理時間有上限，遇到可復原的失敗時會輸出空的 JSON 結果。缺少 Node 執行檔、外部終止或平台 hook 延遲仍可能讓觀察落空。漏掉的結束 callback 依靠既有的五分鐘 session TTL。兩個 adapter 都遵循 `OFFICE_STATUS_DIR`；請讓辦公室與 Gemini process 使用相同的覆寫值。不加參數的 `setup`／`uninstall` 維持 Claude 行為；手動 API／Gemini bridge 仍可使用。
本版本尚未實機驗證已登入的 Gemini CLI session 與原生 Linux 執行。

### `setup` 會註冊的 hook 事件

| 事件 | 需要的能力 | 會看到什麼 |
|---|---|---|
| `PreToolUse` / `PostToolUse` / `PostToolUseFailure` | 核心 hooks | 工具工作、回呼完成與明確回報的工具失敗 |
| `SubagentStart` / `SubagentStop` | 核心 hooks | 子代理的工作流橫幅 |
| `UserPromptSubmit` | 核心 hooks | PM 顯示工作中；thinking 標籤是依經過時間推估，不是直接觀察 |
| `PermissionRequest` | 核心 hooks | 可可靠歸屬工具的等待核准狀態；不會替使用者做決定 |
| `PermissionDenied` | Auto mode | Claude 回報 auto-mode 拒絕時顯示 blocked |
| `Stop` / `StopFailure` | 核心 hooks / Claude API 錯誤 | 回合結束或受支援的 API rate-limit／authentication failure；Stop 不代表任務成功 |
| `SessionEnd` | 核心 hooks | 清除 session 狀態，不計為完成 |

通知、一般 idle／compaction、格式錯誤或未知事件都不會建立狀態。沒有可靠 lifecycle callback 的中斷／取消路徑仍無法觀察。完整範圍與 Codex 原生安裝方式見[整合指南](docs/INTEGRATIONS.md)。
Planning 狀態來自帶有 `permission_mode: "plan"` 的工具事件，而非 `UserPromptSubmit` 本身。
Thinking 標籤是依時間推估，不是 hook 直接回報。

Claude 可透過 `SubagentStart`／`SubagentStop` 顯示工作流 huddle，但相同 branch 與工作目錄中的 Claude sessions 不會完整地各自呈現：最新驗證的 session 會接手該區，並清除前一個 owner 的 helpers 與過期角色。Codex 原生 hooks 則以每個雜湊 session 檔案顯示一個 root thread 代表，不會建立子代理角色或 helper huddles。不同來源會使用各自的檔案並合併到辦公室；每個作用中的 session 只顯示一個代表。

### 選擇性開啟的事件擷取模式 *(AVO-153)*

此 Claude 除錯功能**預設關閉**。建立標記後會把原始 hook 輸入寫入本機 JSONL，內容可能包含 prompt、命令與輸出。一般使用時請勿建立標記，也不要分享未清理的擷取檔：

1. **開啟**：`touch ~/.claude/office-hook-capture`（Linux／macOS）或 `New-Item ~/.claude/office-hook-capture`（PowerShell）
2. **照常使用 Claude Code** —— 每次工具呼叫都會往 `~/.claude/office-hook-capture.jsonl` 追加一行 JSON
3. **清理**：`node scripts/sanitize-hook-capture.mjs` → 產出 `tests/fixtures/hook-events/*.json`
4. **檢查**：commit 前確認 fixture 裡沒有殘留的敏感字串
5. **關閉**：刪掉標記檔；原始擷取仍留在 `~/.claude`。分享或 commit 前請先檢查並清理內容。

擷取路徑整段包在 `try/catch` 裡 —— 開或關都不會影響 hook 的正常行為。

## 嵌入與語言

```
http://localhost:5174?mode=panel     # IDE 側邊欄用的精簡面板
http://localhost:5174?lang=zh-TW     # 強制繁體中文
```

用 `<iframe>` 嵌入辦公室只適用於開發伺服器（預設的 `npx` 指令或 `npm run dev`）。
正式版伺服器（`serve`）與 [Nginx 範例](docs/deployment/nginx.conf) 會送出 `frame-ancestors 'none'`，
瀏覽器會拒絕嵌入；這種情況請改用獨立分頁或視窗開啟。

預設英文；繁體中文可透過 `?lang=zh-TW`、應用內 **EN/中** 切換、`--lang` 旗標，或瀏覽器自動偵測（`zh-TW` / `zh-Hant`）啟用。

## 命名與換色角色

把角色改成你的團隊或自訂名稱（也可換色）。兩種方式，都是**覆寫既有角色**（`pm`、`arch`、`dev`、`qa`、`ops`、`res`、`gate`、`designer`）：

```
# URL 參數 — 依角色改名（name:role，逗號分隔）：
http://localhost:5174?agents=Alice:dev,Bob:qa,Chen:pm
```

```js
// 在 app 載入前（例如自訂頁面的 inline <script>）— 改名 + 換色：
window.__office_config__ = {
  agents: {
    dev: { name: 'Alice', color: '#E8927C' },
    qa:  { name: 'Bob',   color: '#7CA7E8' },
  },
}
```

`?agents=` 只改**名字**；`window.__office_config__` 可改**名字 + 顏色**。這是改既有角色「是誰」，不是改它們的像素外觀——自訂 sprite 美術（帽子、服裝、配件）是另一條**尚未實作**的軌道（見 `docs/SPRITE_REQUIREMENTS.md`）。

兩邊都替同一個角色命名時，以網址的名字為準，config 的顏色仍會套用。名字超過 40 個字元會以 `…` 截短。

---

## 診斷與 soak 測試

視覺／湧現性的 bug（小人疊在一起、瞬移、走到一半凍住）活在**幾分鐘的執行時間裡**，
不會出現在任何單一函式裡 —— 所以這個 repo 自己帶了觀測工具：

| 指令 | 做什麼 |
|---|---|
| `npm run soak` | **Soak 閘門。** 無頭跑辦公室 5 分鐘（`--minutes N` 可調），違反世界不變式就失敗：瞬移、持續站位重疊、凍住的行走者、站在家具裡面。CI 也會每晚跑（`sim-soak` workflow）。 |
| `node scripts/overlap-recorder.mjs 12` | 重疊鑑識：兩個小人完全重疊 ≥2 秒時，把雙方最近約 12 秒的狀態鏈（位置、目標、行為）倒出來，讓機制看得見。 |
| `node scripts/zone-audit.mjs` | 移動節奏稽核：3 分鐘的區域佔用、房間造訪次數，以及同時有 0／1／2+ 人在走動的比例。它的 `--organic` 旗標會**改名你真正的 `~/.claude/office-status*.json`** 來隔離，正常結束才還原 —— 建議改用下面的 `npm run rhythm`，它不用碰你的檔案就能隔離。 |
| `npm run rhythm` | **辦公室是「活著」還是只是「很忙」？** 天生封閉（自己起一台 dev server 指向空的 `OFFICE_STATUS_DIR`，一旦有外部狀態進來就拒絕報數字）。它用精確的 Poisson-binomial **獨立模型**來對照靜止率 —— 這個落差說的是移動有沒有**成團**（有爆發也有真安靜 = 節奏）還是**攤平**（永遠有人在走 = 雜訊），這是任何速率指標都分不出來的。也會標出過期的行為標籤（AVO-195）。只報告，不當閘門。 |

以上全部都會重用執行中的 `npm run dev`（:5173），沒有就自己起一台。看到視覺異常時，
**先跑**對應的錄製器再談理論 —— v1.4.0 裡每一個重疊／節奏修正都是從這些捕捉開始的。

> **怎麼讀節奏數字。** 只引用單次執行的靜止**落差**；靜止**水位**單跑一次不可重現。
> 同一份程式碼跑兩次 8 分鐘，水位是 1.4% 和 11.8%，但落差穩定在 −12.3 與 −10.5 點。
> 任何關於水位的說法都需要在未改動的版本上做一次配對對照。
>
> **要比「比值」，不是比點數落差。** 絕對落差**受限於**獨立水位 —— 平均移動 16.8% 時獨立靜止是
> 22.3%，−10 點的落差有可能；到了 23.5% 獨立靜止只剩 9.2%，同樣的落差在算術上就不可能發生。
> 兩個一樣「攤平」但移動量不同的辦公室，會報出天差地遠的落差。請看 `stillnessRatio`
> （<1 攤平、≈1 獨立、>1 成團），並確認 `run context mood=… hour=…` 這行：光是 mood 就會讓
> ambient 出門比例從 26%（`normal`）→ 35%（`idle`）→ 40%（`smooth`）。

---

## 疑難排解

<details>
<summary><b>常見問題</b></summary>

**辦公室一片空白 — 沒有小人**
1. 沒裝 hook？跑 `npx github:KbWen/agent-virtual-office setup`。
2. 目錄不對？辦公室只顯示「啟動它的那個目錄」的 session —— 請在專案根目錄執行，或用
   `OFFICE_PROJECT_ROOT=/path/to/project` 指到別處。
3. 狀態過期？閒置 5 分鐘後狀態會過期 —— 開一個新 session。
4. 沒在用 Claude Code？用 `curl` 推狀態（見[接上你的 Agent](#接上你的-agent)）。

**埠 5174 被佔用** → `npx github:KbWen/agent-virtual-office --port=5175`

**瀏覽器沒自動打開**（headless Linux / WSL / 遠端）→ 手動打開 `http://localhost:5174`。

**同事看不到（LAN）** → 辦公室預設只有本機連得到，啟動時要加 `--host`（見[快速開始](#快速開始)）。

**用主機名稱連線出現 403 Forbidden**（同事連 `http://mypc.local:5174`，**或 `server.mjs` 放在 `docs/deployment/nginx.conf` 的 Nginx 反向代理後面**）→ 用 IP 連線本來就可以；用**任何**主機名稱連線，都要先把它加進 `OFFICE_ALLOWED_HOSTS`（伺服器會檢查 Host 標頭，防止 DNS rebinding）。區網例如 `OFFICE_ALLOWED_HOSTS=mypc.local`；反向代理則填與 `server_name` 相同的名稱，例如 `OFFICE_ALLOWED_HOSTS=office.example.com`。`npm run dev` 也有同樣的檢查（Vite 自己的 Host 檢查），啟動前設定同一個環境變數即可。詳見 [DEPLOYMENT.md](docs/deployment/DEPLOYMENT.md#environment-variables)。

**Windows 防火牆提示** → 只有加了 `--host`（開放給區域網路）時才會出現。

**Node 版本錯誤** → 需要 Node ≥ 22（`node --version`）。

**嚴格 CSP — 動畫消失** → 允許 `style-src 'self' 'unsafe-inline'`（例外只適用於 `style=` 屬性）。沒有它辦公室仍可運作 ——
只是天氣／移動的視覺裝飾會消失。完整說明在 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

</details>

## 常見問答

### Agent Virtual Office 是什麼?

一個開源的像素風 AI coding agent 視覺化工具:把進行中的 Claude Code / Codex / Gemini CLI session
變成一間迷你辦公室,每個 agent 都是一個會工作、會卡關、會出貨的小人 —— 全部即時、只由 session 的
真實訊號驅動。React + 純 SVG,完全在你的機器上跑,零後端。

### 怎麼把 Claude Code 的活動視覺化?

執行 `npx github:KbWen/agent-virtual-office setup` 以註冊 Claude Code 支援的 lifecycle hooks。辦公室會依 hook 實際觀察到的 callback 更新；未支援或缺少的 callback 仍有觀察缺口，並非每個工具或狀態都會被捕捉。見本頁上方的事件涵蓋表。

### 支援 Codex、Gemini CLI 或 CI 嗎?

支援。任何能發 HTTP POST 的工具都能驅動辦公室 —— Codex CLI / Codex App、Gemini CLI、GitHub Actions,
或你自己的腳本。見[整合指南](docs/INTEGRATIONS.md)。

### 它是儀表板或 token/成本追蹤器嗎?

不是。它不畫 token、花費或生產力圖表。它是誠實的視覺化:只有真實訊號證明時才顯示狀態,絕不造假活動。
它是桌上小玩具,不是指標系統。

### 它會把我的程式碼或資料傳出去嗎?

沒有託管後端、資料庫、遙測或外部服務。Codex 原生 adapter 會把整理過的狀態中繼資料寫入本機檔案，不保留原始 prompt、參數或輸出；辦公室會透過 HTTP API 提供這些資料。網路可達性取決於伺服器綁定位址：預設只有本機連得到，加上 `--host` 才會開放 LAN。`OFFICE_API_TOKEN` 只保護寫入，不保護狀態讀取或 SSE。核准 hook 會執行本機程式碼，是一項信任決定；允許前請檢查 adapter/helper 與有變更的定義。Claude 另有可選的原始事件擷取模式，可能包含 prompt 與工具內容，預設關閉；平常請勿開啟，也不要分享未清理的擷取檔，詳見[擷取模式](#選擇性開啟的事件擷取模式-avo-153)。

### 需要安裝什麼嗎?

不用。`npx github:KbWen/agent-virtual-office` 直接從公開 GitHub repo 跑起來,唯一需求是 Node.js ≥ 22。

## 技術選型

React 19 + Vite 8 · SVG（不用 canvas、不吃 GPU）· Zustand · Tailwind CSS v4 · `requestAnimationFrame` · 零後端。
2000+ 個測試（分類器、推論、store、移動、事件誠實性）。深入細節 → **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**。

## 貢獻

歡迎 PR —— 辦公室永遠需要更多生命力。動手前先翻翻 [docs](docs/) 了解技術全貌。

## License

MIT

---

<div align="center">

**[English](README.md)** · **[中文](README.zh-TW.md)**

用像素和咖啡做的。

</div>

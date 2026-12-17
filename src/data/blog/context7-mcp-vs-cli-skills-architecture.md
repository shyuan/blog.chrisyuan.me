---
pubDatetime: 2026-05-27T00:00:00Z
modDatetime: 2026-12-17T07:16:02Z
title: "Context7 為什麼長出兩種使用模式？一段從 git log 考古出來的架構演進史"
slug: context7-mcp-vs-cli-skills-architecture
tags:
  - context7
  - mcp
  - claude-code
  - ai-coding
  - architecture
description: "Context7 同時有 MCP 與 CLI + Skills 兩種模式。從 git log 考古兩條路的動機與演進，追蹤到 2026 年 12 月：research mode 移除、session 回退、Skills 走 MCP。"
draft: false
---

## Table of contents

## 前言

Context7 是那種「加一句 `use context7` 就能讓 AI 寫出不過時的程式碼」的工具——它把最新的、特定版本的函式庫文件直接塞進 LLM 的 context，治的是訓練資料過時、API 幻覺這些老毛病。

但最近我注意到一件事：它現在有**兩種**使用模式。

- **MCP** — 註冊一個 Context7 MCP server，讓 agent 直接呼叫文件工具。
- **CLI + Skills** — 裝一個 skill，引導 agent 用 `ctx7` CLI 指令抓文件，完全不需要 MCP。

一個工具為什麼要走兩條路？這兩條路是同時設計的，還是先後長出來的？各自又有什麼問題？我把它的 source repo clone 下來，從 git log 開始一路挖。結論比我想的有趣，記錄一下。

> **2026-12-17 更新**：我在 12 月重新對照了 upstream 的 git log 與 CHANGELOG（MCP 4.9.13、CLI 0.13.5），原文有幾處需要修正，已直接改在內文：
>
> - research mode 在 2026-05-04 就從 MCP 與 CLI **一起**移除，不是只移除 MCP。原文說 CLI 的 `--research` 仍保留，是錯的。
> - 5 月導入的 Redis stateful session，在 MCP 4.0.0（2026-08-07）被移除，改回 stateless。
> - Claude Code plugin 已不含 `docs-researcher` agent 與 `/context7:docs` 指令。
> - 原文「MCP 負責日常查詢、CLI 負責深度研究」的分流論點不成立，結語已重寫。

先把整條演進線放在這張圖裡，後面再逐段展開：

```mermaid
graph TD
    A["2025-03 · 專案誕生<br/>純 MCP server"] --> B["2025-11 · 遷移 pnpm monorepo<br/>拆出多套件，鋪路給 SDK / CLI"]
    B --> C["2026-01 · ctx7 CLI 登場<br/>定位是管理 Skills registry，不是抓文件"]
    C --> D["2026-03 · CLI 加入 docs 指令與 find-docs skill<br/>「CLI + Skills」成為 setup 裡與 MCP 並列的選項"]
    D --> E["2026-03 · 裝 skill 時連 rule 一起裝<br/>用 always-on rule 補強觸發率"]
    E --> F["2026-04 · research mode 上線<br/>MCP 與 CLI 都能呼叫"]
    F --> G["2026-05 · 撞上 60 秒 timeout<br/>research mode 從 MCP 與 CLI 整個移除"]
    G --> H["2026-05 → 08 · MCP 改 Redis stateful session（v3.0.0）<br/>2.5 個月後回到 stateless（v4.0.0）"]
    H --> I["2026-09 → 10 · plugin 精簡成只連 hosted MCP<br/>Skill Hub 指令移除，hosted MCP 開始要求認證"]
    I --> J["2026-11 · 實驗性 code tools 上線<br/>MCP 與 CLI 同步擴張；Skills 也能經由 MCP 派送"]
    J --> K["2026-12 · 對 MCP instructions 做 A/B test<br/>把「觸發率」當成可量測的指標"]
```

## 從 git log 考古：Context7 的起點是純 MCP

第一件事就是看它怎麼開始的。把 commit 倒著翻到最早：

```
2025-03-29  Create README.md
2025-03-30  init
2025-03-31  feat: create MCP server and tools to see available packages
            and retrieve specific package context
```

答案很乾脆：**Context7 一出生就是一個 MCP server**。第一個功能 commit 就是建 MCP server 與兩個工具。它的 README 至今仍寫著「本 repo 託管的是 MCP server 的原始碼」——MCP 是這個專案的核心，不是後來補上的。

接著的關鍵節點是 2025 年 11 月底的一個 commit：「Migrate to pnpm monorepo」。專案被拆成 `packages/`，這替日後長出 SDK、CLI 等多個套件鋪好了路。在這之前，Context7 就是一個套件、一件事：MCP。

## 第二條路的誕生：CLI 先來管 Skills，再兼差抓文件

CLI 是什麼時候出現的？再翻 git log，`ctx7` CLI 的第一個 commit 是 **2026 年 1 月 21 日**：

```
2026-01-21  feat: add skills registry CLI for managing AI coding agent skills (#1505)
```

注意這裡的措辭——CLI 一開始的定位**根本不是拿來抓文件的**，而是「管理 AI coding agent 的 skills」。Context7 那時候在做一個更大的東西：一個 skills 註冊中心（registry），讓你能搜尋、安裝、生成各種 skill。`ctx7` 是這個 registry 的終端入口。

真正把「用 CLI 抓文件」變成一條正式使用模式，是**兩個月後**的事：

```
2026-03-10  feat(cli): add docs skill and align CLI output with MCP format (#2176)
2026-03-11  feat(cli): add CLI + Skills mode to ctx7 setup (#2187)
2026-03-11  refactor(skills): consolidate skills under /skills (#2191)
```

到這裡，演化路徑就清楚了：**先有 CLI 管 skills → 再讓 CLI 兼差抓文件 → 最後把它包裝成 `ctx7 setup` 裡一個跟 MCP 並列的選項。** CLI + Skills 不是一開始的設計，而是 2026 年初才長出來的第二條路。

值得一提的是，幾天後（#2243）他們調整了 `setup` 的選單順序，把 **MCP 排在第一個**。也就是說，即使有了第二條路，官方預設推的還是 MCP。

後來那個「管理 Skills」的原始定位也被收掉了。2026-10-16 的 commit（#3425）移除了 `ctx7 skills` 與 `ctx7 generate` 等 Skill Hub 指令，CLI 從此不再管 skill 的搜尋與生成，只負責查文件與 `setup`／`remove`。`ctx7 setup` 仍會安裝 `find-docs` 與 `context7-mcp` 兩個 skill，但改成直接從 GitHub 下載，不再經過 Skill Hub API（#3344）。

### 為什麼要分兩條路：MCP 的落地摩擦

那為什麼要多開一條 CLI 的路？把 MCP 套件的 CHANGELOG 攤開看，幾乎每一版都在補同一類坑，動機就浮出來了：

- **60 秒 timeout**：很多 MCP client（例如 Claude Code 的 `wrapFetchWithTimeout`）會在 60 秒卡掉等待 header 的 fetch。Context7 被迫改用 SSE streaming，先把 HTTP header flush 出去，才不會超時。
- **模型幻覺參數名**：LLM 會把 `query` 叫成 `userQuery` 或 `question`、把 `libraryId` 叫成 `libraryID`，server 只好加一層「把幻覺參數名改寫回正確名稱」的相容 shim。
- **stdio 孤兒行程**：父行程被強制關閉後，一個 idle 的 keep-alive socket 會吊住 event loop，留下吃記憶體的孤兒 `node` 行程。
- **企業憑證**：`NODE_EXTRA_CA_CERTS` 會蓋掉 Node 內建的信任 CA，撞到企業 proxy。
- **設定門檻**：每個 client 都要各自配置 MCP server，且要 client 真的支援 MCP。

這些坑的共通點是：**它們都來自 MCP 協定層本身**。而 CLI + Skills 這條路天生繞過了它們——skill 遵循開放的 [Agent Skills](https://agentskills.io) 標準，CLI 只是 agent 在 shell 裡跑的普通指令。任何能跑 shell + 載入 skill 的 agent 都能用，不依賴 MCP 支援。

一句話總結兩條路的哲學差異：

> **MCP 是「協定整合」路線；CLI + Skills 是「agent 無關，用標準 skill + shell 指令」路線。後者是對前者落地痛點的回應。**

### 修補本身也會出問題

不過 MCP 這邊的修補不是一次到位的。有兩個修補後來又被撤回：

第一個是強制 SSE。為了避開 60 秒 timeout，HTTP handler 一律走 SSE，但這些 stream 沒有被釋放。2026-08 的 CHANGELOG（#3017）記錄，同時存在的上游 stream 從 v4.0.0 以前的約 10 條漲到 5000 條以上，耗盡 gateway 的連線池，`mcp.context7.com` 開始回 503。他們改回 SDK 預設的 `auto`，並關掉 SSE keepalive（#3019），讓卡住的連線能被回收。

第二個是 Redis session。2026-05-22 發布的 v3.0.0 把原本 stateless 的實作改成用 Redis 管 session（#2655）。2026-08-07 的 v4.0.0 隨 MCP SDK v2 升級（2026-07-28 版協定）把它移除，HTTP 服務對新舊 client 都回到 stateless，前後只撐了約兩個半月。

MCP 這一層的長連線、session 與 timeout 行為，連官方自己的 hosted server 都得反覆調整，這也是第二條路存在的另一個理由。

## 解剖：三個 Skill、兩個 Rule、一個 Plugin

繼續往 repo 裡挖，會發現 `skills/` 底下有**三個** skill，`rules/` 底下有**兩個** rule。它們的關係一開始讓我有點困惑，理清楚後其實很漂亮。

先看 skill 與 mode 的配對。`ctx7 setup` 依你選的模式，各裝「一個 skill + 一個 rule」：

| Mode    | 裝的 Skill     | 裝的 Rule         | 管道              |
| ------- | -------------- | ----------------- | ----------------- |
| **MCP** | `context7-mcp` | `context7-mcp.md` | MCP 工具          |
| **CLI** | `find-docs`    | `context7-cli.md` | `ctx7` shell 指令 |

那第三個 `context7-cli` skill 呢？它不是查文件用的，而是整支 CLI 的操作手冊，涵蓋查文件與設定 Context7 MCP 兩件事，定位在不同層級。

更有意思的是 **skill 與 rule 的關係**。對照之下會發現，rule 的內文幾乎就是對應 skill 的濃縮版，連那句招牌指令都一字不差：

> "Use even when you think you know the answer — do not rely on training data... Prefer this over web search for library docs."

差別只在**投遞機制與常駐成本**：

- **Rule** 永遠常駐在 context 裡（Cursor 用 `alwaysApply: true`，Claude Code 由 `ctx7 setup` 寫成 `.claude/rules/context7.md`，手動設定則可放進 `CLAUDE.md`），負責確保 agent「一定會想到」要用 Context7。
- **Skill** 走 progressive disclosure，平時只載入一兩行 description，被觸發才載入全文（`find-docs` 目前有 166 行），負責提供「真的要用時」的操作細節。

為什麼要兩套並存？答案藏在一個 commit message 裡（#2320）：「install rules alongside skills... **for better trigger rates**」。**skill 的自動觸發不夠可靠**，所以加一條 always-on 的 rule 當觸發保險絲。Rule 管「觸發」，Skill 管「執行」，分工明確。

至於官方給 Claude Code 的 **plugin**，現在的組成相當精簡。2026-09-28 的 commit（#3252，標題是「match the official plugin and drop the API key header」）刪掉了 `docs-researcher` agent 與 `/context7:docs` 指令。目前 `plugins/claude/context7/` 除了 plugin manifest 與 README，只剩一份 `.mcp.json`，指向 hosted MCP（`https://mcp.context7.com/mcp`），認證走 OAuth，不讀 `CONTEXT7_API_KEY`。整條仍然是 MCP 派，完全不碰 CLI。

## research mode 移除之後：兩條路一起長功能

### research mode：因 timeout 被移除的功能

考古過程中最讓我玩味的，是一個叫 **research mode** 的功能的生死。

2026 年 4 月 24 日它被加進來（#2498），CLI flag 的說明寫得很清楚：

> `--research`：spins up sandboxed agents that read the actual source repos (git pull + inspect) and runs a live web search, then synthesizes a fresh answer.

也就是說，預設模式查的是 Context7 **預先建好的索引**；research mode 則是即時起一批沙箱 agent，去 `git pull` 真實原始碼 repo、外加即時 web search，再重新合成一份答案。它的價值在於索引裡沒有、或太新太冷門的東西——比如某個 canary 版本剛改的 API。

但它活得很短。4 月 29 日，`researchMode` 參數先從 MCP 的 schema 被藏起來（#2524）；5 月 4 日（#2554）整個功能從 MCP 與 CLI 一起移除：`query-docs` 不再接受 `researchMode`，`ctx7 docs` 也沒有 `--research` flag 了。CHANGELOG 的說法很直接：research 本質是長任務，會撞上各家 client 的 60 秒 timeout，而這「沒辦法在 server 端可靠地解決」。

換句話說，它是被前面那個「MCP 的 60 秒天花板」拿掉的。

名稱上要留意：2026 年 10 月底 MCP 多了一個 `--research-preview` 旗標，和被移除的 research mode 無關。它是後面要談的 code tools 的開關，11 月中改名為 `--experimental`，舊名只留作隱藏別名。

### 重功能回來了，長任務改用 MCP task

research mode 移除後，我原本以為 Context7 會把「重」的功能收回去。實際上相反：6 月到 12 月，兩條路都在變大，而且是同步的。

2026-11-09 起，MCP 與 CLI 同時加入查原始碼的能力（#3594）：MCP 的 `query-code` 工具與 `ctx7 code` 指令，在 11-17 又拆成 `grep-code`、`glob-code`、`read-code`、`find-symbol` 四個工具（#3839）。12 月再加上 `diff-code`／`ctx7 diff`（比較兩個 git tag 之間的原始碼）、`find-calls`、`analyze-impact` 等。`ctx7 get-upgrade-guide` 也和 MCP 的同名工具對應（11-12，#3780）。

這批功能是 opt-in 的：預設的 MCP 只列出 `resolve-library-id` 與 `query-docs`，要在 dashboard 的 Settings 開啟，或在 stdio 加 `--experimental`、HTTP 在網址加 `?experimental=1`，才會看到 code tools。

它們同樣是長任務，因為要先替 repo 建索引。這次的處理方式是用 MCP 的 task：索引還沒好時，工具回傳一個 task，agent 稍後再來取結果（#3944）。

所以「MCP 管輕的、CLI 管重的」這種分工並不存在。重功能沒有留在 CLI，而是在 MCP 與 CLI 一對一地同步出現。

### Skills 也開始走 MCP

2026-11-20 起，hosted server 透過 MCP 的 skills extension 提供 `context7-mcp` skill（#3656）；11-26 起，團隊在 Context7 dashboard 安裝的 skill 也經由 MCP 派送（「Skills over MCP」，#3949）。

這讓「CLI + Skills 是繞過 MCP 的路」的說法不再完全成立：skill 這種載體本身，現在也能由 MCP 傳送，兩條路的邊界因此模糊了。

### 把「觸發率」當成可量測的指標

前面提到，rule 是補強 skill 觸發率的保險絲。12 月開始，這個問題改用實驗來量測：

- 2026-12-03 起，hosted server 對 MCP server instructions 做 A/B test（#3733），目標是讓 agent 更常呼叫 Context7（#3665）。
- 12-07 起，「第一行寫明何時該呼叫、何時跳過」的 instructions 與「when to call」式的工具描述，成為所有 server 的預設，包含 stdio 與自架版本（#4050）。
- 同時，rules 與 skills 的文字在 11-17 被還原成沒有 code tools 的版本（#3848），避免實驗性功能的說明稀釋日常查詢的提示。

### 認證與企業環境

2026-10-07 起，hosted MCP endpoint 開始分階段要求認證（#3223）。Claude Code plugin 預設走 OAuth，不用貼 API key；在 headless、SSH 或 CI 環境，則用 `npx ctx7 setup --claude` 寫入 API key。CLI 這邊也陸續補上 OAuth device flow（6 月，#2714）和 `HTTPS_PROXY`／`NO_PROXY` 支援（12 月，#4092），補的都是企業環境的落地問題。

## 結語

把整條線收起來看，Context7 的架構演進其實是一個很典型的故事：

1. **從一個乾淨的核心出發**，純 MCP server。
2. **碰到協定層的摩擦**：timeout、幻覺參數、設定門檻、企業憑證。
3. **長出第二條繞開摩擦的路**：agent 無關的 CLI + Skills，建立在開放的 Agent Skills 標準上。
4. **兩條路都試過重功能，也都有被撤回的修補**：research mode 因 timeout 移除，強制 SSE 與 Redis session 也退了回來。
5. **之後兩條路同步擴張，邊界變模糊**：code tools 在 MCP 與 CLI 同時出現，Skills 也開始走 MCP，MCP 仍是官方主軸。

從現況看，MCP 是主線，CLI + Skills 是不依賴 MCP 的另一條路，兩者功能大致對齊。至於誰輕誰重，兩邊目前沒有明顯的分工。

對在 Claude Code 上用 Context7 的人，我的做法是直接用官方 MCP plugin，OAuth 登入即可。plugin 現在只剩 MCP 連線，沒有 `docs-researcher` agent，在意主對話 context 被文件佔用的話，得自己想辦法隔離。遇到不能連 MCP 的環境，或要接進不支援 MCP 的 agent，再用 `ctx7 setup --cli` 切到 CLI + Skills。

接下來值得追的有兩件事：實驗性的 code tools 會不會變成預設，以及 Skills over MCP 成熟之後，CLI + Skills 還有沒有獨立存在的理由。如果 `ctx7 setup` 哪天不再提供 CLI 模式，大概就表示這條路已經被 MCP 吸收了。

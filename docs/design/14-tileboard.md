## 14. 統一翻牌地圖 TileBoard（SPEC §9；David 2026-12-13）

> 取代 §12 的路線模式。§12 裡「場景鏈」「`"@map"` 出口」「補給／地區／目標線索」「畫面狀態機」的規則照舊有效，只是節點一律改成格子。David 2026-12-13 同意：故事格封印、空格＝小路事件、舊存檔重建，以及小路事件的內容（仔細查看找小飾品、方向提示）。

### 14.1 和 §12 的差別

- 拿掉 `layoutType: 'route'`、`x`/`y`/`connections`、路線的 SVG 畫法和路線驗證。`MapBoard` 改名 `TileBoard`，型別 `MapBoardDefinition`→`TileBoardDefinition`、`MapNodeDefinition`→`TileDefinition`、`campaign.json` 的 `mapBoards`→`tileBoards`、`chapters[].mapBoardId`→`tileBoardId`。
- 相鄰規則不變：上下左右，不含斜角，牌上沒有通路開口。
- `mode` 只決定預設值：`campaign` 的 `flipCost` 預設 0、不顯示補給；`expedition` 預設 1。其他欄位兩種都能用（stage-trial 的 Paper Maze 改成 `mode: 'campaign'`、`flipCost: 1`、`requiredClues: 2`，畫面不變）。
- Uncharted 產生器改輸出 `mode: 'expedition'` 的 `TileBoardDefinition`，其餘不動。

### 14.2 故事格封印（`requires`）

- 故事格可列 `requires`。列出的格子全部 `cleared` 之前，這格是 `locked`，即使旁邊已清空。翻開後才知道內容的規則不變，但封印中的格子背面多一個鎖頭，點一下橫幅顯示「先完成〈前一格的 title〉」，沒有翻牌鈕。
- 排法慣例：每個故事格 requires 前一個故事格，Boss requires 最後一個故事格，營地 requires Boss。載入器驗證 `requires` 的 id 存在、不成環、起點不能有 `requires`。
- 和 `requiredClues` 可以並存（兩個條件都要滿足）。

### 14.3 小路格與小路事件

- `tiles` 沒寫到的格子都是小路格，id 自動為 `p-r<row>c<col>`，沒有入口場景。背面用 `pathHook` 和卡匣的小路背面圖示。
- 翻開時從卡匣的 `pathEvents`（`campaign.json` 頂層，板子可用 `pathEventIds` 縮小範圍）依 `weight` 抽一張，種子＝存檔種子＋板子 id，同一張板子抽完一輪才重複。抽到的結果記在存檔，重新載入不會變。
- `atmosphere`：橫幅念一句，格子直接 `cleared`，不進舞台。
- `hint`：`{direction}` 由引擎填入「這格到最近一個未封印、未翻開故事格」的方向（上下左右四個字，來自 `src/ui-text/en.ts`，卡匣可用 `manifest.theme.directionLabels` 覆蓋），地圖上閃一下箭頭。沒有這種故事格時不抽 hint。
- `search`：產生一個執行期場景（id `pe-<boardId>-<tileId>`，和 Uncharted 的 `ux-` 一樣，結束時從 visited/completed 清掉），兩個選項：仔細查看（`check.stat`、`check.dc`）和繼續走（直接 `"@map"`）。成功從 `rewardItemIds` 抽一個小飾品（走現有 `grantsItemIds` 的路，滿了進 `sharedStash`），失敗念 `failText`，沒有懲罰，一格只能試一次。
- 小飾品：放在 `items.json`，標籤 `trinket`，沒有數值效果或只有很小的效果，主要是收藏。每個卡匣先寫 6–8 個。
- 每個卡匣先寫約 12 張小路事件：atmosphere 4、hint 4、search 4。文字依章節氣氛（starbell：鼓聲、哥布林腳印、螢火蟲；clocktower：滴答聲、泥腳印、飄來的香水味）。各章可用 `pathEventIds` 選自己的子集。

### 14.4 存檔

- `slot.map`（`MapBoardSave`→`TileBoardSave`）多兩個欄位：`pathEvents: Record<tileId, eventId>`（已抽到的事件）、`searched: string[]`（已試過的搜查格）。`SAVE_SCHEMA_VERSION` 2→3。
- 舊存檔：故事格 id 沿用原路線節點 id，所以 `nodeStatus` 直接沿用；小路格一律 `locked`，再跑一次 `refreshAvailability`。目前位置不變。

### 14.5 六章的格子排法（6 欄 × 4 列，r0 是最上列，c0 是最左欄）

故事格之間刻意隔 1–2 格，讓孩子一路翻小路。S＝起點、1–4＝故事格順序（每格 requires 前一格）、B＝Boss、C＝營地，其餘格子都是小路。

| 章 | S | 1 | 2 | 3 | 4 | B | C |
|---|---|---|---|---|---|---|---|
| starbell c1 | mouth r3c0 | slime r1c0 | door r0c2 | cage r2c2 | sentry r3c4 | throne r1c5 | camp r0c5 |
| starbell c2 | edge r0c0 | fox r2c0 | village r3c2 | shadow r1c2 | tracks r0c4 | oak r2c5 | camp r3c5 |
| starbell c3 | mine r1c0 | beetle r3c1 | crystals r1c2 | imp r2c4 | — | warden r0c5 | camp r1c5 |
| clocktower c1 | office r3c0 | lobby r3c2 | room r1c1 | stairs r0c3 | — | roof r1c5 | camp r2c5 |
| clocktower c2 | street r2c0 | bakery r0c1 | shop r2c2 | wall r0c3 | alley r2c4 | tower r0c5 | camp r1c5 |
| clocktower c3 | door r3c0 | backstage r1c0 | wings r0c2 | cups r2c2 | balcony r3c4 | stage r1c4 | camp r1c5 |

- 相鄰兩個故事格的距離都是 2–3 步，中間至少 1 格小路；Boss 和營地相鄰。
- 一章 24 格，故事格 6–7 個，小路格 17–18 個。孩子不需要翻完，走到 Boss 大約翻 10–14 張。
- 營地格 `revisitable: true`。章節中段沒有營地（和現在一樣），地圖上的營地鈕只在營地格清掉後有用。

### 14.6 實作範圍（交給 Sonnet，一個 PR）

1. 型別：依 SPEC §9.5 換掉 `src/types/engine.ts` A 區的地圖型別（SPEC 已改，A 區跟著改），B 區的 `MapBoardSave` 等改名，加 `requires`、`PathEventSpec`、`TileBoardSave` 新欄位；載入器驗證（座標在板內、不重疊、`requires` 合法、`pathEvents` 的 stat/item 存在）。
2. `mapEngine.ts` 拿掉路線邏輯，加封印判斷、小路格、事件抽牌、方向計算、搜查場景產生；每條規則有 Vitest 測試。
3. `MapBoard.tsx`→`TileBoard.tsx`，拿掉路線畫法，加鎖頭、提示箭頭、小路事件橫幅。
4. 兩個卡匣的 6 張板子照 14.5 改寫，各加小路事件和小飾品；stage-trial Paper Maze 改 `mode`。
5. 存檔 v2→v3 遷移與測試。

### 14.7 實作時的小決定（Sonnet，待 David 看過）

- 板子 id 沿用 `c1-route` 等舊名（改名會讓舊存檔找不到板子）；只有型別與欄位改名。
- 搜查事件用三個執行期場景：`pe-<board>-<tile>`（提供）、`…-found`（給小飾品）、`…-none`。小飾品由種子從 `rewardItemIds` 挑一個。
- 在搜查場景裡存檔再讀檔：這格直接算完成（沒有懲罰），回到地圖。
- 舊存檔的故事格 `available` 不沿用（舊路線的「下一站」現在要走小路才到），重新算；`revealed`／`cleared` 沿用。
- 小路事件的種子用存檔 slotId；同一張板子抽完一輪才重複（依已抽次數，不是洗牌）。
- 地圖上的按鈕：有可回的營地格就是「營地」，否則板子會花補給（`flipCost>0`）就是「撤退」，其他不顯示。
- 小路背面圖示用板子的 `pathBackIconKey`（B 區加的欄位）；卡匣沒給圖就顯示「·」。方向字詞可由 `manifest.theme.directionLabels` 覆蓋。
- 物品新增選填 `tags`，小飾品標 `trinket`。

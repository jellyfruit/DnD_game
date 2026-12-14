## 14. 統一翻牌地圖 TileBoard（SPEC §9；David 2026-12-13）

> **2026-12-13 修訂：§14.7「迷霧版」取代 §14.2 的封印和 §14.5 的座標表，兩者衝突時以 §14.7 為準。**
>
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

### 14.8 實作時的小決定（Sonnet，第一版實作；迷霧改版後以 §14.7 為準）

- 板子 id 沿用 `c1-route` 等舊名（改名會讓舊存檔找不到板子）；只有型別與欄位改名。
- 搜查事件用三個執行期場景：`pe-<board>-<tile>`（提供）、`…-found`（給小飾品）、`…-none`。小飾品由種子從 `rewardItemIds` 挑一個。
- 在搜查場景裡存檔再讀檔：這格直接算完成（沒有懲罰），回到地圖。
- 舊存檔的故事格 `available` 不沿用（舊路線的「下一站」現在要走小路才到），重新算；`revealed`／`cleared` 沿用。
- 小路事件的種子用存檔 slotId；同一張板子抽完一輪才重複（依已抽次數，不是洗牌）。
- 地圖上的按鈕：有可回的營地格就是「營地」，否則板子會花補給（`flipCost>0`）就是「撤退」，其他不顯示。
- 小路背面圖示用板子的 `pathBackIconKey`（B 區加的欄位）；卡匣沒給圖就顯示「·」。方向字詞可由 `manifest.theme.directionLabels` 覆蓋。
- 物品新增選填 `tags`，小飾品標 `trinket`。

### 14.7 迷霧版（David 2026-12-13 試過 PR 21 後：「照建議」）

目標：從畫面中央出發，四周一片漆黑，只看得到相鄰的格子，不知道翻開會是什麼，也看不到鎖，要有在迷霧裡探險的感覺。

**棋盤與視野（兩種模式都適用）**
- 預設 7 欄 × 5 列，起點在正中央（`r2c3`；欄列是偶數時取 `floor(n/2)`）。在 iPad 地圖區（約 600px 高）每格約 100px。
- 只畫三種格子：走過的（`revealed`/`cleared`，正面）、相鄰可翻的（`available`，暗暗的牌背），其餘全黑，不畫卡片外框。
- `campaign`：所有牌背長一樣（卡匣 `tileBackIconKey`，沒有就用中性圖案）。點一下只顯示 `pathHook`（例如「霧裡看不清楚……」）和「翻開」按鈕，不顯示標題、朗讀句、推薦屬性。翻開後才顯示這格的 `title`、`storytellerHook`。兩步確認照舊。
- `expedition`（Uncharted）：一樣全黑、中央出發，但相鄰的牌背保留 `backHintIconKey` 地形提示（地區獎勵要靠它選路）。

**故事位置：秘密錨點＋保底（取代 `requires` 和座標表）**
- `campaign` 板子的 `tiles` 不寫 `row`/`col`，陣列順序就是故事順序：`start`、故事格……、`boss`、`camp_hub`。`start` 放中央。拿掉 `requires`，畫面上永遠沒有鎖。
- 起點或一段故事 `cleared` 時，引擎（種子化）替**下一個故事格**選一個秘密錨點：未翻開、距離剛清掉的格子 2–3 步（曼哈頓距離）的格子隨機挑一個；沒有的話挑最近的未翻開格子。錨點只存在存檔，不顯示。
- 翻到錨點格 → 就是那段故事。翻到別的格子 → 小路事件，`flipsSinceAnchor` +1。
- 保底：`flipsSinceAnchor` 達到 `storyFallbackFlips`（板子欄位，預設 4）時，下一張翻開的格子不管在哪都是那段故事（錨點移到那格）。
- 一次只有一個錨點，所以故事永遠照順序出現，不需要封印。
- `hint` 小路事件的 `{direction}` 指向目前的錨點；錨點就在隔壁時改用 `{direction}` 加「很近了」的 `nearText`（`PathEventSpec` 新欄位，選填）。沒有錨點時（Boss 打完）不抽 hint。
- Boss 也用同一套錨點。Boss 打完後，營地不另外佔格：Boss 那格翻成營地（`camp_hub` 的 `title`/`iconKey`），直接進 `CAMP_VIEW`，之後可回訪。
- 有寫 `row`/`col` 的格子照固定位置放（Uncharted 產生器的輸出、stage-trial 的 Paper Maze）。Paper Maze 改成 `mode: 'expedition'`，保留它的線索封印，但起點改到中央、尺寸改 7×5 或照它自己的設定。

**Uncharted 產生器**
- 起點在中央；守護者放在離中央最遠那一圈（距離 ≥ 4）隨機一格；地區、線索、寶箱等分配規則不變。

**存檔**
- `TileBoardSave` 加 `placed: Record<tileId, { row; col }>`（已出現的故事格位置）、`anchor?: { tileId; row; col }`、`flipsSinceAnchor`。PR 21 還沒發佈，v3 格式可以直接改，不需要再升版。
- 舊的 v2（路線）存檔：從目前這段故事開一張新地圖，前面的故事算已完成但不畫在地圖上；只有起點和下一個錨點。

**PR 21 要改的地方**
- 拿掉 `requires`、鎖頭、§14.5 的座標資料；兩個卡匣 6 張板子只留故事順序。
- 預設尺寸 7×5、中央起點、全黑視野、campaign 牌背統一、預覽橫幅只顯示 `pathHook`。
- 錨點選擇、保底、hint 指向錨點、Boss 格變營地，每條規則都要有 Vitest 測試（同一個種子結果固定、保底一定觸發、故事順序不亂、錨點不會選到已翻開的格子）。

### 14.9 迷霧版實作時的小決定（Sonnet，待 David 看）

- 棋盤 id 沿用 `c1-route` 等（舊存檔相容）；新增 `tileBackIconKey`、`storyFallbackFlips`、hint 的 `nearText`（錨點在隔壁時用）。
- Paper Maze 改成 5×7 expedition，起點 t00 位移到中央 (2,3)；補上的空格是無事件牌組的小路格。
- 未翻開的格子，預覽橫幅只顯示 `pathHook`（遠征也一樣，不顯示標題/數值）；被線索封住的 Boss 顯示「Sealed · n clues」文字，沒有鎖圖示。
- 舊路線存檔（v2 或沒有 `placed` 的 v3）重建為目前劇情點在中央的新迷霧盤；已完成的劇情點保留並挑好下一個錨點。
- 搜尋途中重新載入 = 該格直接完成、回地圖、無懲罰（小路格 id 可當隊伍所在格）。
- Boss 場景以 "@map" 結束時，營地牌取代 Boss 格並直接進入 CAMP_VIEW。

### 14.10 步數限制移動（David 2026-12-14：像 Karak，只能走到隔壁，一次最多 4 步，翻到新牌就停）

- 板子欄位 `stepsPerTurn`（B 區，預設 4，載入器檢查是 ≥ 1 的整數）。兩種模式都適用。
- 從隊伍所在的格子算起，只能上下左右一步一步走。走在已 `cleared` 的格子上每格 1 步；走進一張蓋著的牌（`available`）也算 1 步，而且**翻任何新牌都會結束這次移動**（David 選的，不分故事格、小路格）。所以蓋著的牌只能是路線的最後一步，路線不會穿過它。
- 一次移動＝點一格＋確認。走完就是下一次移動，又有完整的步數，不需要「下一回合」按鈕，也不存剩餘步數。
- 走回已翻開的格子只移動棋子：不翻牌、不抽小路事件、不算進 `flipsSinceAnchor`、不重播已完成的故事場景。可回訪的營地照舊進營地。
- 超出步數的格子還是點得到（暗一點），橫幅寫「太遠了：要 N 步，你一次可以走 M 步」，沒有按鈕。
- 頂端列的營地鈕是快速回營地，不受步數限制（`travelTo` 的 `fastTravel`）；在地圖上點營地格則照步數算。
- 錨點、保底、hint 方向都不變，照翻牌次數算，不是步數。
- 畫面：頂端列 👣 步數；走得到的格子發亮，走不到的變暗；選中的格子畫虛線路線；確認後棋子沿路線每格 220ms 走過去（`WALK_STEP_MS`），翻牌動畫和進場景的延遲跟著路線長度加長。
- 引擎：`routesFrom`（最短路線，不管步數）、`isInReach`、`canGoTo`（不管步數）、`isEnterable`＝兩者都成立；`TravelResult.path` 是走過的格子。

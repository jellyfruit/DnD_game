## 12. 地圖引擎補充（SPEC §9；David 2026-12-12 核准「照建議」）

> **2026-12-13：路線模式（`route`、x/y、connections、§12.6 路線圖）已被 §14 統一翻牌地圖 TileBoard 取代。** 本節其餘規則（場景鏈、`"@map"`、補給、地區、目標線索、畫面狀態機）照舊，節點一律視為格子。

> SPEC §9 是 David 的地圖附錄。原文在 `export interface MapBoard` 處被截斷，下面 12.1 的 MapBoard 是暫定形狀，David 補上原文後以原文為準。

### 12.1 MapBoardDefinition 與 MapBoardState（從 SPEC §9.6 的 props 推導）

SPEC §9.6 定了 `MapBoardProps`，但沒寫 `MapBoardState`。拆成兩個型別：卡匣裡的靜態定義，和執行時的狀態。

```ts
/** 卡匣資料（campaign.json 的 mapBoards[]，或 Uncharted 產生器的輸出） */
export interface MapBoardDefinition {
  id: string;
  layoutType: MapLayoutType;
  title: string;
  backgroundAssetKey: string;    // 缺圖時用 theme.parchmentTintHex 畫羊皮紙/格線
  partyTokenIconKey?: string;
  trailIconKey?: string;         // 代幣移動時的足跡（腳印、推進器火花）
  startNodeId: string;
  nodes: MapNodeDefinition[];
  rows?: number; cols?: number;  // grid 專用，預設 4 × 6
  flipCost?: number;             // grid 每翻一張消耗的補給，預設 1
  requiredClues?: number;        // grid Boss 封印，預設 2；沒有就不顯示線索計數
  regionBonus?: { restoreFocus?: number; restoreSupply?: number; grantItemIds?: string[] };
}

/** 執行時狀態；MapBoardProps.boardState */
export interface MapBoardState {
  definition: MapBoardDefinition;
  nodeStatus: Record<string, MapNodeStatus>;
  partyCurrentNodeId: string;
  objectiveCluesFound: number;
  completedRegionIds: string[];   // 已觸發過獎勵的地區（避免重複給）
}
```

- `CharacterState` 在本專案就是 `HeroInstance`，不另開型別。
- `selectedNodeId` 是畫面暫存狀態（放 store，不存檔）。
- 存檔只存 `MapBoardState` 去掉 `definition`、改記 `boardId`，再加 `view: 'map' | 'encounter' | 'camp'`。載入時用 `boardId` 從卡匣找回定義。舊存檔缺欄位時，依 `currentSceneId` 推回所在節點，前面的節點都標 `cleared`。
- 章節加 `mapBoardId`。型別依 SPEC §9.5/9.6 放 `src/types/engine.ts` 的 A 區；`MapBoardDefinition`、`MapBoardState`、存檔欄位放 B 區。
- `expeditionResource` 由畫面層組出來：label 用 `theme.supplyLabel`，數值用存檔的 `supply`/`maxSupply`，只有 grid 才傳。

### 12.2 路線模式怎麼包住現有的章節與場景

- 一個節點 = 一段場景鏈。`targetEncounterId` 指向**入口場景 id**（不新增「encounter」型別，遭遇就是現有的 SceneSpec）。
- 節點擁有從入口場景走得到、但還沒碰到其他節點入口的所有場景。場景選項的 `successNextSceneId` 一旦指向**另一個節點的入口場景**，或特殊值 `"@map"`，引擎就回到 `MAP_VIEW`、把這個節點標 `cleared`、解鎖它 `connections` 裡的節點。這樣現有的 `campaign.json` 幾乎不用改。
- 有分岔時（一個節點連到兩個節點），場景最後一個選項寫 `"@map"`，由孩子在地圖上選路。
- `connections` 是單向的「下一站」。節點的狀態：起點節點一開始就 `available`；任何前一站 `cleared` 後變 `available`；進入後尚未完成 = `revealed`（中途重新載入會停在這裡）。
- 進新章節時自動播放起點節點的開場場景（說書人朗讀），播完才出現地圖。
- 營地節點：`kind: 'camp_hub'`，`campId` 指向一個 `isHubCheckpoint` 場景（不新增營地設定型別）。`CAMP_VIEW` = 現有的營火畫面（回血、升級、貼紙冊）。營地節點的出口指向下一章起點時，載入下一章的地圖。
- 載入器驗證：每個節點的入口場景存在；`connections` 都存在且不成環（營地除外）；每條場景鏈最後都會走到另一個節點入口或 `"@map"`；`recommendedStats` 是合法的 UniversalStatKey；route 節點有 x/y，grid 節點有 row/col 且不重疊。

### 12.3 格子模式與第 4 階 Uncharted 的關係

- `MapBoard` 的 grid 模式就是 Uncharted 的棋盤。SPEC §7 已有的 `ExpeditionTile` / `TileArchetype` 保留給 Uncharted 的**隨機產生器**用：產生器從 tile pool 抽牌，輸出一個 `layoutType: 'grid'` 的 MapBoard，畫面和規則全部共用。
- TileArchetype 對照 MapNodeKind：`hub_start`→`start`、`encounter_trial`→`encounter`、`puzzle_shrine`/`relic_clue`→`puzzle_clue`、`treasure_cache`/`blessing_site`→`treasure_boon`、`guardian_boss`→`boss`。❓ `shortcut_portal` 沒有對應，建議先當 `treasure_boon`，第 4 階再決定要不要做傳送。
- 本次只做：格子規則的純引擎函式（翻牌、相鄰解鎖、補給、地區完成、Boss 封印）加測試，以及一張手寫的小格子地圖放在 `stage-trial` 卡匣讓 David 在 iPad 上試。隨機產生、世界修正、先鋒疲勞仍在第 4 階。
- 相鄰 = 上下左右四格（不含斜角）。翻開的牌沒有遭遇（空地、寶箱）時直接 `cleared`。

### 12.4 補給、地區獎勵、目標線索（和現有規則的關係）

- **補給**：只有 grid 模式消耗。這修改 §6「主線不消耗補給」：主線如果有 grid 章節，該章開始時補給設為 `startingSupply`，在營火補滿；route 章節完全不碰補給。補給 0 時仍可翻牌，但檢定劣勢（SPEC §5.3 的 Pitch）。
- **地區完成**：同一個 `terrainTag`、彼此相連、至少 3 張、全部 `cleared` → 觸發一次。SPEC §7 的 `regionId` 等同 terrainTag。✅ 獎勵預設：全隊專注值 +1（不超過上限），卡匣可以用 `regionBonus` 改成補給或道具。
- **目標線索 ≠ 線索板**：grid 的 `grantsObjectiveClue` 只在這張地圖內計數（存在 `map.objectiveClues`，對應 SPEC 的 `relicsFound`），離開地圖就歸零；§5.1 的線索板（謎團用、整個戰役累計）不受影響。線索板維持 §11 已核准的累計計數。
- **Boss 封印**：Boss 牌在目標線索 < `requiredClues` 時維持 `locked`（即使旁邊已清空），格子上顯示還差幾個。

### 12.5 畫面狀態機

```
playing ─┬─ MAP_VIEW ──點 available 節點/牌──▶ (代幣移動動畫) ─▶ ENCOUNTER_VIEW
         │      ▲                                                 │
         │      └──── 場景鏈走到其他節點入口或 "@map" ─────────────┘
         ├─ MAP_VIEW ──營地節點 / 營地按鈕──▶ CAMP_VIEW ──離開──▶ MAP_VIEW（或下一章）
         └─ grid：Safe Extraction ──▶ CAMP_VIEW（存入戰利品）
```

- `ENCOUNTER_VIEW` = 第 2 階的舞台 + 說書卷軸，完全不改。
- iPad 沒有 hover：點一下 = 選取並顯示預覽橫幅，橫幅上的「Explore / Enter」（grid 為「Flip Tile」）才移動（SPEC §9.6）。畫面比例：狀態列 10%、地圖 72%、橫幅 18%。
- 營地按鈕：route 模式只在有已解鎖、`revisitable` 的營地節點時出現；grid 模式永遠出現（= Safe Extraction）。❓ 目前 starbell 的營火都在章末，所以第 1 版 route 模式的營地按鈕實際上只在回顧已破章節時有用。
- ✅ 平移/縮放：6×4 格子和一章 6–8 個節點都放得進 1194×834，建議第一版不做平移縮放（全圖自動縮放貼合畫面），等地圖變大再加。
- 每個節點/牌最多 2 個小圖示：第 1 個是 `kind` 的類型圖示，第 2 個是 `recommendedStats[0]`；預覽橫幅最多顯示 2 個推薦屬性（SPEC §9.6）。路線節點觸控區 ≥ 64px，格子卡片 ≥ 72px。

### 12.6 starbell 三章的路線圖（草案）

- 第 1 章：起點（開場 + 吊橋）→ 史萊姆 → 符號門（謎題）→ 地牢（救 Bram）→ 哨兵 → 哥布林王（Boss）→ 營火。維持線性，只是改成在地圖上一站站走。
- 第 2、3 章同樣依現有場景順序切成 5–7 個節點。✅ 第一版線性；要不要加分岔（例如第 2 章先找狐狸或先採蘑菇都可以），需要改寫部分場景文字，建議等 David 在 iPad 上試過線性版再說。

### 12.7 程式位置

- `src/engine/mapEngine.ts`：純函式（節點狀態推進、相鄰、補給、地區偵測、封印），每條規則有 Vitest 測試。
- `src/components/map/MapBoard.tsx`：渲染兩種模式。`src/components/map/` 加入 CLAUDE.md 的「中立資料夾」清單。
- 交付：第 3.5 階，一個 PR 疊在 #14 上（Sonnet 實作）。

### 12.8 第 3.5 階實作紀錄（做的時候補的小決定，請 David 看過）

DESIGN 沒寫死、我照最小驚訝原則補的地方：

- **章節對應地圖**：SPEC 章節型別在 A 區不能改，所以 `chapters[].mapBoardId` 在載入器讀進 `StoryCartridge.chapterMapBoards`（章節 id → 地圖 id）。
- **requiredClues 預設**：沒寫時，若有任何格子 `grantsObjectiveClue` 就是 2，否則 0（不封印、不顯示計數）。route 地圖永遠 0。
- **補給**：只有進入一張新的 grid 地圖時補滿（`maxSupply`）；每翻一張（含沒有場景的空地）扣 `flipCost`，不會低於 0；補給 0 時 `computeCheckBreakdown` 多一個 `supply` 劣勢來源。route 地圖不碰補給。
- **空地**：grid 的格子沒有 `targetEncounterId` 時，翻開即 `cleared`（目標線索、鄰格、地區都照常結算）。
- **地區 id**：`<terrainTag>#<該區最小的格子 id>`。地區 = 同 terrainTag、上下左右相連的整團格子，整團都 `cleared` 且 ≥ 3 張才發獎，只發一次。
- **grid 場景的出口**：grid 地圖的場景一律用 `"@map"` 離開；直接指到別格的入口場景，載入器報錯。
- **換章節**：場景選項指到另一張地圖的**起點節點**入口場景時，不回地圖，直接換地圖並播起點開場（`syncMapToScene` 重建）。指到別張地圖的非起點節點，載入器報錯。
- **Early Retreat（grid）**：把 `unbankedLoot` 存進 `sharedStash`，回到最後一個營地場景（`lastHubSceneId`），格子地圖丟棄（下次進場重新開始）。
- **沒有地圖的場景**（例如 stage-trial 的第 1 章）：`slot.map` 會被清掉，畫面維持原本的舞台。
- **MapBoard 多出來的 props**：`stats`（manifest 的屬性圖示）、`assets`、`busy`（代幣滑動中不收點擊）、`trailing`（狀態列右側的選單、貼紙冊按鈕）。SPEC §9.6 的七個 props 原樣保留。
- **圖示**：`iconKey` / `backHintIconKey` 是卡匣素材 id；沒有圖時畫一個中性符號（⚑ ⚔ ✦ ★ ⌂ ♛）或地形首字母，顏色由地形名穩定算出。
- **存檔**：`SAVE_SCHEMA_VERSION` 1 → 2。舊存檔沒有 `map`/`view`：`view` 補 `encounter`，進場景時依 `currentSceneId` 重建地圖（前面節點 `cleared`，目前 `revealed`）。


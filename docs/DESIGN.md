# v2 設計補充（DESIGN.md）

> SPEC.md 是主規格。本文件只補 SPEC 沒定義或互相矛盾的地方，2026-12-12 由 David 核准（「照建議」）。
> 兩者衝突時：SPEC 的明文規定優先，本文件補空白。要改這裡任何一條，先停下來回到設計討論（Opus），不要自行決定。

## 0. 已定案的方向

| 題目 | 決定 |
|---|---|
| 戰鬥 | 不做 5.5e 回合制。遭遇 = 選項 + d20 檢定，成功敲掉格子（§2） |
| 第一個卡匣 | `fantasy-starbell`，沿用舊版「黎明燈籠」的世界與劇情，先做 2–3 章 |
| 第二個卡匣 | `detective-clocktower`，改編舊版「銀哨子」偵探故事 |
| 舊系統 | 勇氣代幣、燈芯計時、分級規則、營地、遺物、收藏冊全部先放下；之後要再做成卡匣的小模組 |
| 技術 | React 19 + Zustand + Vite + Vitest + TypeScript，GitHub Pages 部署 |
| 語言 | 介面先做英文；所有介面字串集中，之後可加中文 |
| 美術 | 先用佔位圖（色塊 + 文字/emoji），資源解析器負責後備圖（SPEC §6.4） |

舊版程式與文件保存在分支 `archive/legacy-v1`（= 重建前的 main）。改編故事時從那裡取材：
`data/packs/lantern-of-dawn/`、`data/packs/silver-whistle/`、`docs/03-story/`。

## 1. 檢定公式

- 屬性調整值：`floor((score - 10) / 2)`，即 SPEC §3.3 的表：8–9 → −1、10–11 → 0、12–13 → +1、14–15 → +2、16–17 → +3、18 → +4。
- 總值 = d20 + 屬性調整值 + 裝備 `statBonuses[stat]`（直接加在調整值上）+ 協助加值（最多 +2）− 1（Winded）+ 世界修正。
- 成功條件：總值 ≥ DC。
- 優勢與劣勢同時存在時互相抵銷，改為一般擲骰（同 5e）。
- **道具優勢**（2026-12-12 核准）：選項可以帶 `tags`（如 `lock`、`dark`、`climb`，由卡匣自訂）。當前英雄**已裝備**的道具，只要 `advantageTags` 和選項的 `tags` 有交集，這次檢定自動有優勢，按鈕上顯示是哪件道具給的。
- 世界修正的 `disadvantageTags` 也比對**選項的 `tags`**，不比對英雄的標籤。
- 難度星等（選項按鈕顯示）：DC ≤ 9 = ★、10–13 = ★★、≥ 14 = ★★★。建議 DC 只用 8 / 11 / 14。
- 天然 20 = **Miracle Triumph**：一定成功，傷害 +1。天然 1 = **Silly Mishap**：只播搞笑動畫，成敗仍照總值判定（SPEC §5.1）。
- 選項沒有 `stat` 時是純故事選項：不擲骰，直接走 `successNextSceneId`（SPEC §6.1）。

## 2. 遭遇與「格子」模型（取代回合制戰鬥）

- 場景有 `targetEntity` 時就是遭遇。目標的 `vitality` 是格子數：小怪 1–2、精英 3、Boss 4–5。
- 檢定選項成功時，扣目標 `damage` 格（預設 1；`damage: 0` 代表不造成傷害的檢定，例如調查）。
- 有未破的護盾層時，傷害先打護盾：
  - 選項的 `stat` 在該層的 `counterStats` 內，或英雄擁有 `counterTags` 的標籤 → 扣護盾 `hp`。
  - 不符合 → 被「彈開」（`status_float` 問號 + `shield_up` 動作），不扣格子，但會顯示提示：「這層護盾怕 X」。孩子可以換人或換選項。
  - 選項有 `breaksShieldLayerId` 時只打那一層。
  - 護盾全破之後才扣目標 vitality。
- 目標還有格子時，成功後**留在同一場景**；目標歸 0 時才走該選項的 `successNextSceneId`。
- 失敗：當前英雄扣 `failVitalityCost`（下限 1，SPEC §6.3），有 `failNextSceneId` 就走，沒有就留在原場景再試。
- 敵人不另外出手。失敗的代價就是敵人的反擊，以文字和 `lunge` 動作呈現。
- 遭遇的即時狀態放在 `EncounterState`（store），不可回寫卡匣資料。
- 結算寫成純引擎函式（例如 `src/engine/encounterEngine.ts`，含測試），在第 2 階段完成，舞台只負責呼叫和播放。

### 2.1 第 2 階補充（實作時定下的細節）

- **傷害 0 的檢定成功**（調查、說服、潛行）直接走 `successNextSceneId`，視為另一條路線；沒有 `stat` 的純故事選項同理（David 2026-12-12 核准）。
- 沒有目標的場景裡，有 `stat` 的選項成功也直接離開；若 `successNextSceneId` 指回同一場景（收集線索），不算完成場景，XP 要等真正離開時才給。
- 護盾層順序：沒有 `breaksShieldLayerId` 時，由第一個「選項 stat 在 `counterStats` 內，或英雄有 `counterTags`」的未破護盾層吸收；全都不符合才「彈開」。護盾的傷害不溢出到格子，天然 20 的 +1 只加在有傷害的選項上。
- 遭遇狀態不存檔：重新載入會回到場景開頭（存檔記 `currentSceneId`），格子與護盾重置。
- 新增存檔欄位 `visitedSceneIds`（首次進場才發道具與貼紙）和 `completedSceneIds`（XP 只在第一次完成時給）。舊存檔缺這兩個欄位時補 `[]`。
- 取得道具：有 `equipSlot` 且該欄位空著就直接裝備，否則進快捷欄，滿了進 `sharedStash`；`clue_item` 進線索板。安全據點（`isHubCheckpoint`）進場時隊伍回滿血與專注。
- 離開場景要點「Next」才換，讓孩子看完結果；失敗（沒有 `failNextSceneId`）停在原場景可再試。

## 3. 隊伍、協助與道具（補 SPEC §6.3）

- 擲骰前可以自由切換當前英雄。
- 每位非當前英雄每次檢定最多協助 1 次。一般協助 +1，總和上限 +2。卡匣也可以把某個協助標為「優勢協助」，這時改為給優勢，不再加值。
- 傳遞道具：把自己快捷欄的一件道具交給當前英雄，不花行動。快捷欄每人最多 2 格，滿了就進 `sharedStash` 或跳出交換提示。
- 獨自一人玩時，自動加入 NPC 同伴，預設 1 位、可切換成 2 位（`isCompanion: true`，用卡匣的 presets）。同伴可以協助，但不能當主角擲骰。

## 4. 專注值（focusPool）與專注星（focusStars）

- **專注值**：每次檢定前可以花 1 點換優勢。在安全據點回滿。角色的 `baseFocusPool` 預設 2。
- **專注星**：算數小測驗第一次就答對 +1 星；集滿 3 星可換一次免費重擲 d20（SPEC §5.1）。兩者互不相干。

## 5. 經驗值、升級與獎勵

- 場景的 `xpReward`（第一次完成時給），預設：遭遇 2、謎題或線索 1、純故事 0。全隊都拿得到，缺席的英雄也一樣。
- 只能在安全據點升級：每 5 XP 升 1 級，最高 5 級。每升一級：+1 屬性點、最大 vitality +2、每 2 級最大專注值 +1。
- 升級的屬性點**直接加進 `baseStats`**（單項上限 18）。`bonusAllocated` 只代表建角時的 5 點，總和維持 ≤ 5。
- 場景可以用 `grantsItemIds` / `grantsStickerIds` 發道具和貼紙。

## 5.1 線索與謎團（2026-12-12 核准）

- 線索就是 `items.json` 裡 `category: 'clue_item'` 的道具。`grantsClueId` 必須對應到這種道具，載入器要驗證。
- 拿到的線索進入隊伍的線索板（存檔的 `discoveredClueIds`），不佔快捷欄，也不能傳遞。
- 謎團場景（有 `clueMystery`）裡，選項設 `requiresClues: true` 就代表「揭曉」：已發現的線索數量 ≥ `cluesNeeded` 時才能點，否則按鈕顯示還差幾條。
- 場景的 `clueMystery.discoveredClueIds` 只是作者的初始值，執行時以存檔為準。

## 5.2 跨卡匣旅人（SPEC 選用；排在第 4 階段）

- 保留：屬性（`baseStats` + `bonusAllocated`）、等級、XP、專注星。
- 重新選：出身與職業（新世界的 ruleset），vitality 與專注值依新職業重算。
- 不帶：裝備與快捷欄道具。
- 原卡匣的貼紙只以「紀念品」形式顯示在角色上（記標題與圖示），沒有遊戲效果。

## 6. 補給（supplyLabel）

- 只在 Uncharted 探險模式使用（SPEC §5.3）。主線劇情不消耗補給。

## 7. 卡匣檔案（統一 SPEC §2.1 與 §8 的差異）

```
src/modules/<id>/
├── manifest.json   CartridgeManifest
├── ruleset.json    { origins, roles, presets, namePool, quirkPool }
├── entities.json   EntityDefinition[]（敵人、NPC、障礙、鎖、謎團物件）
├── items.json      { items: ItemDefinition[], stickers: StickerDefinition[] }
├── campaign.json   { chapters, scenes }
├── uncharted.json  { config, worldModifiers }
└── assets/
```

- 不另外拆 `stickers.json`，貼紙放在 `items.json`。
- `StoryCartridge` 型別加上 `entities`、`presets`、`namePool`、`quirkPool`（見 `src/types/engine.ts` 的 B 區）。
- 場景的 `targetEntity.id` 必須對應到 `entities.json`，載入器會驗證，數值以 entities 為準。

## 8. 存檔

- localStorage key：`adv:<cartridgeId>:slots`（索引）與 `adv:<cartridgeId>:slot:<slotId>`。`schemaVersion` 從 1 開始。
- 舊版（Quest Table v1）的存檔不轉移，新版不會讀取也不會刪除。

## 9. 介面文字

- 引擎與舞台元件裡不能出現寫死的英文遊戲名詞。所有標籤都來自 `manifest.theme`、`manifest.stats` 或 `src/ui-text/en.ts`（只放中性的介面字，例如 "Roll"、"Next"、"Switch hero"）。

## 10. 里程碑

| 階段 | 內容 | 交付方式 |
|---|---|---|
| 0 | 封存舊版、清空、骨架、SPEC + DESIGN | 本 PR |
| 1 | moduleLoader、diceEngine、saveManager、卡匣選擇畫面、隊伍建立（SPEC §8 Phase 1） | Sonnet，PR 合進 `rebuild/v2` |
| 2 | 對峙舞台、說書卷軸、紙偶動作、特效、音效解鎖，外加一個極小的測試卡匣讓 David 在 iPad 上看 | Sonnet |
| 3 | `fantasy-starbell`（2–3 章）、算數小測驗、安全據點、貼紙冊 → **合回 main，取代舊版** | Sonnet（故事改編先由 Opus 定稿） |
| 3.5 | 通用地圖引擎（SPEC §9、DESIGN §12）：型別、載入器驗證、mapEngine、MapBoard，starbell 三章接上路線圖 | Sonnet，疊在 #14 上 |
| 4 | expeditionEngine、Uncharted 模式、`detective-clocktower`（不改引擎） | Sonnet |

## 11. 第 3 階補充（fantasy-starbell）

- **卡匣內容**：`src/modules/fantasy-starbell/`，沿用「黎明燈籠」第 1–3 章（哥布林洞穴、低語森林、矮人廢礦），24 個場景，每章 = 開場 → 2 個擲骰場景 → 1 個線索謎題 → 1–2 場小怪 → Boss → 營火（安全據點）。第 3 章營火後接「To be continued」結局場景。舊版的燈光、寶石、勇氣代幣、燈芯計時都沒帶過來（DESIGN §0）。
- **Boss 弱點 = 護盾層**：每章 Boss 有 2 層不同類型的護盾，弱點寫在場景文字裡讓孩子觀察得到（例如哥布林王抱著金袋不放 → 「貪心之握」怕魅力/敏捷；鐵王冠 → 怕力量）。打錯會被彈開並提示「這層護盾怕 X」（DESIGN §2）。職業標籤也能破盾：吟遊詩人（`musical`）能破「貪心之握」，牧師（`light`）能破陰影層。
- **線索謎題**：每章 1 個（洞穴＝符號門、森林＝追蹤足跡、礦坑＝水晶合奏），各 3 條線索。
- ✅ **（David 2026-12-12 核准）線索板是全隊共用、不會重置**（DESIGN §5.1 的寫法），所以後面章節的 `cluesNeeded` 用**累計數**：第 1 章 3、第 2 章 6、第 3 章 9。資料上可行，測試有鎖住這個規則；但如果之後想要「每個謎題各自計數」，要改引擎（線索按場景分組），需要 David 決定。
- **經驗與升級**：沿用 §5 預設（遭遇 2、謎題 1），Boss 另設 3。三章共 21 XP，4 人隊約在第 1 章營火升 2 級、第 2 章營火升 3 級、第 3 章營火升 5 級。升級在營火畫面進行：每位英雄一個畫面，挑一項屬性 +1（引擎的 `levelUp`），進營火時有可升級的英雄會自動打開，也可以按右上角「⭐ Level up!」。
- **貼紙冊**：右上角 📒 按鈕，已得貼紙彩色顯示，未得的顯示「?」和「Not found yet」。每個場景可用 `grantsStickerIds` 發貼紙。
- **通關旗標**：進入沒有選項的結局場景時，存檔的 `campaignCompleted` 設為 true（第 4 階 Uncharted 會用）。
- ✅ **（David 2026-12-12 核准）故事小調整**：標題用「Starbell Tales: The Lantern of Dawn」，村子仍叫 Millbrook（只出現在開場旁白第一句「Goblins sneaked into Millbrook」）。第 2 章沒有老橡樹「怕火」的陷阱選項（引擎目前沒有「選了就懲罰且不重置遭遇」的機制），改由 Pip 的台詞提醒「用光，不要用火」。
- 熱點圓圈固定放在舞台中央一欄（避開角色、名牌和隊伍欄），文字內容保持短：每個場景 ≤ 3 段、≤ 320 字，由測試檢查。

## 12. 地圖引擎補充（SPEC §9；David 2026-12-12 核准「照建議」）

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


## 13. 第 4 階補充（Uncharted、旅人、detective-clocktower）

> 以下是依 SPEC §5.3 / §5.2 與 DESIGN §5.2、§12.3 實作時補的小決定，沒有明文的地方我照最小驚訝原則先做，標 ❓ 的請 David 看過。

### 13.1 解鎖
- 主線走到結局場景（`campaignCompleted`）就解鎖該卡匣的 Uncharted。存檔清單的每個已完成存檔多一顆「Uncharted」鈕（Legend Party：同一批英雄、同一個存檔）；隊伍建立畫面多一顆「Uncharted with a fresh crew」（Fresh Recruits，新存檔、`campaignCompleted` 直接設為真）。測試用覆蓋：網址加 `?unlock`。
- 卡匣沒有 `uncharted.json` 的 `config.kit`（`UnchartedKit`）就沒有這個模式，按鈕不出現。detective-clocktower 這版沒做 kit（只有 starbell）。

### 13.2 隨機產生器（`src/engine/expeditionEngine.ts`）
- 種子化、純函式：同一個 seed 一定產生同一張圖，存檔只存 `expedition.seed`。讀檔時由 seed 重建「執行期卡匣」（原卡匣＋產生的 `MapBoardDefinition`、場景、章節 `ux`），所以 `mapEngine`、`MapBoard`、舞台元件完全沒改。
- 版面：沿用 `unchartedConfig.rows × cols`（預設 4×6）。起點（營地）在最左欄隨機一列，守護者在最右欄隨機一列，其餘格子依 `regions` 分成最多 3 塊相連地形（最近種子勝），起點與守護者不屬於任何地區。
- 格子分配：遺物線索 = `relicsRequired + 1`（多一個備用）、寶箱 ≈ 1/6、祝福 ≈ 1/10、神殿謎題 2、其餘為戰鬥。❓ 先不做「空地」格，`shortcut_portal` 也不做（DESIGN §12.3 留的問題，答案：第一版不做傳送，需要時再加）。
- 場景全部由 `kit` 組成：每個屬性一個動作（`actions`）；戰鬥的選項 = 能破該護盾的每個屬性＋最多 2 個額外屬性，保證一定打得贏（載入器會驗證每層護盾至少有一個可用動作，守護者必須剛好 2 層護盾）。DC = `baseDc`（預設 9）＋0~2（離營地越遠越高），守護者再 +1。
- 3 段式說書文字：`atmosphereLead`（世界修正的氣氛句）＋`encounterDetail`（依格子類型從 `proseFragments` 抽）＋`storytellerCue`（`cues`）。
- 守護者格由 `requiredClues`（= `relicsRequired`）封印，用的就是 §12.4 的格子目標線索。

### 13.3 規則補充
- 世界修正：每次出發從 `worldModifiers` 抽 1–2 個，進 `slot.activeModifiers`，擲骰時代入（加值、優勢、劣勢標籤），地圖狀態列顯示名稱。
- 先鋒疲勞：每翻一張牌，帶頭的英雄（目前選中的）連續 2 張變 Winded（−1），坐板凳一張或用恢復道具（任何有回復量的消耗品）就解除。❓ 只有隊伍裡有 2 位以上真人英雄才適用（電腦夥伴不能帶頭，單人玩家會永遠累）。
- 祝福格：新增場景欄位 `blessing`（第一次進入時全隊 Nerve 補滿、專注 +1、補給 +2）。補給道具的 `restoresSupply` 現在在 Uncharted 生效。
- 營地：起點格可以隨時走回去（`revisitable`），休息、升級；地圖上的營地鈕＝離開探險。

### 13.4 存檔
- `slot.mode === 'uncharted'` 時才有 `slot.expedition`（`seed`、回到主線的場景、已翻格數、起始 XP）。存檔欄位只增不改，`SAVE_SCHEMA_VERSION` 不變（舊檔沒有這些欄位就是主線模式）。
- 探險期間產生的場景 id 都以 `ux-` 開頭，結束時從 `visited/completedSceneIds` 清掉。

### 13.5 安全撤離 vs 緊急撤退（SPEC §5.3 沒寫觸發條件，❓我這樣定）
- 探險中拿到的道具先放在 `unbankedLoot`（背包），不直接裝備。
- 想離開時按營地鈕：補給 > 0 → **安全撤離**，戰利品全部存進 `sharedStash`；補給 = 0 → **緊急撤退**，背包裡的戰利品掉光，XP、貼紙都留著。
- 打倒守護者 → **勝利**：戰利品存入，全隊 +`victoryXp` XP（預設 2），解鎖 kit 指定的貼紙。
- 結束後存檔回到主線模式（回到出發前的場景），畫面顯示結算（翻了幾格、XP、帶回/掉落的戰利品）和「Another expedition」。
- ❓ `sharedStash` 目前只是收藏，沒有「從倉庫裝備」的介面，之後再做。

### 13.6 跨卡匣旅人（DESIGN §5.2 的落地）
- 隊伍建立畫面列出其他卡匣存檔裡的真人英雄（同一位取 XP 最高的存檔）。按「Bring」會多一張旅人卡：名字、個性、屬性、等級、XP、專注星都保留，屬性不能再加點；出身與職業重新選，Nerve 與專注值依新職業＋等級重算。
- 不帶裝備與快捷欄。原卡匣已解鎖的貼紙變成「紀念品」（`souvenirs`，只存標題與圖示，存檔也保留，沒有任何遊戲效果）。

### 13.7 detective-clocktower（第二個卡匣）
- 改編自舊版《銀哨子失蹤案》（已獲 David 同意沿用）：3 章，各 6–8 個場景、一張路線圖、一個 2 層護盾 Boss——第 1 章旅館與 Mr. Magpie（想要一樣閃亮的東西）、第 2 章滴答街與 Madame Mimic（害羞的貓頭鷹演員）、第 3 章大劇院與大佛格（寂寞的魔術師，只想要觀眾）。沒有人被逮捕，最後他被請去當劇院團長。
- 線索謎題沿用累計計數（3/6/9 條）。完全沒有修改引擎，只多了 `src/modules/detective-clocktower/`。
- 舊版第 3、4 章（燈塔、爵士俱樂部）與它們的專屬機制（手電筒電量、拍子）沒帶過來；Mr. Magpie 之後可以當朋友的設定也只做在文字裡。

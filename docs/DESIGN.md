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

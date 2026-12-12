> ℹ️ 仍有效：第 1 層（規則引擎）效果積木和外掛的深入參考。總規範見 [../ARCHITECTURE.md](../ARCHITECTURE.md) §4。

# 效果積木、外掛和內容檢查

> **決定日期：** 2026-12-10（David 同意：第二個迷你包在 M2 結束時做，用來驗收）
> 目標：新類型、新冒險包 = 加資料（和最多一個小外掛），**不改引擎**。
> 原則：**先用第一個包長出積木，再用第二個包驗證，才定案**。不先猜。

## 1. 效果積木（effects）
種族特性、職業能力、怪物特性、道具、法術都寫成 **觸發 + 條件 + 動作**：

```json
{ "id": "lucky", "on": "d20Rolled", "when": {"natural": 1, "owner": "self"}, "do": [{"reroll": {"once": true}}] }
{ "id": "sneakAttack", "on": "attackHit", "when": {"any": [{"hasAdvantage": true}, {"allyInSameRow": true}]}, "limit": "oncePerRound", "do": [{"addDamage": "1d6"}] }
{ "id": "fearsFire", "on": "damageTaken", "when": {"type": "fire"}, "do": [{"resolve": "won"}] }
```

- **觸發時機（約 8）**：`d20Rolled`、`attackHit`、`attackMissed`、`damageTaken`、`turnStart`、`roundEnd`、`enterRoom`、`restTaken`
- **條件（約 8）**：自然點數、優勢／劣勢、傷害類型、同排有隊友、HP 比例、持有道具、怪物標籤、每回合／每次休息次數限制
- **動作（約 12）**：重擲、加傷害、減傷、加／減優勢、治療、給狀態（暈、害怕）、直接解決、分裂、移動排、給道具、消耗資源、顯示旁白
- 引擎只實作積木，**不認識**「哥布林」「法師」「火」。類型換名稱（「駭入」＝智力豁免 + 跳過下回合）是資料。
- 每個積木一個單元測試；每個包的整包測試會檢查沒有用到不存在的積木。

## 2. 外掛（章節機制）
每章專屬機制（燈光、符文寶石、被影子纏住的樹枝）= 一小段程式，放在包裡 `plugins/`，只能使用引擎的**掛鉤**：
`onSessionStart`、`onTurnStart`、`onCheckRolled`、`onEnterRoom`、`onFightStart`、`onChapterEnd`，並可讀寫自己的 `state`（會進存檔）。
- 外掛不能直接改引擎狀態，只能回傳「效果」（同上積木）。
- 第一個外掛：M2 的**燈芯計時器**。外掛介面由它的真實需求長出來。

## 3. 包清單和版本
`pack.json` 記 `id`、`genre`、`chapters`(1–5)、`engine`（需要的引擎版本範圍）、`version`。存檔記 `packId`＋`packVersion`，載入時比對，不一致就跑升級函式或提示。

## 4. 用語和主題
`data/genres/<genre>/theme.json`：術語表（HP→電量、AC→防護、洞穴→大樓）、顏色、圖示、地圖用語。所有 UI 文字走 i18n key，**程式裡不寫死洞穴、哥布林等詞**。

## 5. 內容檢查工具 `npm run validate-pack`
JSON Schema ＋ 交叉檢查：引用的怪物／道具／積木是否存在、旁白 key 是否齊全、每章房間池 ≥ 5、至少 1 個謎題、魔王有弱點、內容守則的禁用詞、章節數 1–5。**M2 第一個做。**

## 6. 測試
- 積木單元測試。
- **整包端到端**：每包用不同種子自動玩 N 場，不當機、能走到魔王、旁白不缺、回合數在預期範圍。（現在的「每職業打每怪物」模擬是雛形。）
- 數值快照：怪物、職業的數值表輸出成文字，改動時看差異。

## 7. 取捨
- 過度設計的風險大於之後重寫：沒有第二個包驗證的抽象通常會猜錯。
- 所以：M2 把 M1.5 的寫死判斷**逐類**改成積木（種族 → 職業 → 怪物 → 道具），每類一個 PR 大小的步驟、跑測試；積木清單以「真的用到」為準。

## 8. 從 M1.5 程式的搬家順序
1. 搬資料夾到 `data/genres/fantasy/` + `data/packs/lantern-of-dawn/`，加 `pack.json`。
2. `validate-pack` ＋ 整包測試（先保護現有行為）。
3. 種族特性 → 積木（`combat.ts` 的 `hasTrait`）。
4. 職業能力 → 積木（`classId === 'rogue'` 等）。
5. 怪物特性 → 積木（`fireKills`、`fearsTorch`、`splits`…）。
6. 道具 ＋ 法術 → 積木。
7. 分區、洞穴用語 → 章節資料和 theme。
8. 燈芯 → 第一個外掛。
9. **M2 結束：迷你第二包驗收**（1 章，不改引擎；缺積木就補並記錄）。

## 9. 實作狀態（2026-12-10，M2 第 4 步）
已做在 `src/engine/effects.ts`，資料在 `data/genres/fantasy/`：
- **觸發（7）**：`passive`、`rest`、`check`、`damageTaken`、`dropToZero`、`attackHit`、`monsterHit`。
- **條件**：`action`、`targetTag`、`damageType`、`minDamage`、`advantage`、`ally`、`any`（任一成立）。另有 `uses`（消耗資源）和 `once: "round"`（每回合一次）。
- **動作（14）**：`adv`、`lucky`、`skill`、`hp`、`resource`、`inspiration`、`immune`、`halve`、`reduce`、`setHp`、`addDamage`、`extraDamage`、`grantAction`、`log`。
- **已搬成資料**：全部 8 個種族（人類、精靈、矮人、半身人、龍裔、侏儒、歌利亞、獸人）、盜賊偷襲、蜘蛛毒、怪物「容易被騙」。`hasTrait` 已刪除。
- **還在程式裡**：狂暴、獵人印記、吟遊詩人鼓舞、第二口氣、動作如潮、靈巧行動；怪物的怕火把、火焰致命、分裂、再生、狂怒、貪心、比腕力；道具和法術；分區和洞穴用語。這些要等第二個迷你包（M2 第 5 步）告訴我們缺哪些積木，再決定怎麼抽象，避免猜錯。
- `validate-pack` 會檢查：觸發和動作是否存在、技能名稱、旁白 key，以及「消耗的資源有沒有人補充」。
- **外掛**：`src/engine/plugins.ts`。外掛只拿到一個小 API（自己的存檔狀態、寫旁白、呼叫魔王），掛鉤有 `start`、`roundEnd`、`campfire` 三個，章節用 `"plugins": ["lanternWick"]` 開啟。**燈芯計時器已搬成第一個外掛**，狀態存在 `dungeon.plugins.lanternWick`，舊存檔會自動轉換。尚未做的掛鉤：`onCheckRolled`、`onEnterRoom`、`onFightStart`、`onChapterEnd`，等第 2 章的點燈機制需要時再加。

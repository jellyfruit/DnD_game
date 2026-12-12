# Quest Table 平台架構規範（ARCHITECTURE）

> **狀態：草案 v0.9（2026-12-12），等 David 確認後定為 v1。**
> 這份是**平台擴充的規範**，也是每個工作 thread 的「閱讀地圖」。
> 取代：`05-architecture/01-architecture.md`、`02-data-formats.md`（已標為舊版）。
> `03-packs-and-genres.md`（內容守則）和 `04-effects-and-extensions.md`（效果積木細節）仍有效，是本檔第 4、1 層的深入參考。

**怎麼讀這份文件：** 先讀 §0 和 §1（約 2 分鐘），然後**只讀你這次工作所在那一層的章節**。其他層不用讀。

---

## §0 一句話原則

1. **規則引擎決定「發生了什麼」，舞台決定「看起來怎樣」，畫面決定「按哪裡」，資料決定「是什麼故事」。** 四件事不互相越界。
2. **新故事＝加資料**，不改程式。資料做不到的，才回頭在引擎加一塊「積木」，而且加積木是設計決定（見 §4）。
3. **層與層之間只透過「合約」溝通**（型別、事件、存檔格式、美術槽位）。改合約要先討論，不在實作中自行決定。
4. **每個 thread 只讀自己那層 + 合約**。讀超過範圍，通常代表工作切太大，應該先拆。

---

## §1 分層總覽

David 提出的 4 層，加上建議再分出的 4 塊（★）：

| # | 層 | 回答的問題 | 位置 | 純度 |
|---|---|---|---|---|
| 1 | **規則引擎** Core | 擲骰、判定、戰鬥、探索、謎題規則、升級，結果是什麼？ | `src/engine/` | 純邏輯，無 DOM、無故事詞 |
| 2 | **舞台：特效、動畫、音效** Stage | 這個結果要怎麼「演」給孩子看？ | `src/stage/`（新）、`src/ui/fx.css`（新） | 只讀事件，不改結果 |
| 3★ | **畫面與 DM 工具** Screens | 哪個畫面、哪些按鈕、大人怎麼控場？ | `src/ui/` | 只呼叫引擎 API，不寫規則 |
| 4 | **內容包** Content | 什麼世界、哪些章節、怪物、謎題房？ | `data/genres/`、`data/packs/` | 純 JSON |
| 5★ | **文字與旁白** Text | 畫面上、朗讀框裡說什麼話？ | `src/i18n/`（平台字）、`data/**/text.<lang>.json`（故事字） | 純文字表 |
| 6 | **美術資產** Art | 每個東西長什麼樣子？ | `assets/`（新）、`data/**/art.json`（新） | 圖檔＋對照表 |
| 7★ | **存檔與遷移** Save | 舊存檔怎麼安全升級？ | `src/engine/campaign.ts`、`library.ts` | 高風險區 |
| 8★ | **測試與工具** Tooling | 怎麼證明沒壞？ | `tests/`、`validate.ts`、`autoplay.ts`、`.github/` | — |

另外兩個不是層、而是**跨層的東西**：

- **合約**（§2）：層與層的介面。改它＝設計討論。
- **文件**（§10）：設計文件（規則、故事）、狀態（STATUS）、決策紀錄。三種分開放。

### 依賴方向（只能往下依賴）

```mermaid
flowchart TB
  subgraph Presentation["呈現（瀏覽器）"]
    UI["3 畫面與 DM 工具<br/>src/ui/"]
    STAGE["2 舞台：特效／動畫／音效<br/>src/stage/"]
  end
  subgraph Core["核心（純邏輯）"]
    ENGINE["1 規則引擎<br/>src/engine/"]
    SAVE["7 存檔與遷移<br/>campaign.ts"]
  end
  subgraph Content["內容（純資料）"]
    DATA["4 內容包<br/>data/genres + data/packs"]
    TEXT["5 文字與旁白<br/>i18n + text.*.json"]
    ART["6 美術資產<br/>assets + art.json"]
  end
  UI --> STAGE
  UI --> ENGINE
  STAGE -- "只讀 GameEvent" --> ENGINE
  ENGINE --> SAVE
  ENGINE -- "data.ts 載入" --> DATA
  UI --> TEXT
  STAGE --> TEXT
  UI --> ART
  STAGE --> ART
  DATA -. "用 id 參照" .-> TEXT
  DATA -. "用槽位 id 參照" .-> ART
```

**禁止的方向**：引擎 import 任何 `ui/`、`stage/`；引擎裡出現故事名詞（哥布林、法師、火把）；內容包裡出現程式；舞台改動 HP 或任何遊戲狀態。

### 一個動作從按下到演完

```mermaid
sequenceDiagram
  participant Kid as 孩子／大人
  participant UI as 3 畫面
  participant E as 1 引擎
  participant S as 2 舞台播放器
  Kid->>UI: 按「Attack」
  UI->>E: doAction(battle, action)
  E-->>UI: 新狀態 + events[]（roll, hit, damage…）
  UI->>S: play(events)
  S->>S: 依序播：上前→骰子→撲擊→-N 飄字→字幕
  S-->>Kid: hold 拍顯示「Next ▶」
  Kid->>UI: Next
  UI->>E: 怪物回合
```

> 這就是 `02-rules/10-battle-stage.md` 的方向：**引擎送事件、舞台播放**。之後地城翻板、謎題、營地升級儀式也用同一個模式。

---

## §2 合約（層與層的介面）

| 合約 | 檔案 | 誰產生 → 誰使用 | 改了要做什麼 |
|---|---|---|---|
| **C1 內容格式** | `src/engine/types.ts`、`dungeon.ts` 的 `Chapter`、`data.ts` 的 `PackManifest` | 4 → 1 | 同步 `validate.ts` 規則；兩個包都要過 `npm run validate-pack` |
| **C2 遊戲事件** | `src/engine/events.ts`（新，戰鬥舞台 PR 會加 `BattleEvent`） | 1 → 2、3 | 新事件要有舞台的預設演法（沒有動畫時至少顯示字幕） |
| **C3 存檔格式** | `campaign.ts` 的 `SaveFile`、`SAVE_VERSION`、`migrate()` | 1 ↔ 7 | **只要 `Campaign`／`Dungeon`／`Hero` 的形狀變了，就 +1 版本並寫遷移和測試** |
| **C4 文字鍵** | `src/i18n/en.ts`、各包 `text.en.json` | 1、3、4 → 5 | `validate.ts` 會抓缺漏的鍵 |
| **C5 美術槽位** | `data/**/art.json`（新）＋ §7 命名規則 | 3、4 → 6 | 新槽位一定要有 emoji 後備 |
| **C6 引擎 API** | `combat.ts`、`dungeon.ts`、`campaign.ts` 匯出的函式 | 1 → 3 | 畫面只用匯出的函式，不直接改 `battle.*` 欄位 |

**規則：** 實作 thread（Sonnet）若發現需要改 C1–C5，先停下來回報，回到設計討論（Opus）定案，再實作。這是專案「設計疑問不自行決定」的具體化。

---

## §3 閱讀地圖（每種工作讀什麼、不碰什麼）

這是整份文件最重要的一節。開工前對照，**只讀「要讀」欄**。

| 工作類型 | 要讀 | 可以改 | 不要碰 | 驗收 |
|---|---|---|---|---|
| **新冒險包／新章節**（純資料） | §5；`03-packs-and-genres.md` §4 內容守則；一個現有章節 JSON 當範本；`types.ts` 相關型別 | `data/packs/<id>/**` | `src/**` | `npm run validate-pack`、該包整章自動遊玩測試 |
| **新謎題房**（用現有謎題種類） | §5.3；`puzzle.ts` 開頭的 `PuzzleKind` 清單 | 章節 JSON 的 `story`、包的 `text.en.json` | `puzzle.ts` | validate-pack |
| **新謎題種類**（新玩法） | §4、§5.3；`puzzle.ts`；`ui/dungeonView.ts` 謎題區塊 | `puzzle.ts`、對應畫面、測試 | 其他引擎檔 | 「一定有解、提示正確」測試 |
| **新類型 genre**（賽博龐克…） | §5；`03-packs-and-genres.md`；`data/genres/noir/` 當範本 | `data/genres/<id>/**` | `src/**` | validate-pack |
| **新規則機制／效果積木** | §4；`04-effects-and-extensions.md`；`types.ts`；`effects.ts` 和要動的那個模組 | `src/engine/**`、`validate.ts`、`tests/` | `ui/`、`stage/`、`data/`（除了示範用的一筆） | tsc、vitest、兩個包的自動遊玩 |
| **戰鬥規則調整** | §4；`02-rules/03-combat.md`；`combat.ts` 相關段落 | `combat.ts`、`tests/` | 畫面、資料 | 同上 |
| **特效、動畫、音效** | §6；`10-battle-stage.md`；`events.ts`；`stage/` | `src/stage/**`、`fx.css`、音效檔 | 引擎（只讀事件型別）、存檔 | 瀏覽器實看＋Playwright 冒煙 |
| **畫面版面／新畫面／DM 工具** | §8；要動的那個畫面檔；`ui/html.ts` | `src/ui/**`、`en.ts` | 引擎規則、資料 | tsc、瀏覽器實看（手機寬度） |
| **故事、旁白、文字修改** | §9；`03-story/` 該章；該包 `text.en.json` | `text.*.json`、`narration.en.ts`、`03-story/` | 程式 | validate-pack（缺鍵） |
| **美術風格、換圖** | §7；`art.json` | `assets/**`、`art.json` | 程式（除非加新槽位種類） | 所有槽位有圖或 emoji |
| **存檔欄位變動** | §2 C3；`campaign.ts` 的 `migrate` | `campaign.ts`、遷移測試 | — | 舊版存檔測試資料能載入 |
| **規則設計討論**（不寫程式） | `02-rules/` 相關檔；`06-roadmap/01-roadmap.md` 決策紀錄 | `docs/02-rules/**` | 程式 | David 確認 |
| **修 bug** | 先重現，再依出錯的層查上表 | 出錯的那層 | 其他層 | 新增一個會抓到這個 bug 的測試 |

**大檔案的讀法**（目前最貴的三個檔，見 §11 拆檔計畫）：

| 檔案 | 行數 | 讀法 |
|---|---|---|
| `src/engine/combat.ts` | ~1500 | `grep -n "^export function"` 找到要的函式再讀那段 |
| `src/ui/app.ts` | ~1470 | `handleClick` 是 ~480 行的 switch：`grep -n "case '"` 找動作名 |
| `src/engine/dungeon.ts` | ~1240 | 同上，先 grep |
| `data/packs/*/text.en.json` | ~76 KB | 用 `grep '"<chapterId>:'` 只抓該章的鍵 |

---

## §4 第 1 層：規則引擎 Core

**職責**：所有遊戲規則和計算。吃「狀態 + 亂數 + 動作」，回傳「新狀態 + 事件」。

**模組**

| 模組 | 管什麼 |
|---|---|
| `rng.ts`、`dice.ts`、`checks.ts` | 種子亂數、d20、優勢／劣勢、DC 判定 |
| `character.ts` | 建角、HP、升級、職業能力欄位 |
| `effects.ts`、`plugins.ts` | 效果積木（觸發＋條件＋動作）、章節外掛（燈芯…） |
| `combat.ts` | 戰鬥：小怪一次判定、菁英／魔王回合、意圖、護盾、弱點、朋友卡、交涉 |
| `dungeon.ts` | 翻板、房間池、走廊事件、寶物、資源 |
| `puzzle.ts` | 謎題種類：產生器＋檢查器＋提示 |
| `rules.ts` | 規則階梯（tier）、先攻、規則卡 |
| `campaign.ts`、`library.ts`、`collection.ts` | Campaign、營地、存檔、永久收藏（見第 7 層） |
| `data.ts`、`validate.ts` | 載入內容包、檢查內容包 |
| `autoplay.ts` | 自動遊玩（測試用） |

**規範**
- 不 import DOM、`ui/`、`stage/`；不用 `Math.random`（一律 `Rng`）。
- 程式裡不出現故事名詞。現存例外清單在 `HANDOFF.md` §5「仍寫死」；**不要再新增**。
- 新機制優先順序：① 現有積木組合（資料）→ ② 新積木（引擎＋validate＋測試）→ ③ 章節外掛。不要為單一怪物寫 `if (id === 'xxx')`。
- 每次結算都要推 **GameEvent**（C2），文字紀錄 `log` 保留給 📜 和測試，但**舞台不可從文字反推事件**。
- 引擎要能在「數位骰」和「實體骰」兩種模式運作：需要玩家擲的骰子，由外部送進來。

---

## §5 第 4 層：內容包 Content（類型 → 冒險包 → 章節 → 房間）

```mermaid
flowchart LR
  G["類型 Genre<br/>data/genres/fantasy<br/>種族 職業 武器 道具 怪物 用語"] --> P["冒險包 Pack<br/>data/packs/lantern-of-dawn<br/>pack.json 包專屬怪物 寶物 文字"]
  P --> C1["章節 1–5<br/>chapters/*.json<br/>分區 房間池 魔王 資源 分岔"]
  C1 --> R["房間<br/>劇情房 謎題房 走廊事件"]
```

- **同 id 時包裡的優先**（`buildContent` 合併規則）。
- 一包 1–5 章；`pack.json` 寫 `genre`、`engine` 版本範圍、`version`、`startLevel`、`levelCap`。

### 5.1 一個包的檔案

```
data/packs/<id>/
  pack.json            # 清單（必要）
  chapters/<n>-<slug>.json
  monsters.json  relics.json  spells.json  events.json   # 包專屬（可省略）
  text.en.json         # 包的故事文字（第 5 層）
  art.json             # 美術槽位對照（第 6 層，之後加）
```

### 5.2 新包的檢查清單
- [ ] 符合內容守則（`03-packs-and-genres.md` §4：不血腥、怪物不會死、有溫和結局）
- [ ] 每章：房間池 ≥ 5、至少 1 個真謎題、魔王有看得見的弱點
- [ ] `npm run validate-pack` 通過、整包自動遊玩不卡關
- [ ] 故事大綱寫在 `docs/03-story/`

### 5.3 謎題的分工
- **謎題種類**（影子配對、哥布林湯、密碼門、踏石、天秤、回音…）＝引擎（`puzzle.ts` 的 `PuzzleKind`）。
- **謎題房**（哪一章、哪個房間、什麼主題、提示文字）＝資料。
- 目前謎題的圖案（湯的食材、影子的物品）寫在 `puzzle.ts` 裡，之後應改成類型／包提供的清單（見 §11）。

---

## §6 第 2 層：舞台 Stage（特效、動畫、音效）

**職責**：把引擎的事件「演」出來。**不決定任何結果**。

```mermaid
flowchart LR
  EV["events[]<br/>roll hit miss damage<br/>heal status defeat…"] --> Q["播放佇列"]
  Q --> BEAT["拍子 Beat<br/>上前→骰子→撲擊→飄字→字幕"]
  BEAT --> CSS["CSS class<br/>h-step h-lunge m-hit float quake"]
  BEAT --> SFX["音效 WebAudio"]
  BEAT --> HOLD{"hold?"}
  HOLD -- 是 --> NEXT["顯示 Next ▶<br/>等大人／孩子按"]
  HOLD -- 否 --> Q
```

**建議檔案**（戰鬥舞台 PR 正在做，以那邊的實際命名為準）
- `src/stage/player.ts`：佇列、計時、`hold`、跳過、自動節奏設定。
- `src/stage/beats.ts`：事件 → 拍子（每種事件怎麼演）的對照表。**一個新事件＝這裡加一列**。
- `src/ui/fx.css`：所有動畫 keyframes（從 `style.css` 拆出，目前 10 個 `@keyframes`）。
- `src/stage/sfx.ts`：音效（之後可換成音檔，槽位 `sfx:*` 見 §7）。

**規範**
- 舞台關掉（或「快速模式」）時遊戲仍要完全可玩：只顯示字幕。
- 動畫期間主按鈕停用；文字結果停在 `Next ▶`，不自動消失（David 已決定）。
- 所有時間常數集中在一處（例如 `stage/timing.ts`），方便之後依孩子反應調整。
- 尊重 `prefers-reduced-motion`。

---

## §7 第 6 層：美術資產 Art

**現況**：全部用 emoji，散在資料的 `emoji` 欄位和程式裡。**風格還沒決定**（David 之後決定）。

**規範：用「槽位」而不是檔名**
- 每個需要畫面的東西有一個**槽位 id**：`<種類>:<id>`，例如 `monster:goblinKing`、`class:wizard`。
- 資料裡繼續保留 `emoji` 當**後備**。之後每個類型／包加 `art.json`：`{ "monster:goblinKing": "art/monsters/goblin-king.webp" }`。
- 畫面和舞台只呼叫一個函式 `art(slot)`：有圖用圖，沒有就用 emoji。換風格＝換 `art.json` 和圖檔，**不改程式**。
- 圖檔放在 `assets/<genre>/…` 或 `data/packs/<id>/art/…`（跟著擁有者）。

**需要的物件清單（目前數量，Lantern of Dawn + fantasy 類型）**

| 槽位種類 | 用在哪 | 數量 | 尺寸建議 |
|---|---|---|---|
| `species:*` | 建角、角色卡 | 8 | 頭像 256² |
| `class:*` | 建角、角色卡、立牌 | 8 | 全身立牌 512×768（戰鬥舞台用） |
| `hero:<species>-<class>` | 戰鬥立牌（可選，組合 64 種，先用 class 立牌＋膚色） | 0–64 | 同上 |
| `monster:*` | 戰鬥、圖鑑、訓練場 | 10（類型）＋31（包） | 小怪 384²、菁英／魔王 768² |
| `npc:*` | 劇情房、朋友卡（Old Bram…） | ~8 | 頭像 256² |
| `item:*`、`weapon:*`、`armor:*` | 背包、商店 | 9＋12＋3 | 圖示 128² |
| `relic:*` | 寶物、收藏冊 | 15 | 圖示 128² |
| `spell:*` | 法術按鈕、書頁 | 8＋4 | 圖示 128² |
| `tile:*` | 地城翻板（走廊、房間、營火、寶箱、陷阱、魔王門） | ~10 | 方磚 256² |
| `room:<chapter>:<room>` | 劇情房插圖（可選） | ~30 | 橫幅 1024×512 |
| `bg:<chapter>` | 戰鬥舞台背景、章節封面 | 5＋5 | 1920×1080 |
| `puzzle:*` | 謎題圖案（影子、食材、符文、寶石…） | ~40 | 圖示 128² |
| `fx:*` | 打中、閃避、治療、暈眩、護盾、爆擊 | ~8 | 精靈圖或 CSS |
| `ui:*` | d20 骰子、愛心、勇氣代幣、燈芯、資源圖示、按鈕 | ~15 | 向量 SVG |
| `sfx:*` | 擲骰、打中、沒打中、勝利、翻板、謎題答對 | ~10 | 短音檔 |
| `print:*` | 列印用的角色卡、立牌、怪物卡版型 | 3 | A4 |

Noir 包另計（20 隻怪物＋類型 6 隻、4 職業、4 種族…）。決定風格後，先做**最常出現**的：8 職業立牌、第 1 章怪物、翻板、d20。

---

## §8 第 3 層：畫面與 DM 工具 Screens

**職責**：版面、按鈕、輸入、狀態顯示；把動作交給引擎，把事件交給舞台。

| 畫面 | 目前位置 |
|---|---|
| 標題、選包、存檔欄位 | `app.ts` |
| 建隊 | `app.ts`、`sheet.ts` |
| 營地、收藏冊、訓練場 | `camp.ts` |
| 地城、謎題 | `dungeonView.ts` |
| 戰鬥 | `app.ts`（戰鬥舞台 PR 會改） |
| 擲骰、實體骰輸入、規則卡、DM 面板 | `app.ts` |

**規範**
- 畫面不寫規則（不算 AC、不判斷弱點），只呼叫引擎函式。
- 所有字走 i18n 鍵；所有圖走 `art(slot)`。
- 先為**手機直向**和**平板橫放**設計（目前手機地城頁約 461px 寬，已知問題）。
- DM 工具（大人用：跳過、提示、收尾、調整）與孩子看的畫面分開；實體桌遊相關（實體骰、列印）屬於這層。

---

## §9 第 5 層：文字與旁白 Text

| 文字 | 放哪 | 誰的 |
|---|---|---|
| 平台介面字（按鈕、設定、規則卡） | `src/i18n/en.ts` | 平台 |
| 通用旁白（三種語氣 cozy／adventurous／spooky） | `src/i18n/narration.en.ts` | 平台 |
| 類型用語（HP 叫什麼、場所叫什麼） | `data/genres/<g>/text.en.json`、`theme.json` | 類型 |
| 故事、房間、怪物台詞、章節專屬字 | `data/packs/<id>/text.en.json`（章節專屬鍵 `<chapterId>:<key>`） | 包 |

- 優先順序：章節鍵 > 包 > 類型 > 平台；規則階梯第 2 階起，`.t2` 鍵覆蓋（正式 D&D 名稱）。
- 中文顯示：加 `zh` 表，鍵相同。**不要把字寫在程式或資料的非 text 欄位**。
- 寫給 7 歲孩子：短句、一個動作一句；孩子不太讀字，重要的事用圖和聲音說（第 2、6 層）。

---

## §10 第 7、8 層和文件

### 存檔與遷移（第 7 層）
- `SAVE_VERSION`（現在 3）＋ `migrate()`：**任何改到存進去的形狀，就升版本＋遷移函式＋用舊版存檔做的測試**。
- 戰鬥中不存檔，只在安靜時刻存。
- 永久收藏用另一個鍵（`quest-table-library`），和 campaign 存檔分開。

### 測試與工具（第 8 層）

| 測試 | 保護什麼 | 什麼時候跑 |
|---|---|---|
| 引擎單元測試（固定種子） | 規則 | 每次改引擎 |
| `npm run validate-pack` | 內容包格式、鍵、內容守則 | 每次改資料 |
| 整包自動遊玩（`autoplay.ts`） | 不卡關、能打到魔王 | 改引擎或資料 |
| 瀏覽器冒煙（Playwright） | 畫面、舞台 | 改畫面或舞台 |
| CI（`.github/workflows/deploy.yml`） | tsc＋vitest＋build，推到 main 自動上線 | 每次 push main |

只重跑失敗的測試；沒改檔案不重跑。

### 文件分三種

| 種類 | 位置 | 誰讀 |
|---|---|---|
| **規範**（怎麼做） | 本檔、`CLAUDE.md` | 每個 thread |
| **設計**（做什麼） | `01-vision/`、`02-rules/`、`03-story/`、`04-content/` | 該主題的 thread |
| **狀態與決策**（現在在哪、決定過什麼） | `HANDOFF.md`（狀態、已知缺口）、`06-roadmap/01-roadmap.md`（決策紀錄） | 規劃下一步時 |

- 實作完成時：更新該設計文件末尾的「實作狀態」，不要另開新文件。
- 狀態類內容不寫進規範文件。

---

## §11 建議的結構整理（需要 David 決定，另開實作 thread）

這些不在本次 docs PR 裡，是讓「閱讀地圖」真正省下讀取量的程式整理。**都應在戰鬥舞台 PR 合併之後做**，避免衝突。

| 優先 | 整理 | 為什麼 | 大小 |
|---|---|---|---|
| 1 | 拆 `app.ts` → `ui/screens/{title,setup,battle,roll,overlays}.ts`，`handleClick` 改成每個畫面自己的動作表 | 改畫面時只讀一個 ~200 行檔，而不是 1470 行 | 中 |
| 2 | 拆 `combat.ts` → `engine/combat/{core,actions,monsterTurn,weakness,friends,parley}.ts` | 改戰鬥規則時只讀相關段 | 中 |
| 3 | `text.en.json` 按章節拆成 `text/<chapterId>.en.json`（載入時合併） | 寫故事只讀一章的字 | 小 |
| 4 | 新增 `art(slot)` 和 `art.json`，資料 `emoji` 改成後備 | 美術風格決定後不用改程式 | 小 |
| 5 | 謎題圖案、`ItemId`、6 個職業能力、8 個怪物特性搬成資料／積木 | 新類型不用改引擎 | 大（分批） |
| 6 | 刪除舊檔：`data/worlds/`（已無人使用）、`src/engine/hero.ts`、`battle.ts`（空殼） | 避免 thread 誤讀舊資料 | 小 |
| 7 | 把 `style.css` 拆成 `base / screens / fx` | 特效工作只讀 fx | 小 |

---

## §12 變更這份規範
- 規範有錯或過時：在 PR 裡改，並在下面加一行。
- 新增一層或新合約：先討論（Opus），David 確認。

| 日期 | 變更 |
|---|---|
| 2026-12-12 | v0.9 草案：8 層＋合約＋閱讀地圖；取代 05-architecture/01、02 |

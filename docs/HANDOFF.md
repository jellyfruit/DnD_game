# 交接文件 HANDOFF（給接下來的 task）

> **2026-12-12：** 本檔只記**狀態、已知缺口**。怎麼分層、每種工作讀什麼，看 [ARCHITECTURE.md](ARCHITECTURE.md)。決策紀錄在 [06-roadmap/01-roadmap.md](06-roadmap/01-roadmap.md)。第 1 節是 12-11 的舊狀態，最新狀態看文末的「更新」段落。

更新：2026-12-11。專案：**Quest Table "Roll & Tell"**，第一個冒險包 *The Lantern of Dawn*。
使用者 David（繁體中文溝通，與 7 歲孩子同玩；每場 30 分鐘、最多 45）。數位端是 DM 輔助，David 負責念故事。

## 1. 目前狀態
- **M1.5 / M2 已完成**：d20 版第 1 章、存檔與營地、燭芯計時、勇氣代幣、房間池與分支、三種謎題（影子、哥布林湯、密碼門）、效果區塊與外掛、第二個包 Noir（Silver Whistle）、試玩修正（勝利彈窗內含「What happened」紀錄）。
- **第 2 章 低語森林（本次進行中）**：
  - 已寫：`data/packs/lantern-of-dawn/chapters/2-whispering-wood.json`、新怪物（lostWolf、mushroomFolk、willOWisp、shadowSprite、thornvine、shadowWolf、boss oakheart）、`text.en.json`（章節文字、房間、章內專屬文字）、`pack.json`（chapters 2、v0.3.0）。
  - 已寫引擎：**護盾/反制機制**（`MonsterDef.shield`，lit 與 tell 兩種；資源 `light`）、章節資源（`Chapter.resources`、戰利品 `resource`）、新謎題 `pattern`（踏石排列）與 `tracks`（腳印辨認）、章節範圍文字 `setScope`（鍵名 `<chapterId>:<key>`）、UI 顯示資源與護盾提示。
  - 測試：111 個通過（含兩個包的驗證與整章自動遊玩）。
  - 已做：瀏覽器實測進入第 2 章（顯示正常、無 console 錯誤）、章 2 專屬測試、已 commit。
  - **尚未做**：護盾戰與兩個新謎題的畫面實測、文件更新（roadmap、design docs 實作狀態）。

## 2. 已完成（2026-12-11）
- ✅ 多存檔欄位、第 2–5 章全部做完（`data/packs/lantern-of-dawn/chapters/1~5`，pack v1.0.0）。測試 134 個通過，全章自動遊玩（40 局）無卡關。
- 新機制（引擎通用，已資料化）：護盾/反制（lit、tell）、章節資源（光、寶石、書頁）、轉折選擇 parley（第 5 章 Boss：半血或亮出夜之瓶 → 選分享光明 / 大家一起 / 繼續戰鬥）、朋友紀錄（`campaign.flags["friend:<id>"]`，由戰鬥交友與劇情房 `friend` 欄位寫入）。
- 新謎題：pattern、tracks、scale、echo、mirrors、alchemy、stars、riddle。
- 章節專屬文字用 `<chapterId>:<key>`（`setScope`）。

## 2b. 下一步建議
1. **整套試玩**（David 與孩子）：資源數量、難度、每章長度（目標 30 分鐘）。
2. 補上與設計文件的差距（見第 5 節）：朋友卡、書頁法術、模仿 Boss、燈光跨章、分級規則卡。
3. 戰鬥畫面（護盾提示、轉折選擇）尚未做畫面截圖實測，只有單元測試與自動遊玩。
4. 中文顯示選項、美術風格討論、第三個冒險包。

## 3. David 已決定的事
- UI 先英文，之後加中文顯示選項（保留 i18n 鍵）。
- 美術全用 emoji 示意，風格之後討論。
- 目前最多 4 位玩家；建角畫面有刪除與隨機種族/職業按鈕（已做）。
- 第二個包 = Noir 偵探（已做）。
- 資源數量待試玩後再調；難度分級（story / standard / hero）維持。
- 規則：5.5e-lite d20。每章升 1 級。怪物不會死、一律有溫和結局。
- 孩子 7 歲：任何場次與戰鬥都以 30 分鐘注意力設計。

## 4. 重要檔案位置
- 程式：GitHub `jellyfruit/DnD_game` 的 `main` 是唯一正本（推到 main 會自動部署到 GitHub Pages）。`/mnt/project-files/dnd/code/` 的共享副本已過時，不要用。
- 文件：`docs/README.md` 為索引；`docs/05-architecture/04-effects-and-extensions.md`（效果區塊/外掛）、`03-packs-and-genres.md`、`05-second-pack-findings.md`；`docs/06-roadmap/01-roadmap.md`（含決策紀錄）。
- 資料：`data/genres/<genre>/`、`data/packs/<id>/`（`pack.json`、`monsters.json`、`text.en.json`、`chapters/*.json`）。
- 指令：`npx tsc --noEmit`、`npx vitest run`、`npx vite`。

## 5. 已知缺口
- 第 5 章朋友卡（每章一次的幫手）未做，只用朋友紀錄決定結局；「大家一起」結局沒有全隊說服擲骰，直接成功。
- 第 3 章：符文孔簡化成「放對一次寶石就能攻擊」；第 4 章：書頁只是破護盾用，沒有各自的法術；Boss 不會模仿上一位英雄。
- 第 2–4 章怪物的許多特殊弱點（甲蟲翻面、紙龍怕水、煤灰小鬼偷道具等）只寫在提示文字，沒有機制。
- 光線的「照亮探索」未做；燈光資源不跨章保留（每章重設）。
- 分級規則卡/先攻（tier 2）已做（見文末 2026-12-12 更新）；第 3 階「大招」只有規則卡文字，機制未做；密碼門強行破門沒有 Boss 先手。
- 仍寫死在程式裡：狂暴、獵人印記、吟遊靈感、回氣、行動奔騰、靈巧動作；怪物的 fearsTorch/fireKills/splits/regen/enrage/greedy/armWrestle；道具與法術。
- 第 2 章 `oakheart` 的 tell 護盾會在光用完時自動消失（防卡關）；難度待試玩。

## 6. David 需手動處理
- 刪除舊的 stub 檔：`src/engine/hero.ts`、`battle.ts`（已是空殼），以及 `data/**/races.json`（空陣列）。
- （舊）「沒有 GitHub repo」已不成立：現在用 GitHub，工作在 `claude/*` 分支開 PR。

## 7. 工作約定
- 只有 David 的話算核准；回覆用繁體中文。
- 每個里程碑：跑 tsc + vitest → 推到自己的 `claude/*` 分支、開 PR → 更新 checklist 與記憶。


## 更新 2026-12-11：Noir 全 5 章完成
- 《The Case of the Silver Whistle》第 3–5 章已做完（pack v1.0.0）。測試 139 個通過。
- 排隊中（David 已核准）：(1) 把怪物弱點做成真機制（第一～五章，優先用效果區塊資料）；(2) 朋友卡：結交過的怪物／NPC 在第五章與 Noir 終章可召喚一次。

## 更新 2026-12-11（晚）：怪物弱點機制 + 朋友卡
- **弱點機制（資料驅動）**：`MonsterDef.weaknesses: WeaknessDef[]`（types.ts）。每項有 `cost`（gold／item／resource）、`free`、小怪 `minion`（won/befriended/tricked/scared/expose）、菁英/Boss `elite`（stun/expose/burn）。戰鬥選項自動出現，文字鍵 `weak.<monster>.<id>` 與 `.log`；validate-pack 會檢查。已設定：掃帚僕人（潑水→跑去拖地）、紙龍／熔岩蠑螈（水壺→暈眩＋弱點外露）、小惡魔／狗頭人（給 1 金幣→變朋友）、岩石甲蟲（鈍器）、鬼火／鏡妖（欺騙優勢）。有 shield 的影子怪原本就是「提燈破盾」，沒重複加。新增道具「水壺 💧」（商店 1 金幣；第 2、3、4 章戰利品有）。
- **朋友卡**：怪物設 `friendCards: true`（Nocturna、Great Fogsby）後，交過的朋友（整個 campaign 的 `friend:*` 旗標）各有一張卡，每場戰鬥可用一次、免費行動。效果六種：heal／strike／guard／stun／expose／courage。NPC 的名字與效果寫在 `pack.json` 的 `friendCards`，沒寫的朋友用怪物本身名字、效果依 id 決定。文字 `friend.log.<effect>`。
- 仍未做：書頁法術、Shade of Quill 模仿、光不跨章節、發條蜘蛛「攻擊後露出齒輪」。

## 更新 2026-12-12：發條蜘蛛「露出齒輪」+ 奎爾之影「模仿」
- **`MonsterDef.opening`**（菁英/Boss）：做完這個意圖後，下一回合弱點外露（攻擊有優勢）。文字鍵 `opening.<怪物id>`，validate-pack 會檢查。已設定：發條蜘蛛（攻擊後齒輪外露）。被暈眩時不會觸發。
- **`MonsterDef.mimic`**（菁英/Boss）：不照意圖表，改成模仿上一位行動的英雄：攻擊類（攻擊、傷害法術、偷襲、吐息）→ 對那位英雄反擊；其他（閃避、幫忙、道具、說話…）→ 防禦（AC +2，對之後行動的英雄也有效）。免費行動不算。畫面意圖列顯示「🪞 Copying 某某:」。已設定：奎爾之影（提示文字已更新）。
- 測試：`tests/mimic-opening.test.ts`（5 個），全部 153 個通過；瀏覽器實測兩種機制，無 console 錯誤。
- （光跨章節已於下方完成。）

## 更新 2026-12-12：第 4 章書頁法術 📜
- 章節資源可以帶 `spells`（`Chapter.resources.<id>.spells`）：花 1 個該資源就能施放，**任何職業都能用、不用擲骰、不用法術位**。按鈕在戰鬥「Magic」區，文字鍵 `page.<spellId>`（validate-pack 檢查）。
- 新法術種類（`Spell.kind`）：`stun`（菁英/Boss 跳過下一回合；小怪直接打倒）、`ward`（泡泡擋朋友下一次受到的傷害，只在菁英/Boss 戰、可選對象）、`frog`（小怪變青蛙、戰鬥結束；大怪不能用）。
- 第 4 章四張書頁（`data/packs/lantern-of-dawn/spells.json`）：🔥 火焰箭（必中 2d6 火）、❄️ 冰凍射線、🫧 泡泡盾、🐸 變青蛙。
- 紙龍：`MonsterDef.burns: "pages"`：被火打到時會燒掉 1 張書頁（文字 `burn.<id>`）。
- 影子還沒被照亮時，火焰箭不能用；冰凍射線可以。
- 與設計文件的差異：書頁是**全隊共用**的資源（沿用原本的 pages 池，起始 2、上限 6），沒有做「每人最多 2 張」；施放時自己選法術，不是撿到時隨機決定。羽落術（探索用）沒做。書頁數量待試玩調整（現在書頁也用在盔甲衛士符文、影子反制）。
- 測試：`tests/page-spells.test.ts`（8 個），全部 161 個通過；自動遊玩也會用書頁。瀏覽器實測火焰箭＋燒書頁、泡泡盾選對象，無 console 錯誤。

## 更新 2026-12-12：燈光跨章節 🏮
- 章節資源可設 `carry: true`：**過關**時剩下的數量存在 campaign 旗標 `carry:<id>`；下一個有這個資源的章節開場時，加在起始值上（不超過上限），並顯示 `dlog.resourceCarried.<id>`（validate-pack 檢查）。輸掉的章節不會改變存下的數量，重玩一樣。存檔會一起保存。
- 營地畫面顯示「🏮 You saved N light…」（文字鍵 `camp.carried.<id>`，包有寫才顯示）。
- 黎明之燈第 2–5 章的 light 都設了 carry。**第 5 章燈光上限從 8 改成 10**（起始仍是 8），不然存下來的光在終章完全沒用；待試玩確認。Noir 的資源沒有設 carry。
- 設計文件第 2 章「每章重置」已改成帶到下一章。
- 測試：`tests/campaign.test.ts` 新增 4 個，全部 165 個通過；瀏覽器實測第 2 章過關 → 營地顯示 → 第 3 章開場燈光 3+3=6。


## 更新 2026-12-12：第 2 階規則（先攻）與規則卡
- 新檔 `src/engine/rules.ts`：`rulesTier`（隊伍最低等級 ≥3 → 2、≥5 → 3）、`usesInitiative`（只有菁英/Boss、第 2 階起、且未開「團隊回合」）、`RULE_CARDS`、`introduceRuleCard`（營地，一次一張）、`reminderCard`（下一章開場）。
- 先攻：`startBattle(..., { initiative, initRolls })`；`Battle.order/slot`；怪物在自己的順位行動。畫面最上方有順序條；實體骰模式開戰前輸入 d20。設定頁新增「Turn order in big fights」（localStorage `dd.teamTurns`）。自動遊玩在第 2 階會用先攻。
- 改名用 i18n `.t2` 後綴（`i18n/index.ts` 的 `setTier`，由 app 的 `render()` 依隊伍等級設定）。
- 測試：`tests/tier2-rules.test.ts`（12 個），全部 177 個通過。**尚未做瀏覽器畫面實測**（順序條與卡片的 CSS 只有建置驗證）。
- 待 David 決定／試玩：怪物先攻加值（菁英 +1、Boss +2）；第 3 階大招機制；Noir 包是否覆寫規則卡文字。

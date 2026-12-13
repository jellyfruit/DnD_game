## 13. 第 4 階補充（Uncharted、旅人、detective-clocktower）

> 以下是依 SPEC §5.3 / §5.2 與 DESIGN §5.2、§12.3 實作時補的小決定；標 ❓ 的項目 David 已於 2026-12-13 回覆「同意」核准。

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

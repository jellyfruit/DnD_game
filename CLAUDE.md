# Quest Table（Roll & Tell）— 給每個 thread 的開工說明

兒童友善的 d20 合作冒險遊戲（5.5e 簡化版）。David 和 7 歲孩子一起玩，每場 30 分鐘。

## 開工三步（不要多讀）
1. 讀 `docs/ARCHITECTURE.md` 的 §0、§1（分層）和 §3（閱讀地圖）。
2. 在 §3 找到你的工作類型，**只讀「要讀」欄**，**不碰「不要碰」欄**。
3. 需要改「合約」（§2：內容格式、遊戲事件、存檔格式、文字鍵、美術槽位）時，先停下來回報，不自行決定。

## 硬規則
- 回覆一律繁體中文。只有 David 的話算核准。
- 引擎（`src/engine/`）純邏輯：不碰 DOM、不用 `Math.random`、不寫故事名詞（哥布林、法師…）。
- 新故事＝加資料（`data/`），不改程式。
- 改到存檔形狀 → `SAVE_VERSION` +1、寫 `migrate` 和測試。
- 內容守則：不血腥、怪物不會死、一律溫和結局。

## 指令
- `npx tsc --noEmit`、`npx vitest run`、`npm run validate-pack`、`npx vite`
- 大檔（`combat.ts`、`app.ts`、`dungeon.ts`、`text.en.json`）先 `grep -n` 再讀需要的段落。
- 只重跑失敗的測試。`main` 推送後自動部署到 GitHub Pages；工作在 `claude/*` 分支開 PR。

## 其他文件
- 狀態與已知缺口：`docs/HANDOFF.md`（從文末最新的「更新」段讀起）
- 決策紀錄：`docs/06-roadmap/01-roadmap.md`
- 設計文件索引：`docs/README.md`

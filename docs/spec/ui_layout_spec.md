# UI LAYOUT & VIEWPORT SPECIFICATION (iPad Landscape, Token-Lean)

> **Instruction for Claude Code:** Update layout structure and responsive containers for `MAP_VIEW`, `ENCOUNTER_VIEW`, and `CAMP_VIEW` on iPad landscape screens (`min 64px` touch targets, no overlapping overlays during active animations). Output ONLY the layout/UI components or diffs being updated.

## 1. Viewport Hierarchy (iPad Landscape)
* **Safe Area & No Clutter:** Keep each screen focused on one primary task. Reserve generous spacing between interactive elements and prevent accidental browser pinch/scroll or unintended story skips during animations.

## 2. Screen Layouts
* **`MAP_VIEW` (TileBoard Screen):**
  * **Top Bar (~10% height):** Chapter/expedition title, objective counter, mini party status badges, shared resource counter (when active), and Camp/Retreat + Save/Settings triggers.
  * **Center Grid (~70% height):** Centered responsive `TileBoard` grid with clear tile gaps, active/available glow states, and smooth Party Token movement.
  * **Bottom Storyteller & Action Bar (~20% height):** Displays `storytellerHook`, up to 2 `recommendedStats` icon badges, and a prominent two-step **"Flip & Explore"** CTA button when a tile is selected.
* **`ENCOUNTER_VIEW` (Pokémon-Style Stage + Storyteller + Dice/Math):**
  * **Top Bar (~10% height):** Encounter title, target HP/shield indicators, and Storyteller scroll toggle.
  * **Upper/Middle Stage (~45% height):** Active hero puppet on the left, target/enemy puppet on the right, remaining party members in a compact bench strip (supporting tag-in/assist selection), and centered `DiceRoller` / equation readout.
  * **Bottom Storyteller & Controls (~45% height):** Readable Storyteller prose block with tone cues paired with large action cards or the 3-choice math answer buttons (`14 + 3 = ?` style).
* **`CAMP_VIEW` (Rest, Gear & Save):**
  * **Left Zone:** Camp backdrop and 1–4 party members with HP/resource status.
  * **Right Zone:** Large mode tabs for Rest & Save, Equip/Transfer Items, and Progression/Badges.

## 3. Entry Flow (decided with David 2026-12-13; replaces the single TITLE_VIEW of PR 25)
`COVER_VIEW → LIBRARY_VIEW → SHEET_VIEW → CAMP_VIEW → map`. Built in 3 PRs: (1) cover + library, (2) character sheet, (3) camp.

* **`COVER_VIEW` (Taleverse cover, app-level, not cartridge-themed):**
  * App cover art (`public/cover/` asset; fallback = animated gradient + drifting star motes), "Taleverse" logo, subtitle "Roll & Tell Adventures", one large **Enter** CTA (>=64px). First tap calls `unlockAudio()` (game_feel_spec).
  * **Continue** shortcut under Enter, only when any save exists. The button continues the most recent save (any cartridge) and shows its hero names + story `shortTitle`; a small "Switch" link opens a save-card picker (party puppets, story, chapter, last played) for other players' saves.
  * **Global settings** (top-right, the only place): sound on/off, lower sound while reading, table math-mode default. Persist in `adv:settings`; affect the whole game.
  * Version tag (`package.json` version) bottom-left inside safe-area insets.
* **`LIBRARY_VIEW` (choose a story):** Horizontally swipeable row of "storybook covers", one per cartridge: cover (`coverImageId`, fallback = theme-colour gradient), `title`, `ageRecommendation`, one-line description; compact labels use `shortTitle` (DESIGN §7). Broken cartridges greyed with a details toggle. Picking a book: no saves -> `SHEET_VIEW`; saves -> choice of **Continue** (save cards for this cartridge) or **New Adventure** (never deletes). Delete a save here with two-step confirm. Uncharted shown on a save once unlocked. Back -> cover.
* **`SHEET_VIEW` (character builder, layout A "hero card + stat gems", chosen by David 2026-12-13):** Party tabs on top (mini puppet + name, "+ Add hero", two-step remove). Opens on ready-made hero cards (one tap picks a preset; "Customize" opens the sheet). Sheet = two columns:
  * **Left, hero card** (trading-card style, cartridge accent border, secondary-colour gradient): big puppet with idle breathing, name + dice reroll, "origin · role", badges for vitality (heart) and focus pool (star) using `theme.vitalityLabel`/`focusPoolLabel` (no armor badge until the engine has one), quirk line.
  * **Right, parchment panel:** origin and role as big >=64px chips with their `iconId` (fallback: first letter), "N points left" pill, six stat gems in a 3x2 grid, each bordered in `stats[k].colorHex`, showing icon, `label`, big value and >=64px -/+.
  * Footer row (never overlapping): companions selector + **Start adventure** -> `CAMP_VIEW`.
* **`CAMP_VIEW` campfire (decided with David 2026-12-13):** Replaces the plain hub scene look. Night backdrop, animated campfire (CSS flames, crackle SFX via soundEngine, reduced-motion = static glow), party + companion puppets seated around it, each with name and vitality/focus badges; a hero with an unspent level shows a glowing "Lv N!" tag. Right panel has two modes (David 2026-12-13): **Camp** (no hero selected): Rest & Save, Sticker album. **Hero** (tap a puppet; it gets a highlight ring): the hero's full page: puppet mini, name, level + Level up button when ready (inline LevelUpPanel for this hero), vitality/focus current/max bars, six stat gems (read-only), Pack items (tap -> give to another hero, existing engine actions), Equipped items (view only, no equip rules); a close button returns to Camp. Bottom of both modes: big **Set out** CTA. Bottom: Storyteller read-aloud scroll.
  * **Three entries:** (1) *New adventure*: heroes walk in and sit one by one (~400ms stagger), scroll shows the chapter's `campIntro` (DESIGN §7; fallback = chapter title), **Set out** enters the chapter as today. (2) *Load save*: party already seated, scroll shows a recap line ("Last time: <chapter title> · <scene title>"), Rest is disabled (recap camps never heal), **Set out** resumes the exact saved position. (3) *Between chapters* (real hub checkpoint): arrival plays a heal sparkle (engine already rests the party at hubs), level-up hint, **Set out** continues.
  * In-game top bar keeps only the menu button (back to cover); the in-game sound toggle is removed (global settings live on the cover only).
* **Viewport (all four):** `layout_priority_spec`: `100dvh`, safe-area insets, `clamp()`, no horizontal overflow; >=64px targets.

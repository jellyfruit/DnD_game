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
* **`TITLE_VIEW` (Launch Screen, decided 2026-12-13):** Replaces the card-grid `CartridgeSelector` as the first screen. One focus: enter the story.
  * **App name:** "-verse" style, read as `Taleverse: <cartridge title>` (like "Spider-Verse: …"): app name on a small line ending in a colon, directly above the cartridge title (shell branding, stored once in `src/ui-text/en.ts`, never in engine code). Subtitle: "Roll & Tell Adventures".
  * **Stage (~60% height):** Gradient from the focused cartridge's `accentColorHex`/`secondaryColorHex`/`parchmentTintHex` (fallback when `coverImageId` has no asset), cartridge `title` as the heading, puppets with 2.4s idle breathing and tap micro-wobble (game_feel_spec). Puppets = latest save's party, else the cartridge `presets`. Honour `prefers-reduced-motion`.
  * **Primary CTA:** One ≥64px button. Latest save for this cartridge exists → "Continue Adventure" + one-line summary (hero names · chapter) → `continueSlot`; else "Start Adventure" → party builder. On press: `unlockAudio()` (PR 23 soundEngine) then a 600ms page-turn transition (fade only under reduced motion).
  * **Cartridge strip:** One compact chip per cartridge (accent dot + short title, no description). Tapping re-themes the stage. Broken cartridges show greyed; diagnostics live in the corner menu.
  * **Corner menu (top-right, safe-area inset):** 🔊 sound on/off (`setMuted`); 📖 lower sound while reading (toggle for Storyteller ducking, default on); ➗ table-wide math mode default (applied to new heroes; heroes can still override in the party builder); 📚 saved adventures (continue / Uncharted when unlocked / delete with two-step confirm); 🧭 Uncharted (only after the campaign is completed, or `?unlock`); ✚ New Adventure (goes to the party builder and never deletes saves). Settings persist in local storage.
  * **Version tag:** `package.json` version (+ focused cartridge `version`) in small muted text, bottom-left inside `env(safe-area-inset-*)`.
  * **Viewport:** Follows `layout_priority_spec` (PR 24): `100dvh`, safe-area insets, `clamp()` sizes, no horizontal overflow; on short/narrow screens the stage shrinks first, CTA and strip stay visible.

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

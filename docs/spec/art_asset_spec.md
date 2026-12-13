# ART ASSET & 2.5D PUPPET RIGGING SPEC (Token-Lean)

> **Instruction for Claude Code:** Implement a genre-agnostic art asset loader and 2.5D layered puppet renderer (`PuppetRig`) driven by each cartridge's asset map. Use safe missing-asset fallbacks so playtesting never breaks when art files are pending.

---

## 1. Unified Canvas & Anchor Rules
* **Square Transparent PNGs:** All character/monster puppet parts and props must be exported on a uniform square canvas (e.g., `512x512` or `1024x1024` px, transparent background).
* **Shared Pivot / Foot Anchor:** Every part layer sits on the **same full-canvas coordinates** with the character's feet aligned to a consistent baseline (e.g., `y = 88%` of canvas height). Stacking parts at `(0, 0)` within the rig container automatically aligns anatomy without manual per-part offsets.
* **Scene Backgrounds & Tiles:** Landscapes and map tiles use high-clarity, low-clutter artwork styled via cartridge theme tokens so foreground puppets and interactive tiles stay visually distinct.

---

## 2. 2.5D Layered Puppet Mount (`PuppetRig`)
Render characters and monsters as stacked layers instead of heavy sprite sheets:
* **Base Layers:** `body` (torso/limbs), `head` (head silhouette), `expression` (`idle` | `happy` | `determined` | `surprised` | `tired`), and optional `prop` (weapon, staff, lantern, shield, or tool).
* **Motion & Expression Mapping:** Engine motion presets (`lunge`, `shield_up`, `cast_channel`, `sneak`, `investigate`, `cheer`, `stumble`) drive transforms/tweens on the rig container and swap `expression` keys cleanly without hardcoding genre names.
* **Facing Direction:** Support horizontal flip (`scaleX: -1` or `1`) based on stage side (left party side vs. right target/enemy side) while keeping text/badges upright.

---

## 3. Missing-Asset Fallback (Zero Broken Images)
* **Image Load Failure / Unmapped Key:** Attach `onError` handlers and asset-map lookups so any missing or unloaded image renders a clean, themed fallback card/shape (using cartridge primary/accent colors, a short label, and an icon badge)—never a broken `<img>` icon or runtime error.
* **Cartridge-Scoped Paths:** Resolve asset keys relative to the active cartridge's asset directory (`/modules/<cartridgeId>/assets/...`) so swapping cartridges swaps all visuals cleanly.

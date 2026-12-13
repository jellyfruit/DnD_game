## **8\. Implementation Roadmap (For Claude Code)**

Execute in 4 sequential phases, keeping all genre-specific strings and rules inside src/modules/ data files:

* **Phase 1: Engine Core, Cartridge Loader & Party Builder**  
  * Build src/engine/moduleLoader.ts (cartridge loading, schema/reference validation, missing-asset fallback helpers, and optional cross-cartridge hero import) and src/engine/diceEngine.ts (d20 normal/advantage/disadvantage, stat modifiers, assist/item/fatigue rules, and 3-choice distinct math quiz & auto-calc).  
  * Build src/engine/saveManager.ts (versioned & per-cartridge scoped localStorage persistence \+ migration/sanitization) and the **Cartridge Selector** \+ **1–4 Hero Party Builder** (Preset Archetypes, Randomizer, Custom Name \+ Origin/Role \+ 5 Bonus Points, Solo NPC Companions, per-hero Math Mode).  
* **Phase 2: Dual-Zone Stage, Data-Driven Puppets & VFX**  
  * Build the Top 65% **Face-Off Stage** (Active Hero vs. Target, Party Dock with Switch/Assist/Pass Item, Interactive Hotspots) and Bottom 35% collapsible **Storyteller Scroll** with Cues and non-combat beat support.  
  * Implement layered SVG CharacterPuppet driven by PuppetMotionId and VfxPresetType (projectile\_arc, radial\_burst, status\_float, screen\_shake), placeholder asset fallbacks, iPad touch ergonomics, and gesture-unlocked Web Audio.  
* **Phase 3: First Fantasy Cartridge (fantasy-starbell) & Safe Hub**  
  * Author src/modules/fantasy-starbell/ (manifest.json, ruleset.json, items.json, stickers.json, campaign.json, uncharted.json) with a complete playable main campaign, clue encounter, and hub checkpoints.  
  * Wire d20 rolling, 3-choice arithmetic quizzes, localStorage save slots, Safe Hub recovery/gear/XP growth, and the Sticker Album.  
* **Phase 4: Replayable Expedition Mode (uncharted) & Multi-Genre Verification**  
  * Implement src/engine/expeditionEngine.ts (mist grid generation, tile-flip reveal, region completion bonuses, shared supply & safe extraction vs. emergency retreat, vanguard fatigue rotation, world modifiers, two-layer shield bosses, and 3-part Storyteller prose composer).  
  * Author a second sample cartridge (e.g., detective-clocktower or scifi-nebula) without modifying src/engine/ or src/components/stage/ to verify true data-driven portability.


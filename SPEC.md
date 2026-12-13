# **Project Specification (SPEC.md): Data-Driven Co-Op Adventure Engine & Story Cartridges**

## **1\. Platform Vision & Core Architecture**

* **System Identity:** A reusable, genre-agnostic **Data-Driven Tabletop Adventure Engine** optimized for **iPad Landscape** (4:3 / 16:9 touch PWA), designed for **children aged 7+** playing solo or in a **1–4 hero party** alongside an adult **Storyteller**.  
* **Engine vs. Content Separation Mandate:**  
  * **The Platform Engine (src/engine/, src/components/stage/, src/store/)** is strictly genre-neutral. It must **never** hardcode fantasy-only nouns, rules, or visuals (such as assuming all adventures have Wizard classes, Mana, Torches, or Dungeons).  
  * **Story Cartridges (src/modules/\<module-id\>/)** are self-contained, hot-pluggable data and asset packages that deliver distinct campaigns across genres—such as **Fantasy (DnD-inspired)**, **Sci-Fi**, **Detective / Mystery**, **Post-Apocalyptic Survival**, **Gothic Micro-Horror (kid-friendly)**, and **Mythology**.  
  * **Story as Data:** New genres, campaigns, characters, enemies, items, stickers, and replayable expedition rules are authored as structured JSON/TypeScript data plus visual/audio assets—without rewriting core engine mechanics.

## **2\. Story Cartridge Structure & Module Loader**

### **2.1 Cartridge Directory Layout**

Every story expansion is packaged as a self-contained cartridge under src/modules/\<moduleId\>/:

```
src/modules/<moduleId>/
├── manifest.json       # Metadata, age rating, theme palette, terminology & UI labels
├── ruleset.json        # Six-stat aliases, origins/ancestries, roles/classes, tags, archetypes
├── entities.json       # Enemies, NPCs, puzzles, multi-layer shields, encounter templates
├── items.json          # Weapons, gear, clues, consumables, stickers & badges
├── campaign.json       # Main campaign chapters, scenes, safe-hub checkpoints, clue mysteries
├── uncharted.json      # Post-completion replayable mode: tile pool, regions, modifiers, prose bank
└── assets/             # Layered puppet parts, backgrounds, tokens, VFX sprites, audio cues

```

### **2.2 Cartridge Loader & Schema Validator (src/engine/moduleLoader.ts)**

* **Discovery & Registry:** Registers available cartridges at startup and supports loading a selected cartridge into active memory without mutating other saved campaigns.  
* **Validation on Load:** Validates required cross-references before gameplay starts (e.g., every nextSceneId exists, every enemyOrTarget ID resolves in entities.json, every item ID resolves in items.json, every realm\_boss defines valid shield layers, and every origin/role points to valid UniversalStatKey entries).  
* **Safe Fallback Handling:** If an optional asset or prose fragment is missing during development, the loader substitutes a clear placeholder token and logs a diagnostic warning rather than crashing the iPad session.  
* **Cross-Cartridge Traveler Option (Optional):** Players may either create a **Native Hero** using the active cartridge's ruleset.json or import a **Time-Traveling Hero** from another completed cartridge—preserving core stat progression and stickers while mapping equipment/role visuals to the new world.

## **3\. Theme Mapping, Universal Six Stats & Terminology Abstraction**

### **3.1 Terminology & Theme Dictionary (manifest.json)**

Each Story Cartridge provides a ThemeConfig dictionary that renames core platform concepts and sets visual styling:

| Engine Concept | Fantasy Cartridge | Sci-Fi Cartridge | Detective Cartridge | Survival Cartridge |
| :---- | :---- | :---- | :---- | :---- |
| **Origin Slot (originLabel)** | Ancestry / Race | Homeworld / Origin | Background / Trait | Faction / Upbringing |
| **Role Slot (roleLabel)** | Class | Crew Role | Specialist Style | Survival Role |
| **Primary Pool (vitalityLabel)** | HP (Health) | Hull / Vitality | Composure | Stamina / Health |
| **Secondary Pool (focusPoolLabel)** | Spell / Energy | Reactor Charge | Deduction Focus | Ration / Grit Charge |
| **Expedition Resource (supplyLabel)** | Torchlight | Oxygen / Power Cells | Clocktower Time | Lantern Oil / Rations |
| **Safe Hub (hubLabel)** | Base Camp | Docking Bay | Detective Agency | Safe House |

### **3.2 Universal Six Attributes (UniversalStatKey) with Genre Aliases**

All dice checks, modifier calculations, arithmetic quizzes, and level-up rules operate on six universal engine keys (might, agility, grit, logic, sense, charm). Each cartridge supplies display labels, short badges, and icon IDs:

| Universal Key | Fantasy Alias | Sci-Fi Alias | Detective Alias | Survival Alias |
| :---- | :---- | :---- | :---- | :---- |
| might | Strength (STR) | Brawn / Thrusters | Physique | Force / Hauling |
| agility | Dexterity (DEX) | Piloting / Reflex | Stealth / Chase | Evasion / Nimbleness |
| grit | Constitution (CON) | Shielding / Endure | Resolve | Toughness / Weather |
| logic | Intelligence (INT) | Hacking / Science | Deduction / Forensics | Engineering / Craft |
| sense | Wisdom (WIS) | Sensors / Radar | Observation / Clues | Alertness / Scavenging |
| charm | Charisma (CHA) | Diplomacy / Command | Interrogation / Wit | Negotiation / Morale |

### **3.3 Modifier Table & 5-Point Hero Customization**

* **Attribute-to-Modifier Formula:**  
  1. 8–9 ![][image1] \| 10–11 ![][image2] \| 12–13 ![][image3] \| 14–15 ![][image4] \| 16–17 ![][image5] \| 18 ![][image6]  
* **Creation Modes (1–4 Heroes; Solo Play Adds NPC Companions):**  
  1. **Preset Archetypes:** Ready-to-play heroes tailored to the active cartridge.  
  2. **One-Tap Randomizer:** Rolls a randomized Origin \+ Role \+ Name \+ Quirk with instant re-roll.  
  3. **Custom Builder:** Custom name, visual palette/accessory, Origin \+ Role selection (auto-populating recommended baseline stats 8–15), **5 Free Bonus Points** to distribute (\+ / \- with a per-stat cap of 18 and floor at baseline), plus individual **Math Quiz vs. Auto-Calc** toggle.


## **6\. Engineering Guardrails, Edge Cases & iPad Runtime Rules**

### **6.1 Engine Decoupling & Non-Combat Scene Boundaries**

* **Zero Genre Hardcoding in Core:** src/engine/, src/components/stage/, and src/store/ must never reference genre-specific nouns, stat aliases, item IDs, or biome names. All labels, icons, colors, and rules resolve through StoryCartridge data and UniversalStatKey.  
* **Non-Combat & Narrative Beat Support:** Scenes without a targetEntity or combat choices are first-class citizens. Non-check story beats, clue discoveries, and hub actions transition cleanly without requiring a dummy enemy or dice roll.

### **6.2 Save Versioning, Isolation & Migration**

* **Versioned & Isolated Saves:** Every SaveSlotState includes schemaVersion, cartridgeId, and cartridgeVersion. Save slots are scoped per cartridgeId so switching cartridges never pollutes another campaign's party, stash, or expedition grid (except via explicit **Cross-Cartridge Traveler** import).  
* **Forward-Compatible Migration:** On load, a migrateSaveSlot(raw) helper normalizes missing fields to safe defaults and sanitizes references against the currently loaded StoryCartridge (removing stale item/sticker IDs gracefully instead of crashing).

### **6.3 Party, Check & Math Quiz Edge Cases**

* **Party & Assist Rules:** Active hero can be switched freely before rolling a check; each non-active hero may contribute at most **1 assist** per check (capped at \+2 total assist bonus or **Advantage** when designated as an assist action), and quickSlots enforce a strict maximum of 2 items per hero (overflow items route to sharedStash or trigger a swap prompt).  
* **Vitality Floor & Fail-Forward:** Hero vitality floors at 1 during story checks (Math.max(1, vitality \- cost)) so kids are never soft-locked; if all heroes hit 1 vitality in an expedition, trigger **Emergency Retreat** cleanly.  
* **Math Quiz Distractor Rules:** For any equation base \+ modifier \= target, generate **3 distinct options** (target plus 2 non-duplicate distractors within \[-3, \+3\] of target, clamped to \>= 0). Wrong answers trigger a gentle shake and prompt retry without reducing vitality or blocking progression.

### **6.4 Missing Asset Fallbacks & Cartridge Validation**

* **Missing Asset Fallbacks:** Every puppet part, backdrop, item icon, sticker, and audio cue resolves through an asset resolver that renders a clean labeled/colored placeholder graphic on image error and no-ops silently on missing or failed audio files.  
* **Strict Cartridge Validation:** moduleLoader.ts runs structural and cross-reference checks on load, surfacing a clear developer/Storyteller diagnostic banner if broken scene links, unknown IDs, or invalid stat keys are detected.

### **6.5 iPad Touch & Audio Unlock Guardrails**

* **Touch Ergonomics:** Enforce touch-action: manipulation on interactive controls, disable accidental text selection/callout menus on stage elements and puppets, keep touch targets \>= 48px, and ensure name inputs scroll cleanly above the iPad on-screen keyboard alongside a **Random Name** button.  
* **Web Audio Unlock:** Initialize and resume the AudioContext on the first pointer/touch gesture, queuing or safely skipping audio cues prior to first interaction without throwing unhandled promise rejections.


## **Spec Index — load on demand (拆分於 2026-12-13，內容未刪減，章節編號不變)**

Read this core file first. Open ONLY the file for the task at hand; do not read the rest.

| § | File | Read when |
| :-- | :-- | :-- |
| 4 | `docs/spec/04-stage-vfx.md` | Stage layout, puppet motions, VFX presets |
| 5.1–5.2 | `docs/spec/05-mechanics.md` | d20 checks, math quiz, mini-mechanics |
| 5.3 | `docs/spec/05c-uncharted-mode.md` | Phase 4 replayable expedition (uncharted.json) |
| 7 | `docs/spec/07-types.md` | Almost never: the verbatim copy lives in `src/types/engine.ts` section A — read that file instead |
| 8 | `docs/spec/08-roadmap.md` | Phase scope / what to build in a given phase |
| 9 | `docs/spec/09-map-engine.md` | TileBoard: unified tile-flip map for campaign + Uncharted (§9.1–9.6) |
| feel | `docs/spec/game_feel_spec.md` | ONLY for game-feel/animation/audio work: touch spring, tile-flip/dice/battle timings, procedural Web Audio |
| art | `docs/spec/art_asset_spec.md` | ONLY for art/puppet/asset work: PuppetRig layers, canvas/anchor rules, missing-asset fallback |
| layout | `docs/spec/ui_layout_spec.md` | ONLY for screen/layout work: entry flow (COVER/LIBRARY/SHEET), MAP_VIEW, ENCOUNTER_VIEW, CAMP_VIEW iPad landscape zones |
| layout-priority | `docs/spec/layout_priority_spec.md` | ONLY for responsive work: iPad landscape primary; desktop max-width; mobile 100dvh/safe-area/no overflow |

Sections 1, 2, 3 and 6 stay in this file.

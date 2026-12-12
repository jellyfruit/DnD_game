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

## **4\. Dual-Zone iPad Stage, Data-Driven Motions & VFX Presets**

### **4.1 Dual-Zone Landscape Layout (1194 x 834 Baseline)**

* **Top 65% — Magical Face-Off Stage:**  
  * **Scene Backdrop & Interactive Hotspots:** Genre-styled background with 2–4 tappable hotspots (xPercent, yPercent) that trigger curious animations/sounds while the Storyteller reads.  
  * **Pokémon-Style Center Face-Off:** Active Hero on the left-center facing the Encounter Target (enemy, hazard, lock, or mystery object) on the right-center, with HP/pool bars, active status tokens, and multi-layer shield meters.  
  * **Side / Bottom Party Dock:** Shows remaining 1–3 heroes with **Switch Active Hero**, **Party Assist** (grants bonus or Advantage with a visual aid beam), and **Pass Item** (hands a quick-slot item to the Active Hero).  
* **Bottom 35% — Collapsible Storyteller Scroll:**  
  * Displays rich children's fantasy/genre novel prose, inline keyword badges, **Storyteller Cues** (tone, action\_prompt, sound\_effect), and large touch choice buttons showing the required **Stat Badge** and difficulty stars.

### **4.2 Standardized Puppet Motions & Data-Driven VFX Presets**

Scenes and choices reference standardized motion verbs and VFX presets so any cartridge can drive animations purely through data:

* **Puppet Motion Verbs (PuppetMotionId):** idle, lunge, cast\_channel, shield\_up, sneak, investigate, celebrate, stumble.  
* **VFX Presets (VfxSpec):**  
  * projectile\_arc: Launches a colored/icon projectile along a curve from source to target (fireball, laser bolt, magnifier beam, grappling line).  
  * radial\_burst: Expands a ring/spark burst around a character or target (spell sigil, EMP pulse, clue flash, heal aura).  
  * status\_float: Floats an expressive icon above a character/target (music note, question mark, heart, gear, lightning, Zzz).  
  * screen\_shake: Applies directional micro-shake to the stage (intensity: 'light' \| 'medium' \| 'heavy').

## **5\. Core Mechanics, Pluggable Mini-Modules & Replayable Mode**

### **5.1 d20 Checks, Advantage/Disadvantage & Dual-Mode Arithmetic Quiz**

* **Check Formula:** ![][image7]  
* **Advantage & Disadvantage:** Rolls **2 d20 dice** simultaneously; highlights the **higher** die for Advantage or **lower** die for Disadvantage.  
* **Critical Faces:** Raw 20 triggers a **Miracle Triumph** bonus; raw 1 triggers a **Silly Mishap** animation even if modifiers pass the DC.  
* **Arithmetic Verification (MathAssistMode):**  
  * math\_quiz (Default for 7+): Displays the equation without the sum (e.g., 13 \+ 2 \= ?) and 3 large answer choices (1 exact sum \+ 2 close distractors). Correct selection reveals \>= DC and plays the action VFX; first-try accuracy awards **\+1 Focus Star** (3 stars \= free d20 reroll). Wrong choices gently shake for a retry without penalizing story flow.  
  * auto\_calc: Animates modifiers into the total automatically for younger players or story-focused runs.

### **5.2 Pluggable Mini-Mechanics Across Cartridges**

1. **Face-Off Check Encounter:** Standard hero-vs-target d20 check, assist/item passing, and fail-forward progression.  
2. **Cooperative Clue Board (*Outfoxed\!*\-style):** Party members use varied attributes (logic, sense, charm, etc.) to uncover clues and eliminate suspects/locks before resolving a mystery.  
3. **Tile-Flip Exploration & Region Completion (*Carac* / *Carcassonne*\-style):** Face-down biome tiles reveal encounters, shrines, caches, or portals; clearing all tiles in a named mini-region awards a **Region Cleared Bonus**.  
4. **Safe Hub Checkpoints & Sticker Album (*Zombie Kidz Evolution*\-style):** Auto-saves to localStorage, restores vitality/pools, equips gear, spends XP, and collects persistent **Stickers**.

### **5.3 Post-Campaign Unlock: Replayable Expedition Mode (uncharted.json)**

Completing a cartridge's Main Campaign unlocks its **Replayable Expedition Mode** (with an optional settings override for testing), supporting both **Legend Party** (imported campaign heroes/stickers) and **Fresh Recruits** runs:

* **Mist-Shrouded Tile Grid:** Generates a 6x4 or 7x5 grid from a starting Safe Hub tile with biome edge hints; players collect 2–3 Relic/Clue tiles to unlock the **Realm Guardian** tile.  
* **Map Rendering:** The grid is drawn by the universal `MapBoard` in `grid` mode (§9.3); main campaign chapters use `route` mode (§9.2).  
* **Shared Supply & Safe Extraction vs. Emergency Retreat:** Revealing new tiles spends 1 unit of the cartridge's expedition supply (torchlight / supplyLabel); hitting 0 applies **Pitch/Low-Supply Disadvantage**. Players may **Safely Extract** to bank all XP, currency, and loot, or suffer **Emergency Retreat** (keeping XP and stickers while losing unbanked loot).  
* **Vanguard Fatigue Rotation:** Acting as the lead hero for 2 consecutive tiles applies **Winded** (\-1 to checks) until resting on the bench for 1 tile or using a recovery item.  
* **Randomized World Modifiers & Two-Layer Shield Bosses:** Each run draws 1–2 world modifiers that shift stat bonuses, advantage/disadvantage rules, and prose atmosphere. Bosses feature **2 shield layers** that deflect mismatched attacks and call for specific attributes/tags or teammate swaps to crack, followed by **3-Part Modular Storyteller Prose** (atmosphereLead \+ encounterDetail \+ storytellerCue).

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

## **7\. Core TypeScript Interfaces (src/types/engine.ts)**

```
export type UniversalStatKey = 'might' | 'agility' | 'grit' | 'logic' | 'sense' | 'charm';
export type MathAssistMode = 'math_quiz' | 'auto_calc';
export type PuppetMotionId =
  | 'idle'
  | 'lunge'
  | 'cast_channel'
  | 'shield_up'
  | 'sneak'
  | 'investigate'
  | 'celebrate'
  | 'stumble';

export type VfxPresetType = 'projectile_arc' | 'radial_burst' | 'status_float' | 'screen_shake';

export type TileArchetype =
  | 'hub_start'
  | 'encounter_trial'
  | 'puzzle_shrine'
  | 'treasure_cache'
  | 'blessing_site'
  | 'relic_clue'
  | 'shortcut_portal'
  | 'guardian_boss';

export type StatBlock = Record<UniversalStatKey, number>;

export interface StatDefinition {
  key: UniversalStatKey;
  label: string;
  shortCode: string;
  iconId: string;
  colorHex: string;
}

export interface OriginDefinition {
  id: string;
  name: string;
  summary: string;
  statAdjustments: Partial<StatBlock>;
  grantedTags: string[];
  iconId: string;
}

export interface RoleDefinition {
  id: string;
  name: string;
  summary: string;
  recommendedStats: StatBlock;
  baseVitality: number;
  baseFocusPool: number;
  grantedTags: string[];
  defaultMotion: PuppetMotionId;
  iconId: string;
}

export interface CartridgeThemeConfig {
  originLabel: string;
  roleLabel: string;
  vitalityLabel: string;
  focusPoolLabel: string;
  supplyLabel: string;
  hubLabel: string;
  accentColorHex: string;
  secondaryColorHex: string;
  parchmentTintHex: string;
}

export interface CartridgeManifest {
  id: string;
  version: string;
  title: string;
  genreTag: string;
  ageRecommendation: string;
  description: string;
  coverImageId: string;
  theme: CartridgeThemeConfig;
  stats: Record<UniversalStatKey, StatDefinition>;
}

export interface VfxSpec {
  preset: VfxPresetType;
  colorHex: string;
  iconId?: string;
  shakeIntensity?: 'light' | 'medium' | 'heavy';
}

export interface StoryCue {
  type: 'tone' | 'action_prompt' | 'sound_effect';
  text: string;
}

export interface ItemDefinition {
  id: string;
  name: string;
  category: 'weapon' | 'gear' | 'consumable' | 'clue_item';
  equipSlot?: 'main_hand' | 'off_hand' | 'trinket';
  description: string;
  iconId: string;
  statBonuses?: Partial<StatBlock>;
  advantageTags?: string[];
  restoresVitality?: number;
  restoresFocusPool?: number;
  restoresSupply?: number;
}

export interface StickerDefinition {
  id: string;
  title: string;
  description: string;
  iconId: string;
}

export interface ShieldLayerSpec {
  id: string;
  name: string;
  counterStats: UniversalStatKey[];
  counterTags?: string[];
  hp: number;
  maxHp: number;
  isBroken: boolean;
}

export interface ChoiceSpec {
  id: string;
  label: string;
  stat?: UniversalStatKey;
  dc?: number;
  requiredTag?: string;
  grantsClueId?: string;
  breaksShieldLayerId?: string;
  motion: PuppetMotionId;
  vfx: VfxSpec;
  successNextSceneId: string;
  failNextSceneId?: string;
  failVitalityCost?: number;
}

export interface HotspotSpec {
  id: string;
  xPercent: number;
  yPercent: number;
  label: string;
  motion: PuppetMotionId;
  vfx: VfxSpec;
}

export interface SceneSpec {
  id: string;
  chapterId: string;
  title: string;
  backdropId: string;
  isHubCheckpoint?: boolean;
  clueMystery?: {
    targetName: string;
    cluesNeeded: number;
    discoveredClueIds: string[];
  };
  shieldLayers?: ShieldLayerSpec[];
  proseParagraphs: string[];
  cues: StoryCue[];
  hotspots: HotspotSpec[];
  targetEntity?: {
    id: string;
    name: string;
    visualId: string;
    vitality: number;
    maxVitality: number;
    mood: 'hostile' | 'wary' | 'mysterious' | 'friendly';
  };
  choices: ChoiceSpec[];
}

export interface HeroInstance {
  id: string;
  sourceCartridgeId: string;
  name: string;
  originId: string;
  roleId: string;
  isCompanion: boolean;
  level: number;
  xp: number;
  baseStats: StatBlock;
  bonusAllocated: StatBlock; // Total sum <= 5
  vitality: number;
  maxVitality: number;
  focusPool: number;
  maxFocusPool: number;
  consecutiveLeadTiles: number; // >= 2 triggers Winded (-1)
  isWinded: boolean;
  tags: string[];
  quirk: string;
  mathMode: MathAssistMode;
  focusStars: number;
  quickSlots: ItemDefinition[]; // Max 2 per hero
  equipped: {
    main_hand?: ItemDefinition;
    off_hand?: ItemDefinition;
    trinket?: ItemDefinition;
  };
  visuals: {
    primaryColorHex: string;
    secondaryColorHex: string;
    crestId: string;
  };
}

export interface WorldModifierSpec {
  id: string;
  title: string;
  summary: string;
  atmosphereLead: string;
  statAdjustments?: Partial<StatBlock>;
  advantageStats?: UniversalStatKey[];
  disadvantageTags?: string[];
}

export interface ExpeditionTile {
  tileId: string;
  row: number;
  col: number;
  regionId: string;
  regionName: string;
  biomeHintId: string;
  archetype: TileArchetype;
  isRevealed: boolean;
  isCleared: boolean;
  sceneId: string;
  unbankedItems?: ItemDefinition[];
}

export interface StoryCartridge {
  manifest: CartridgeManifest;
  origins: OriginDefinition[];
  roles: RoleDefinition[];
  items: ItemDefinition[];
  stickers: StickerDefinition[];
  worldModifiers: WorldModifierSpec[];
  chapters: { id: string; title: string; sceneIds: string[] }[];
  scenes: Record<string, SceneSpec>;
  unchartedConfig: {
    rows: number;
    cols: number;
    relicsRequired: number;
    startingSupply: number;
    maxSupply: number;
    regions: { id: string; name: string; biomeHintId: string }[];
    proseFragments: {
      encounterDetails: Record<TileArchetype, string[]>;
      cues: string[];
    };
  };
}

export interface SaveSlotState {
  schemaVersion: number;
  slotId: string;
  cartridgeId: string;
  cartridgeVersion: string;
  mode: 'campaign' | 'uncharted';
  campaignCompleted: boolean;
  party: HeroInstance[];
  activeHeroId: string;
  sharedStash: ItemDefinition[];
  unbankedLoot: ItemDefinition[];
  supply: number;
  maxSupply: number;
  relicsFound: number;
  relicsRequired: number;
  clearedRegionIds: string[];
  currentSceneId: string;
  lastHubSceneId: string;
  expeditionGrid?: ExpeditionTile[][];
  activeTileId?: string;
  activeModifiers?: WorldModifierSpec[];
  unlockedStickerIds: string[];
}

```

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

## **9\. Universal Map Engine: Route Map & Tile-Flip Grid (Addendum, 2026-12-12)**

> Merged from David's SPEC addendum. Keep the core engine strictly genre-agnostic: all map visuals, labels and node types come from the active Story Cartridge JSON. Where this section leaves a gap, docs/DESIGN.md §12 fills it.

### **9.1 Design Goals & Architectural Separation**

The Map System is a **single, reusable engine component (`MapBoard`)** that renders one of two layout modes, chosen by the active Story Cartridge:

1. **Chapter Route Mode (`route`):** A storybook journey map for main campaign chapters (nodes connected by paths, footprints/progress markers, subtle mist over locked nodes, explicit camp/hub nodes).
2. **Tile-Flip Exploration Mode (`grid`):** A fog-shrouded board inspired by *Carac* and *My First Carcassonne*, used by the post-campaign *Uncharted* mode (§5.3) and by optional dungeon/investigation chapters.

**Core Engine Responsibilities:**
* Render the map canvas, tap interactions optimized for iPad touch (pan/zoom where a board does not fit the screen), party token movement, mist/fog overlays, and flip/unlock animations.
* Track node/tile states (`locked` | `available` | `revealed` | `cleared`), the party position, and transitions between `MAP_VIEW` and `ENCOUNTER_VIEW` (the face-off stage + Storyteller scroll of §4) or `CAMP_VIEW`.
* Enforce expedition rules: consuming the shared expedition resource (`supplyLabel`) per revealed tile in `grid` mode, and triggering region-completion bonuses when connected tiles of the same terrain/zone are cleared.

**Story Cartridge Responsibilities (data only):** layout type, background texture/color tokens, node/tile definitions, icons, Storyteller map narration snippets, and the target `encounterId` or `campId` of each node.

### **9.2 Chapter Route Mode (`layoutType: "route"`)**

* **Visual Presentation:** Illustrated parchment / star-chart / sector map defined by the cartridge theme. Nodes are positioned with normalized coordinates (`x`, `y`: 0–100) and linked by `connections: string[]`.
* **Node States:**
  * `locked`: covered by soft mist or a dashed silhouette; not tappable.
  * `available`: gentle pulsing ring; tappable to move the Party Token there.
  * `cleared`: shows a collectible stamp/checkmark badge; revisitable only when `revisitable: true` (e.g. a Camp/Hub node).
* **Storyteller Integration:** Tapping a node shows a **Map Preview Banner** at the bottom with a 1–2 sentence hook for the Storyteller to read aloud, plus **Recommended Stat Badges** so kids can see which party member fits the upcoming challenge.

### **9.3 Tile-Flip Exploration Grid (`layoutType: "grid"`)**

* **Grid Dimensions:** configurable per cartridge/tier (default 6 columns × 4 rows for iPad landscape).
* **Fog & Back-of-Tile Clues:**
  * The party starts on an already-revealed **Base Camp / Entry Tile**.
  * Unrevealed tiles (`locked` or `available`) sit face-down. Tiles adjacent to any `cleared` tile become `available` and glow softly.
  * Face-down tiles show a subtle **back-pattern clue** (`terrainHint`, e.g. `forest`, `ruins`, `crystal`, `sector_bay`, `clue_alley`) so kids and the Storyteller can guess where to explore next.
* **Flip & Resolve Flow:**
  1. Tapping an `available` tile consumes 1 unit of the cartridge's shared expedition resource and plays a **2.5D card-flip animation**.
  2. If the tile holds an encounter, puzzle or hazard, the engine transitions into `ENCOUNTER_VIEW`.
  3. When the encounter resolves, the engine returns to `MAP_VIEW`, marks the tile `cleared`, makes adjacent tiles `available`, and checks for **Region Completion**.
* **Connected Region Completion Bonus (Carcassonne-inspired):** tiles share a `regionId` or `terrainTag`. When every tile of a contiguous cluster (minimum 3 tiles) is `cleared`, the engine plays a celebratory wave across those tiles and grants a small party bonus (e.g. +1 secondary resource restore, or a bonus loot/clue draw).
* **Key / Clue Gate for the Boss Tile:** the Boss / Final Objective tile stays sealed until the party collects `requiredClues` (default 2 or 3) hidden among the grid tiles.

### **9.4 iPad Touch & Child-Friendly Visual Feedback**

* **Large Hit Targets:** every map node or grid tile has a minimum touch target of 64×64 px with clear spacing (stricter than the 48 px rule of §6.5).
* **Party Token Animation:** moving to a node or newly flipped tile glides the Party Token along the path/grid with a trail (footsteps, thruster particles … supplied by the cartridge) before entering the encounter.
* **Tactical Preview Icons (no walls of text):** each available node/tile shows up to **2 circular stat/tag icons** indicating the challenge type (Combat/Hazard, Puzzle/Clue, Treasure/Rest, Boss) without spoiling the twist.
* **Quick Camp / Retreat Button:** a persistent corner button on `MAP_VIEW` returns the party to the nearest unlocked Camp/Hub (`route`) or performs an **Early Retreat with Loot** (`grid`, = Safe Extraction of §5.3) when resources run low.

### **9.5 TypeScript Data Structures (add to src/types/engine.ts section A)**

```typescript
export type MapLayoutType = 'route' | 'grid';

export type MapNodeStatus = 'locked' | 'available' | 'revealed' | 'cleared';

export type MapNodeKind =
  | 'start'
  | 'encounter'
  | 'puzzle_clue'
  | 'treasure_boon'
  | 'camp_hub'
  | 'boss';

export interface MapNodeDefinition {
  id: string;
  kind: MapNodeKind;
  title: string;
  storytellerHook: string;        // Short atmospheric prompt read aloud before entering
  recommendedStats: UniversalStatKey[]; // Circular icon hints on the map
  iconKey: string;
  targetEncounterId?: string;     // Links to an encounter/beat definition in the cartridge
  campId?: string;                // Links to camp/hub configuration if kind === 'camp_hub'
  revisitable?: boolean;

  // Used when layoutType === 'route'
  x?: number;                     // Percentage 0-100
  y?: number;                     // Percentage 0-100
  connections?: string[];         // IDs of connected next nodes

  // Used when layoutType === 'grid'
  row?: number;
  col?: number;
  terrainTag?: string;            // Used for connected region completion bonuses
  backHintIconKey?: string;       // Subtle clue shown on the face-down tile back
  grantsObjectiveClue?: boolean;  // Counts toward unlocking the Boss tile
}

// MapBoardDefinition / MapBoardState: derived in docs/DESIGN.md §12.1 (the addendum
// defines the component props below but not the state shape).
```

### **9.6 MapBoard Component Specification (David, 2026-12-12)**

**Role & Placement:** `MapBoard` is the primary navigation screen (`MAP_VIEW`) between encounters and camp/hub screens. It stays 100% genre-agnostic: all colors, icons, terrain textures and labels come from the active Story Cartridge (`theme` + `MapBoardState`).

**Layout & Viewport (iPad landscape):**
* **Top Status Bar (10% height):** Campaign/Chapter title, party summary badges (mini avatars + vitality/focus bars), shared expedition resource counter (shown when `layoutType === 'grid'`), Objective Clue counter (e.g. `1 / 3`), and a persistent **Camp / Retreat** button.
* **Main Interactive Canvas (72% height):**
  * `route`: an SVG/Canvas path layer connecting nodes (`connections`) over the cartridge map background (`backgroundAssetKey`, or a procedural parchment/grid fallback). Nodes are placed at normalized `(x%, y%)`.
  * `grid`: a centered, responsive CSS Grid (`cols × rows`, default 6×4) of square/rounded cards (min 72×72 px on iPad) with a 3D CSS `rotateY` flip. `locked`/`available` show the back pattern + `backHintIconKey`; `revealed`/`cleared` show the front icon, terrain border and cleared stamp.
  * **Party Token:** a distinct animated pawn/badge on `partyCurrentNodeId` that interpolates (300–450 ms ease-out) whenever the party moves.
* **Bottom Storyteller Preview Banner (18% height):** tapping an `available` (or `revisitable`) node/tile once only **selects** it. The banner shows the node `title`, `storytellerHook`, up to 2 circular `recommendedStats` icons, and a large high-contrast **"Explore / Enter"** button (**"Flip Tile"** in `grid` mode). Confirming moves the token, flips the tile (grid), and transitions to `ENCOUNTER_VIEW` or `CAMP_VIEW`.

```typescript
export interface MapBoardProps {
  boardState: MapBoardState;
  party: CharacterState[];          // = HeroInstance[] in this codebase (DESIGN §12.1)
  theme: CartridgeThemeConfig;
  expeditionResource?: {
    label: string;
    iconKey: string;
    current: number;
    max: number;
  };
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;      // First tap: focuses node & updates Storyteller banner
  onConfirmTravel: (nodeId: string) => void;   // Second tap ("Enter / Flip"): moves token & launches encounter/camp
  onRequestCampOrRetreat: () => void;          // Opens Camp (route) or Early Retreat modal (grid)
}
```


[image1]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAABoUlEQVR4Xu3W3ytDYRzH8f0nuzEk5Maf4M4uuGBYS5PZhLVkmbQskR8jRW2jtTZnflwRIxGL+XGDf8HPGyWEiJsPzy50ep4tOxdP7VnPxavW8z17Tu+zndPRrZx9o9Do6IVCIKNEIaNEIaNEIVTU0sknPNPrCGxcMTO1vI9aPHyFd24HzXYvKqqqYSguhT9+yRynJkSUL7CH0XAKbb1+PlHK0RtcwzFEk8/MjDd7/yyfqOXTL7Q6x/7dmAduUQTZ1NzpQ/z4g5nxxDWK/Fpd3nn0ja+mP9NzXjRFRfYfsbB9r0kwcYN6iwtNtkFED56YjWnkXqT3yCa8+5DxYuUcFUu+wOaeQYPVrVmN0Zw+idU1ASX1zmyuRp5g9PezsXSPpC80vUfOUfRCrvzKBWobOxBK3DIzXrhGkb9HnbkHwc1rZsYT1yinLwLP1BqzzhuJKjKUYFI5Z2ZqmqPIDW9qH0Bo646Z8UDueaPJgdKySuj1+j/lv69MLY4h5nhCcxR5KpG3iUxPp3yhOUoEMkoUMkoUMkoUMkoUMkoUMkoUMkoUP1Duqvbo1bbvAAAAAElFTkSuQmCC>

[image2]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACUAAAAlCAYAAADFniADAAACF0lEQVR4Xu2V30uTURjH/U82FCVRGJggQdaFuCudpOIvhorg/JEob6hlTWEoaKllGTUnMZ1TC4TCVkSiQyu7MW+9Csy8CdQkRbGbrz4HBr7n7J3n3cXw4lx82LvvOez5nJ09z5Jef/+Py0YSH1wGlJQsSkoWJSVLQqUml/bQ0u1DWV0n6tsfY/zjtrCHSJiU9/0mcnLt0PqmEFw5gOflArJybmAwuCbsTYjU9NcjlNa2o6DMxZ4jeW3bAPILnZha/qfbb1qKTqn1BjAZ/iusGfHi3U9k2rLReG9Ul7ufhpCadgVD0+u63LTU7OoJOyH/QbHo9YVhtVoFqZ7nn2CxWHB3cE6Xm5YiSMjZ7NFdRSwixY2k+DwuKfq2Wnp86Hj4hj3z6zxUNFrxmFL+xR3Wnmbwhn6huFpDpcvNWp0XOc9ttzdqcUOpQHgfrs4RNjvMQp1DP9Q67RGCXw4FmYuKG+VxXR8xFPyBgvIGjIW2hDWefv8qkpNThOIRKerC83lcUq8+/8EtZysbiPxaNMY+/Ibt6jVUNXTrcq0vgPQMG57NbejyuKTaPH50Db8VciOoGeiKr+c5MLG4y7KZs84tLG+Eo7JZ6GLTUjQ8K+rvs9Pza7EgGXtRNRwVTewvpqTmDm7ai6Nev2kpOjVNc5lRwDPz7ZjNuAdP5tkrvef3EKalEoGSkkVJyaKkZFFSsigpWZSULEpKllPo3Ly28OIjLAAAAABJRU5ErkJggg==>

[image3]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAAB3ElEQVR4Xu2W2StEURzH5z+ZF8sk5IHy6MWLzIMl61iayS6aREYahpJlLIUYmjSM7YlsWUL2Fzz4B6wlJYSIlx+/qdHt/pJ7jJs503n41O37O/d3z6d7zulopg7eIdDQyINAQEjxgpDiBSHFC1xJTey9gqVrFgbmTklNit9LjW09grVvGbKKrRARFQPBITqwjx+TcVL+Vap76gRyyppILgWlbANr0OLcAVOVXR0p9/YTmJtHwbV5T2qs4OQyC+tJ/h3Ftb3qSE3uv0F+ZeuPjZXgN1IINjWU2mB894XUWPArKfxb5dYhqG6b9jzL60pRVWpk/RaGl66YGFw4h+Rcs2dSro070lgKijtXb0iPJsc6pOZVkRzBvSvvo1hqdPMBCmt6IM1Yw0y83uD5iNHcDu6dZ9Lci3PlGnLKm8n7CSkmiI6NIzmCJ568j2IpeaAUu/sIEtOLwLFwQWpKUXX5sYJLKclQAYPzZ6TGgl9JVdpGwNI5Q3JWfiMVFBwKHe5DUpPCLIUbOKOgDhyLl6TGihIp3PP6jBLQhUWCVqv9IvzzypRd0kjGI8xSeJLhbcKXo9yLEqnfwCz1l+DR3dC/THJf+VcptRBSvCCkeEFI8YKQ4gUhxQtCihcCUuoDEPKWtFAMr6gAAAAASUVORK5CYII=>

[image4]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAACgElEQVR4Xu2V30uTURjH958MjGKJTSayFkgK/S69yIZLmCVaJiXJsEZmVNuCyhYKNdq0MdRpRhdGWrnKRr/sprroti76/QOioqKom289B94xz3mF97wWdsZ78YF3z3POec9nz3mfYxu9/wuFho0PFAKWlCpYUqpgSamCElIj937gcCwD37ZORlfPJQzd+iKM0/jvpUbufkd9ywE0d0QRu/gUgSNDWLjIAXfFSsTHnwnjiXmV6hl9jIZdYSGeTzh+Ays21CNx+WUuFuy+ALvdDm/jHgz/kebnSEulb39FIDKIgewnISdLdPgRqwIfz6d136mcgBZLTLyA0+WGy12Bs5NvhDnSUuemf6Kx/RjbEJ+TxYhUNP0QnuVr2B+pxfqvvEJpmYdBz/wcaSmCNuPfGdItvQxGpPQ4mppGUdECrN/UzE4OnzclRdVqO9iHvcfPs2c+bxQzUtQ4arcE4Fi8BCfSD4Q8waRSUx9YGWWITzxni9OmBm5+FBbOh8ST194La4QTU/Bu7RDihF4FiK7ecZSUliPSlxVyGrbB7Ge0BHtR1xSUZlWNn7XXpkA30ne+CYtrJDNv0dAWEebT8Sn3VAlxInTmurAOVWZZ5bpZK6Rh6vgR9AFX+3awTsTnjCJz/EikcnUtTo89Yb/pe6bWTqeMH2tKio7SRv/uWS8/oxiVovdU17XMeF8y845VVO9qMSXVHkqh8+SYEJfFiFT/1deoWuuFo9gJZ9nSHMUlLtT4WnU7sLQUfcCbt++fccObxYiUdvnqQfclP56QlqJORiWfSyvXMCJlBmmpvwm17kOxSSE+V+ZV6l9hSamCJaUKlpQqWFKqYEmpgiWlCgUp9RuuNn24sVIb5AAAAABJRU5ErkJggg==>

[image5]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAACt0lEQVR4Xu2V70tTURjH959sL1pOS8UR6YsCIYuoDLKhm7kUV9NMtGHN38Y2kFJDy2KbIaZtpiRGaZLVEvr5oh8v6kXUm7KCCvoFRVFvvvUcuGOco3DPVtiV++LDvTzPc8+5n3vPeY5h7N4vLDcMfGA5oEtpBV1KK+hSWkETUufu/kT32fsorWpHyZ5mtPRexMjcF6FO4b+Xit7+jtLqDlTUH0F4+hVOTj5H/mYb1q4rQGjqpVBPLKlU79hjOPf7hXgiJyaeIn1VNgoKd2F47jOLNXZPwGg0sj/H1xPSUpGbX+EJjMQnSIWe6CM43G1CPJH+yWfIyLQid/0mDF59z2Jtx6eZlK3ioFBPSEvR+qalQC/E52RRI0UMxT7EPyLNb3e3wmQyMTm+lpCWIuhlymp8bL3zORnUSimQkD8cgyUjiy3b0UXmT0qKBq/tGMCho+Psns+rRUYqMDCHLGsuMlbnoNjViMHZd0KNApOi33t65o0Uoel5FO32sJcavvFJGDgREqf9wI9BX91W3iDECdq7/DjE6J0fKK/rhCU9k4nyecJA/d7t7UNxpVeajYVlMK+0oNLThcitb8LgCoOzb+GsDQjPb9npwpq8fCFO+ILXhHEUuiMPsMKcxto6jc3nk1p+RE/kIbaVVLGzg8+pRc3y6xt/wlo3XZUY/clsax77oAs1rKSkaCntKKtb9PBTixqpIucB1r7pmvgcCdH5RecY/0xSUvW+ITQfuyDEZVEjVd3U/+ecyoE/dD0e83adZ6IlrqYFO7C0FG1g+94WhC+/FnKyqJE6E/uI7Y4abNjqQENnFDWtQZjT0lFo38dyfD0hLUWdjA7CVFq5ghopguYKXnqB9v4ZRmhqXqhJRFrqb0Ib/vCpK0I8VZZU6l+hS2kFXUor6FJaQZfSCrqUVtCltMKylPoNvpx9GCBNJP0AAAAASUVORK5CYII=>

[image6]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAACMUlEQVR4XmNYcfzX/+GGGdAFhgMe9dRQwaOeGip41FNDBQ9JT9VO3vY/LqcFQxyGh5ynpm+6/9/QzOZ/UGwBhhwMD6in+ldc+h+b3YQhjgsvO/Ltf0hCyX95eXnqemrJoc//C5sX/V+4/z2GHKm4Z+m5/5FpNRjiuHBV/8b/MVmN//UMzajrqeXHfv5PyO8AOwhdjlRMiqdAyS4sqez/5LU3/usbWVDXUyAMcgwoxJYCkwO6HCmYWE+Bkh0omXYvPv1/9rYntPEUKLZy6mb9L+1cCWajyxOLifVU9YTN/7NrZoDtItpT8/e+ASsmBc/Y8vB/UFwh2FEL973DMBgZgxwzd9dLDDOaZu79HxJfjCEOwqC8C9I7Y/OD/6GJpf8X7H0L5oPkCHpq0f4P/9PKJoDTK6nY1Tfmv6qaxv+kwq7/Sw5/wTAchufufP4/NqcZQ79XcPJ/EwsHDHEQbpy+G5y843JbwckOZhZRnkIXIBb3LDn73yc8/f/MLY8w5IjFhJIfKDAc3IP/6xmZw7GOgSm4SFdUUgbzC5oXYugjy1OgpBQYkwdOGuhypGBCnsKGaRZT+Y3z/1f2rscQJxWT4ylQygDVU/5ROTgLKZI9BcrAEalV/2dufYwhRyomxVOgvO8bkQlOdqDkB8IaWnrUSX6g0AG1JnCFEimYFE+Rgkn2FDUxKH/UT92BIU4pHlBP0QqPemqo4FFPDRU86qmhgkc9NVTwqKeGCh711FDBw9JTACqkhQQSzUH5AAAAAElFTkSuQmCC>

[image7]: <data:image/png;base64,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>
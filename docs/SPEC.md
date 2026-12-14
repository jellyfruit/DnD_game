# Adventure Engine Architecture Specification (v3.4)

> v3.4 = David's v3.3 Final text (sections 1-9, unchanged except image formulas written out) plus **section 10: v3.4 decisions**, which overrides sections 1-9 wherever they differ.

## **1. Design Philosophy & System Boundaries**

The engine uses a decoupled modular architecture separating the **Engine Runtime** from **Story Cartridges**:

* **Engine Runtime**: Manages the Finite State Machine (FSM), Event Bus, 1–4 player local pass-and-play turn scheduling, dynamic fog-of-war frontier rendering, corridor connectivity and 90-degree tile rotation preview, Strength breach-wall deadlock recovery, knock-out rescue and per-player 2-turn camp return timers, d10 advantage/disadvantage checks, telegraphed turn-based combat, universal puzzle renderer, camp economy and leveling, 6-slot personal inventory and party loot distribution, cross-session Hero Roster, adventure log and storytelling feed, Condition & Effect Engine, and three-tier local persistence.  
* **Story Cartridge**: Pure data-driven JSON defining narrative flavor and storyteller lines, races and archetypes, gear and consumables, monsters and telegraph cycles, tile templates, camp shop items, quest flags, and victory conditions.

## **2. Finite State Machine (FSM)**

All player inputs and engine events flow through Engine.dispatch(action) across 8 states:

1. BOOT: Loads the Story Cartridge JSON and runs schema and reference integrity validation.  
2. PARTY_SETUP: Configures player count (1–4), race and archetype selection (or Hero Roster import), name/color customization, and 4-stat point allocation.  
3. EXPLORE: Primary map exploration loop centered on active player status, dynamic frontier map, and current tile storyteller/event feedback.  
4. TILE_PREVIEW: Previews a newly revealed fog tile with 90-degree clockwise rotation and connection highlights before placement.  
5. ENCOUNTER: Resolves tile encounters in the Action Stage—combat (solo or same-tile co-op), stat/social checks, interactive puzzles (sequence_match or balance_scale), or story events—including a resolution summary phase before returning to the map and handing off the turn.  
6. CAMP: Camp recovery and economy phase, including campfire rest / campfire feast (with Dragonborn discount), gear comparison and equip/unequip, shared campStash, and camp supply shop (with Charisma discount).  
7. VICTORY: Triggered when story victory conditions are met (e.g., defeating the designated boss or setting required flags).  
8. DEFEAT: Triggered when all active players in the party are simultaneously knocked out (HP = 0).

## **3. Character Build & Character Sheet**

### **3.1 Four Core Stats (1 to 4\)**

During character creation, players allocate a pool of **8 points** across 4 stats (base 1–3 per stat; can apply archetype defaults or fine-tune manually). Level-ups and gear can raise a stat up to a cap of **4**:

* **Strength (str)**: Melee weapon attacks, Breach Wall checks, and moving heavy obstacles.  
* **Agility (dex)**: Ranged/finesse attacks, evasive/shield defense, and dodging traps.  
* **Intelligence (int)**: Magic attacks, solving rune/balance puzzles, and spotting clues.  
* **Charisma (cha)**:  
  * **Peaceful Pacification (peacefulCheck)**: Against monsters not marked unpacifiable: true, attempt a Charisma check (default DC 8\) to pacify/persuade the target and earn **full adventure star and gold rewards** on success.  
  * **Camp Shop Discount**: When CHA >= 3, camp shop items cost **1 less gold** (minimum 1 gold).  
  * **Co-op Cheer Bonus**: When CHA >= 3, cheering an ally on the same tile grants **advantage plus +1 check bonus**.

### **3.2 Five Fantasy Races & Passive Traits**

Races and archetypes combine orthogonally (5 races x 7 archetypes = 35 combinations), providing visual traits and distinct passive rules:

| \# | Race | Trait ID & Name | Runtime Behavior |
| :---- | :---- | :---- | :---- |
| **1** | **Human** | extra_energy (Versatile Spirit) | Grants **+1 starting and max Energy**. |
| **2** | **Elf** | puzzle_instinct (Forest Instinct) | Grants **advantage** on puzzle Intelligence checks and **automatically reveals the first step/clue** when entering a puzzle (lights the first rune or places an initial balance weight). |
| **3** | **Dwarf** | stone_craft (Stonecraft) | Grants **advantage** on Breach Wall Strength checks, reduces trap damage by **1**, and grants **+1 bonus gold** when opening chests or digging treasure events. |
| **4** | **Halfling** | lucky_step (Lucky Footwork) | Grants **advantage** on trap tiles and grants **1 free Lucky Reroll Cookie** at game start (counts toward the 6-slot inventory cap). |
| **5** | **Dragonborn** | dragon_flame (Dragon Spark) | Enables **1 free Dragon Breath per combat** (2 unavoidable fire damage, no Energy cost), grants **fire damage immunity**, and reduces **Campfire Feast cost by 1 gold** (down to 1 gold). |

### **3.3 Seven Archetypes & Skill Primitives**

Multiple players may pick the same archetype (differentiated by name and color token):

| \# | Archetype | Default Stats (STR/DEX/INT/CHA) | Base HP / Energy | Skill Primitive | Runtime Behavior |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **1** | **Knight** | 3 / 2 / 1 / 2 | 12 / 3 | stun_and_damage | Deals fixed damage; if target is charging, **interrupts** and stuns it for 1 turn. |
| **2** | **Ranger** | 2 / 3 / 1 / 2 | 10 / 3 | advantage_crit | Forces **advantage** on this attack; natural 10 critical doubles damage. |
| **3** | **Mage** | 1 / 2 / 3 / 2 | 9 / 4 | reroll_or_hint | Free reroll (take higher) on failed check; on a puzzle, **reveals a direct clue/solution**. |
| **4** | **Cleric** | 2 / 1 / 2 / 3 | 11 / 3 | heal_ally | Usable in combat or exploration to restore **4 HP** to self or an ally on the same tile. |
| **5** | **Rogue** | 1 / 4 / 1 / 2 | 9 / 3 | steal_or_evade | In combat, **steals 1 item/gold** from enemy loot and negates enemy attack this turn. |
| **6** | **Barbarian** | 4 / 1 / 1 / 2 | 13 / 2 | heavy_smash | Deals **4 fixed damage**, or **5 damage** if self HP is below half max HP. |
| **7** | **Bard** | 1 / 2 / 2 / 3 | 10 / 4 | inspire_party | Usable in combat or exploration to grant **all party members inspired advantage** and restore **1 Energy**. |

### **3.4 Character Sheet & Persistent Hero Roster**

* **Character Sheet**: Accessible via the Party & Gear tab or player status pills, displaying identity/level/star progress, HP & Energy bars, 4-stat breakdown (base + gear), 3 equipment slots (weapon, armor, trinket), and the **6-slot personal inventory grid**.  
* **Hero Roster**: Persisted in localStorage across sessions and story cartridges, storing custom character names, colors, races, archetypes, and clear badges for quick re-summoning.

## **4. Multi-Player Turn Flow, Knock-Out Rescue & Rendezvous Actions**

### **4.1 Hot-Seat Turns & Movement Points**

* Supports **1–4 players** taking turns locally with shared revealed tiles and fog state.  
* Each active player starts their turn with **3 movement points (movesLeft = 3\)** on **already revealed safe corridors** (stepping onto a newly revealed fog tile immediately consumes remaining movement points and stops movement).

### **4.2 Knock-Out & 2-Turn Personal Camp Return**

* A player dropping to 0 HP enters **Knocked Out** in place with koTurnsRemaining = 2.  
* Each time the turn cycles back to that knocked-out player, their turn is skipped and koTurnsRemaining decrements by 1.  
* A conscious ally on the same tile can rescue them for free, restoring **4 HP**.  
* After 2 personal turns unrescued, the player automatically returns to the starting camp, clears knock-out, and recovers **6 HP**.  
* DEFEAT triggers only when all players are simultaneously knocked out.

### **4.3 Same-Tile Rendezvous Actions**

When 2 or more players occupy (row, col), rendezvous options unlock without costing movement points:

| Action | Condition | Rule |
| :---- | :---- | :---- |
| **Trade Gear & Items** | >= 2 conscious players on tile | Opens two-player item/gold/key transfer subject to each player's 6-slot inventory limit. |
| **Cheer Ally** | Conscious ally on tile, >= 1 Energy | Spends 1 Energy to grant inspired advantage on next check (+1 bonus if CHA >= 3). |
| **Rescue Ally** | Knocked-out ally on tile | Immediately revives the ally to 4 HP. |
| **Co-op Combat** | Ally moved onto the same tile with an active monster | Allies on the same tile fight together in turn order; basic attacks gain **+1 flanking damage**. |
| **Joint Puzzle** | Conscious ally on tile during puzzle | Puzzle stat checks use the **highest relevant stat** among conscious players on the tile. |

## **5. Map Connectivity, Tile Preview Rotation & Breach Wall Recovery**

* **Bidirectional Connectivity**: Moving into an already revealed tile requires matching open exits between both tiles.  
* **Dynamic Frontier Fog**: Only already revealed tiles and adjacent explorable fog tiles around the current player's active paths are rendered, preserving exploration mystery.  
* **90° Rotation Preview (TILE_PREVIEW)**: Revealing an adjacent fog tile opens the rotation preview; rotating clockwise (+90°) updates exits and validates connection to the source tile before placement.  
* **Breach Wall Deadlock Recovery**: If a player has no valid exits or adjacent fog tiles to explore, **Breach Wall** allows a Strength check (default DC 7; Dwarf gets advantage) to open a passage; a failed check ends exploration action without HP loss.

## **6. d10 Check System & Telegraphed Combat**

* **Formula**: `Total = Roll(1d10) + StatValue + GearBonus + CoopBonus`  
* **Natural 10 Critical**: Auto-succeeds regardless of DC; deals critDamage in combat or triggers custom onCrit effects in events.  
* **Advantage / Disadvantage**: Advantage rolls 2d10 take higher; disadvantage rolls 2d10 take lower; opposing states cancel to 1d10.  
* **Reroll Cap**: **At most 1 reroll** per check.  
* **Combat Flow**: Single check roll vs. enemy evasion; hits deal fixed weapon/skill damage while enemies telegraph next-turn intent via telegraphPattern.

## **7. Camp Economy, Leveling, Inventory & Loot**

* **Camp Rest**:  
  * **Campfire Nap (Free)**: Restores `ceil(MaxHP / 2)` HP and full Energy.  
  * **Campfire Feast (2 gold default; 1 gold for Dragonborn)**: Restores full HP and Energy.  
* **Camp Stash & Shop**: Shared party campStash plus shop purchases discounted by 1 gold (min 1\) when CHA >= 3.  
* **Star Leveling**: Every **3 stars** grants +1 level (up to Lv.5), full HP/Energy restore, and a choice between **+2 MaxHP** or **+1 to one core stat (up to 4\)**.  
* **6-Slot Inventory Cap**: 3 equipped slots (weapon, armor, trinket) do not take bag slots; personal bags hold up to **6 items**, requiring a discard or stash move on overflow.  
* **Consumables**: Healing potions and adventure bombs consume the action in combat (potions are free-action in exploration); Lucky Reroll Cookies allow an immediate reaction reroll on failure.  
* **Multi-Player Loot**: Stars are split evenly among participating players (remainder by turn order); gold and item drops are claimed/assigned by the victor/lead player within the 6-slot cap.

## **8. Universal Puzzle Renderer & Condition/Effect Engine**

* **Puzzle Types**: sequence_match and balance_scale.  
* **Conditions**: hasFlag, notFlag, hasItem, statAtLeast, raceIs.  
* **Effects**: modifyHp, modifyEnergy, modifyGold, grantStars, grantItem, removeItem, setFlag, clearTile, winGame.

## **9. UI Layout, Action Stage Transition & Three-Tier Storage**

### **9.1 Map-First Core & Three Main Focal Points**

Responsive across desktop, iPad, and iPhone without locking orientation or layout:

1. **Active Player Indicator**: Shows whose turn it is, name, color badge, race/archetype, movement/action status, and compact vitals, with quick switching across 1–4 party pills.  
2. **Map-First Stage**: Primary visual board rendering revealed tiles, active frontier fog tiles around the current player, and player tokens.  
3. **Current Tile & Storyteller Panel**: Presents atmospheric storyText narration and contextual actions for the current tile, transitioning into the **Action Stage** when encountering monsters, puzzles, or check events.

### **9.2 Pokémon-Style Action Stage & Return-to-Map Turn Hand-Off**

* **Action Stage Framing**: Enemy/target with heart bar and intent telegraph at top/upper-right; active player seen **from behind facing forward** with heart bar and Energy at bottom/lower-left; action options along the bottom.  
* **Action -> Roll -> Reaction Loop**: Selecting an option triggers dice rolling and immediately presents the **Reaction** (storyteller narration + adventure log entry).  
* **Resolution Display & Turn Hand-Off**: Once a monster is defeated (or pacified) or a puzzle/event is resolved, the Action Stage displays the Reaction narration and reward summary clearly so players can read the outcome before confirming return to the map and advancing to the **next player**.

### **9.3 Streamlined Tabs**

* **Map & Story**: Active player, map, current tile narration/events, and primary actions.  
* **Log & Lore**: Full adventure log, roll reactions, and unlocked story flags/clues.  
* **Party & Gear**: 1–4 character sheets, stat breakdowns, 3 gear slots, 6-slot bags, rendezvous actions, and camp facilities when on a camp tile.

### **9.4 Three-Tier Local Storage (localStorage)**

1. **Auto-Save (dnd_engine_autosave)**: Automatically saved after Engine.dispatch(action) for instant resume on reload.  
2. **Manual Save Slots (dnd_engine_slots)**: 3 manual slots with metadata plus text code export/import.  
3. **Hero Roster (dnd_engine_roster)**: Persistent custom heroes reusable across sessions and story cartridges.

## 10. v3.4 Decisions (overrides sections 1-9)

Status legend: **[decided]** confirmed by David on 2026-12-14. All items below are decided; numeric values stay data-driven (cartridge or ruleset config) so they can be tuned later.

### 10.1 Platform & UI

* **[decided]** No orientation lock. Must be fully usable in a desktop browser, a phone browser and on iPad (portrait and landscape). Every UI PR is screenshot-verified at 1440x900, iPad 1180x820 + 820x1180, and iPhone 390x844.
* **[decided]** Minimum 64px touch targets. Web Audio unlocks on the first user gesture. Missing assets fall back safely.
* **[decided]** Tapping a fog tile reveals it immediately (no two-step confirmation). Tapping a revealed, reachable tile moves there directly.
* **[decided]** Tapping a revealed tile 2-3 steps away auto-paths along connected corridors, spending 1 movement point per step.
* **[decided]** UI language is English first. All UI strings go through i18n keys (`en.json`) from day one so `zh-TW.json` can be added later.

### 10.2 Genre-Agnostic Engine

* **[decided]** Races, archetypes, stat labels, item names, damage types, camp facility names and all narration live in the cartridge. The engine never contains genre words (no "dwarf", "fire", "campfire", "HP" literals in engine or UI code).
* The engine implements **trait primitives** and **skill primitives** by ID (e.g. `extra_energy`, `puzzle_instinct`, `stone_craft`, `lucky_step`, `dragon_flame`; `stun_and_damage`, `advantage_crit`, ...). A cartridge maps its races/archetypes to these IDs and parameters. "Fire immunity" becomes `immuneTo: ["<damageTypeId>"]`.
* The 5 races x 7 archetypes in sections 3.2-3.3 become the content of the first fantasy cartridge, not engine code.

### 10.3 Character Creation & Roster

* **[decided]** Character creation allows a stat value of 4 (resolves Rogue DEX 4 / Barbarian STR 4 defaults). Pool stays 8 points, each stat 1-4.
* **[decided]** Hero Roster is **per cartridge** for now (no cross-cartridge import). Store it under `dnd_engine_roster` keyed by cartridge id.

### 10.4 Checks

* **[decided]** Natural 1 is **not** an automatic failure. Natural 10 stays an automatic success / crit.

### 10.5 Combat

* **[decided]** Each monster has `tier: "minion" | "elite" | "boss"`.
  * **Minion**: the whole fight resolves within the active player's turn.
  * **Elite / Boss**: one round per player turn; the monster stays on its tile and keeps its damage between turns.
* **[decided]** Enemy attacks: the targeted player rolls a DEX check against the enemy's `hitValue`; success avoids the hit.
* **[decided]** Every archetype skill costs **1 Energy**. Basic attack is free.
* **[decided]** A player may retreat to the previous tile; the monster keeps its damage (no regen).
* **[decided]** Minion fights: conscious allies on the same tile join, acting in turn order each round, with the +1 flanking bonus.
* **[decided]** Elite/Boss: after each player's round, the monster resolves its telegraphed intent against **that** player only. Boss HP = base + 5 per player beyond the first.
* **[decided]** Basic attack damage 2; natural 10 doubles damage. Monster evasion DC range 5-9. HP: minion 3-6, elite 8-12, boss 15 (+5 per extra player).
* **[decided]** Energy does not regenerate per turn; it is restored by camp rest, level-up, the inspire skill and consumables.
* **[decided]** Pacification (peacefulCheck) may be attempted once per fight; failure only spends the action.
* **[decided]** Star rewards: minion 1, elite 2, boss 3 (split per section 7).

### 10.6 Map

* **[decided]** Random tile deck from the cartridge, plus fixed story tiles (including the boss) guaranteed to enter the deck after N draws.
* **[decided]** If no rotation of a revealed tile connects to the source tile, redraw once.
* **[decided]** Map size is set by the cartridge, default 7x7, starting camp at the centre.
* **[decided]** The deck contains 1-2 extra camp tiles.
* **[decided]** Boss/story tiles are shuffled into the deck after 12 reveals.

### 10.7 Camp & Economy

* **[decided]** Starting gold 3 per player; shop prices 1-4 gold.
* **[decided]** Stars and levels are tracked per player.

### 10.8 Presentation & Delivery

* **[decided]** Icons default to emoji + colour blocks; a cartridge image replaces the emoji when present and falls back to it when missing.
* **[decided]** Simple synthesized Web Audio SFX.
* **[decided]** GitHub Pages deployment is restored in PR 1.
* **[decided]** The first real cartridge's story is discussed after the engine runs; development uses a tiny test cartridge.

### 10.9 Tech Stack

* **Vite + TypeScript (strict)**, static build deployable to GitHub Pages.
* **Engine is pure TypeScript** (`src/engine/`) with zero UI-framework imports: `Engine.dispatch(action)` is a pure reducer over serializable state; the UI subscribes. No external state library.
* **UI: Preact** (`src/components/`), React-compatible API (~4KB); `preact/compat` if a React library is ever needed.
* **No game engine / canvas**: the map is a CSS Grid; animations use CSS transforms.
* **Cartridges are JSON fetched at runtime** from `public/modules/<id>/`; validated at BOOT with **Valibot**, whose schemas also generate the TypeScript types.
* **i18n**: own minimal key lookup over `en.json` (later `zh-TW.json`), no library.
* **Tests**: Vitest for the engine; Playwright screenshots at the sizes in 10.1.

### 10.10 Implementation Plan (one PR each, implemented by Sonnet)

1. Project skeleton: Vite/TS/Preact/Vitest, folder layout, responsive app shell, GitHub Pages deploy.
2. Cartridge schema (Valibot), BOOT loader + integrity validation, tiny test cartridge.
3. Pure rules: seeded RNG, d10 check (advantage/disadvantage, 1 reroll cap, natural 10), Condition & Effect engine.
4. FSM + `Engine.dispatch` + event bus + autosave; PARTY_SETUP (stats, traits, archetypes).
5. Map engine: connectivity, frontier fog, rotation preview, movement/auto-path, breach wall, hot-seat turns, knock-out timers.
6. Encounters: telegraphed combat by tier, skills, co-op, pacification, loot split.
7. Puzzles: `sequence_match`, `balance_scale`.
8. Camp: rest, shop, gear compare/equip, 6-slot bags, stash, levelling, trade.
9. UI: party setup, map stage, Action Stage, tabs.
10. Manual save slots, text-code export/import, Hero Roster.
11. First real cartridge content.

All implementation waits for David's explicit approval of each design discussion (engine first).

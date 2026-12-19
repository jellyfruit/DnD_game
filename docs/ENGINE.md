# Engine Design (v3.4)

Engine design decisions agreed with David on 2026-12-14/15. This file adds detail to `docs/SPEC.md`; where they differ, **this file wins**. Every item here is approved. Anything not covered here is a design question: stop and ask, do not decide in code.

## 1. Core Architecture

* **Pure and deterministic.** `dispatch(state, action) -> { state, events }`. No side effects, no `Date.now()`, no `Math.random()` inside the engine. The RNG seed lives in `state`; the same state plus the same actions always gives the same result.
* **State is plain JSON.** No functions, classes or `Map`/`Set`. It is saved and exported as is.
* **`getAvailableActions(state)`** returns every action the current player may take, each with `enabled` and, when disabled, a `reason` key. The UI renders buttons from this list and holds no game rules.
* **Events drive presentation.** The engine resolves instantly and returns an ordered event list (`DiceRolled`, `DamageDealt`, `TileRevealed`, ...). The UI plays them in order (animation, sound). The adventure log is built from events; there is no separate log writer.
* **Primitive registry.** Race traits, archetype skills, puzzle types, effects, conditions, monster intents and monster targeting rules are each a small module registered by ID. Cartridges reference IDs plus parameters. Adding a primitive = adding one file, never editing core.
* **Check modifier pipeline.** Stat, gear, co-op, traits and conditions each contribute bonuses and advantage/disadvantage; the pipeline totals them and returns a breakdown (e.g. `roll 5 + stat 2 + gear 1 = 8`) for the UI.
* **Dice source.** Every roll can come from the seeded RNG (`digital`) or from a number the players type in after rolling real dice (`manual`). Manual mode is a party setting.
* **No undo.** Every action is final; there is no undo of movement or anything else.
* **Folders:** `src/engine/core` (state, actions, FSM, events), `rules` (rng, checks, effects, conditions), `systems` (party, map, combat, puzzle, camp, loot, turn), `cartridge` (Valibot schemas, loader, validator), `persistence` (autosave, slots, roster, export).

## 2. Turn Structure

A player's turn runs in this order:

1. **Start of turn.** If knocked out: decrement `koTurnsRemaining`; at 0 return to camp with 6 HP. Show a tap-to-continue card ("X is knocked out, 1 turn left") rather than skipping silently. Conditions tick here.
2. **Move.** Up to 3 steps across revealed, connected tiles. Tapping a reachable revealed tile auto-paths there. Tapping an adjacent fog tile enters TILE_PREVIEW; after placement the player moves onto it and `movesLeft` becomes 0. Tiles with an active monster cannot be passed through.
3. **Encounter.** Entering a tile with a monster or event stops movement and starts ENCOUNTER. After a minion fight or event resolves, the summary is shown and the turn passes automatically.
4. **Free actions**, before or after moving, unlimited except by Energy and items: potion, trade, rescue, heal/inspire skills (1 Energy each), and CAMP when on a camp tile.
5. **End Turn** button passes to the next player.

* **Breach Wall** is offered only when the player has no valid move and no adjacent fog. The player picks a direction; success opens that side and enters TILE_PREVIEW for that cell; failure ends the turn.
* **Event tiles** are one-shot (cleared after resolution) unless the cartridge marks them `repeatable`.
* **Elite/boss tile.** A player who starts the turn on a tile with an active elite/boss may only fight one round, retreat, or use rendezvous actions.

## 3. Cartridge Format

A cartridge is a folder `public/modules/<id>/`:

* `manifest.json`: id, version, supported engine major version, title key, theme colours, map size, deck settings, victory conditions, starting gold, and the list of data files. A major-version mismatch is refused with a plain-language reason.
* `labels`: display names and icons for the 4 stats, HP, Energy, gold and stars.
* `races.json`, `archetypes.json`: names, icons, default stats, base HP/Energy, trait or skill ID plus parameters.
* `items.json`: weapons, armour, trinkets, consumables (slot, bonuses, damage, damage type, price, `shop` flag).
* `monsters.json`: tier, HP, evasion, hitValue, damage, damage type, telegraph cycle, `targeting`, `unpacifiable`, loot, stars, immunities.
* `tiles.json`: shape templates (exits N/E/S/W, kind, deck count) and fixed story tiles.
* `encounters.json` / `events.json` / `puzzles.json`: encounter deck entries, checks (stat, DC, success/fail effects, conditions) and puzzle parameters.
* `text/en.json`: every displayed string. Data files contain keys only. `zh-TW.json` comes later.
* `assets/`: optional images; emoji fallback when missing.

Rules:
* The engine has **4 fixed stat slots** with fixed roles (slot 1 is used for breach, etc.). Cartridges rename them; they cannot add or remove stats.
* Tiles and events may have 1-3 narration variants; one is picked at random.
* Cartridges are hand-written JSON. The validator reports errors in plain language: file, JSON path, and what is missing or wrong.

## 4. Combat

Round order: show telegraph (intent **and target**) -> player chooses (basic attack, skill, item, pacify once per fight, retreat, race ability) -> to-hit roll -> monster acts on its telegraph -> telegraph advances.

* **Players always act first** in a round.
* **To hit:** `1d10 + weapon stat + gear + co-op` vs monster evasion. Melee uses stat slot 1, ranged/finesse slot 2, magic slot 3.
* **Damage:** basic attack 2; +1 flanking when an ally is on the tile; **natural 10 = +1 damage** (not doubled).
* **Ranger:** crits on **9 or 10**, and a Ranger crit **doubles** damage. Its skill forces advantage.
* **Moves:** an archetype may define 0-4 named attack moves (cartridge `moves`), each a tier. The player picks one instead of "Attack"; no energy cost (the risk is the cost). An archetype with no moves keeps the plain attack. A move may name its own stat slot; otherwise the weapon's slot is used. Numbers live in `src/engine/systems/moves.ts`:

  | tier | to-hit DC | damage on hit |
  |---|---|---|
  | light | -2 | 1 |
  | normal | +0 | weapon damage |
  | heavy | +3 | weapon damage + 2 |

  Nat 10 +1, flank +1 and immunity apply on top as for any basic attack.
* **Attack skills roll to hit** (Knight 3 fixed damage, Barbarian 4/5). Heal, inspire and breath-type abilities need no roll. Bomb: 3 damage, never misses.
* **Monster attacks:** the target rolls a dodge check (stat slot 2 + armour bonus) vs the monster's `hitValue`; success avoids all damage. Armour only adds to this check; there is no damage reduction.
* **Intents:** `attack`, `charge` (heavy hit next round, Knight can interrupt), `guard` (+2 evasion this round), `heal` (self), `special` (cartridge effect).
* **Targeting** (per monster): `rotate` (default), `focus` (same target until knocked out), `weakest` (lowest current HP), `revenge` (last player who damaged it), `random`. Only conscious players on the monster's tile are valid targets.
* **Mercy rule:** a monster never targets the same player more than 2 times in a row.
* **Minions:** the fight resolves inside one player's turn. Conscious allies on the tile join and act in turn order; the monster acts once per round.
* **Elites/bosses:** one round per player turn. After each player's round the monster picks a target among all conscious players on its tile.
* **Wipe or retreat:** the monster keeps its damage; no regeneration.

## 5. Map and Deck

* Two decks: a **shape deck** (straight, corner, T, cross, room) and an **encounter deck** (minion, elite, event, puzzle, treasure, empty). A reveal draws one of each and combines them. Story tiles are fixed combinations.
* **Distance scaling:** the farther from camp, the higher the odds of elites and hard events.
* **Story chain:** the cartridge lists story tiles in order. The first enters the deck after the configured number of reveals (default 12); each next one enters after the previous is found. The last is usually the boss.
* **Placement:** a new tile only needs to connect to the source tile. Mismatched sides with other neighbours count as walls. If no rotation connects, redraw once.
* **Empty deck:** further reveals produce plain empty corridors.
* **Scope:** one cartridge = one map. A `chapters` field is reserved in the manifest for later multi-map campaigns.

## 6. Saves

* A save holds: save-format version, engine version, cartridge id and version, the full state snapshot (including the RNG seed), and a summary for lists (party names, turn number, tiles revealed, timestamp).
* **Snapshots, not action logs.**
* **Autosave** after every dispatch, rotating between 2 copies; if the newest is corrupt, the previous one loads.
* **Per cartridge:** 1 autosave + 3 manual slots + its own Hero Roster.
* **Export:** compressed copy-code and a downloadable file; both import.
* **Migration:** save-format upgrades run through migration functions. If a save references cartridge content that no longer exists, loading is refused with a reason and the save is left untouched.
* Overwriting a slot or deleting a save requires a second confirming tap.

## 7. Design Analysis Decisions (2026-12-15)

From David's six-theories design review. Adopted items override earlier sections where they differ.

* **Early playtest (adopted).** Right after the encounters/combat PR, build a minimal but playable UI on a small map to time a single turn (target 45-90 seconds per player) before designing puzzles and camp in detail.
* **"Need X or more" display (adopted).** Before rolling, the UI shows the die face needed to succeed in large type: `need = dc - bonus` (where `bonus` = stat + all modifier bonuses). If `need <= 1` show "always succeeds"; if `need >= 10` show "only a 10". The formula breakdown stays as small secondary text. The engine exposes this as a pure helper; no rule changes.
* **Fail forward (adopted).**
  * Every check and attack a cartridge defines must have failure narration (light, funny, never punishing in tone). The validator treats missing failure narration as an error.
  * **Momentum:** each player has `momentum` 0-2. A failed check the player rolls gives `momentum + 1` (max 2). Every check the player rolls adds `+momentum` as a modifier (source `momentum`). A successful check resets it to 0.
* **Inspiration cards / luck dice at turn start: not now.** Revisit only if playtests show kids are discouraged by dice.
* **Rejected:** sideline cheer from non-active players, fixed-order tutorial deck, narration length warning.

* 2026-12-17 David: cheer removed (no visible effect in playtest).
* 2026-12-17 David: archetype attack moves light/normal/heavy (−2/1 dmg, 0/weapon, +3/weapon+2), no energy; higher-level moves later with levelling.
* 2026-12-17 David: one need number per roll. After the roll, the result shows the same die-face need as before the roll (`dc - bonus`, with the same "always" / "only a 10" wording), not the total DC. The sum (die + stat + bonuses = total) stays as small secondary text.
* 2026-12-17 David: beat pacing. Narration-only beats move on by themselves after about 1.5 s; a tap skips. Roll, damage, monster-acts and won-fight beats still wait for a tap. Auto-play stays off by default.
* 2026-12-17 David: fight layout. Action buttons come before the feed (the feed grows below them). On phones (width 600px or less) fight buttons sit in two columns and the toolbar is one row of icon-only buttons (the words stay as aria-labels), so all fight buttons fit on a 390x844 screen without scrolling. Touch targets stay at least 64px.
* 2026-12-17 David: party setup. Every new setup slot gets the first colour no other slot has (players can still change it); a missing colour alone never blocks Start.
* 2026-12-17 David: phone party bar. On phones the active player keeps a full pill (stars and gold on the name line); every other player is a one-line chip (name and hearts number, coloured border) in one row above it.
* 2026-12-18 David: screen layout. One grid with five areas: header (toolbar), party, stage, story, tray. 3 columns (party, stage, story; tray along the bottom) when the window is landscape and at least 1000px wide; otherwise stacked (header, party, stage, story, tray). The page never scrolls; an area that is too full scrolls inside itself. While exploring the stage shows the map; in a fight it shows the encounter, and the fight buttons sit in the tray.
* 2026-12-18 David: action tray. One tray for exploring and fights, framed in the active player's colour, titled with their name and a short hint; while exploring it shows the steps left as dots. Each action card's border shows its risk from the die face it needs on a d10: 1-3 green (80% or better), 4-6 yellow, 7 or more red (40% or worse). This replaces the light/normal/heavy border on attack moves. All item uses sit behind one "Items" button that opens a small picker in the tray (D4). One row of cards on 3-column screens, 3 columns on iPad portrait, 2 on phones.
* 2026-12-18 David: party cards (replaces the 2026-12-17 phone party bar). Every player is a portrait card: a circle in their colour with their initial, their name and hearts. Hearts (D2): one heart per health point, lost points as empty hearts, in rows of 5; over 10 health, one heart and the number. The active card is bigger, glows in the player's colour and says "Your turn!"; only it shows energy dots, momentum dots, stars and gold (D5). Knock-out shows on every card. Stacked screens: one row of 4, the active card twice as wide. 3-column screens: one card per row in the party column.
* 2026-12-18 David: fight screen (SPEC 9.2 Action Stage). In an encounter the stage area shows the Action Stage instead of the map; party, story and tray stay where they are. The monster's name card (name, hearts, next move: intent icon, amount, target player's colour and name) sits top left, the monster big top right, the acting player seen from behind bottom left, their card ("Your turn!", hearts, energy) bottom right. Event tiles use the same stage with the narration in the card and the event icon in the monster's place. The monster's intro line goes to the story. Entering an encounter zooms from its map tile into the stage (about 0.6 s); leaving zooms back out to the map; with reduced motion it is an instant cut. No mini-map. On phones, during an encounter the party shrinks to chips (initial and health number) and the turn band is hidden.
* 2026-12-18 David: map highlights. Tiles the active player can walk to this turn glow (exactly the targets of the enabled move actions, no new rule); fog they can open now shows a glowing "?"; their token is bigger and glows. When the map is bigger than the stage (phones), the stage scrolls so the player and every glowing tile sit in the middle, again whenever they move or the stage changes size; cells never get smaller than the 64px touch size.
* 2026-12-18 David: story and D3. 3 columns: a story column with the newest line large, the last roll under it and up to 4 older lines fading. Stacked: one story line with the last roll beside it, and a "Story" button that opens the log. The story tells earlier actions and only the part of the latest one already shown, so it never tells what a beat is about to show. D3: the roll beat card sits over the stage area (map or fight stage); the party stays put and the tray keeps its place, hidden, until the beats end; the map-to-fight zoom waits for the beats.
* 2026-12-18 David: camp and rest (C1, C8, C9). Every camp tile (the start camp and the camp tiles from the deck) has the same camp. On a camp tile, outside a fight, the player can open the camp screen (phase CAMP) before or after moving; Back returns to the map with the steps left. Two rests, named by the cartridge (`labels.rest.nap` / `labels.rest.feast`): the nap is free, brings back half the max health (rounded up) and all energy, and ends the turn; the feast costs 2 gold (a race trait param `feastCost` can change it), brings back all health and energy, and keeps the turn. At full health and energy both rests are disabled ("already rested"); without the gold the feast is disabled. The camp screen uses the fight stage frame with the camp in the monster's place; the rests are cards in the tray, the feast card shows its gold cost.
* 2026-12-18 David: camp shop (C2). In the camp screen a Shop button opens the shop in the tray (like the Items picker): every item with a price and `shop: true`, always in stock, no limit. Buying puts the item in the bag and takes its price; 1 gold off, never below 1, when stat slot 4 is 3 or more. A full bag or too little gold disables the item with the reason. The shop stays open after a purchase so the player can buy more. No selling (C3). In every tray, leaving (End turn, Back to the map) is the last button, after Items and Shop.
* 2026-12-18 David: camp stash (C5). The party shares one stash, used only in the camp screen. A Stash button opens it in the tray (like Items and Shop): one "Put away" button per kind of item in the player's bag and one "Take" button per kind in the stash, each with a count when there is more than one; one tap moves one item. Taking is disabled with a full bag. The stash stays open after a move.
* 2026-12-18 David: bag and gear (C4). Outside fights (and not on a live boss tile), the player whose turn it is can change gear for free from a Gear button in the tray, on the map and in the camp screen. It shows the 3 worn slots and the 6 bag slots above the cards: one "Wear" card per kind of wearable item in the bag, saying what changes (to hit, damage, dodge, or a stat the weapon does not use; "No change" when nothing does), and one "Take off" card per worn item. Wearing swaps: the old item goes into the bag, so it works even with a full bag. Taking off needs a free bag slot. The picker stays open after a change.
* 2026-12-18 David: give (C7). Outside fights (and not on a live boss tile), the player whose turn it is can give one item or 1 gold per tap, for free, to a conscious player on the same tile. A Give button in the tray opens it; with more than one such player it first asks who ("To Player 2"), then shows one card per kind of item in the bag and one for 1 gold. An item card is disabled when the receiver's bag is full. The picker stays open after a gift.
* 2026-12-18 David: level up (C6). A player's level is 1 + stars ÷ 3 (rounded down), up to 5. When a conscious player's stars earn a higher level, play waits for their choice: on the fight or event summary (before it can close), while exploring, or in the camp screen. A card asks for +2 max health or +1 to one stat (a stat at 4 cannot be picked), then health and energy are full. Several level-ups (also for several players, in turn order from the current player) come one after another. A knocked-out player's level-up waits until they are conscious again. New attack moves per level come later.
* 2026-12-18 David: puzzle flow (P1, P4, P6, P8). Entering a puzzle tile starts a new puzzle made from the seeded RNG by its type module (`systems/puzzle`, one file per type: `create`, `solves`). First the active player rolls for a clue: the puzzle's stat, the highest among conscious players on the tile, against its `dc` (default 7); success gives one clue. Then answers come from the type's own screen: a right answer applies `onSolve` to the active player and resolves the tile; a wrong one uses one of 3 tries; the third wrong one applies `onFail` and leaves the tile open, so the next visit makes a new puzzle. Either way the summary shows, then the turn passes. A puzzle type the engine does not know counts as an empty tile.
* 2026-12-18 David: `sequence_match` (P2, P5). The board is `length` (params, 3-6, default 4) of 4 symbols from the seeded RNG. The screen plays them in order once no beat card covers the stage, then the player taps them back; each tap sends the answer so far: right so far keeps it, a wrong tap uses a try and clears it, the last right tap solves it. One "Show again" per puzzle (a tray button; no automatic replay after a wrong try). With a clue the first symbol stays lit. Symbols come from the cartridge's optional `labels.puzzleSymbols` (4 named icons), else a default set of 4 coloured circles. Puzzle types now check an answer as solved, wrong or "more" (right so far).
* 2026-12-18 David: `balance_scale` (P3). The board is the first `weights` (params, 3-5, default 4) of 1, 2, 3, 5, 8 and a target that is the sum of 2 or more of them, picked by the seeded RNG, so it can always be matched. The player taps weights onto the right pan and weighs; any set with the right total solves it, any other uses a try. After a wrong weigh the weights stay on and the beam shows which side went down ("too light" / "too heavy"). With a clue one weight of the stored solution is placed for you and cannot be taken off. No "Show again".
* 2026-12-18 David: puzzle clues from traits and skills (P7). `puzzle_instinct` (the active player's race trait) gives advantage on the clue check and 1 free clue when the puzzle opens. `reroll_or_hint` keeps its reroll on a failed clue check and adds a "Hint" in the puzzle once the clue check is done: 1 energy for 1 more clue, once per puzzle. Clues never give the whole answer: each type has a limit (`sequence_match`: length - 1; `balance_scale`: solution size - 1); at the limit the hint is not offered and extra clues are lost. In `sequence_match` a clue makes the symbol of each of the first `clues` steps glow when the player reaches that step; in `balance_scale` each clue places one more weight of the stored solution, locked on.
* 2026-12-19 David: room map (M1-M15, replaces the tile map of section 5 once W9 lands; until then both exist). M1 file format: a cartridge may list `files.map` (`map.json`). `rows` draw the map, one character per cell: `#` wall, `.` floor, `+` door; x is the column and y the row, both from 0; every row has the same length; 5 to 32 rows and columns. `rooms` name rectangles (`id`, `name` text key, `x`, `y`, `w`, `h`) inside the map. `things` stand on cells, one per cell, each with a unique `id`: `monster`, `chest`, `event`, `puzzle` (each names an `encounter` of a matching kind: minion/elite/boss, treasure, event, puzzle), `note` (`text` key, optional `effects`), `camp`, `door` (on a `+` cell, optional `opensWhen` condition) and `random` (draws from the encounter deck, M9); everything but doors stands on floor. At least one camp; the party starts at the first. The validator refuses floor or door cells that cannot be reached from the first camp stepping north, east, south or west, and names their row and columns.
* 2026-12-19 David: room map sight (M2). A cartridge with a map plays on the room map; the party starts on the first camp, and every thing from `map.json` is on the map from the start (camps ready, doors open unless locked). Each conscious player sees every cell within 4 cells (straight-line distance) that a straight line reaches without passing a wall or a locked door; the wall or door that stops the line is seen too. After every accepted action the cells seen now are added to the cells the party remembers (`cellsSeen`), which stay drawn, dimmed, for the rest of the adventure.
* 2026-12-19 David: room map moving (M3). 4 steps a turn (the tile map keeps 3). A step goes north, east, south or west onto floor or an open door; walls, locked doors and things not yet used block (camps never block, used things stop blocking). Tapping a cell walks the shortest path; steps can be split before and after free actions. A cell next to a live monster (8 directions) ends the walk there: the path cannot pass it and no steps are left. A player who starts next to a monster may walk away.
* 2026-12-19 David: room map things (M4). Standing next to an unused thing (8 directions) offers `useThing` for it: monster, chest, event, puzzle or note (camps open the camp screen; doors open by themselves). A monster, chest, event or puzzle starts its encounter exactly as entering its tile did, but the player stays where they stand; the encounter is on the thing's cell. A note shows its text (`noteRead`), applies its effects to the reader and the turn passes. A used thing stays used unless the cartridge says otherwise later.
* 2026-12-19 David: room map monsters and fights (M5, M6 rules part). Monsters stand still on their cell. Walking next to a live monster (8 directions) ends the walk and starts its fight on the monster's cell; with two in reach the top-left one. Everyone conscious within 2 steps (8 directions) of the monster is in the fight wherever the rules said "on the tile": they join in turn order, give flanking, and can be targeted. Next to a live elite or boss a player may only fight it (`engage`) or retreat. Retreating players go back to their last cell, or, if a live monster is next to it, to the nearest cell with none next to it.
* 2026-12-19 David: room map togetherness (M7). Every rule that needed players "on the same tile" (rescue, give, heal and inspire targets, cheer, the joint puzzle check) needs them next to each other or on the same cell (8 directions) on the room map. The tile map keeps the same cell.
* 2026-12-19 David: room map camps (M8). Camps are things on the map and never block. On or next to one (8 directions), outside a fight, the player can open the camp screen as on a camp tile. A knocked-out player wakes up on the camp nearest to where they fell (8-direction steps; the first in `map.json` on a tie).
* 2026-12-19 David: room map random marks and locked doors (M9, M10). The first time a `random` mark is seen it draws one encounter from the encounter deck as on the tile map (weights, harder farther from the first camp, no boss): a minion or elite becomes a monster, treasure a chest, an event an event, a puzzle a puzzle; empty leaves plain floor (`randomRevealed`). A door with `opensWhen` stays locked (blocks walking and sight) until a conscious player meets the condition (flags are the party's, items count in the bag or worn); it then opens for good (`doorOpened`). Both are checked after every accepted action, doors first, then sight, then the marks just seen. Story tiles are replaced by things placed behind locked doors; counts ("2 bells rung") are written as flags set by those things.
* 2026-12-19 David: a save made on the tile map does not load on a cartridge with a room map, nor the other way round; it is left untouched and a new game starts (same as a save that names missing content).

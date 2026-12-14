## **9\. Unified Tile-Flip Board (`TileBoard`) (David, 2026-12-13; replaces the 2026-12-12 route + grid addendum)**

> One Karak-style tile-flip grid for BOTH main campaign chapters and the post-game Uncharted mode. The separate `route` node-graph mode is removed to keep the engine lean and consistent. The engine stays strictly genre-agnostic: all tile visuals, labels, hints and events come from the active Story Cartridge JSON. Where this section leaves a gap, docs/design/14-tileboard.md fills it.

> **Fog revision (David, 2026-12-13):** default board 7 × 5 with the start in the center; only visited and adjacent tiles are drawn, the rest is dark; campaign tile backs are uniform and show no locks; campaign story tiles have no fixed `(row, col)` and are placed at a hidden anchor when the previous beat ends (fallback after 4 path flips). Where this section says otherwise, docs/design/14-tileboard.md §14.7 wins.

### **9.1 Single Map Component (`TileBoard`)**

* Renders a fog-shrouded grid (`cols × rows`, default **7 × 5**) of face-down tiles; the party starts on the center cell and only adjacent cells are drawn (DESIGN §14.7).
* Only tiles **orthogonally adjacent** to an already `cleared` tile become `available` (glowing) to flip next, creating a step-by-step path-carving feel. No diagonals, no per-tile doorways (v1 of this mode).
* **Step limit (David, 2026-12-14):** the party moves from its own tile, one orthogonal step at a time, at most `stepsPerTurn` steps per move (default 4, like Karak). Walking over cleared tiles costs 1 step each; flipping a face-down tile costs 1 step and always ends the move. Details in docs/design/14-tileboard.md §14.10.
* Tile states: `locked` | `available` | `revealed` | `cleared`. A `revealed` tile is one the party entered but has not finished (reload resumes there).
* Face-down tiles show a subtle back pattern (`backHintIconKey`) so kids and the Storyteller can guess what lies ahead.
* Party Token glides (300–450 ms ease-out) to the flipped tile with the cartridge trail (`trailIconKey`) before entering the encounter.
* Layout: top status bar 10% (chapter title, party badges, supply counter only when `flipCost > 0`, objective-clue counter only when `requiredClues > 0`, Camp / Retreat button), board 72%, Storyteller preview banner 18%. Tiles ≥ 72 × 72 px on iPad; whole board auto-fits (no pan/zoom).

### **9.2 Two Board Generation Modes (driven by cartridge data)**

* **`campaign` (Story-Guided Layout):** tiles are placed at fixed `(row, col)` coordinates defined in `campaign.json` `tileBoards[]`, preserving narrative pacing, camp checkpoints and chapter boss progression. Shared expedition resource cost per flip is optional (`flipCost`, **0 by default** in story chapters).
  * **Story order:** campaign story tiles have no `row/col`; `tiles` array order is the story order. Each beat hides on a seeded unflipped cell 2–3 steps away (fallback after `storyFallbackFlips`, default 4). No lock badges; `requires` is no longer used.
  * **Path tiles:** every grid cell not listed in the layout is a **path tile**. Flipping it draws one **path event** (§9.4) from the cartridge deck, then the tile is `cleared`.
* **`expedition` (Procedural Deck Shuffle):** tiles are drawn and shuffled from a weighted tile pool in `uncharted.json` with biome/world modifiers, shared resource cost per flip (**1** unit), connected-terrain region bonuses, and clue-gated boss tiles (`requiredClues`). Rules as in §5.3 and docs/design/13-phase4-uncharted.md.
* Mode only sets defaults: a hand-placed `campaign` board may still set `flipCost`, `requiredClues` and `terrainTag` if a chapter wants them.

### **9.3 Interaction Flow**

1. **Tap 1** on an `available` tile: focuses the tile and shows its `backHintIconKey` + `storytellerHook` in the bottom preview banner (path tiles show the cartridge's generic path hook). A sealed story tile can be tapped to show why it is sealed, but has no Flip button.
2. **Tap 2 ("Flip & Explore")**: moves the Party Token, plays the 3D `rotateY` card-flip, reveals the tile, and transitions to `ENCOUNTER_VIEW` (or `CAMP_VIEW` for a `camp_hub` tile). Path events without a check resolve on the board itself (banner text, no stage).
3. When the tile's scene chain exits with `"@map"`, the tile becomes `cleared` and its neighbours `available`.

### **9.4 Path Events (campaign path tiles)**

Path tiles keep the walk between story scenes alive. Each flip draws one event from the cartridge's `pathEvents` deck (seeded, no repeat on the same board until the deck runs out):

* **`atmosphere`** — one read-aloud line, nothing else.
* **`hint`** — a line pointing toward the next story tile, e.g. "You hear drums from the {direction}" or "Drag marks lead {direction}". The engine fills `{direction}` with the direction from this tile to the nearest unsealed, unflipped story tile, and briefly flashes an arrow on the board. Only drawn while such a tile exists.
* **`search`** — "look closer": a single d20 check (`stat`, `dc`) on the stage. Success grants one small trinket from `rewardItemIds`; failure just says nothing was found (no penalty). One try per tile.

### **9.5 TypeScript Data Structures (section A of src/types/engine.ts)**

```typescript
export type TileBoardMode = 'campaign' | 'expedition';

export type TileStatus = 'locked' | 'available' | 'revealed' | 'cleared';

export type TileKind =
  | 'start'
  | 'encounter'
  | 'puzzle_clue'
  | 'treasure_boon'
  | 'camp_hub'
  | 'boss';

export interface TileDefinition {
  id: string;
  kind: TileKind;
  row?: number;                   // omit for campaign story tiles (placed at run time)
  col?: number;
  title: string;
  storytellerHook: string;        // Read aloud in the preview banner
  recommendedStats: UniversalStatKey[]; // Up to 2 circular icon hints
  iconKey: string;
  backHintIconKey?: string;       // Subtle clue on the face-down back
  targetEncounterId?: string;     // Entry scene id
  campId?: string;                // isHubCheckpoint scene when kind === 'camp_hub'
  revisitable?: boolean;
  terrainTag?: string;            // Region completion bonus
  grantsObjectiveClue?: boolean;  // Counts toward unlocking the boss tile
}

export interface PathEventSpec {
  id: string;
  kind: 'atmosphere' | 'hint' | 'search';
  text: string;                   // hint text may contain {direction}
  iconKey?: string;
  check?: { stat: UniversalStatKey; dc: number }; // search only
  successText?: string;
  failText?: string;
  rewardItemIds?: string[];       // search success: one of these
  weight?: number;                // default 1
}

export interface TileBoardDefinition {
  id: string;
  mode: TileBoardMode;
  title: string;
  rows?: number;                  // default 5
  cols?: number;                  // default 7
  startTileId: string;
  tiles: TileDefinition[];        // campaign: story tiles only; other cells are path tiles
  flipCost?: number;              // campaign default 0, expedition default 1
  requiredClues?: number;         // boss seal by objective clues (expedition)
  pathHook?: string;              // banner hook for face-down path tiles
  pathEventIds?: string[];        // subset of campaign.json pathEvents; default all
  backgroundAssetKey?: string;
  partyTokenIconKey?: string;
  trailIconKey?: string;
  regionBonus?: { restoreFocus?: number; restoreSupply?: number; grantItemIds?: string[] };
}
```

### **9.6 TileBoard Component Props**

```typescript
export interface TileBoardProps {
  boardState: TileBoardState;       // definition + runtime status (docs/design/14-tileboard.md)
  party: CharacterState[];          // = HeroInstance[] in this codebase
  theme: CartridgeThemeConfig;
  expeditionResource?: { label: string; iconKey: string; current: number; max: number }; // only when flipCost > 0
  selectedTileId: string | null;
  onSelectTile: (tileId: string) => void;   // Tap 1
  onConfirmFlip: (tileId: string) => void;  // Tap 2: "Flip & Explore"
  onRequestCampOrRetreat: () => void;
}
```

/**
 * Core engine types.
 *
 * Section A is copied verbatim from SPEC.md §7 — do not change it without a design decision
 * (see docs/DESIGN.md). Section B holds the v2 design additions that fill gaps in the spec;
 * each one points to the DESIGN.md section that defines it.
 */

// ───────────────────────── A. SPEC.md §7 (verbatim) ─────────────────────────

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

// ── SPEC.md §9.5 (Unified Tile-Flip Board, added to section A by SPEC itself) ──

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
  row?: number;                   // fixed position; campaign story tiles leave it out (DESIGN §14.7)
  col?: number;
  title: string;
  storytellerHook: string;        // Read aloud once the tile is flipped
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
  tiles: TileDefinition[];        // campaign: start, story beats in order, boss, camp (no row/col); expedition: every tile placed
  flipCost?: number;              // campaign default 0, expedition default 1
  requiredClues?: number;         // boss seal by objective clues (expedition)
  pathHook?: string;              // banner hook for face-down path tiles
  pathEventIds?: string[];        // subset of campaign.json pathEvents; default all
  backgroundAssetKey?: string;
  partyTokenIconKey?: string;
  trailIconKey?: string;
  regionBonus?: { restoreFocus?: number; restoreSupply?: number; grantItemIds?: string[] };
}

// ───────────────────── B. v2 design additions (docs/DESIGN.md) ─────────────────────
// Interface declaration merging adds optional fields to the spec types above.

/** DESIGN §7: short name for the title-screen cartridge strip; falls back to `title`. */
export interface CartridgeManifest {
  shortTitle?: string;
}

export interface ChoiceSpec {
  /** DESIGN §2: pips removed from the target (or a shield layer) on success. Default 1 when the scene has a target and the choice has a stat. 0 = non-damaging check. */
  damage?: number;
  /** DESIGN §4: spend 1 focus pool point to roll this check with Advantage. Optional per choice; default true for checks. */
  focusBoostAllowed?: boolean;
  /** DESIGN §1: cartridge-defined tags; equipped items' advantageTags and world modifiers' disadvantageTags match against these. */
  tags?: string[];
  /** DESIGN §5.1: "reveal" choice in a clueMystery scene; enabled only once discoveredClueIds.length >= cluesNeeded. */
  requiresClues?: boolean;
}

export interface SceneSpec {
  /** DESIGN §5: XP granted the first time this scene is completed. */
  xpReward?: number;
  /** DESIGN §5: items granted on entering the scene (go to quickSlots, overflow to sharedStash). */
  grantsItemIds?: string[];
  /** DESIGN §5: stickers unlocked on entering the scene. */
  grantsStickerIds?: string[];
}

/** DESIGN §7: entities.json entry. A scene's targetEntity.id must resolve to one of these. */
export interface EntityDefinition {
  id: string;
  name: string;
  kind: 'enemy' | 'npc' | 'hazard' | 'lock' | 'mystery';
  visualId: string;
  maxVitality: number;
  mood: 'hostile' | 'wary' | 'mysterious' | 'friendly';
  description: string;
  shieldLayers?: Omit<ShieldLayerSpec, 'hp' | 'isBroken'>[];
}

/** DESIGN §7: ready-to-play hero from ruleset.json `presets`. */
export interface ArchetypePreset {
  id: string;
  name: string;
  originId: string;
  roleId: string;
  quirk: string;
  bonusAllocated: Partial<StatBlock>;
  visuals: HeroInstance['visuals'];
}

/** DESIGN §7: ruleset.json extras used by the randomizer. */
export interface StoryCartridge {
  /** Campaign fatigue (David 2026-12-13): primary actions in a row before the acting hero is Winded. Default 2. */
  windedAfterActions?: number;
  entities: EntityDefinition[];
  presets: ArchetypePreset[];
  namePool: string[];
  quirkPool: string[];
}

export interface SaveSlotState {
  /** DESIGN §5.1: clue_item ids found by the party (clue board). Defaults to []. */
  discoveredClueIds: string[];
  /** Phase 2 (DESIGN §5): scenes entered at least once; item and sticker grants happen only the first time. */
  visitedSceneIds: string[];
  /** Phase 2 (DESIGN §5): scenes solved at least once; xpReward is paid only the first time. */
  completedSceneIds: string[];
}

/** DESIGN §5.2: traveler keepsake from another cartridge (display only). */
export interface HeroInstance {
  souvenirs?: { cartridgeId: string; title: string; iconId: string }[];
}

/** DESIGN §2: runtime state of the current scene's target; never written back into cartridge data. */
export interface EncounterState {
  sceneId: string;
  targetVitality: number;
  targetMaxVitality: number;
  shieldLayers: ShieldLayerSpec[];
  /** heroIds that already assisted the current check (max 1 each, DESIGN §3). */
  assistsThisCheck: string[];
}

// ───────────── Tile board (SPEC §9, docs/design/14-tileboard.md; replaces the Phase 3.5 route + grid MapBoard) ─────────────

/** DESIGN §12.2: a choice whose successNextSceneId is this value leaves the tile and returns to the board. */
export const MAP_EXIT = '@map';

/** DESIGN §14.3: items tagged "trinket" are small collectibles from path searches. */
export interface ItemDefinition {
  tags?: string[];
}

/** DESIGN §14.7: board-level extras for the fog board (section A's TileBoardDefinition stays untouched). */
export interface TileBoardDefinition {
  /** Icon drawn on every face-down tile of a campaign board (they all look the same). */
  tileBackIconKey?: string;
  /** Path flips since the last story beat after which the next flip is the next beat. Default 4. */
  storyFallbackFlips?: number;
  /** DESIGN §14.10: most orthogonal steps in one move; flipping a face-down tile ends the move. Default 4. */
  stepsPerTurn?: number;
}

/** DESIGN §14.7: a hint uses this text instead of `text` when the hidden story tile is right next door. May contain {direction}. */
export interface PathEventSpec {
  nearText?: string;
}

/** DESIGN §14.3: manifest.theme may override the four direction words used in hint events. */
export interface CartridgeThemeConfig {
  directionLabels?: Partial<Record<'up' | 'down' | 'left' | 'right', string>>;
}

/** DESIGN §14.4: the part of TileBoardState that is saved (the definition is found again by boardId). */
export interface TileBoardSave {
  boardId: string;
  /** Status by cell id: placed tiles by their id, path cells by `p-r<row>c<col>`. A cell that is not listed is locked (dark). */
  tileStatus: Record<string, TileStatus>;
  partyCurrentTileId: string;
  objectiveCluesFound: number;
  /** Regions whose bonus was already paid (never paid twice). */
  completedRegionIds: string[];
  /** Path tile id -> the path event drawn for it (a reload does not redraw). */
  pathEvents: Record<string, string>;
  /** Path tiles whose "look closer" search was already offered. */
  searched: string[];
  /** DESIGN §14.7: where each campaign tile without a fixed position ended up (the start sits in the center). */
  placed: Record<string, { row: number; col: number }>;
  /** The hidden spot of the next story beat. Never shown. Absent when no beat is left. */
  anchor?: { tileId: string; row: number; col: number };
  /** Path tiles flipped since the anchor was set; at `storyFallbackFlips` the next flip becomes the beat. */
  flipsSinceAnchor: number;
}

/** DESIGN §12.1: runtime state handed to the TileBoard component. */
export interface TileBoardState extends Omit<TileBoardSave, 'boardId'> {
  definition: TileBoardDefinition;
}

/** DESIGN §12.5: which screen the play area shows. */
export type PlayView = 'map' | 'encounter' | 'camp';

export interface StoryCartridge {
  /** DESIGN §14: campaign.json `tileBoards`. Empty when the cartridge has no board (the play screen then never shows MAP_VIEW). */
  tileBoards: TileBoardDefinition[];
  /** chapter id -> board id, from campaign.json `chapters[].tileBoardId`. */
  chapterTileBoards: Record<string, string>;
  /** DESIGN §14.3: campaign.json `pathEvents`; the deck path tiles draw from. */
  pathEvents: PathEventSpec[];
}

export interface SaveSlotState {
  /** DESIGN §14.4: current board. Missing in old saves; rebuilt from currentSceneId. */
  map?: TileBoardSave;
  /** DESIGN §12.1/§12.5: defaults to "encounter". */
  view: PlayView;
}

// ───────────── Phase 4: Uncharted expedition (SPEC §5.3, docs/DESIGN.md §13) ─────────────

/** DESIGN §13.2: one verb the generator can offer for a stat (fights and puzzles are built from these). */
export interface UnchartedAction {
  label: string;
  motion: PuppetMotionId;
  vfx: VfxSpec;
  tags?: string[];
}

/** DESIGN §13.2: authoring kit for the Uncharted generator, from uncharted.json `config.kit`. Absent = the cartridge has no Uncharted mode. */
export interface UnchartedKit {
  backdropId: string;
  /** Hub (start tile) scene. */
  hub: { title: string; prose: string[]; leaveLabel: string; backdropId?: string };
  /** Button labels for cache and blessing scenes. */
  takeLabel: string;
  restLabel: string;
  /** Enemy entities for ordinary fights, and for the Realm Guardian (must have exactly 2 shield layers). */
  encounterEntityIds: string[];
  bossEntityIds: string[];
  /** Items that can appear in a cache (never clue_item). */
  treasureItemIds: string[];
  /** One verb per stat. A fight offers a choice for every stat that counters a shield layer, plus a few extras. */
  actions: Partial<Record<UniversalStatKey, UnchartedAction>>;
  /** Tile / scene titles per archetype. */
  titles?: Partial<Record<TileArchetype, string[]>>;
  /** Base DC; grows by 1 for tiles farther than half the board from the hub. Default 9. */
  baseDc?: number;
  /** Sticker unlocked when the Realm Guardian is beaten. */
  victoryStickerId?: string;
  /** Bonus XP for every hero when the Realm Guardian is beaten. Default 2. */
  victoryXp?: number;
}

export interface StoryCartridge {
  /** DESIGN §13.2. */
  unchartedKit?: UnchartedKit;
}

/** DESIGN §13.4: one expedition run in progress. */
export interface ExpeditionRun {
  seed: number;
  /** Where the campaign save goes back to when the run ends. */
  returnSceneId: string;
  returnLastHubSceneId: string;
  /** Total XP of the first player hero at the start, for the summary; tiles flipped so far. */
  startedAtXp: number;
  tilesFlipped: number;
}

export interface SaveSlotState {
  /** DESIGN §13.4: present exactly while mode === 'uncharted'. */
  expedition?: ExpeditionRun;
}

export interface SceneSpec {
  /** DESIGN §13.3: a blessing site heals the party on the first visit. 'full' = to the maximum. */
  blessing?: { restoreVitality?: number | 'full'; restoreFocus?: number | 'full'; restoreSupply?: number };
}

/** DESIGN §13.5: what an expedition leaves behind when it ends. */
export interface ExpeditionSummary {
  kind: 'safe' | 'emergency' | 'victory';
  bankedItems: ItemDefinition[];
  lostItems: ItemDefinition[];
  xpGained: number;
  tilesFlipped: number;
  stickersWon: string[];
}

/** DESIGN §7: campaign.json `campIntros`. What the Storyteller reads at the campfire when a new adventure starts, keyed by chapter id. */
export interface CampIntro {
  proseParagraphs: string[];
  cues?: StoryCue[];
}

export interface StoryCartridge {
  /** DESIGN §7: optional campfire openings per chapter. */
  campIntros?: Record<string, CampIntro>;
}

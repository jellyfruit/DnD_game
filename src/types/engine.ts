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

// ───────────────────── B. v2 design additions (docs/DESIGN.md) ─────────────────────
// Interface declaration merging adds optional fields to the spec types above.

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

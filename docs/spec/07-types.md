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


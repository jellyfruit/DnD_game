import {
  MAP_EXIT,
  type ChoiceSpec,
  type EntityDefinition,
  type ExpeditionSummary,
  type HeroInstance,
  type ItemDefinition,
  type TileBoardDefinition,
  type TileDefinition,
  type SaveSlotState,
  type SceneSpec,
  type StoryCartridge,
  type TileArchetype,
  type UnchartedAction,
  type UniversalStatKey,
  type WorldModifierSpec,
} from '../types/engine';
import { restParty } from './adventure';
import { advanceFatigue } from './diceEngine';
import { awardXp, playerHeroes } from './heroBuilder';
import { createSeededRng, pick, shuffle, type Rng } from './rng';

/**
 * Uncharted Realms (SPEC §5.3, DESIGN §13): a seeded generator that turns a cartridge's `unchartedKit` into one
 * tile-flip TileBoard plus every scene on it. Pure and genre-neutral: all words come from the cartridge.
 * The same seed always produces the same expedition, so a save only stores the seed.
 */

export const EXPEDITION_CHAPTER_ID = 'ux';
export const EXPEDITION_SCENE_PREFIX = 'ux-';
export const EXPEDITION_HUB_SCENE_ID = 'ux-hub';
export const DEFAULT_BASE_DC = 9;
export const DEFAULT_VICTORY_XP = 2;

export const isExpeditionScene = (sceneId: string) => sceneId.startsWith(EXPEDITION_SCENE_PREFIX);
export const isExpeditionBoard = (boardId: string) => boardId.startsWith(EXPEDITION_SCENE_PREFIX);

/** Does this cartridge have Uncharted content at all? */
export const hasUncharted = (cartridge: Pick<StoryCartridge, 'unchartedKit'>) => !!cartridge.unchartedKit;

/** SPEC §5.3: the mode opens when the main campaign was finished (or the testing override is on). */
export function unchartedUnlocked(cartridge: Pick<StoryCartridge, 'unchartedKit'>, slot: Pick<SaveSlotState, 'campaignCompleted'>, override = false): boolean {
  return hasUncharted(cartridge) && (slot.campaignCompleted || override);
}

export interface GeneratedExpedition {
  board: TileBoardDefinition;
  scenes: Record<string, SceneSpec>;
  modifiers: WorldModifierSpec[];
  /** Stats that counter the Realm Guardian's shield layers (shown on the map as hints). */
  bossId: string;
}

// ───────────── Layout ─────────────

interface Cell {
  id: string;
  row: number;
  col: number;
}

const cellId = (r: number, c: number) => `t${r}-${c}`;
/** DESIGN §14.7. */
export const GUARDIAN_MIN_DISTANCE = 4;
const manhattan = (a: Cell, b: Cell) => Math.abs(a.row - b.row) + Math.abs(a.col - b.col);

/** Splits the free cells into connected blobs around random seed cells (nearest seed wins). */
function assignRegions(rng: Rng, cells: Cell[], count: number): number[] {
  const seeds = shuffle(rng, cells).slice(0, Math.max(1, Math.min(count, cells.length)));
  return cells.map((cell) => {
    let best = 0;
    for (let i = 1; i < seeds.length; i++) if (manhattan(cell, seeds[i]) < manhattan(cell, seeds[best])) best = i;
    return best;
  });
}

const statsOf = (e: EntityDefinition): UniversalStatKey[] => [...new Set((e.shieldLayers ?? []).flatMap((l) => l.counterStats))];

/** Which stats the generator offers for a target: every stat that counters a layer, then a few extras, at most 4. */
function fightStats(rng: Rng, entity: EntityDefinition, actions: Partial<Record<UniversalStatKey, UnchartedAction>>): UniversalStatKey[] {
  const need = statsOf(entity).filter((s) => actions[s]);
  const extras = shuffle(rng, (Object.keys(actions) as UniversalStatKey[]).filter((s) => !need.includes(s)));
  return [...need, ...extras].slice(0, Math.max(need.length, Math.min(4, need.length + 2)));
}

function choiceFor(stat: UniversalStatKey, action: UnchartedAction, dc: number, over: Partial<ChoiceSpec>): ChoiceSpec {
  return {
    id: `a-${stat}`,
    label: action.label,
    motion: action.motion,
    vfx: action.vfx,
    successNextSceneId: MAP_EXIT,
    stat,
    dc,
    tags: action.tags,
    ...over,
  };
}

// ───────────── Generator ─────────────

export function generateExpedition(base: StoryCartridge, seed: number): GeneratedExpedition {
  const kit = base.unchartedKit;
  if (!kit) throw new Error('This cartridge has no Uncharted kit.');
  const cfg = base.unchartedConfig;
  const rng = createSeededRng(seed);
  const rows = cfg.rows;
  const cols = cfg.cols;
  const entityById = new Map(base.entities.map((e) => [e.id, e]));
  const itemById = new Map(base.items.map((i) => [i.id, i]));
  const baseDc = kit.baseDc ?? DEFAULT_BASE_DC;

  const modifiers = (() => {
    if (base.worldModifiers.length === 0) return [];
    const n = Math.min(base.worldModifiers.length, rng() < 0.5 ? 1 : 2);
    return shuffle(rng, base.worldModifiers).slice(0, n);
  })();

  // DESIGN §14.7: the hub is in the middle and the Realm Guardian is far out, at least GUARDIAN_MIN_DISTANCE steps away.
  const startCell: Cell = { id: cellId(Math.floor(rows / 2), Math.floor(cols / 2)), row: Math.floor(rows / 2), col: Math.floor(cols / 2) };
  const faraway: Cell[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (manhattan({ id: '', row: r, col: c }, startCell) >= GUARDIAN_MIN_DISTANCE) faraway.push({ id: cellId(r, c), row: r, col: c });
  }
  if (faraway.length === 0) throw new Error(`The ${rows} × ${cols} board is too small for an Uncharted realm.`);
  const bossCell: Cell = pick(rng, faraway);
  const free: Cell[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const id = cellId(r, c);
    if (id !== startCell.id && id !== bossCell.id) free.push({ id, row: r, col: c });
  }

  // Terrain: connected blobs, one per region (up to 3 regions on a board).
  const regions = shuffle(rng, cfg.regions);
  const regionOf = regions.length ? assignRegions(rng, free, Math.min(3, regions.length)) : free.map(() => 0);

  // Tile kinds: relic clues (one spare), caches, blessings, shrines, the rest are fights.
  const clueCount = Math.min(free.length, cfg.relicsRequired + 1);
  const treasureCount = Math.max(1, Math.round(free.length / 6));
  const blessingCount = Math.max(1, Math.round(free.length / 10));
  const shrineCount = 2;
  const kinds: TileArchetype[] = [];
  const push = (a: TileArchetype, n: number) => { for (let i = 0; i < n; i++) kinds.push(a); };
  push('relic_clue', clueCount);
  push('treasure_cache', treasureCount);
  push('blessing_site', blessingCount);
  push('puzzle_shrine', Math.min(shrineCount, Math.max(0, free.length - kinds.length)));
  while (kinds.length < free.length) kinds.push('encounter_trial');
  const plan = shuffle(rng, kinds);

  const maxDist = Math.max(1, rows - 1 + cols - 1);
  const dcAt = (cell: Cell, bonus = 0) => baseDc + Math.round((2 * manhattan(cell, startCell)) / maxDist) + bonus;

  const titlesFor = (a: TileArchetype, fallback: string) => {
    const list = kit.titles?.[a];
    return list && list.length ? pick(rng, list) : fallback;
  };
  const frag = cfg.proseFragments;
  const detailFor = (a: TileArchetype) => (frag.encounterDetails[a]?.length ? pick(rng, frag.encounterDetails[a]) : '');
  const cueText = () => (frag.cues.length ? pick(rng, frag.cues) : '');

  const scenes: Record<string, SceneSpec> = {};
  const tiles: TileDefinition[] = [];

  const baseScene = (cell: Cell, title: string, detail: string, extraProse: string[], modifierIndex: number): SceneSpec => {
    const lead = modifiers.length ? modifiers[modifierIndex % modifiers.length].atmosphereLead : '';
    const cue = cueText();
    return {
      id: `${EXPEDITION_SCENE_PREFIX}${cell.id}`,
      chapterId: EXPEDITION_CHAPTER_ID,
      title,
      backdropId: kit.backdropId,
      proseParagraphs: [lead, detail, ...extraProse].filter((p) => p.length > 0),
      cues: cue ? [{ type: 'action_prompt', text: cue }] : [],
      hotspots: [],
      choices: [],
    };
  };

  // Start tile: the hub, which also works as a campfire when the party walks back to it.
  const hubScene: SceneSpec = {
    id: EXPEDITION_HUB_SCENE_ID,
    chapterId: EXPEDITION_CHAPTER_ID,
    title: kit.hub.title,
    backdropId: kit.hub.backdropId ?? kit.backdropId,
    isHubCheckpoint: true,
    proseParagraphs: kit.hub.prose,
    cues: [],
    hotspots: [],
    choices: [{
      id: 'set-off', label: kit.hub.leaveLabel, motion: 'sneak', vfx: { preset: 'radial_burst', colorHex: '#e8a33d' },
      successNextSceneId: MAP_EXIT,
    }],
    xpReward: 0,
  };
  scenes[hubScene.id] = hubScene;
  tiles.push({
    id: startCell.id, kind: 'start', title: kit.hub.title, storytellerHook: kit.hub.prose[0] ?? '', recommendedStats: [],
    iconKey: 'ux-hub_start', targetEncounterId: hubScene.id, revisitable: true, row: startCell.row, col: startCell.col,
  });

  free.forEach((cell, i) => {
    const archetype = plan[i];
    const region = regions.length ? regions[regionOf[i] % regions.length] : undefined;
    const common = { row: cell.row, col: cell.col, terrainTag: region?.id, backHintIconKey: region?.biomeHintId };
    let node: TileDefinition;
    if (archetype === 'encounter_trial') {
      const ent = entityById.get(pick(rng, kit.encounterEntityIds))!;
      const dc = dcAt(cell);
      const title = titlesFor(archetype, ent.name);
      const scene = baseScene(cell, title, detailFor(archetype), [ent.description], i);
      scene.targetEntity = { id: ent.id, name: ent.name, visualId: ent.visualId, vitality: ent.maxVitality, maxVitality: ent.maxVitality, mood: ent.mood };
      scene.shieldLayers = (ent.shieldLayers ?? []).map((l) => ({ ...l, hp: l.maxHp, isBroken: false }));
      scene.choices = fightStats(rng, ent, kit.actions).map((s) => choiceFor(s, kit.actions[s]!, dc, { failVitalityCost: 1 }));
      scene.xpReward = 2;
      scenes[scene.id] = scene;
      node = { id: cell.id, kind: 'encounter', title: ent.name, storytellerHook: scene.proseParagraphs[1] ?? scene.proseParagraphs[0] ?? title, recommendedStats: statsOf(ent).slice(0, 2), iconKey: `ux-${archetype}`, targetEncounterId: scene.id, ...common };
    } else if (archetype === 'relic_clue' || archetype === 'puzzle_shrine') {
      const dc = dcAt(cell);
      const title = titlesFor(archetype, region?.name ?? '');
      const scene = baseScene(cell, title, detailFor(archetype), [], i);
      const stats = shuffle(rng, Object.keys(kit.actions) as UniversalStatKey[]).slice(0, 3);
      scene.choices = stats.map((s) => choiceFor(s, kit.actions[s]!, dc, { damage: 0 }));
      scene.xpReward = 1;
      scenes[scene.id] = scene;
      node = { id: cell.id, kind: 'puzzle_clue', title, storytellerHook: detailFor(archetype) || title, recommendedStats: stats.slice(0, 2), iconKey: `ux-${archetype}`, targetEncounterId: scene.id, grantsObjectiveClue: archetype === 'relic_clue', ...common };
      if (node.storytellerHook === '') node.storytellerHook = title;
    } else if (archetype === 'treasure_cache') {
      const itemId = pick(rng, kit.treasureItemIds);
      const item = itemById.get(itemId)!;
      const title = titlesFor(archetype, item.name);
      const scene = baseScene(cell, title, detailFor(archetype), [item.description], i);
      scene.grantsItemIds = [itemId];
      scene.xpReward = 0;
      scene.choices = [{ id: 'take', label: kit.takeLabel, motion: 'celebrate', vfx: { preset: 'radial_burst', colorHex: '#ffd34e', iconId: 'star' }, successNextSceneId: MAP_EXIT }];
      scenes[scene.id] = scene;
      node = { id: cell.id, kind: 'treasure_boon', title, storytellerHook: scene.proseParagraphs[1] ?? title, recommendedStats: [], iconKey: `ux-${archetype}`, targetEncounterId: scene.id, ...common };
    } else {
      const title = titlesFor('blessing_site', region?.name ?? '');
      const scene = baseScene(cell, title, detailFor('blessing_site'), [], i);
      scene.blessing = { restoreVitality: 'full', restoreFocus: 1, restoreSupply: 2 };
      scene.xpReward = 0;
      scene.choices = [{ id: 'rest', label: kit.restLabel, motion: 'celebrate', vfx: { preset: 'status_float', colorHex: '#ff8fb1', iconId: 'heart' }, successNextSceneId: MAP_EXIT }];
      scenes[scene.id] = scene;
      node = { id: cell.id, kind: 'treasure_boon', title, storytellerHook: scene.proseParagraphs[1] ?? title, recommendedStats: [], iconKey: 'ux-blessing_site', targetEncounterId: scene.id, ...common };
    }
    tiles.push(node);
  });

  // Realm Guardian: two shield layers, sealed until enough relic clues are found.
  const boss = entityById.get(pick(rng, kit.bossEntityIds))!;
  const bossDc = dcAt(bossCell, 1);
  const bossScene = baseScene(bossCell, boss.name, detailFor('guardian_boss'), [boss.description], 0);
  bossScene.targetEntity = { id: boss.id, name: boss.name, visualId: boss.visualId, vitality: boss.maxVitality, maxVitality: boss.maxVitality, mood: boss.mood };
  bossScene.shieldLayers = (boss.shieldLayers ?? []).map((l) => ({ ...l, hp: l.maxHp, isBroken: false }));
  bossScene.choices = fightStats(rng, boss, kit.actions).map((s) => choiceFor(s, kit.actions[s]!, bossDc, { failVitalityCost: 2 }));
  bossScene.xpReward = 3;
  scenes[bossScene.id] = bossScene;
  tiles.push({
    id: bossCell.id, kind: 'boss', title: boss.name, storytellerHook: bossScene.proseParagraphs[1] ?? boss.description,
    recommendedStats: statsOf(boss).slice(0, 2), iconKey: 'ux-guardian_boss', targetEncounterId: bossScene.id, row: bossCell.row, col: bossCell.col,
  });

  const board: TileBoardDefinition = {
    id: `${EXPEDITION_SCENE_PREFIX}${seed}`,
    mode: 'expedition',
    title: base.manifest.title,
    startTileId: startCell.id,
    rows,
    cols,
    flipCost: 1,
    requiredClues: cfg.relicsRequired,
    tiles: tiles.sort((a, b) => a.row! - b.row! || a.col! - b.col!),
  };
  return { board, scenes, modifiers, bossId: boss.id };
}

/** The cartridge the player actually sees during a run: the base cartridge plus the generated board, scenes and chapter. */
export function withExpedition(base: StoryCartridge, seed: number): { cartridge: StoryCartridge; modifiers: WorldModifierSpec[] } {
  const gen = generateExpedition(base, seed);
  const cartridge: StoryCartridge = {
    ...base,
    scenes: { ...base.scenes, ...gen.scenes },
    tileBoards: [...base.tileBoards, gen.board],
    chapters: [...base.chapters, { id: EXPEDITION_CHAPTER_ID, title: base.manifest.title, sceneIds: [EXPEDITION_HUB_SCENE_ID, ...Object.keys(gen.scenes).filter((id) => id !== EXPEDITION_HUB_SCENE_ID)] }],
    chapterTileBoards: { ...base.chapterTileBoards, [EXPEDITION_CHAPTER_ID]: gen.board.id },
  };
  return { cartridge, modifiers: gen.modifiers };
}

// ───────────── Run lifecycle (DESIGN §13.4, §13.5) ─────────────

/** Starts an expedition on a save: the party rests and walks into the hub. Items found only count for this run. */
export function startExpedition(base: StoryCartridge, slot: SaveSlotState, seed: number): { slot: SaveSlotState; cartridge: StoryCartridge } {
  const { cartridge, modifiers } = withExpedition(base, seed);
  const lead = playerHeroes(slot.party)[0];
  const next: SaveSlotState = {
    ...slot,
    mode: 'uncharted',
    expedition: {
      seed,
      returnSceneId: slot.currentSceneId,
      returnLastHubSceneId: slot.lastHubSceneId,
      startedAtXp: lead?.xp ?? 0,
      tilesFlipped: 0,
    },
    activeModifiers: modifiers,
    unbankedLoot: [],
    map: undefined,
    view: 'encounter',
    supply: cartridge.unchartedConfig.startingSupply,
    maxSupply: cartridge.unchartedConfig.maxSupply,
    party: restParty(slot.party),
    currentSceneId: EXPEDITION_HUB_SCENE_ID,
    lastHubSceneId: EXPEDITION_HUB_SCENE_ID,
  };
  return { slot: next, cartridge };
}

/** Vanguard fatigue (SPEC §5.3): only with 2 or more real heroes, since computer companions cannot lead. */
export function applyTileFatigue(slot: SaveSlotState): SaveSlotState {
  if (!slot.expedition || playerHeroes(slot.party).length < 2) return slot;
  return { ...slot, party: advanceFatigue(slot.party, slot.activeHeroId) };
}

/** Which way a run ends when the player chooses to leave: with supply left it is a safe trip home. */
export const leaveKind = (slot: Pick<SaveSlotState, 'supply'>): 'safe' | 'emergency' => (slot.supply > 0 ? 'safe' : 'emergency');

/** A hero counted for the summary: first real hero. */
const leadOf = (party: readonly HeroInstance[]) => playerHeroes(party)[0];

/**
 * Ends the run and puts the save back into campaign mode at the scene it left.
 * safe / victory: loot goes to the shared stash. emergency: unbanked loot is lost; XP and stickers are always kept.
 * victory: bonus XP and the cartridge's victory sticker.
 */
export function endExpedition(cartridge: StoryCartridge, slot: SaveSlotState, kind: ExpeditionSummary['kind']): { slot: SaveSlotState; summary: ExpeditionSummary } {
  const run = slot.expedition;
  if (!run) throw new Error('No expedition is running.');
  const kit = cartridge.unchartedKit;
  const loot: ItemDefinition[] = slot.unbankedLoot;
  const banked = kind === 'emergency' ? [] : loot;
  const stickersWon: string[] = [];
  let party = slot.party;
  let unlockedStickerIds = slot.unlockedStickerIds;
  if (kind === 'victory') {
    party = awardXp(party, kit?.victoryXp ?? DEFAULT_VICTORY_XP);
    if (kit?.victoryStickerId && !unlockedStickerIds.includes(kit.victoryStickerId)) {
      unlockedStickerIds = [...unlockedStickerIds, kit.victoryStickerId];
      stickersWon.push(kit.victoryStickerId);
    }
  }
  const next: SaveSlotState = {
    ...slot,
    mode: 'campaign',
    expedition: undefined,
    activeModifiers: undefined,
    map: undefined,
    view: 'encounter',
    party: restParty(party),
    unlockedStickerIds,
    sharedStash: [...slot.sharedStash, ...banked],
    unbankedLoot: [],
    supply: cartridge.unchartedConfig.startingSupply,
    currentSceneId: run.returnSceneId,
    lastHubSceneId: run.returnLastHubSceneId,
    visitedSceneIds: slot.visitedSceneIds.filter((id) => !isExpeditionScene(id)),
    completedSceneIds: slot.completedSceneIds.filter((id) => !isExpeditionScene(id)),
  };
  const summary: ExpeditionSummary = {
    kind,
    bankedItems: banked,
    lostItems: kind === 'emergency' ? loot : [],
    xpGained: Math.max(0, (leadOf(party)?.xp ?? 0) - run.startedAtXp),
    tilesFlipped: run.tilesFlipped,
    stickersWon,
  };
  return { slot: next, summary };
}

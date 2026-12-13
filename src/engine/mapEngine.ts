import {
  MAP_EXIT,
  type HeroInstance,
  type ItemDefinition,
  type PathEventSpec,
  type SaveSlotState,
  type SceneSpec,
  type StoryCartridge,
  type TileBoardDefinition,
  type TileBoardSave,
  type TileBoardState,
  type TileDefinition,
  type TileStatus,
} from '../types/engine';
import { receiveItem } from './adventure';
import { createSeededRng, pick, type Rng } from './rng';

/**
 * Unified tile-flip board rules (SPEC §9, docs/design/14-tileboard.md). Pure functions over a cartridge's
 * TileBoardDefinition and the saved TileBoardSave. Genre-agnostic: every label, icon and terrain name comes from the cartridge.
 *
 * A board is a rows × cols grid. `board.tiles` lists the tiles a cartridge placed (story tiles, or a generated deck);
 * every other cell is a path tile with id `p-r<row>c<col>` that draws a path event when flipped.
 */

// ───────────── Constants and lookups ─────────────

export const DEFAULT_ROWS = 4;
export const DEFAULT_COLS = 6;
export const DEFAULT_EXPEDITION_FLIP_COST = 1;
export const DEFAULT_REQUIRED_CLUES = 2;
export const MIN_REGION_SIZE = 3;
/** Scene ids made at run time for a path tile's "look closer" search (DESIGN §14.3). */
export const PATH_SCENE_PREFIX = 'pe-';

export const rowsOf = (board: TileBoardDefinition) => board.rows ?? DEFAULT_ROWS;
export const colsOf = (board: TileBoardDefinition) => board.cols ?? DEFAULT_COLS;
export const pathTileId = (row: number, col: number) => `p-r${row}c${col}`;
export const pathSceneId = (boardId: string, tileId: string) => `${PATH_SCENE_PREFIX}${boardId}-${tileId}`;
export const isPathScene = (sceneId: string) => sceneId.startsWith(PATH_SCENE_PREFIX);

export function boardById(cartridge: Pick<StoryCartridge, 'tileBoards'>, id: string): TileBoardDefinition | undefined {
  return cartridge.tileBoards.find((b) => b.id === id);
}

export function tileById(board: TileBoardDefinition, id: string): TileDefinition | undefined {
  return board.tiles.find((t) => t.id === id);
}

/** The scene a tile opens: its encounter, or its camp (a hub checkpoint scene). Undefined for an empty tile. */
export function entrySceneId(tile: TileDefinition): string | undefined {
  return tile.kind === 'camp_hub' ? (tile.campId ?? tile.targetEncounterId) : tile.targetEncounterId;
}

export interface Cell {
  id: string;
  row: number;
  col: number;
  /** Absent for a path tile. */
  tile?: TileDefinition;
}

const cellCache = new WeakMap<TileBoardDefinition, Cell[]>();

/** Every cell of the board in row-major order: placed tiles plus a path tile for each empty cell. */
export function cellsOf(board: TileBoardDefinition): Cell[] {
  const hit = cellCache.get(board);
  if (hit) return hit;
  const at = new Map<string, TileDefinition>();
  for (const t of board.tiles) at.set(`${t.row},${t.col}`, t);
  const out: Cell[] = [];
  for (let r = 0; r < rowsOf(board); r++) {
    for (let c = 0; c < colsOf(board); c++) {
      const tile = at.get(`${r},${c}`);
      out.push(tile ? { id: tile.id, row: r, col: c, tile } : { id: pathTileId(r, c), row: r, col: c });
    }
  }
  cellCache.set(board, out);
  return out;
}

export const cellById = (board: TileBoardDefinition, id: string): Cell | undefined => cellsOf(board).find((c) => c.id === id);
export const isPathTile = (board: TileBoardDefinition, id: string) => !!cellById(board, id) && !tileById(board, id);

/** Up / down / left / right neighbours (no diagonals, DESIGN §12.3). */
export function adjacentIds(board: TileBoardDefinition, id: string): string[] {
  const me = cellById(board, id);
  if (!me) return [];
  return cellsOf(board)
    .filter((o) => Math.abs(o.row - me.row) + Math.abs(o.col - me.col) === 1)
    .map((o) => o.id);
}

export const flipCostOf = (board: TileBoardDefinition) =>
  board.flipCost ?? (board.mode === 'expedition' ? DEFAULT_EXPEDITION_FLIP_COST : 0);

/** Objective clues that unlock the Boss tile. 0 means "no seal, no counter". */
export function requiredCluesOf(board: TileBoardDefinition): number {
  if (board.requiredClues !== undefined) return board.requiredClues;
  return board.tiles.some((t) => t.grantsObjectiveClue) ? DEFAULT_REQUIRED_CLUES : 0;
}

// ───────────── Scene ownership (DESIGN §12.2) ─────────────

export interface SceneOwner {
  boardId: string;
  tileId: string;
}

/** Every tile entry scene in the cartridge, across all boards. */
export function entryScenes(cartridge: Pick<StoryCartridge, 'tileBoards'>): Set<string> {
  const out = new Set<string>();
  for (const b of cartridge.tileBoards) for (const t of b.tiles) {
    const e = entrySceneId(t);
    if (e) out.add(e);
  }
  return out;
}

/** Scenes a tile owns: reachable from its entry scene without passing through another tile's entry. */
export function ownedScenes(
  cartridge: Pick<StoryCartridge, 'tileBoards' | 'scenes'>,
  tile: TileDefinition,
  entries: Set<string> = entryScenes(cartridge),
): Set<string> {
  const own = entrySceneId(tile);
  const seen = new Set<string>();
  if (!own) return seen;
  const stack = [own];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || !cartridge.scenes[id]) continue;
    if (id !== own && entries.has(id)) continue;
    seen.add(id);
    for (const c of cartridge.scenes[id].choices) stack.push(c.successNextSceneId, ...(c.failNextSceneId ? [c.failNextSceneId] : []));
  }
  return seen;
}

const ownerCache = new WeakMap<object, Map<string, SceneOwner>>();

/** scene id -> owning tile. Cached per cartridge object. */
export function sceneOwners(cartridge: Pick<StoryCartridge, 'tileBoards' | 'scenes'>): Map<string, SceneOwner> {
  const hit = ownerCache.get(cartridge);
  if (hit) return hit;
  const entries = entryScenes(cartridge);
  const map = new Map<string, SceneOwner>();
  for (const b of cartridge.tileBoards) for (const t of b.tiles) {
    for (const sid of ownedScenes(cartridge, t, entries)) if (!map.has(sid)) map.set(sid, { boardId: b.id, tileId: t.id });
  }
  ownerCache.set(cartridge, map);
  return map;
}

// ───────────── Seals and availability (DESIGN §14.2) ─────────────

const statusOf = (save: TileBoardSave, id: string): TileStatus => save.tileStatus[id] ?? 'locked';

export interface TileSeal {
  /** `requires` ids that are not cleared yet. */
  requires: string[];
  /** Objective clues still missing for a Boss tile. */
  cluesMissing: number;
}

/** Why a story tile cannot be flipped even next to a cleared tile. Null when nothing seals it. */
export function sealOf(board: TileBoardDefinition, save: TileBoardSave, tile: TileDefinition): TileSeal | null {
  const requires = (tile.requires ?? []).filter((id) => statusOf(save, id) !== 'cleared');
  const cluesMissing = tile.kind === 'boss' ? Math.max(0, requiredCluesOf(board) - save.objectiveCluesFound) : 0;
  return requires.length || cluesMissing ? { requires, cluesMissing } : null;
}

const touchesCleared = (board: TileBoardDefinition, save: TileBoardSave, id: string) =>
  adjacentIds(board, id).some((n) => statusOf(save, n) === 'cleared');

/**
 * Re-opens locked cells that are next to a cleared tile and not sealed (requires, boss clue gate).
 * Never closes anything. Cells missing from the save count as locked.
 */
export function refreshAvailability(board: TileBoardDefinition, save: TileBoardSave): TileBoardSave {
  const tileStatus = { ...save.tileStatus };
  for (const cell of cellsOf(board)) {
    if (statusOf(save, cell.id) !== 'locked') continue;
    if (!touchesCleared(board, save, cell.id)) continue;
    if (cell.tile && sealOf(board, save, cell.tile)) continue;
    tileStatus[cell.id] = 'available';
  }
  return { ...save, tileStatus };
}

// ───────────── State construction ─────────────

function allLocked(board: TileBoardDefinition): Record<string, TileStatus> {
  return Object.fromEntries(cellsOf(board).map((c) => [c.id, 'locked' as TileStatus]));
}

/** Tiles the story required before `id` (transitively). */
export function requiredBefore(board: TileBoardDefinition, id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = tileById(board, stack.pop()!);
    for (const r of cur?.requires ?? []) if (!out.has(r)) {
      out.add(r);
      stack.push(r);
    }
  }
  return out;
}

/** Fresh board: the start tile is where the party stands (revealed while its opening scene plays, cleared if it has none). */
export function initialMapState(board: TileBoardDefinition): TileBoardSave {
  return mapStateForTile(board, board.startTileId);
}

/**
 * Board state with the party standing on `tileId` (its scene in progress). The start tile and every tile the story
 * required before it count as cleared. Used for new games, chapter changes, restarts and old saves.
 */
export function mapStateForTile(board: TileBoardDefinition, tileId: string): TileBoardSave {
  const tileStatus = allLocked(board);
  tileStatus[board.startTileId] = 'cleared';
  for (const id of requiredBefore(board, tileId)) tileStatus[id] = 'cleared';
  const here = tileById(board, tileId);
  tileStatus[tileId] = here && entrySceneId(here) ? 'revealed' : 'cleared';
  return refreshAvailability(board, {
    boardId: board.id, tileStatus, partyCurrentTileId: tileId, objectiveCluesFound: 0, completedRegionIds: [], pathEvents: {}, searched: [],
  });
}

export function toBoardState(board: TileBoardDefinition, save: TileBoardSave): TileBoardState {
  const { boardId: _id, ...rest } = save;
  void _id;
  return { ...rest, definition: board };
}

/** Can the player walk onto this tile now? Available tiles, plus cleared tiles marked revisitable (camps). */
export function isEnterable(board: TileBoardDefinition, save: TileBoardSave, id: string): boolean {
  if (!cellById(board, id)) return false;
  const st = statusOf(save, id);
  if (st === 'available') return true;
  const tile = tileById(board, id);
  return st === 'cleared' && !!tile?.revisitable && id !== save.partyCurrentTileId;
}

/** Can the player tap this tile? Enterable tiles, plus a sealed story tile next to the cleared path (the banner says why). */
export function isSelectable(board: TileBoardDefinition, save: TileBoardSave, id: string): boolean {
  if (isEnterable(board, save, id)) return true;
  const tile = tileById(board, id);
  return !!tile && statusOf(save, id) === 'locked' && !!sealOf(board, save, tile) && touchesCleared(board, save, id);
}

/** Camp tiles the party may walk back to, nearest to the party first. */
export function reachableCamps(board: TileBoardDefinition, save: TileBoardSave): TileDefinition[] {
  const here = cellById(board, save.partyCurrentTileId);
  const dist = (t: TileDefinition) => (here ? Math.abs(t.row - here.row) + Math.abs(t.col - here.col) : 0);
  return board.tiles.filter((t) => t.kind === 'camp_hub' && isEnterable(board, save, t.id)).sort((a, b) => dist(a) - dist(b));
}

// ───────────── Path events (DESIGN §14.3) ─────────────

export type Direction = 'up' | 'down' | 'left' | 'right';

/** The path event deck for a board: `board.pathEventIds` picks a subset of the cartridge's events. */
export function eventDeckOf(cartridge: Pick<StoryCartridge, 'pathEvents'>, board: TileBoardDefinition): PathEventSpec[] {
  const all = cartridge.pathEvents ?? [];
  return board.pathEventIds ? all.filter((e) => board.pathEventIds!.includes(e.id)) : all;
}

/** FNV-1a, so string keys (save slot, board id, tile id) become rng seeds. */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The nearest story tile that is not sealed and not flipped yet (what a hint points at). Null when none is left. */
export function hintTargetOf(board: TileBoardDefinition, save: TileBoardSave, fromId: string): TileDefinition | null {
  const from = cellById(board, fromId);
  if (!from) return null;
  let best: TileDefinition | null = null;
  let bestDist = Infinity;
  for (const t of board.tiles) {
    if (t.kind === 'start') continue;
    const st = statusOf(save, t.id);
    if (st === 'revealed' || st === 'cleared' || sealOf(board, save, t)) continue;
    const d = Math.abs(t.row - from.row) + Math.abs(t.col - from.col);
    if (d < bestDist) {
      best = t;
      bestDist = d;
    }
  }
  return best;
}

/** Which of the four directions the target lies in from `fromId` (the longer axis wins; a tie counts as sideways). */
export function directionOf(board: TileBoardDefinition, from: string, to: TileDefinition): Direction | null {
  const a = cellById(board, from);
  if (!a) return null;
  const dr = to.row - a.row;
  const dc = to.col - a.col;
  if (dr === 0 && dc === 0) return null;
  if (Math.abs(dr) > Math.abs(dc)) return dr < 0 ? 'up' : 'down';
  return dc < 0 ? 'left' : 'right';
}

/**
 * Draws the path event for a face-down path tile: seeded by `seedKey` + board + tile, and never repeats an event
 * until the whole deck has been used once on this board. Hints are only drawn while a story tile is left to point at.
 */
export function drawPathEvent(
  deck: PathEventSpec[],
  board: TileBoardDefinition,
  save: TileBoardSave,
  tileId: string,
  seedKey: string,
): PathEventSpec | null {
  const canHint = !!hintTargetOf(board, save, tileId);
  const pool = deck.filter((e) => e.kind !== 'hint' || canHint);
  if (pool.length === 0) return null;
  const used = Object.values(save.pathEvents);
  const times = (e: PathEventSpec) => used.filter((id) => id === e.id).length;
  const fewest = Math.min(...pool.map(times));
  const fresh = pool.filter((e) => times(e) === fewest);
  const rng = createSeededRng(hashSeed(`${seedKey}|${board.id}|${tileId}`));
  const total = fresh.reduce((n, e) => n + (e.weight ?? 1), 0);
  let roll = rng() * total;
  for (const e of fresh) {
    roll -= e.weight ?? 1;
    if (roll < 0) return e;
  }
  return fresh[fresh.length - 1];
}

export interface SearchLabels {
  title: string;
  lookLabel: string;
  goLabel: string;
  okLabel: string;
}

/** Context for turning a search event into playable scenes. */
export interface SearchContext {
  items: ItemDefinition[];
  /** Scene the party just came from; its chapter and backdrop are borrowed. */
  fromScene: Pick<SceneSpec, 'chapterId' | 'backdropId'>;
  labels: SearchLabels;
  seedKey: string;
}

/**
 * Run-time scenes for a "look closer" search (DESIGN §14.3): the offer, a found scene that grants one trinket,
 * and a nothing-found scene. Every choice leaves with "@map". Returns the scenes keyed by id and the entry id.
 */
export function searchScenes(
  board: TileBoardDefinition,
  tileId: string,
  event: PathEventSpec,
  ctx: SearchContext,
): { sceneId: string; scenes: Record<string, SceneSpec> } {
  const id = pathSceneId(board.id, tileId);
  const check = event.check ?? { stat: 'sense' as const, dc: 11 };
  const known = (event.rewardItemIds ?? []).filter((r) => ctx.items.some((i) => i.id === r));
  const reward = known.length ? pick(createSeededRng(hashSeed(`${ctx.seedKey}|${board.id}|${tileId}|reward`)), known) : undefined;
  const base = (sceneId: string, prose: string[], choices: SceneSpec['choices']): SceneSpec => ({
    id: sceneId, chapterId: ctx.fromScene.chapterId, title: ctx.labels.title, backdropId: ctx.fromScene.backdropId,
    proseParagraphs: prose, cues: [], hotspots: [], xpReward: 0, choices,
  });
  const ok = (sceneId: string): SceneSpec['choices'] => [
    { id: `ok-${sceneId}`, label: ctx.labels.okLabel, motion: 'celebrate', vfx: { preset: 'radial_burst', colorHex: '#ffd34e', iconId: 'star' }, successNextSceneId: MAP_EXIT },
  ];
  const found = base(`${id}-found`, [event.successText ?? ''].filter(Boolean), ok(`${id}-found`));
  if (reward) found.grantsItemIds = [reward];
  const none = base(`${id}-none`, [event.failText ?? ''].filter(Boolean), ok(`${id}-none`));
  const offer = base(id, [event.text], [
    {
      id: 'look', label: ctx.labels.lookLabel, motion: 'investigate', vfx: { preset: 'radial_burst', colorHex: '#8fd0ff', iconId: 'star' },
      stat: check.stat, dc: check.dc, damage: 0, successNextSceneId: found.id, failNextSceneId: none.id,
    },
    { id: 'go', label: ctx.labels.goLabel, motion: 'idle', vfx: { preset: 'radial_burst', colorHex: '#ffffff', iconId: 'star' }, successNextSceneId: MAP_EXIT },
  ]);
  return { sceneId: id, scenes: { [offer.id]: offer, [found.id]: found, [none.id]: none } };
}

/** The cartridge without any run-time path scenes. */
export function withoutPathScenes(cartridge: StoryCartridge): StoryCartridge {
  if (!Object.keys(cartridge.scenes).some(isPathScene)) return cartridge;
  return { ...cartridge, scenes: Object.fromEntries(Object.entries(cartridge.scenes).filter(([k]) => !isPathScene(k))) };
}

/** The save without records of run-time path scenes (they are rebuilt on demand and never replayed). */
export function dropPathSceneRecords(slot: SaveSlotState): SaveSlotState {
  if (![...slot.visitedSceneIds, ...slot.completedSceneIds].some(isPathScene)) return slot;
  return {
    ...slot,
    visitedSceneIds: slot.visitedSceneIds.filter((s) => !isPathScene(s)),
    completedSceneIds: slot.completedSceneIds.filter((s) => !isPathScene(s)),
  };
}

// ───────────── Travelling and clearing ─────────────

export interface TravelResult {
  save: TileBoardSave;
  /** Scene to open now. Undefined when the tile is settled on the board itself (its event is read in the banner). */
  sceneId?: string;
  /** A face-down tile was flipped (costs supply when the board has a flip cost). */
  flipped: boolean;
  /** The tile was cleared by arriving; the caller handles its clue and region effects through `clearTile`. */
  clearedNow: boolean;
  /** Path tile: the drawn event. */
  pathEvent?: PathEventSpec;
  /** Hint events: where the next story tile lies. */
  direction?: Direction | null;
}

export interface TravelOptions {
  /** Path event deck (`eventDeckOf`). Without one a path tile is just empty ground. */
  deck?: PathEventSpec[];
  seedKey?: string;
}

/** Moves the party token to an enterable tile. Null if it cannot be entered. */
export function travelTo(board: TileBoardDefinition, save: TileBoardSave, tileId: string, opts: TravelOptions = {}): TravelResult | null {
  if (!isEnterable(board, save, tileId)) return null;
  const tile = tileById(board, tileId);
  const status = statusOf(save, tileId);
  const flipped = status === 'available';
  let next: TileBoardSave = { ...save, partyCurrentTileId: tileId };
  if (flipped) next = { ...next, tileStatus: { ...next.tileStatus, [tileId]: 'revealed' } };
  if (tile) {
    const sceneId = entrySceneId(tile);
    return { save: next, sceneId, flipped, clearedNow: !sceneId && flipped };
  }
  // A path tile: draw its event (one draw per tile, kept in the save).
  const known = next.pathEvents[tileId] && (opts.deck ?? []).find((e) => e.id === next.pathEvents[tileId]);
  const event = known || drawPathEvent(opts.deck ?? [], board, next, tileId, opts.seedKey ?? '');
  if (!event) return { save: next, flipped, clearedNow: true };
  next = { ...next, pathEvents: { ...next.pathEvents, [tileId]: event.id } };
  if (event.kind === 'search') {
    next = { ...next, searched: next.searched.includes(tileId) ? next.searched : [...next.searched, tileId] };
    return { save: next, sceneId: pathSceneId(board.id, tileId), flipped, clearedNow: false, pathEvent: event };
  }
  if (event.kind !== 'hint') return { save: next, flipped, clearedNow: true, pathEvent: event };
  const target = hintTargetOf(board, next, tileId);
  return { save: next, flipped, clearedNow: true, pathEvent: event, direction: target ? directionOf(board, tileId, target) : null };
}

export interface ClearResult {
  save: TileBoardSave;
  clueGained: boolean;
  /** Regions that just became complete (bonus not yet paid; pay with `applyRegionBonus`). */
  newRegionIds: string[];
}

/** Marks a tile cleared: counts its objective clue once, opens neighbours, detects finished regions. */
export function clearTile(board: TileBoardDefinition, save: TileBoardSave, tileId: string): ClearResult {
  if (!cellById(board, tileId) || statusOf(save, tileId) === 'cleared') return { save, clueGained: false, newRegionIds: [] };
  const clueGained = !!tileById(board, tileId)?.grantsObjectiveClue;
  let next: TileBoardSave = {
    ...save,
    tileStatus: { ...save.tileStatus, [tileId]: 'cleared' },
    objectiveCluesFound: save.objectiveCluesFound + (clueGained ? 1 : 0),
  };
  next = refreshAvailability(board, next);
  const newRegionIds = findCompletedRegions(board, next);
  if (newRegionIds.length) next = { ...next, completedRegionIds: [...next.completedRegionIds, ...newRegionIds] };
  return { save: next, clueGained, newRegionIds };
}

// ───────────── Regions (DESIGN §12.4) ─────────────

/** Groups of tiles sharing a terrainTag and touching up/down/left/right. */
export function terrainRegions(board: TileBoardDefinition): { id: string; tag: string; tileIds: string[] }[] {
  const tiles = board.tiles.filter((t) => t.terrainTag);
  const seen = new Set<string>();
  const out: { id: string; tag: string; tileIds: string[] }[] = [];
  for (const t of tiles) {
    if (seen.has(t.id)) continue;
    const group: string[] = [];
    const stack = [t.id];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      group.push(id);
      for (const nb of adjacentIds(board, id)) if (tileById(board, nb)?.terrainTag === t.terrainTag && !seen.has(nb)) stack.push(nb);
    }
    group.sort();
    out.push({ id: `${t.terrainTag}#${group[0]}`, tag: t.terrainTag!, tileIds: group });
  }
  return out;
}

/** Regions of at least 3 connected same-terrain tiles that are all cleared and not yet rewarded. */
export function findCompletedRegions(board: TileBoardDefinition, save: TileBoardSave): string[] {
  return terrainRegions(board)
    .filter((r) => r.tileIds.length >= MIN_REGION_SIZE && !save.completedRegionIds.includes(r.id) && r.tileIds.every((id) => statusOf(save, id) === 'cleared'))
    .map((r) => r.id);
}

export interface RegionBonusSummary {
  focus: number;
  supply: number;
  itemIds: string[];
}

/** What a finished region pays: the cartridge's `regionBonus`, or +1 focus for the whole party (approved default). */
export function regionBonusOf(board: TileBoardDefinition): RegionBonusSummary {
  const b = board.regionBonus;
  if (!b) return { focus: 1, supply: 0, itemIds: [] };
  return { focus: b.restoreFocus ?? 0, supply: b.restoreSupply ?? 0, itemIds: b.grantItemIds ?? [] };
}

/** Pays the bonus for `count` finished regions. Focus and supply are capped at their maximum. */
export function applyRegionBonus(
  cartridge: Pick<StoryCartridge, 'items'>,
  board: TileBoardDefinition,
  slot: SaveSlotState,
  count: number,
): SaveSlotState {
  if (count <= 0) return slot;
  const bonus = regionBonusOf(board);
  let next: SaveSlotState = {
    ...slot,
    party: slot.party.map((h: HeroInstance) => ({ ...h, focusPool: Math.min(h.maxFocusPool, h.focusPool + bonus.focus * count) })),
    supply: Math.min(slot.maxSupply, slot.supply + bonus.supply * count),
  };
  for (let i = 0; i < count; i++) {
    for (const id of bonus.itemIds) {
      const item = cartridge.items.find((x) => x.id === id);
      if (item) next = { ...next, ...receiveItem(next, next.activeHeroId, item) };
    }
  }
  return next;
}

// ───────────── Supply (DESIGN §12.4) ─────────────

/** Supply after flipping a tile. Never below 0 (flipping at 0 is allowed; checks then have Disadvantage). */
export const spendSupply = (supply: number, cost: number) => Math.max(0, supply - cost);

/** Only boards that charge for flips use supply: an empty supply gives Disadvantage on checks there. */
export function supplyIsEmpty(board: TileBoardDefinition | undefined, slot: Pick<SaveSlotState, 'supply'>): boolean {
  return !!board && flipCostOf(board) > 0 && slot.supply <= 0;
}

// ───────────── Scene chain transitions (DESIGN §12.2) ─────────────

export type Transition = { kind: 'stay' } | { kind: 'map' };

/**
 * Decides what happens when a choice leaves a scene for `nextSceneId`.
 * "@map", or another tile's entry scene on the same board, ends the current tile and returns to the board.
 * Anything else (the tile's own scenes, or another chapter's start) is just the next scene.
 */
export function resolveTransition(cartridge: StoryCartridge, slot: SaveSlotState, nextSceneId: string): Transition {
  if (!slot.map) return { kind: 'stay' };
  if (nextSceneId === MAP_EXIT) return { kind: 'map' };
  const owner = sceneOwners(cartridge).get(nextSceneId);
  if (owner && owner.boardId === slot.map.boardId && owner.tileId !== slot.map.partyCurrentTileId) return { kind: 'map' };
  return { kind: 'stay' };
}

/**
 * Keeps slot.map in step with the scene being entered. Same tile (or its run-time search scenes): unchanged.
 * Anything else (new chapter, restart from a hub, an old save without a map): the board is rebuilt around the scene's
 * tile. A new board that charges for flips starts with full supply. A scene outside every board drops the map.
 */
export function syncMapToScene(cartridge: StoryCartridge, slot: SaveSlotState, sceneId: string): SaveSlotState {
  if (cartridge.tileBoards.length === 0) return slot;
  const cur = slot.map;
  if (cur && sceneId.startsWith(pathSceneId(cur.boardId, cur.partyCurrentTileId))) return slot;
  const owner = sceneOwners(cartridge).get(sceneId);
  if (!owner) return cur ? { ...slot, map: undefined } : slot;
  const board = boardById(cartridge, owner.boardId)!;
  if (cur && cur.boardId === owner.boardId && cur.partyCurrentTileId === owner.tileId) {
    if (statusOf(cur, owner.tileId) === 'cleared' || statusOf(cur, owner.tileId) === 'revealed') return slot;
    return { ...slot, map: { ...cur, tileStatus: { ...cur.tileStatus, [owner.tileId]: 'revealed' } } };
  }
  const rebuilt = mapStateForTile(board, owner.tileId);
  const entering = flipCostOf(board) > 0 && cur?.boardId !== board.id;
  return { ...slot, map: rebuilt, ...(entering ? { supply: slot.maxSupply } : {}) };
}

/** Leaves the tile the party is standing on: it becomes cleared (clue, neighbours, regions) and regions are paid. */
export function finishCurrentTile(
  cartridge: StoryCartridge,
  slot: SaveSlotState,
): { slot: SaveSlotState; clueGained: boolean; newRegionIds: string[] } {
  const map = slot.map;
  const board = map && boardById(cartridge, map.boardId);
  if (!map || !board) return { slot, clueGained: false, newRegionIds: [] };
  const res = clearTile(board, map, map.partyCurrentTileId);
  let next: SaveSlotState = { ...slot, map: res.save };
  next = applyRegionBonus(cartridge, board, next, res.newRegionIds.length);
  return { slot: next, clueGained: res.clueGained, newRegionIds: res.newRegionIds };
}

export type { Rng };

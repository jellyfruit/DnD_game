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

export const DEFAULT_ROWS = 5;
export const DEFAULT_COLS = 7;
export const DEFAULT_EXPEDITION_FLIP_COST = 1;
export const DEFAULT_REQUIRED_CLUES = 2;
export const DEFAULT_FALLBACK_FLIPS = 4;
export const MIN_REGION_SIZE = 3;
/** The hidden next story beat is placed this many steps from the tile that just ended (DESIGN §14.7). */
export const ANCHOR_MIN_DISTANCE = 2;
export const ANCHOR_MAX_DISTANCE = 3;
/** Scene ids made at run time for a path tile's "look closer" search (DESIGN §14.3). */
export const PATH_SCENE_PREFIX = 'pe-';

export const rowsOf = (board: TileBoardDefinition) => board.rows ?? DEFAULT_ROWS;
export const colsOf = (board: TileBoardDefinition) => board.cols ?? DEFAULT_COLS;
export const pathTileId = (row: number, col: number) => `p-r${row}c${col}`;
export const pathSceneId = (boardId: string, tileId: string) => `${PATH_SCENE_PREFIX}${boardId}-${tileId}`;
export const isPathScene = (sceneId: string) => sceneId.startsWith(PATH_SCENE_PREFIX);

export type Pos = { row: number; col: number };
export const distance = (a: Pos, b: Pos) => Math.abs(a.row - b.row) + Math.abs(a.col - b.col);

/** The middle cell; with an even size the lower middle (floor(n / 2)). */
export const centerOf = (board: TileBoardDefinition): Pos => ({ row: Math.floor(rowsOf(board) / 2), col: Math.floor(colsOf(board) / 2) });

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

/** A tile with its own row and col (Uncharted tiles, Paper Maze). Everything else is placed by the engine. */
export const hasFixedPosition = (t: TileDefinition) => t.row !== undefined && t.col !== undefined;
/** A campaign story beat that waits for a hidden anchor (not the start, not the camp, which takes the boss's cell). */
export const isStoryTile = (t: TileDefinition) => !hasFixedPosition(t) && t.kind !== 'start' && t.kind !== 'camp_hub';

/** Where every tile that is on the board stands: fixed tiles, the start (center unless fixed), then tiles placed during play. */
export function positionsOf(board: TileBoardDefinition, placed: TileBoardSave['placed'] = {}): Map<string, Pos> {
  const m = new Map<string, Pos>();
  for (const t of board.tiles) if (hasFixedPosition(t)) m.set(t.id, { row: t.row!, col: t.col! });
  if (!m.has(board.startTileId)) m.set(board.startTileId, centerOf(board));
  for (const [id, p] of Object.entries(placed)) m.set(id, p);
  return m;
}

export interface Cell {
  id: string;
  row: number;
  col: number;
  /** Absent for a path cell. */
  tile?: TileDefinition;
}

/** Every cell of the board in row-major order: tiles that stand on it, plus a path cell for each other cell. */
export function cellsOf(board: TileBoardDefinition, save?: Pick<TileBoardSave, 'placed'>): Cell[] {
  const at = new Map<string, TileDefinition>();
  for (const [id, p] of positionsOf(board, save?.placed)) {
    const t = tileById(board, id);
    if (t) at.set(`${p.row},${p.col}`, t);
  }
  const out: Cell[] = [];
  for (let r = 0; r < rowsOf(board); r++) {
    for (let c = 0; c < colsOf(board); c++) {
      const tile = at.get(`${r},${c}`);
      out.push(tile ? { id: tile.id, row: r, col: c, tile } : { id: pathTileId(r, c), row: r, col: c });
    }
  }
  return out;
}

export const cellById = (board: TileBoardDefinition, id: string, save?: Pick<TileBoardSave, 'placed'>): Cell | undefined =>
  cellsOf(board, save).find((c) => c.id === id);
export const isPathTile = (board: TileBoardDefinition, id: string, save?: Pick<TileBoardSave, 'placed'>) => {
  const c = cellById(board, id, save);
  return !!c && !c.tile;
};

/** Up / down / left / right neighbours (no diagonals, DESIGN §12.3). */
export function adjacentIds(board: TileBoardDefinition, id: string, save?: Pick<TileBoardSave, 'placed'>): string[] {
  const cells = cellsOf(board, save);
  const me = cells.find((c) => c.id === id);
  if (!me) return [];
  return cells.filter((o) => distance(o, me) === 1).map((o) => o.id);
}

export const flipCostOf = (board: TileBoardDefinition) =>
  board.flipCost ?? (board.mode === 'expedition' ? DEFAULT_EXPEDITION_FLIP_COST : 0);

/** Objective clues that unlock the Boss tile. 0 means "no seal, no counter". */
export function requiredCluesOf(board: TileBoardDefinition): number {
  if (board.requiredClues !== undefined) return board.requiredClues;
  return board.tiles.some((t) => t.grantsObjectiveClue) ? DEFAULT_REQUIRED_CLUES : 0;
}

export const fallbackFlipsOf = (board: TileBoardDefinition) => board.storyFallbackFlips ?? DEFAULT_FALLBACK_FLIPS;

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

// ───────────── Seals and availability ─────────────

const statusOf = (save: Pick<TileBoardSave, 'tileStatus'>, id: string): TileStatus => save.tileStatus[id] ?? 'locked';
const isFlipped = (save: Pick<TileBoardSave, 'tileStatus'>, id: string) => statusOf(save, id) === 'revealed' || statusOf(save, id) === 'cleared';

export interface TileSeal {
  /** Objective clues still missing for a Boss tile. */
  cluesMissing: number;
}

/** Why a boss tile cannot be flipped even next to a cleared tile (only the objective-clue gate is left; DESIGN §14.7). */
export function sealOf(board: TileBoardDefinition, save: TileBoardSave, tile: TileDefinition): TileSeal | null {
  const cluesMissing = tile.kind === 'boss' ? Math.max(0, requiredCluesOf(board) - save.objectiveCluesFound) : 0;
  return cluesMissing ? { cluesMissing } : null;
}

const touchesCleared = (cells: Cell[], save: TileBoardSave, cell: Cell) =>
  cells.some((o) => distance(o, cell) === 1 && statusOf(save, o.id) === 'cleared');

/**
 * Opens (makes `available`) every locked cell next to a cleared tile, unless a boss tile is still sealed by clues.
 * Never closes anything. A cell that is not listed counts as locked.
 */
export function refreshAvailability(board: TileBoardDefinition, save: TileBoardSave): TileBoardSave {
  const cells = cellsOf(board, save);
  const tileStatus = { ...save.tileStatus };
  for (const cell of cells) {
    if (statusOf(save, cell.id) !== 'locked') continue;
    if (!touchesCleared(cells, save, cell)) continue;
    if (cell.tile && sealOf(board, save, cell.tile)) continue;
    tileStatus[cell.id] = 'available';
  }
  return { ...save, tileStatus };
}

// ───────────── Story anchors (DESIGN §14.7) ─────────────

/** The story beat that comes after the last one placed, in `board.tiles` order. Undefined when none is left. */
export function nextStoryTile(board: TileBoardDefinition, save: Pick<TileBoardSave, 'placed'>): TileDefinition | undefined {
  const idx = (t: TileDefinition) => board.tiles.indexOf(t);
  let last = idx(tileById(board, board.startTileId)!);
  for (const id of Object.keys(save.placed)) {
    const t = tileById(board, id);
    if (t && !hasFixedPosition(t)) last = Math.max(last, idx(t));
  }
  return board.tiles.slice(last + 1).find(isStoryTile);
}

/**
 * Picks the hidden spot of the next story beat: an unflipped cell 2-3 steps from `fromId`, chosen by seed.
 * With no such cell the nearest unflipped cell is used. Clears the anchor when no beat is left.
 */
export function pickAnchor(board: TileBoardDefinition, save: TileBoardSave, fromId: string, seedKey: string): TileBoardSave {
  const next = nextStoryTile(board, save);
  const cells = cellsOf(board, save);
  const from = cells.find((c) => c.id === fromId);
  if (!next || !from) return { ...save, anchor: undefined, flipsSinceAnchor: 0 };
  const open = cells.filter((c) => !c.tile && !isFlipped(save, c.id) && distance(c, from) >= 1);
  let pool = open.filter((c) => distance(c, from) >= ANCHOR_MIN_DISTANCE && distance(c, from) <= ANCHOR_MAX_DISTANCE);
  if (pool.length === 0 && open.length) {
    const nearest = Math.min(...open.map((c) => distance(c, from)));
    pool = open.filter((c) => distance(c, from) === nearest);
  }
  if (pool.length === 0) return { ...save, anchor: undefined, flipsSinceAnchor: 0 };
  const spot = pick(createSeededRng(hashSeed(`${seedKey}|${board.id}|anchor|${next.id}`)), pool);
  return { ...save, anchor: { tileId: next.id, row: spot.row, col: spot.col }, flipsSinceAnchor: 0 };
}

// ───────────── State construction ─────────────

/**
 * Fresh board: the start tile is where the party stands (revealed while its opening scene plays, cleared if it has none).
 * `seedKey` makes the hidden anchors reproducible (use the save slot id).
 */
export function initialMapState(board: TileBoardDefinition, seedKey = ''): TileBoardSave {
  return mapStateForTile(board, board.startTileId, seedKey);
}

/**
 * Board state with the party standing on `tileId` (its scene in progress, or already finished with `cleared`).
 * A tile without a fixed position is put in the center, earlier story is simply done and not drawn (new games, chapter
 * changes, restarts from a hub, old route saves). Tiles with fixed positions stay where they are and the start counts as cleared.
 */
export function mapStateForTile(board: TileBoardDefinition, tileId: string, seedKey = '', opts: { cleared?: boolean } = {}): TileBoardSave {
  const tile = tileById(board, tileId);
  const placed: TileBoardSave['placed'] = {};
  if (tile && !hasFixedPosition(tile) && tile.id !== board.startTileId) placed[tile.id] = centerOf(board);
  const tileStatus: Record<string, TileStatus> = {};
  if (tileId !== board.startTileId && tile && hasFixedPosition(tile)) tileStatus[board.startTileId] = 'cleared';
  tileStatus[tileId] = !opts.cleared && tile && entrySceneId(tile) ? 'revealed' : 'cleared';
  let save: TileBoardSave = {
    boardId: board.id, tileStatus, partyCurrentTileId: tileId, objectiveCluesFound: 0, completedRegionIds: [], pathEvents: {}, searched: [],
    placed, flipsSinceAnchor: 0,
  };
  if (tileStatus[tileId] === 'cleared' && tile && !hasFixedPosition(tile) && tile.kind !== 'camp_hub') save = pickAnchor(board, save, tileId, seedKey);
  return refreshAvailability(board, save);
}

export function toBoardState(board: TileBoardDefinition, save: TileBoardSave): TileBoardState {
  const { boardId: _id, ...rest } = save;
  void _id;
  return { ...rest, definition: board };
}

/**
 * Could the party go to this cell at all, ignoring the step budget? Face-down cells next to the explored path, and any
 * cleared cell except the one the party stands on (walking back, or revisiting a camp).
 */
export function canGoTo(board: TileBoardDefinition, save: TileBoardSave, id: string): boolean {
  if (!cellById(board, id, save)) return false;
  const st = statusOf(save, id);
  return st === 'available' || (st === 'cleared' && id !== save.partyCurrentTileId);
}

/** Can the player go to this cell now? `canGoTo`, and within this move's step budget (DESIGN §14.10). */
export function isEnterable(board: TileBoardDefinition, save: TileBoardSave, id: string): boolean {
  return canGoTo(board, save, id) && isInReach(board, save, id);
}

/**
 * Can the player tap this cell? Anything the party could go to (a cell out of reach says how many steps it needs),
 * plus a clue-sealed boss next to the cleared path (the banner says what is missing).
 */
export function isSelectable(board: TileBoardDefinition, save: TileBoardSave, id: string): boolean {
  if (canGoTo(board, save, id)) return true;
  const cells = cellsOf(board, save);
  const cell = cells.find((c) => c.id === id);
  return !!cell?.tile && statusOf(save, id) === 'locked' && !!sealOf(board, save, cell.tile) && touchesCleared(cells, save, cell);
}

/** Camp tiles the party may go back to (the camp button ignores the step budget), nearest to the party first. */
export function reachableCamps(board: TileBoardDefinition, save: TileBoardSave): TileDefinition[] {
  const cells = cellsOf(board, save);
  const here = cells.find((c) => c.id === save.partyCurrentTileId);
  return cells
    .filter((c) => c.tile?.kind === 'camp_hub' && c.tile.revisitable && canGoTo(board, save, c.id))
    .sort((a, b) => (here ? distance(a, here) - distance(b, here) : 0))
    .map((c) => c.tile!);
}

// ───────────── Movement (DESIGN §14.10) ─────────────

export const DEFAULT_STEPS_PER_TURN = 4;
/** game_feel: how long the party token takes for one step of a walk (the board animation and the store's scene delay share it). */
export const WALK_STEP_MS = 220;
export const stepsPerTurnOf = (board: TileBoardDefinition) => board.stepsPerTurn ?? DEFAULT_STEPS_PER_TURN;

export interface Route {
  /** Orthogonal steps from the party's cell. */
  steps: number;
  /** Cells walked through, in order, ending with the target (the party's own cell is left out). */
  path: string[];
}

/**
 * Shortest walks from the party's cell, ignoring the step budget. The party walks only over cleared cells; a face-down
 * cell (available, or a sealed boss) can only be the last step of a walk, because flipping a tile ends the move.
 */
export function routesFrom(board: TileBoardDefinition, save: TileBoardSave): Map<string, Route> {
  const cells = cellsOf(board, save);
  const byPos = new Map(cells.map((c) => [`${c.row},${c.col}`, c]));
  const start = cells.find((c) => c.id === save.partyCurrentTileId);
  const out = new Map<string, Route>();
  if (!start) return out;
  const seen = new Set([start.id]);
  let frontier: { cell: Cell; path: string[] }[] = [{ cell: start, path: [] }];
  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { cell, path } of frontier) {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const n = byPos.get(`${cell.row + dr},${cell.col + dc}`);
        if (!n || seen.has(n.id)) continue;
        const st = statusOf(save, n.id);
        const faceDown = st === 'available' || (st === 'locked' && !!n.tile && !!sealOf(board, save, n.tile));
        if (st !== 'cleared' && !faceDown) continue;
        seen.add(n.id);
        const route = { steps: path.length + 1, path: [...path, n.id] };
        out.set(n.id, route);
        if (st === 'cleared') next.push({ cell: n, path: route.path });
      }
    }
    frontier = next;
  }
  return out;
}

/** Is the cell within this move's step budget? */
export function isInReach(board: TileBoardDefinition, save: TileBoardSave, id: string): boolean {
  const r = routesFrom(board, save).get(id);
  return !!r && r.steps <= stepsPerTurnOf(board);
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

/** Which of the four directions `to` lies in from `from` (the longer axis wins; a tie counts as sideways). Null on the same cell. */
export function directionOf(from: Pos, to: Pos): Direction | null {
  const dr = to.row - from.row;
  const dc = to.col - from.col;
  if (dr === 0 && dc === 0) return null;
  if (Math.abs(dr) > Math.abs(dc)) return dr < 0 ? 'up' : 'down';
  return dc < 0 ? 'left' : 'right';
}

/**
 * Draws the path event for a face-down path tile: seeded by `seedKey` + board + tile, and never repeats an event
 * until the whole deck has been used once on this board. Hints are only drawn while a story beat is hidden somewhere.
 */
export function drawPathEvent(
  deck: PathEventSpec[],
  board: TileBoardDefinition,
  save: TileBoardSave,
  tileId: string,
  seedKey: string,
): PathEventSpec | null {
  const pool = deck.filter((e) => e.kind !== 'hint' || !!save.anchor);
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
  /** Hint events: where the hidden story beat lies (null when it cannot be told). */
  direction?: Direction | null;
  /** Hint events: the beat is on a neighbouring cell, so `nearText` applies. */
  near?: boolean;
  /** This flip was the story beat: the tile that now stands on the flipped cell. */
  placedTileId?: string;
  /** Cells the token walked through, ending with the target (DESIGN §14.10). */
  path: string[];
}

export interface TravelOptions {
  /** Path event deck (`eventDeckOf`). Without one a path tile is just empty ground. */
  deck?: PathEventSpec[];
  seedKey?: string;
  /** The camp button: go back to a camp however far it is (no step budget). */
  fastTravel?: boolean;
}

/**
 * Moves the party token to an enterable cell (within the step budget, DESIGN §14.10). Null if it cannot be entered.
 * Flipping a path cell is the next story beat when it is the hidden anchor, or after `storyFallbackFlips` path flips
 * (the flipped cell becomes the beat wherever it is). Any other path flip draws a path event.
 */
export function travelTo(board: TileBoardDefinition, save: TileBoardSave, tileId: string, opts: TravelOptions = {}): TravelResult | null {
  const camp = opts.fastTravel && reachableCamps(board, save).some((t) => t.id === tileId);
  if (!camp && !isEnterable(board, save, tileId)) return null;
  const travel = traveled(board, save, tileId, opts);
  return travel && { ...travel, path: camp ? [tileId] : routesFrom(board, save).get(tileId)!.path };
}

function traveled(board: TileBoardDefinition, save: TileBoardSave, tileId: string, opts: TravelOptions): Omit<TravelResult, 'path'> | null {
  const cell = cellById(board, tileId, save)!;
  const status = statusOf(save, tileId);
  const flipped = status === 'available';
  // DESIGN §14.10: walking back over explored ground only moves the token (a camp is entered again).
  if (status === 'cleared' && !cell.tile?.revisitable) return { save: { ...save, partyCurrentTileId: tileId }, flipped: false, clearedNow: false };
  if (cell.tile) {
    let next: TileBoardSave = { ...save, partyCurrentTileId: tileId };
    if (flipped) next = { ...next, tileStatus: { ...next.tileStatus, [tileId]: 'revealed' } };
    const sceneId = entrySceneId(cell.tile);
    return { save: next, sceneId, flipped, clearedNow: !sceneId && flipped };
  }
  // A path cell.
  const anchor = save.anchor;
  const isBeat = !!anchor && (anchor.row === cell.row && anchor.col === cell.col || save.flipsSinceAnchor >= fallbackFlipsOf(board));
  const beat = isBeat ? tileById(board, anchor!.tileId) : undefined;
  if (beat) {
    const { [tileId]: _gone, ...rest } = save.tileStatus;
    void _gone;
    const sceneId = entrySceneId(beat);
    const next: TileBoardSave = {
      ...save,
      tileStatus: { ...rest, [beat.id]: sceneId ? 'revealed' : 'cleared' },
      placed: { ...save.placed, [beat.id]: { row: cell.row, col: cell.col } },
      partyCurrentTileId: beat.id,
      anchor: undefined,
      flipsSinceAnchor: 0,
    };
    return { save: next, sceneId, flipped: true, clearedNow: !sceneId, placedTileId: beat.id };
  }
  let next: TileBoardSave = {
    ...save,
    partyCurrentTileId: tileId,
    tileStatus: { ...save.tileStatus, [tileId]: 'revealed' },
    flipsSinceAnchor: save.flipsSinceAnchor + 1,
  };
  const known = next.pathEvents[tileId] && (opts.deck ?? []).find((e) => e.id === next.pathEvents[tileId]);
  const event = known || drawPathEvent(opts.deck ?? [], board, next, tileId, opts.seedKey ?? '');
  if (!event) return { save: next, flipped, clearedNow: true };
  next = { ...next, pathEvents: { ...next.pathEvents, [tileId]: event.id } };
  if (event.kind === 'search') {
    next = { ...next, searched: next.searched.includes(tileId) ? next.searched : [...next.searched, tileId] };
    return { save: next, sceneId: pathSceneId(board.id, tileId), flipped, clearedNow: false, pathEvent: event };
  }
  if (event.kind !== 'hint') return { save: next, flipped, clearedNow: true, pathEvent: event };
  const target = next.anchor;
  return {
    save: next, flipped, clearedNow: true, pathEvent: event,
    direction: target ? directionOf(cell, target) : null, near: !!target && distance(cell, target) === 1,
  };
}

export interface ClearResult {
  save: TileBoardSave;
  clueGained: boolean;
  /** Regions that just became complete (bonus not yet paid; pay with `applyRegionBonus`). */
  newRegionIds: string[];
}

/**
 * Marks a tile cleared: counts its objective clue once, opens neighbours, detects finished regions.
 * Finishing the start or a story beat hides the next beat (`pickAnchor`, seeded by `seedKey`).
 */
export function clearTile(board: TileBoardDefinition, save: TileBoardSave, tileId: string, seedKey = ''): ClearResult {
  const tile = tileById(board, tileId);
  if (!cellById(board, tileId, save) || statusOf(save, tileId) === 'cleared') return { save, clueGained: false, newRegionIds: [] };
  const clueGained = !!tile?.grantsObjectiveClue;
  let next: TileBoardSave = {
    ...save,
    tileStatus: { ...save.tileStatus, [tileId]: 'cleared' },
    objectiveCluesFound: save.objectiveCluesFound + (clueGained ? 1 : 0),
  };
  if (tile && !hasFixedPosition(tile) && tile.kind !== 'camp_hub') next = pickAnchor(board, next, tileId, seedKey);
  next = refreshAvailability(board, next);
  const newRegionIds = findCompletedRegions(board, next);
  if (newRegionIds.length) next = { ...next, completedRegionIds: [...next.completedRegionIds, ...newRegionIds] };
  return { save: next, clueGained, newRegionIds };
}

/**
 * The boss tile turns into the camp (DESIGN §14.7): the camp tile stands on the boss's cell and the party is on it.
 * Null unless `bossId` is a boss and the board has a camp tile without a fixed position that is not out yet.
 */
export function turnBossIntoCamp(board: TileBoardDefinition, save: TileBoardSave, bossId: string): { save: TileBoardSave; camp: TileDefinition } | null {
  const boss = tileById(board, bossId);
  const camp = board.tiles.find((t) => t.kind === 'camp_hub' && !hasFixedPosition(t));
  const spot = save.placed[bossId];
  if (boss?.kind !== 'boss' || !camp || !spot || save.placed[camp.id]) return null;
  const { [bossId]: _boss, ...placed } = save.placed;
  void _boss;
  return {
    camp,
    save: { ...save, placed: { ...placed, [camp.id]: spot }, tileStatus: { ...save.tileStatus, [camp.id]: 'revealed' }, partyCurrentTileId: camp.id, anchor: undefined },
  };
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
 * tile, which stands in the center. A new board that charges for flips starts with full supply. A scene outside every
 * board drops the map.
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
  const rebuilt = mapStateForTile(board, owner.tileId, slot.slotId);
  const entering = flipCostOf(board) > 0 && cur?.boardId !== board.id;
  return { ...slot, map: rebuilt, ...(entering ? { supply: slot.maxSupply } : {}) };
}

/**
 * Leaves the tile the party is standing on: it becomes cleared (clue, hidden next beat, neighbours, regions) and regions
 * are paid. When that tile was the boss it turns into the camp and `enterSceneId` is the camp scene to open right away.
 */
export function finishCurrentTile(
  cartridge: StoryCartridge,
  slot: SaveSlotState,
): { slot: SaveSlotState; clueGained: boolean; newRegionIds: string[]; enterSceneId?: string } {
  const map = slot.map;
  const board = map && boardById(cartridge, map.boardId);
  if (!map || !board) return { slot, clueGained: false, newRegionIds: [] };
  const here = map.partyCurrentTileId;
  const res = clearTile(board, map, here, slot.slotId);
  let next: SaveSlotState = { ...slot, map: res.save };
  next = applyRegionBonus(cartridge, board, next, res.newRegionIds.length);
  const camp = turnBossIntoCamp(board, res.save, here);
  if (camp) return { slot: { ...next, map: camp.save }, clueGained: res.clueGained, newRegionIds: res.newRegionIds, enterSceneId: entrySceneId(camp.camp) };
  return { slot: next, clueGained: res.clueGained, newRegionIds: res.newRegionIds };
}

export type { Rng };

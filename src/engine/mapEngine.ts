import {
  MAP_EXIT,
  type HeroInstance,
  type MapBoardDefinition,
  type MapBoardSave,
  type MapBoardState,
  type MapNodeDefinition,
  type MapNodeStatus,
  type SaveSlotState,
  type StoryCartridge,
} from '../types/engine';
import { receiveItem } from './adventure';

/**
 * Universal map engine rules (SPEC §9, DESIGN §12). Pure functions over a cartridge's MapBoardDefinition
 * and the saved MapBoardSave. Genre-agnostic: every label, icon and terrain name comes from the cartridge.
 */

// ───────────── Lookups ─────────────

export function boardById(cartridge: Pick<StoryCartridge, 'mapBoards'>, id: string): MapBoardDefinition | undefined {
  return cartridge.mapBoards.find((b) => b.id === id);
}

export function nodeById(board: MapBoardDefinition, id: string): MapNodeDefinition | undefined {
  return board.nodes.find((n) => n.id === id);
}

/** The scene a node opens: its encounter, or its camp (a hub checkpoint scene). Undefined for an empty tile. */
export function entrySceneId(node: MapNodeDefinition): string | undefined {
  return node.kind === 'camp_hub' ? (node.campId ?? node.targetEncounterId) : node.targetEncounterId;
}

export const DEFAULT_ROWS = 4;
export const DEFAULT_COLS = 6;
export const DEFAULT_FLIP_COST = 1;
export const DEFAULT_REQUIRED_CLUES = 2;
export const MIN_REGION_SIZE = 3;

export const flipCostOf = (board: MapBoardDefinition) => board.flipCost ?? DEFAULT_FLIP_COST;

/** Objective clues that unlock the Boss tile. 0 means "no seal, no counter". */
export function requiredCluesOf(board: MapBoardDefinition): number {
  if (board.layoutType !== 'grid') return 0;
  if (board.requiredClues !== undefined) return board.requiredClues;
  return board.nodes.some((n) => n.grantsObjectiveClue) ? DEFAULT_REQUIRED_CLUES : 0;
}

/** Node ids joined to `id` by a route connection (either direction is not implied: connections are "next stops"). */
export function nextStops(board: MapBoardDefinition, id: string): string[] {
  return nodeById(board, id)?.connections ?? [];
}

/** Up / down / left / right neighbours of a grid tile (no diagonals, DESIGN §12.3). */
export function adjacentIds(board: MapBoardDefinition, id: string): string[] {
  const n = nodeById(board, id);
  if (!n || n.row === undefined || n.col === undefined) return [];
  return board.nodes
    .filter((o) => o.row !== undefined && o.col !== undefined && Math.abs(o.row - n.row!) + Math.abs(o.col - n.col!) === 1)
    .map((o) => o.id);
}

// ───────────── Scene ownership (DESIGN §12.2) ─────────────

export interface SceneOwner {
  boardId: string;
  nodeId: string;
}

/** Every node entry scene in the cartridge, across all boards. */
export function entryScenes(cartridge: Pick<StoryCartridge, 'mapBoards'>): Set<string> {
  const out = new Set<string>();
  for (const b of cartridge.mapBoards) for (const n of b.nodes) {
    const e = entrySceneId(n);
    if (e) out.add(e);
  }
  return out;
}

/** Scenes a node owns: reachable from its entry scene without passing through another node's entry. */
export function ownedScenes(
  cartridge: Pick<StoryCartridge, 'mapBoards' | 'scenes'>,
  node: MapNodeDefinition,
  entries: Set<string> = entryScenes(cartridge),
): Set<string> {
  const own = entrySceneId(node);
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

/** scene id -> owning node. Cached per cartridge object. */
export function sceneOwners(cartridge: Pick<StoryCartridge, 'mapBoards' | 'scenes'>): Map<string, SceneOwner> {
  const hit = ownerCache.get(cartridge);
  if (hit) return hit;
  const entries = entryScenes(cartridge);
  const map = new Map<string, SceneOwner>();
  for (const b of cartridge.mapBoards) for (const n of b.nodes) {
    for (const sid of ownedScenes(cartridge, n, entries)) if (!map.has(sid)) map.set(sid, { boardId: b.id, nodeId: n.id });
  }
  ownerCache.set(cartridge, map);
  return map;
}

// ───────────── State construction ─────────────

const statusOf = (save: MapBoardSave, id: string): MapNodeStatus => save.nodeStatus[id] ?? 'locked';

function allLocked(board: MapBoardDefinition): Record<string, MapNodeStatus> {
  return Object.fromEntries(board.nodes.map((n) => [n.id, 'locked' as MapNodeStatus]));
}

/** Nodes from which `id` can be reached by following connections (route boards). */
export function ancestorsOf(board: MapBoardDefinition, id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const n of board.nodes) {
      if (n.connections?.includes(cur) && !out.has(n.id) && n.id !== id) {
        out.add(n.id);
        stack.push(n.id);
      }
    }
  }
  return out;
}

/**
 * Re-opens locked nodes whose way in is clear:
 * route: a node whose previous stop is cleared; grid: a tile next to a cleared tile.
 * The Boss tile stays sealed until enough objective clues are found. Never closes anything.
 */
export function refreshAvailability(board: MapBoardDefinition, save: MapBoardSave): MapBoardSave {
  const nodeStatus = { ...save.nodeStatus };
  const clueGate = save.objectiveCluesFound >= requiredCluesOf(board);
  for (const n of board.nodes) {
    if (statusOf(save, n.id) !== 'locked') continue;
    const feeders =
      board.layoutType === 'route'
        ? board.nodes.filter((o) => o.connections?.includes(n.id)).map((o) => o.id)
        : adjacentIds(board, n.id);
    const open = feeders.some((f) => nodeStatus[f] === 'cleared');
    if (!open) continue;
    if (board.layoutType === 'grid' && n.kind === 'boss' && !clueGate) continue;
    nodeStatus[n.id] = 'available';
  }
  return { ...save, nodeStatus };
}

/** Fresh board: the start node is where the party stands (revealed while its opening scene plays, cleared if it has none). */
export function initialMapState(board: MapBoardDefinition): MapBoardSave {
  return mapStateForNode(board, board.startNodeId);
}

/**
 * Board state with the party standing on `nodeId` (its scene in progress). Route: every earlier node is cleared.
 * Grid: the start tile counts as cleared. Used for new games, chapter changes, restarts and old saves.
 */
export function mapStateForNode(board: MapBoardDefinition, nodeId: string): MapBoardSave {
  const nodeStatus = allLocked(board);
  const start = nodeById(board, board.startNodeId);
  if (board.layoutType === 'route') for (const id of ancestorsOf(board, nodeId)) nodeStatus[id] = 'cleared';
  else if (nodeId !== board.startNodeId) nodeStatus[board.startNodeId] = 'cleared';
  const here = nodeById(board, nodeId);
  nodeStatus[nodeId] = here && entrySceneId(here) ? 'revealed' : 'cleared';
  void start;
  return refreshAvailability(board, { boardId: board.id, nodeStatus, partyCurrentNodeId: nodeId, objectiveCluesFound: 0, completedRegionIds: [] });
}

export function toBoardState(board: MapBoardDefinition, save: MapBoardSave): MapBoardState {
  const { boardId: _id, ...rest } = save;
  void _id;
  return { ...rest, definition: board };
}

/** Can the player pick this node now? Available nodes, plus cleared nodes marked revisitable (camps). */
export function isSelectable(board: MapBoardDefinition, save: MapBoardSave, nodeId: string): boolean {
  const n = nodeById(board, nodeId);
  if (!n) return false;
  const st = statusOf(save, nodeId);
  return st === 'available' || (st === 'cleared' && !!n.revisitable && nodeId !== save.partyCurrentNodeId);
}

/** Camp nodes the party may walk back to (route "Camp" button), nearest to the party first. */
export function reachableCamps(board: MapBoardDefinition, save: MapBoardSave): MapNodeDefinition[] {
  const here = nodeById(board, save.partyCurrentNodeId);
  const dist = (n: MapNodeDefinition) => (here && n.x !== undefined && here.x !== undefined ? Math.hypot(n.x - here.x, (n.y ?? 0) - (here.y ?? 0)) : 0);
  return board.nodes
    .filter((n) => n.kind === 'camp_hub' && isSelectable(board, save, n.id))
    .sort((a, b) => dist(a) - dist(b));
}

// ───────────── Travelling and clearing ─────────────

export interface TravelResult {
  save: MapBoardSave;
  /** Scene to open now. Undefined for an empty tile (it is cleared on the spot). */
  sceneId?: string;
  /** Grid: a face-down tile was flipped (costs supply). */
  flipped: boolean;
  /** An empty tile was cleared by arriving; the caller handles its clue and region effects through `clearNode`. */
  clearedNow: boolean;
}

/** Moves the party token to a selectable node. Null if it cannot be picked. */
export function travelTo(board: MapBoardDefinition, save: MapBoardSave, nodeId: string): TravelResult | null {
  if (!isSelectable(board, save, nodeId)) return null;
  const node = nodeById(board, nodeId)!;
  const status = statusOf(save, nodeId);
  const sceneId = entrySceneId(node);
  const flipped = board.layoutType === 'grid' && status === 'available';
  let next: MapBoardSave = { ...save, partyCurrentNodeId: nodeId };
  if (status === 'available') next = { ...next, nodeStatus: { ...next.nodeStatus, [nodeId]: 'revealed' } };
  return { save: next, sceneId, flipped, clearedNow: !sceneId && status === 'available' };
}

export interface ClearResult {
  save: MapBoardSave;
  clueGained: boolean;
  /** Regions that just became complete (bonus not yet paid; pay with `applyRegionBonus`). */
  newRegionIds: string[];
}

/** Marks a node cleared: counts its objective clue once, opens neighbours, detects finished regions. */
export function clearNode(board: MapBoardDefinition, save: MapBoardSave, nodeId: string): ClearResult {
  const node = nodeById(board, nodeId);
  if (!node || statusOf(save, nodeId) === 'cleared') return { save, clueGained: false, newRegionIds: [] };
  const clueGained = !!node.grantsObjectiveClue;
  let next: MapBoardSave = {
    ...save,
    nodeStatus: { ...save.nodeStatus, [nodeId]: 'cleared' },
    objectiveCluesFound: save.objectiveCluesFound + (clueGained ? 1 : 0),
  };
  next = refreshAvailability(board, next);
  const newRegionIds = board.layoutType === 'grid' ? findCompletedRegions(board, next) : [];
  if (newRegionIds.length) next = { ...next, completedRegionIds: [...next.completedRegionIds, ...newRegionIds] };
  return { save: next, clueGained, newRegionIds };
}

// ───────────── Regions (DESIGN §12.4) ─────────────

/** Groups of tiles sharing a terrainTag and touching up/down/left/right. */
export function terrainRegions(board: MapBoardDefinition): { id: string; tag: string; nodeIds: string[] }[] {
  const tiles = board.nodes.filter((n) => n.terrainTag && n.row !== undefined && n.col !== undefined);
  const seen = new Set<string>();
  const out: { id: string; tag: string; nodeIds: string[] }[] = [];
  for (const t of tiles) {
    if (seen.has(t.id)) continue;
    const group: string[] = [];
    const stack = [t.id];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      group.push(id);
      for (const nb of adjacentIds(board, id)) if (nodeById(board, nb)?.terrainTag === t.terrainTag && !seen.has(nb)) stack.push(nb);
    }
    group.sort();
    out.push({ id: `${t.terrainTag}#${group[0]}`, tag: t.terrainTag!, nodeIds: group });
  }
  return out;
}

/** Regions of at least 3 connected same-terrain tiles that are all cleared and not yet rewarded. */
export function findCompletedRegions(board: MapBoardDefinition, save: MapBoardSave): string[] {
  return terrainRegions(board)
    .filter((r) => r.nodeIds.length >= MIN_REGION_SIZE && !save.completedRegionIds.includes(r.id) && r.nodeIds.every((id) => statusOf(save, id) === 'cleared'))
    .map((r) => r.id);
}

export interface RegionBonusSummary {
  focus: number;
  supply: number;
  itemIds: string[];
}

/** What a finished region pays: the cartridge's `regionBonus`, or +1 focus for the whole party (approved default). */
export function regionBonusOf(board: MapBoardDefinition): RegionBonusSummary {
  const b = board.regionBonus;
  if (!b) return { focus: 1, supply: 0, itemIds: [] };
  return { focus: b.restoreFocus ?? 0, supply: b.restoreSupply ?? 0, itemIds: b.grantItemIds ?? [] };
}

/** Pays the bonus for `count` finished regions. Focus and supply are capped at their maximum. */
export function applyRegionBonus(
  cartridge: Pick<StoryCartridge, 'items'>,
  board: MapBoardDefinition,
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

/** Grid boards only: an empty supply gives Disadvantage on checks. */
export function supplyIsEmpty(board: MapBoardDefinition | undefined, slot: Pick<SaveSlotState, 'supply'>): boolean {
  return board?.layoutType === 'grid' && slot.supply <= 0;
}

// ───────────── Scene chain transitions (DESIGN §12.2) ─────────────

export type Transition = { kind: 'stay' } | { kind: 'map' };

/**
 * Decides what happens when a choice leaves a scene for `nextSceneId`.
 * "@map", or another node's entry scene on the same board, ends the current node and returns to the map.
 * Anything else (the node's own scenes, or another chapter's start) is just the next scene.
 */
export function resolveTransition(cartridge: StoryCartridge, slot: SaveSlotState, nextSceneId: string): Transition {
  if (!slot.map) return { kind: 'stay' };
  if (nextSceneId === MAP_EXIT) return { kind: 'map' };
  const owner = sceneOwners(cartridge).get(nextSceneId);
  if (owner && owner.boardId === slot.map.boardId && owner.nodeId !== slot.map.partyCurrentNodeId) return { kind: 'map' };
  return { kind: 'stay' };
}

/**
 * Keeps slot.map in step with the scene being entered. Same node: unchanged. Anything else (new chapter, restart
 * from a hub, an old save without a map): the board is rebuilt around the scene's node. A new grid board starts
 * with full supply. A scene outside every map (a chapter without a map) drops the map.
 */
export function syncMapToScene(cartridge: StoryCartridge, slot: SaveSlotState, sceneId: string): SaveSlotState {
  if (cartridge.mapBoards.length === 0) return slot;
  const owner = sceneOwners(cartridge).get(sceneId);
  if (!owner) return slot.map ? { ...slot, map: undefined } : slot;
  const board = boardById(cartridge, owner.boardId)!;
  const cur = slot.map;
  if (cur && cur.boardId === owner.boardId && cur.partyCurrentNodeId === owner.nodeId) {
    if (statusOf(cur, owner.nodeId) === 'cleared' || statusOf(cur, owner.nodeId) === 'revealed') return slot;
    return { ...slot, map: { ...cur, nodeStatus: { ...cur.nodeStatus, [owner.nodeId]: 'revealed' } } };
  }
  const rebuilt = mapStateForNode(board, owner.nodeId);
  const enteringGrid = board.layoutType === 'grid' && cur?.boardId !== board.id;
  return { ...slot, map: rebuilt, ...(enteringGrid ? { supply: slot.maxSupply } : {}) };
}

/** Leaves the node the party is standing on: it becomes cleared (clue, neighbours, regions) and regions are paid. */
export function finishCurrentNode(
  cartridge: StoryCartridge,
  slot: SaveSlotState,
): { slot: SaveSlotState; clueGained: boolean; newRegionIds: string[] } {
  const map = slot.map;
  const board = map && boardById(cartridge, map.boardId);
  if (!map || !board) return { slot, clueGained: false, newRegionIds: [] };
  const res = clearNode(board, map, map.partyCurrentNodeId);
  let next: SaveSlotState = { ...slot, map: res.save };
  next = applyRegionBonus(cartridge, board, next, res.newRegionIds.length);
  return { slot: next, clueGained: res.clueGained, newRegionIds: res.newRegionIds };
}

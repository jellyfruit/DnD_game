import type {
  HeroInstance,
  ItemDefinition,
  TileBoardSave,
  TileStatus,
  SaveSlotState,
  StoryCartridge,
} from '../types/engine';
import { QUICK_SLOT_MAX, STAT_KEYS } from './diceEngine';
import { BONUS_POINTS, emptyStatBlock, firstActiveHeroId, STAT_CAP } from './heroBuilder';
import { boardById, cellsOf, clearTile, colsOf, isPathScene, mapStateForTile, nextStoryTile, pickAnchor, refreshAvailability, rowsOf, syncMapToScene, terrainRegions } from './mapEngine';
import { startSceneId } from './moduleLoader';

export const SAVE_SCHEMA_VERSION = 3;

/** The slice of the Web Storage API the save manager needs. Inject `localStorage` or a fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** In-memory Storage for tests and for browsers that block localStorage. */
export function createMemoryStorage(): StorageLike & { dump(): Record<string, string> } {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    dump: () => Object.fromEntries(data),
  };
}

// DESIGN §8 key names.
export const slotsKey = (cartridgeId: string) => `adv:${cartridgeId}:slots`;
export const slotKey = (cartridgeId: string, slotId: string) => `adv:${cartridgeId}:slot:${slotId}`;

export interface SlotIndexEntry {
  slotId: string;
  updatedAt: string;
  heroNames: string[];
  currentSceneId: string;
  mode: SaveSlotState['mode'];
  /** DESIGN §13.1: the main campaign was finished, so Uncharted can start from this save. */
  campaignCompleted?: boolean;
}

// ───────────── New slot ─────────────

export function createSaveSlot(cartridge: StoryCartridge, slotId: string, party: HeroInstance[]): SaveSlotState {
  const start = startSceneId(cartridge);
  const slot: SaveSlotState = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    slotId,
    cartridgeId: cartridge.manifest.id,
    cartridgeVersion: cartridge.manifest.version,
    mode: 'campaign',
    campaignCompleted: false,
    party,
    activeHeroId: firstActiveHeroId(party),
    sharedStash: [],
    unbankedLoot: [],
    supply: cartridge.unchartedConfig.startingSupply,
    maxSupply: cartridge.unchartedConfig.maxSupply,
    relicsFound: 0,
    relicsRequired: cartridge.unchartedConfig.relicsRequired,
    clearedRegionIds: [],
    currentSceneId: start,
    lastHubSceneId: start,
    unlockedStickerIds: [],
    discoveredClueIds: [],
    visitedSceneIds: [],
    completedSceneIds: [],
    view: 'encounter',
  };
  // DESIGN §12.2: a chapter opens by playing its start node's scene; the map appears after it.
  return syncMapToScene(cartridge, slot, start);
}

// ───────────── Migration and sanitizing (SPEC §6.2) ─────────────

export interface MigrationReport {
  /** Things that were repaired or removed, for a developer log. */
  notes: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
const strList = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/**
 * Normalizes any stored slot into a valid SaveSlotState for `cartridge`:
 * fills missing fields with safe defaults and removes ids the cartridge no longer has.
 * Returns null if the data is unusable (not an object, wrong cartridge, no heroes).
 */
export function migrateSaveSlot(
  raw: unknown,
  cartridge: StoryCartridge,
): { slot: SaveSlotState; report: MigrationReport } | null {
  if (!isObj(raw)) return null;
  if (raw.cartridgeId !== cartridge.manifest.id) return null; // saves are isolated per cartridge
  const notes: string[] = [];
  const itemById = new Map(cartridge.items.map((i) => [i.id, i]));
  const sceneIds = new Set(Object.keys(cartridge.scenes));
  const stickerIds = new Set(cartridge.stickers.map((s) => s.id));

  const cleanItems = (v: unknown, where: string): ItemDefinition[] => {
    if (!Array.isArray(v)) return [];
    const out: ItemDefinition[] = [];
    for (const x of v) {
      const id = isObj(x) ? x.id : undefined;
      const known = typeof id === 'string' ? itemById.get(id) : undefined;
      if (known) out.push(known);
      else notes.push(`removed unknown item "${String(id)}" from ${where}`);
    }
    return out;
  };

  const party = (Array.isArray(raw.party) ? raw.party : [])
    .filter(isObj)
    .map((h, i) => sanitizeHero(h, i, cartridge, cleanItems, notes))
    .filter((h): h is HeroInstance => h !== null)
    .slice(0, 4);
  if (!party.some((h) => !h.isCompanion)) return null;

  const start = startSceneId(cartridge);
  const pickScene = (v: unknown, fallback: string, label: string) => {
    if (typeof v === 'string' && sceneIds.has(v)) return v;
    notes.push(`${label} "${String(v)}" no longer exists; using "${fallback}"`);
    return fallback;
  };
  const lastHubSceneId = pickScene(raw.lastHubSceneId, start, 'lastHubSceneId');
  const currentSceneId = pickScene(raw.currentSceneId, lastHubSceneId, 'currentSceneId');
  const activeHeroId =
    typeof raw.activeHeroId === 'string' && party.some((h) => h.id === raw.activeHeroId && !h.isCompanion)
      ? raw.activeHeroId
      : firstActiveHeroId(party);

  const unlocked = (Array.isArray(raw.unlockedStickerIds) ? raw.unlockedStickerIds : []).filter(
    (s): s is string => typeof s === 'string' && (stickerIds.has(s) || (notes.push(`removed unknown sticker "${s}"`), false)),
  );
  const clueIds = new Set(cartridge.items.filter((i) => i.category === 'clue_item').map((i) => i.id));
  const discovered = [...new Set(Array.isArray(raw.discoveredClueIds) ? raw.discoveredClueIds : [])].filter(
    (c): c is string => typeof c === 'string' && (clueIds.has(c) || (notes.push(`removed unknown clue "${c}"`), false)),
  );
  const cfg = cartridge.unchartedConfig;
  const mode = raw.mode === 'uncharted' ? 'uncharted' : 'campaign';

  const slot: SaveSlotState = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    slotId: str(raw.slotId, 'slot'),
    cartridgeId: cartridge.manifest.id,
    cartridgeVersion: cartridge.manifest.version,
    mode,
    campaignCompleted: raw.campaignCompleted === true,
    party,
    activeHeroId,
    sharedStash: cleanItems(raw.sharedStash, 'sharedStash'),
    unbankedLoot: cleanItems(raw.unbankedLoot, 'unbankedLoot'),
    maxSupply: num(raw.maxSupply, cfg.maxSupply),
    supply: clamp(num(raw.supply, cfg.startingSupply), 0, num(raw.maxSupply, cfg.maxSupply)),
    relicsFound: Math.max(0, num(raw.relicsFound, 0)),
    relicsRequired: num(raw.relicsRequired, cfg.relicsRequired),
    clearedRegionIds: Array.isArray(raw.clearedRegionIds) ? raw.clearedRegionIds.filter((x) => typeof x === 'string') : [],
    currentSceneId,
    lastHubSceneId,
    unlockedStickerIds: unlocked,
    discoveredClueIds: discovered,
    visitedSceneIds: strList(raw.visitedSceneIds).filter((id) => sceneIds.has(id)),
    completedSceneIds: strList(raw.completedSceneIds).filter((id) => sceneIds.has(id)),
    view: 'encounter',
  };
  // DESIGN §12.1: map and view (schema 2). Old saves have neither; the map is rebuilt from currentSceneId on entry.
  const map = sanitizeMap(raw.map, cartridge, slot.slotId, notes);
  if (map) {
    slot.map = map;
    if (raw.view === 'map' || raw.view === 'camp') slot.view = raw.view;
    // DESIGN §14.3: a save made inside a run-time search scene cannot replay it; the tile is simply finished (no penalty).
    if (typeof raw.currentSceneId === 'string' && isPathScene(raw.currentSceneId)) {
      const board = boardById(cartridge, map.boardId)!;
      slot.map = clearTile(board, map, map.partyCurrentTileId, slot.slotId).save;
      slot.view = 'map';
      notes.push('saved inside a path search; the search was skipped');
    }
  } else if (raw.map !== undefined) notes.push('saved map was unusable; it will be rebuilt from the current scene');
  // DESIGN §13.4: an expedition is kept only while its seed and return point are readable. Its board is rebuilt from the seed
  // by the caller, who must pass the run's cartridge (see SaveManager.peekExpeditionSeed), so currentSceneId is valid here.
  const run = isObj(raw.expedition) ? raw.expedition : null;
  if (mode === 'uncharted' && run && typeof run.seed === 'number' && typeof run.returnSceneId === 'string' && cartridge.tileBoards.some((b) => b.id === `ux-${run.seed}`)) {
    slot.expedition = {
      seed: run.seed,
      returnSceneId: sceneIds.has(run.returnSceneId) ? run.returnSceneId : start,
      returnLastHubSceneId: typeof run.returnLastHubSceneId === 'string' && sceneIds.has(run.returnLastHubSceneId) ? run.returnLastHubSceneId : start,
      startedAtXp: num(run.startedAtXp, 0),
      tilesFlipped: Math.max(0, num(run.tilesFlipped, 0)),
    };
    const active = Array.isArray(raw.activeModifiers) ? raw.activeModifiers : [];
    slot.activeModifiers = active.flatMap((x) => (isObj(x) ? cartridge.worldModifiers.filter((m) => m.id === x.id) : []));
  } else if (mode === 'uncharted') {
    slot.mode = 'campaign';
    slot.unbankedLoot = [];
    notes.push('expedition could not be restored; fell back to campaign mode');
  }
  if (raw.schemaVersion !== SAVE_SCHEMA_VERSION) notes.push(`migrated from schemaVersion ${String(raw.schemaVersion)}`);
  return { slot, report: { notes } };
}

const TILE_STATUSES: readonly TileStatus[] = ['locked', 'available', 'revealed', 'cleared'];

/**
 * Keeps a saved map only when its board and party tile still exist in the cartridge; unknown tiles are dropped.
 * DESIGN §14.7: a map saved before the fog board (route saves of schema 2, or early schema 3 without `placed`) starts a fresh
 * board at the story beat the party was on; earlier story counts as done and is not drawn. A finished beat comes back
 * finished, with the next hidden beat already chosen.
 */
function sanitizeMap(raw: unknown, cartridge: StoryCartridge, slotId: string, notes: string[]): TileBoardSave | undefined {
  if (!isObj(raw) || typeof raw.boardId !== 'string') return undefined;
  const board = cartridge.tileBoards.find((b) => b.id === raw.boardId);
  if (!board) {
    notes.push(`map board "${raw.boardId}" no longer exists`);
    return undefined;
  }
  const party = typeof raw.partyCurrentTileId === 'string' ? raw.partyCurrentTileId : raw.partyCurrentNodeId;
  if (typeof party !== 'string' || !(board.tiles.some((t) => t.id === party) || /^p-r\d+c\d+$/.test(party))) return undefined;
  const placedRaw = isObj(raw.placed) ? raw.placed : null;
  if (!placedRaw) {
    const old = isObj(raw.tileStatus) ? raw.tileStatus : isObj(raw.nodeStatus) ? raw.nodeStatus : {};
    notes.push('map rebuilt as a fog board at the current story beat');
    return mapStateForTile(board, party, slotId, { cleared: old[party] === 'cleared' });
  }
  const placed: TileBoardSave['placed'] = {};
  for (const t of board.tiles) {
    const p = placedRaw[t.id];
    if (isObj(p) && Number.isInteger(p.row) && Number.isInteger(p.col) && (p.row as number) >= 0 && (p.row as number) < rowsOf(board) && (p.col as number) >= 0 && (p.col as number) < colsOf(board)) {
      placed[t.id] = { row: p.row as number, col: p.col as number };
    }
  }
  const cells = cellsOf(board, { placed });
  if (!cells.some((c) => c.id === party)) return undefined;
  const given = isObj(raw.tileStatus) ? raw.tileStatus : {};
  const tileStatus: Record<string, TileStatus> = {};
  for (const c of cells) {
    const v = given[c.id];
    if (TILE_STATUSES.includes(v as TileStatus) && v !== 'locked') tileStatus[c.id] = v as TileStatus;
  }
  const regionIds = new Set(terrainRegions(board).map((r) => r.id));
  const eventIds = new Set(cartridge.pathEvents.map((e) => e.id));
  const pathEvents: Record<string, string> = {};
  if (isObj(raw.pathEvents)) {
    for (const c of cells) {
      const e = raw.pathEvents[c.id];
      if (!c.tile && typeof e === 'string' && eventIds.has(e)) pathEvents[c.id] = e;
    }
  }
  const a = isObj(raw.anchor) ? raw.anchor : null;
  const next = nextStoryTile(board, { placed });
  const anchor = a && next && a.tileId === next.id && Number.isInteger(a.row) && Number.isInteger(a.col)
    && cells.some((c) => !c.tile && c.row === a.row && c.col === a.col)
    ? { tileId: next.id, row: a.row as number, col: a.col as number }
    : undefined;
  let save: TileBoardSave = {
    boardId: board.id,
    tileStatus,
    partyCurrentTileId: party,
    objectiveCluesFound: Math.max(0, num(raw.objectiveCluesFound, 0)),
    completedRegionIds: strList(raw.completedRegionIds).filter((id) => regionIds.has(id)),
    pathEvents,
    searched: strList(raw.searched).filter((id) => cells.some((c) => c.id === id && !c.tile)),
    placed,
    anchor,
    flipsSinceAnchor: Math.max(0, Math.floor(num(raw.flipsSinceAnchor, 0))),
  };
  // A story beat is owed but its hidden spot is lost (edited cartridge, damaged save): choose it again.
  const beatDone = tileStatus[party] === 'cleared';
  if (!anchor && next && beatDone && !isFlipped(tileStatus, next.id)) save = pickAnchor(board, save, party, slotId);
  return refreshAvailability(board, save);
}
const isFlipped = (st: Record<string, TileStatus>, id: string) => st[id] === 'revealed' || st[id] === 'cleared';

function sanitizeHero(
  h: Record<string, unknown>,
  index: number,
  cartridge: StoryCartridge,
  cleanItems: (v: unknown, where: string) => ItemDefinition[],
  notes: string[],
): HeroInstance | null {
  const origin = cartridge.origins.find((o) => o.id === h.originId);
  const role = cartridge.roles.find((r) => r.id === h.roleId);
  if (!origin || !role) {
    notes.push(`dropped hero #${index}: unknown origin or role`);
    return null;
  }
  const stat = (src: unknown, key: string, fallback: number) => (isObj(src) ? num(src[key], fallback) : fallback);
  const baseStats = emptyStatBlock();
  const bonusAllocated = emptyStatBlock();
  for (const k of STAT_KEYS) {
    baseStats[k] = clamp(stat(h.baseStats, k, role.recommendedStats[k]), 1, STAT_CAP);
    bonusAllocated[k] = clamp(stat(h.bonusAllocated, k, 0), 0, STAT_CAP);
  }
  let budget = BONUS_POINTS; // creation bonus points total at most 5 (DESIGN §5)
  for (const k of STAT_KEYS) {
    bonusAllocated[k] = Math.min(bonusAllocated[k], budget);
    budget -= bonusAllocated[k];
  }
  const id = str(h.id, `hero-${index}`);
  const maxVitality = Math.max(1, num(h.maxVitality, role.baseVitality));
  const maxFocusPool = Math.max(0, num(h.maxFocusPool, role.baseFocusPool));
  const where = `hero ${id}`;
  const equippedRaw = isObj(h.equipped) ? h.equipped : {};
  const equipped: HeroInstance['equipped'] = {};
  for (const slotName of ['main_hand', 'off_hand', 'trinket'] as const) {
    const [item] = cleanItems(equippedRaw[slotName] ? [equippedRaw[slotName]] : [], `${where}.${slotName}`);
    if (item) equipped[slotName] = item;
  }
  const visuals = isObj(h.visuals) ? h.visuals : {};
  const theme = cartridge.manifest.theme;
  return {
    id,
    sourceCartridgeId: str(h.sourceCartridgeId, cartridge.manifest.id),
    name: str(h.name, 'Hero'),
    originId: origin.id,
    roleId: role.id,
    isCompanion: h.isCompanion === true,
    level: clamp(num(h.level, 1), 1, 5),
    xp: Math.max(0, num(h.xp, 0)),
    baseStats,
    bonusAllocated,
    vitality: clamp(num(h.vitality, maxVitality), 1, maxVitality),
    maxVitality,
    focusPool: clamp(num(h.focusPool, maxFocusPool), 0, maxFocusPool),
    maxFocusPool,
    consecutiveLeadTiles: Math.max(0, num(h.consecutiveLeadTiles, 0)),
    isWinded: h.isWinded === true,
    tags: Array.isArray(h.tags) ? h.tags.filter((t): t is string => typeof t === 'string') : [],
    quirk: str(h.quirk, ''),
    mathMode: h.mathMode === 'auto_calc' ? 'auto_calc' : 'math_quiz',
    focusStars: Math.max(0, num(h.focusStars, 0)),
    quickSlots: cleanItems(h.quickSlots, `${where}.quickSlots`).slice(0, QUICK_SLOT_MAX),
    equipped,
    visuals: {
      primaryColorHex: str(visuals.primaryColorHex, theme.accentColorHex),
      secondaryColorHex: str(visuals.secondaryColorHex, theme.secondaryColorHex),
      crestId: str(visuals.crestId, role.iconId),
    },
    // DESIGN §5.2: souvenirs from other cartridges are display-only; keep the well-formed ones.
    ...(Array.isArray(h.souvenirs)
      ? { souvenirs: h.souvenirs.filter(isObj).filter((x) => typeof x.cartridgeId === 'string' && typeof x.title === 'string').map((x) => ({ cartridgeId: x.cartridgeId as string, title: x.title as string, iconId: str(x.iconId, 'sticker') })).slice(0, 12) }
      : {}),
  };
}

// ───────────── Storage operations ─────────────

export type LoadOutcome =
  | { ok: true; slot: SaveSlotState; report: MigrationReport }
  | { ok: false; reason: 'missing' | 'corrupt' | 'wrong_cartridge' | 'unusable' };

export class SaveManager {
  constructor(private storage: StorageLike, private cartridge: StoryCartridge) {}

  private get id() {
    return this.cartridge.manifest.id;
  }

  listSlots(): SlotIndexEntry[] {
    try {
      const parsed = JSON.parse(this.storage.getItem(slotsKey(this.id)) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((e): e is SlotIndexEntry => isObj(e) && typeof e.slotId === 'string') : [];
    } catch {
      return []; // a damaged index never stops the game; slots can still be loaded by id
    }
  }

  save(slot: SaveSlotState, now: Date = new Date()): void {
    if (slot.cartridgeId !== this.id) throw new Error(`slot belongs to cartridge "${slot.cartridgeId}", not "${this.id}"`);
    const stamped: SaveSlotState = { ...slot, schemaVersion: SAVE_SCHEMA_VERSION, cartridgeVersion: this.cartridge.manifest.version };
    this.storage.setItem(slotKey(this.id, slot.slotId), JSON.stringify(stamped));
    const entry: SlotIndexEntry = {
      slotId: slot.slotId,
      updatedAt: now.toISOString(),
      heroNames: slot.party.filter((h) => !h.isCompanion).map((h) => h.name),
      currentSceneId: slot.currentSceneId,
      mode: slot.mode,
      campaignCompleted: slot.campaignCompleted,
    };
    const index = this.listSlots().filter((e) => e.slotId !== slot.slotId);
    index.push(entry);
    this.storage.setItem(slotsKey(this.id), JSON.stringify(index));
  }

  /** DESIGN §13.4: the seed of the run saved in a slot, so the caller can rebuild that run's cartridge before loading. */
  peekExpeditionSeed(slotId: string): number | null {
    try {
      const raw = JSON.parse(this.storage.getItem(slotKey(this.id, slotId)) ?? 'null');
      return isObj(raw) && raw.mode === 'uncharted' && isObj(raw.expedition) && typeof raw.expedition.seed === 'number' ? raw.expedition.seed : null;
    } catch {
      return null;
    }
  }

  /** Loads and migrates. A corrupt slot is reported, never thrown, and never deleted. */
  load(slotId: string, runCartridge: StoryCartridge = this.cartridge): LoadOutcome {
    const text = this.storage.getItem(slotKey(this.id, slotId));
    if (text === null) return { ok: false, reason: 'missing' };
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return { ok: false, reason: 'corrupt' };
    }
    if (isObj(raw) && raw.cartridgeId !== this.id) return { ok: false, reason: 'wrong_cartridge' };
    const migrated = migrateSaveSlot(raw, runCartridge);
    if (!migrated) return { ok: false, reason: 'unusable' };
    return { ok: true, slot: { ...migrated.slot, slotId }, report: migrated.report };
  }

  delete(slotId: string): void {
    this.storage.removeItem(slotKey(this.id, slotId));
    this.storage.setItem(slotsKey(this.id), JSON.stringify(this.listSlots().filter((e) => e.slotId !== slotId)));
  }
}

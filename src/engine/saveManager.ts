import type {
  HeroInstance,
  ItemDefinition,
  MapBoardSave,
  MapNodeStatus,
  SaveSlotState,
  StoryCartridge,
} from '../types/engine';
import { QUICK_SLOT_MAX, STAT_KEYS } from './diceEngine';
import { BONUS_POINTS, emptyStatBlock, firstActiveHeroId, STAT_CAP } from './heroBuilder';
import { syncMapToScene, terrainRegions } from './mapEngine';
import { startSceneId } from './moduleLoader';

export const SAVE_SCHEMA_VERSION = 2;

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
  const map = sanitizeMap(raw.map, cartridge, notes);
  if (map) {
    slot.map = map;
    if (raw.view === 'map' || raw.view === 'camp') slot.view = raw.view;
  } else if (raw.map !== undefined) notes.push('saved map was unusable; it will be rebuilt from the current scene');
  // Expedition state is only kept if it looks like a grid; Phase 4 owns deeper validation.
  if (mode === 'uncharted' && Array.isArray(raw.expeditionGrid)) {
    slot.expeditionGrid = raw.expeditionGrid as SaveSlotState['expeditionGrid'];
    if (typeof raw.activeTileId === 'string') slot.activeTileId = raw.activeTileId;
    if (Array.isArray(raw.activeModifiers)) {
      const known = new Set(cartridge.worldModifiers.map((m) => m.id));
      slot.activeModifiers = cartridge.worldModifiers.filter((m) =>
        (raw.activeModifiers as unknown[]).some((x) => isObj(x) && x.id === m.id && known.has(m.id)),
      );
    }
  } else if (mode === 'uncharted') {
    slot.mode = 'campaign';
    notes.push('expedition grid missing; fell back to campaign mode');
  }
  if (raw.schemaVersion !== SAVE_SCHEMA_VERSION) notes.push(`migrated from schemaVersion ${String(raw.schemaVersion)}`);
  return { slot, report: { notes } };
}

const NODE_STATUSES: readonly MapNodeStatus[] = ['locked', 'available', 'revealed', 'cleared'];

/** Keeps a saved map only when its board and party node still exist in the cartridge; unknown nodes are dropped. */
function sanitizeMap(raw: unknown, cartridge: StoryCartridge, notes: string[]): MapBoardSave | undefined {
  if (!isObj(raw) || typeof raw.boardId !== 'string') return undefined;
  const board = cartridge.mapBoards.find((b) => b.id === raw.boardId);
  if (!board) {
    notes.push(`map board "${raw.boardId}" no longer exists`);
    return undefined;
  }
  if (typeof raw.partyCurrentNodeId !== 'string' || !board.nodes.some((n) => n.id === raw.partyCurrentNodeId)) return undefined;
  const given = isObj(raw.nodeStatus) ? raw.nodeStatus : {};
  const nodeStatus: Record<string, MapNodeStatus> = {};
  for (const n of board.nodes) {
    const v = given[n.id];
    nodeStatus[n.id] = NODE_STATUSES.includes(v as MapNodeStatus) ? (v as MapNodeStatus) : 'locked';
  }
  const regionIds = new Set(terrainRegions(board).map((r) => r.id));
  return {
    boardId: board.id,
    nodeStatus,
    partyCurrentNodeId: raw.partyCurrentNodeId,
    objectiveCluesFound: Math.max(0, num(raw.objectiveCluesFound, 0)),
    completedRegionIds: strList(raw.completedRegionIds).filter((id) => regionIds.has(id)),
  };
}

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
    };
    const index = this.listSlots().filter((e) => e.slotId !== slot.slotId);
    index.push(entry);
    this.storage.setItem(slotsKey(this.id), JSON.stringify(index));
  }

  /** Loads and migrates. A corrupt slot is reported, never thrown, and never deleted. */
  load(slotId: string): LoadOutcome {
    const text = this.storage.getItem(slotKey(this.id, slotId));
    if (text === null) return { ok: false, reason: 'missing' };
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return { ok: false, reason: 'corrupt' };
    }
    if (isObj(raw) && raw.cartridgeId !== this.id) return { ok: false, reason: 'wrong_cartridge' };
    const migrated = migrateSaveSlot(raw, this.cartridge);
    if (!migrated) return { ok: false, reason: 'unusable' };
    return { ok: true, slot: { ...migrated.slot, slotId }, report: migrated.report };
  }

  delete(slotId: string): void {
    this.storage.removeItem(slotKey(this.id, slotId));
    this.storage.setItem(slotsKey(this.id), JSON.stringify(this.listSlots().filter((e) => e.slotId !== slotId)));
  }
}

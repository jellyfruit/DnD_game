import { levelUp, rest, removeItem, MAX_ITEMS, MAX_RELICS, wearRelic, takeOffRelic, type LevelUpResult } from './character';
import { CONTENT, listPacks, usePack } from './data';
import { carryFlag, type Dungeon } from './dungeon';
import { Rng } from './rng';
import type { Hero, ItemId } from './types';

export const SAVE_VERSION = 3;
export const SAVE_KEY = 'quest-table-save';

/** A running adventure: one pack, one party, chapter by chapter. */
export interface Campaign {
  id: string;
  name: string;
  packId: string;
  packVersion: string;
  /** Chapter to play next (1-based); chapters.length + 1 = finished. */
  chapter: number;
  party: Hero[];
  /** Story flags that later chapters can read. */
  flags: Record<string, boolean | number | string>;
  /** Monsters met and friends made, kept across chapters. */
  collection: string[];
  /** Relics found so far (worn ones are listed on the heroes too). Carried across the whole campaign. */
  relics: string[];
  /** Relics found in the last chapter that have not been unwrapped at camp yet. */
  relicsNew: string[];
  /** Fights won per monster (or friend made), for the training grounds. */
  wins: Record<string, number>;
  /** "Last time" lines shown at the start of the next session. */
  recap: string[];
  sessions: number;
}

export function newCampaign(packId: string, party: Hero[], name = ''): Campaign {
  const content = usePack(packId);
  return {
    id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name || content.pack.name,
    packId,
    packVersion: content.pack.version,
    chapter: 1,
    party,
    flags: {},
    collection: [],
    relics: [],
    relicsNew: [],
    wins: {},
    recap: [],
    sessions: 0,
  };
}

export const isFinished = (c: Campaign): boolean => c.chapter > CONTENT.chapters.length;

/** Short "last time" lines: where the heroes are and what they won. */
export function makeRecap(c: Campaign, chapterName: string, won: boolean, extra: string[] = []): string[] {
  const names = c.party.map((h) => h.name).join(', ');
  return [
    won ? `${names} finished "${chapterName}".` : `${names} went into "${chapterName}" and came back to try again.`,
    ...extra,
    `The party is level ${Math.max(...c.party.map((h) => h.level))} with ${c.party.reduce((n, h) => n + h.gold, 0)} gold.`,
  ].slice(0, 3);
}

/** Chapter cleared: remember it, and move on. */
export function finishChapter(c: Campaign, d: Dungeon, seen: Iterable<string> = []): void {
  c.sessions++;
  for (const id of seen) if (!c.collection.includes(id)) c.collection.push(id);
  for (const id of d.friends ?? []) c.flags[`friend:${id}`] = true;
  const won = d.outcome === 'won';
  if (won) {
    for (const id of d.relicsFound ?? []) if (!c.relics.includes(id)) {
      c.relics.push(id);
      c.relicsNew.push(id);
    }
    c.chapter++;
    // Light saved up in this chapter goes on to the next one.
    for (const [id, def] of Object.entries(d.chapter.resources ?? {})) if (def.carry) c.flags[carryFlag(id)] = d.resources[id] ?? 0;
  }
  c.recap = makeRecap(c, d.chapter.name, won);
}

/** Camp: everyone rests; each hero who is below the pack's level cap and the chapter's milestone levels up once. */
export function campLevelUps(c: Campaign): { hero: Hero; result: LevelUpResult }[] {
  const { startLevel, levelCap } = CONTENT.pack;
  const target = Math.min(levelCap, startLevel + c.chapter - 1);
  const out: { hero: Hero; result: LevelUpResult }[] = [];
  for (const hero of c.party) {
    while (hero.level < target) {
      const result = levelUp(hero, levelCap);
      if (!result) break;
      out.push({ hero, result });
    }
    rest(hero);
  }
  return out;
}

export interface ShopItem {
  id: ItemId;
  price: number;
}
export const SHOP: ShopItem[] = [
  { id: 'potion', price: 3 },
  { id: 'torch', price: 1 },
  { id: 'snack', price: 1 },
  { id: 'smokeBomb', price: 2 },
  { id: 'rope', price: 1 },
  { id: 'waterFlask', price: 1 },
  { id: 'clover', price: 4 },
];

export function shopItems(): ShopItem[] {
  return SHOP.filter((s) => CONTENT.items.some((i) => i.id === s.id));
}

export function canBuy(hero: Hero, item: ShopItem): boolean {
  return hero.gold >= item.price && hero.items.length < MAX_ITEMS;
}

export function buy(hero: Hero, item: ShopItem): boolean {
  if (!canBuy(hero, item)) return false;
  hero.gold -= item.price;
  hero.items.push(item.id);
  return true;
}

/** Sell back one item for half price, rounded down. */
export function sell(hero: Hero, id: ItemId): number {
  if (!hero.items.includes(id)) return 0;
  const price = Math.floor((SHOP.find((s) => s.id === id)?.price ?? 0) / 2);
  removeItem(hero, id);
  hero.gold += price;
  return price;
}

// ---- Relics ----

/** Relics the party owns that nobody wears right now. */
export const spareRelics = (c: Campaign): string[] => c.relics.filter((id) => !c.party.some((h) => h.relics?.includes(id)));

/** Give a spare relic to a hero who has a free hand. Camp only. */
export function equipRelic(c: Campaign, hero: Hero, id: string): boolean {
  if (!spareRelics(c).includes(id) || (hero.relics?.length ?? 0) >= MAX_RELICS) return false;
  wearRelic(hero, id);
  return true;
}

export function unequipRelic(hero: Hero, id: string): boolean {
  if (!hero.relics?.includes(id)) return false;
  takeOffRelic(hero, id);
  return true;
}

/** Count a win (or a new friend) for the training grounds. */
export function recordWin(c: Campaign, monsterId: string): void {
  c.wins ??= {};
  c.wins[monsterId] = (c.wins[monsterId] ?? 0) + 1;
}

// ---- Saving ----

export interface SaveFile {
  version: number;
  campaign: Campaign;
  /** A chapter in progress, with heroes referenced by id and the chapter by id. */
  dungeon: (Omit<Dungeon, 'chapter' | 'heroes'> & { chapterId: string }) | null;
  rng: number;
  savedAt: number;
}

export interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function serialize(c: Campaign, d: Dungeon | null, rng: Rng): string {
  let dungeon: SaveFile['dungeon'] = null;
  if (d) {
    const { chapter, heroes: _heroes, ...rest } = d;
    dungeon = { ...rest, chapterId: chapter.id };
  }
  const file: SaveFile = { version: SAVE_VERSION, campaign: c, dungeon, rng: rng.getState(), savedAt: Date.now() };
  return JSON.stringify(file);
}

export interface Loaded {
  campaign: Campaign;
  dungeon: Dungeon | null;
  rng: Rng;
}

/** One step of the migration chain: turns a save of version N into version N+1 (on the raw JSON, before it is typed). */
type RawSave = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const MIGRATIONS: Record<number, (f: RawSave) => RawSave> = {
  // v1 -> v2: gathers the quiet fixes older loaders used to apply on the fly.
  1: (f) => {
    const c = f.campaign;
    c.flags ??= {};
    c.collection ??= [];
    c.recap ??= [];
    c.sessions ??= 0;
    const d = f.dungeon;
    if (d) {
      d.plugins ??= {};
      if (d.wick && !d.plugins.lanternWick) d.plugins.lanternWick = d.wick; // saves from before the lantern wick plugin
      delete d.wick;
      d.friends ??= [];
    }
    return { ...f, version: 2 };
  },
  // v2 -> v3: relics (carried through the campaign, worn by heroes) and per-monster win counts.
  2: (f) => {
    const c = f.campaign;
    c.relics ??= [];
    c.relicsNew ??= [];
    c.wins ??= {};
    for (const h of c.party ?? []) h.relics ??= [];
    return { ...f, version: 3 };
  },
};

export type SaveProblem = 'damaged' | 'newer' | 'pack' | 'chapter';

/** Upgrades a save to the current version, step by step. Never throws away data: a failure says why. */
export function migrate(text: string): { ok: true; file: SaveFile } | { ok: false; problem: SaveProblem } {
  let f: RawSave;
  try {
    f = JSON.parse(text);
  } catch {
    return { ok: false, problem: 'damaged' };
  }
  if (!f || typeof f !== 'object' || !f.campaign || typeof f.version !== 'number') return { ok: false, problem: 'damaged' };
  if (f.version > SAVE_VERSION) return { ok: false, problem: 'newer' };
  try {
    while (f.version < SAVE_VERSION) {
      const step = MIGRATIONS[f.version];
      if (!step) return { ok: false, problem: 'damaged' };
      f = step(f);
    }
  } catch {
    return { ok: false, problem: 'damaged' };
  }
  return { ok: true, file: f as SaveFile };
}

function inspect(text: string | null): { loaded: Loaded } | { problem: SaveProblem } {
  if (!text) return { problem: 'damaged' };
  const m = migrate(text);
  if (!m.ok) return { problem: m.problem };
  const f = m.file;
  try {
    usePack(f.campaign.packId);
  } catch {
    return { problem: 'pack' };
  }
  let dungeon: Dungeon | null = null;
  if (f.dungeon) {
    const { chapterId, ...rest } = f.dungeon;
    const chapter = CONTENT.chapters.find((ch) => ch.id === chapterId);
    if (!chapter) return { problem: 'chapter' };
    dungeon = { ...rest, chapter, heroes: f.campaign.party } as Dungeon;
    // Defensive defaults for fields that may be missing even in a current-version save.
    dungeon.plugins ??= {};
    dungeon.friends ??= [];
    dungeon.drawn ??= chapter.story.map((r) => r.id);
  }
  const rng = new Rng(1);
  rng.setState(f.rng);
  return { loaded: { campaign: f.campaign, dungeon, rng } };
}

/** Returns null when the save is missing, damaged, newer than this build, or from a pack this build does not have. */
export function deserialize(text: string | null): Loaded | null {
  const r = inspect(text);
  return 'loaded' in r ? r.loaded : null;
}

// ---- Save slots: one per campaign, so different people can share a computer ----

const SLOT_PREFIX = 'quest-table-slot:';
const INDEX_KEY = 'quest-table-slots';

export interface SaveSummary {
  id: string;
  name: string;
  packId: string;
  packName: string;
  chapter: number;
  chapters: number;
  party: string[];
  savedAt: number;
}

function readIndex(s: Storage): string[] {
  try {
    const v = JSON.parse(s.getItem(INDEX_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
const writeIndex = (s: Storage, ids: string[]): void => s.setItem(INDEX_KEY, JSON.stringify([...new Set(ids)]));

/** The single save of older versions becomes one slot. */
function migrateLegacy(s: Storage): void {
  const old = s.getItem(SAVE_KEY);
  if (!old) return;
  try {
    const f = JSON.parse(old) as SaveFile;
    if (f.campaign?.id) {
      s.setItem(SLOT_PREFIX + f.campaign.id, old);
      writeIndex(s, [...readIndex(s), f.campaign.id]);
    } else keepAside(s, old);
  } catch {
    keepAside(s, old); // damaged: keep it aside, never drop it
  }
  s.removeItem(SAVE_KEY);
}

export function listSaves(s: Storage): SaveSummary[] {
  migrateLegacy(s);
  const out: SaveSummary[] = [];
  for (const id of readIndex(s)) {
    const text = s.getItem(SLOT_PREFIX + id);
    const m = text ? migrate(text) : null;
    if (!m || !m.ok) continue; // unreadable slots stay in storage; see listProblemSaves
    const f = m.file;
    const pack = listPacks().find((p) => p.id === f.campaign.packId);
    out.push({
      id,
      name: f.campaign.name,
      packId: f.campaign.packId,
      packName: pack?.name ?? f.campaign.packId,
      chapter: f.campaign.chapter,
      chapters: pack?.chapters ?? 0,
      party: f.campaign.party.map((h) => h.name),
      savedAt: f.savedAt,
    });
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

// ---- Saves that cannot be read right now: kept, never deleted ----

const ASIDE_PREFIX = 'quest-table-aside:';
const ASIDE_INDEX = 'quest-table-aside-index';

function keepAside(s: Storage, text: string): void {
  const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  s.setItem(ASIDE_PREFIX + key, text);
  try {
    const v = JSON.parse(s.getItem(ASIDE_INDEX) ?? '[]');
    s.setItem(ASIDE_INDEX, JSON.stringify([...(Array.isArray(v) ? v : []), key]));
  } catch {
    s.setItem(ASIDE_INDEX, JSON.stringify([key]));
  }
}

export interface ProblemSave {
  /** Key to pass to exportProblem. */
  key: string;
  problem: SaveProblem;
  /** Campaign id for a slot; empty for a set-aside file. */
  id: string;
}

/** Slots (and set-aside files) this build cannot open. They stay in storage untouched. */
export function listProblemSaves(s: Storage): ProblemSave[] {
  migrateLegacy(s);
  const out: ProblemSave[] = [];
  for (const id of readIndex(s)) {
    const text = s.getItem(SLOT_PREFIX + id);
    if (!text) continue;
    const r = inspect(text);
    if ('problem' in r) out.push({ key: SLOT_PREFIX + id, problem: r.problem, id });
  }
  try {
    for (const k of JSON.parse(s.getItem(ASIDE_INDEX) ?? '[]') as string[]) if (s.getItem(ASIDE_PREFIX + k)) out.push({ key: ASIDE_PREFIX + k, problem: 'damaged', id: '' });
  } catch {
    // ignore a broken index
  }
  return out;
}

/** The raw text of a problem save, so it can be handed to someone who can fix it. */
export const exportProblem = (s: Storage, key: string): string | null => s.getItem(key);

// ---- Backups: a local copy at the end of each chapter ----

const BACKUP_PREFIX = 'quest-table-backup:';
const BACKUPS_KEPT = 3;

export interface Backup {
  key: string;
  chapter: number;
  savedAt: number;
}

const BACKUP_INDEX = 'quest-table-backups';

function readBackupKeys(s: Storage): string[] {
  try {
    const v = JSON.parse(s.getItem(BACKUP_INDEX) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Keeps the last few end-of-chapter copies of a campaign, in this device's own storage (no file download needed). */
export function backupSave(s: Storage, c: Campaign, rng: Rng): void {
  const key = `${BACKUP_PREFIX}${c.id}:${c.chapter}:${Date.now()}`;
  s.setItem(key, serialize(c, null, rng));
  const keys = [...readBackupKeys(s), key];
  const mine = keys.filter((k) => k.startsWith(`${BACKUP_PREFIX}${c.id}:`));
  const drop = new Set(mine.slice(0, Math.max(0, mine.length - BACKUPS_KEPT)));
  for (const k of drop) s.removeItem(k);
  s.setItem(BACKUP_INDEX, JSON.stringify(keys.filter((k) => !drop.has(k))));
}

/** Newest first. */
export function listBackups(s: Storage, id: string): Backup[] {
  return readBackupKeys(s)
    .filter((k) => k.startsWith(`${BACKUP_PREFIX}${id}:`) && s.getItem(k))
    .map((k) => {
      const [, ch, at] = k.slice(BACKUP_PREFIX.length).split(':');
      return { key: k, chapter: Number(ch), savedAt: Number(at) };
    })
    .reverse();
}

/** Put a backup back as the campaign's slot. Returns false if the backup cannot be read. */
export function restoreBackup(s: Storage, b: Backup): boolean {
  const text = s.getItem(b.key);
  const loaded = text ? deserialize(text) : null;
  if (!text || !loaded) return false;
  const current = s.getItem(SLOT_PREFIX + loaded.campaign.id);
  if (current && current !== text) keepAside(s, current); // never overwrite without keeping the old text
  s.setItem(SLOT_PREFIX + loaded.campaign.id, text);
  writeIndex(s, [...readIndex(s), loaded.campaign.id]);
  return true;
}

export function saveGame(s: Storage, c: Campaign, d: Dungeon | null, rng: Rng): void {
  migrateLegacy(s);
  s.setItem(SLOT_PREFIX + c.id, serialize(c, d, rng));
  writeIndex(s, [...readIndex(s), c.id]);
}

/** Load one slot; with no id, the most recently played one. */
export function loadGame(s: Storage, id?: string): Loaded | null {
  const slot = id ?? listSaves(s)[0]?.id;
  return slot ? deserialize(s.getItem(SLOT_PREFIX + slot)) : null;
}

export function deleteSave(s: Storage, id: string): void {
  s.removeItem(SLOT_PREFIX + id);
  writeIndex(s, readIndex(s).filter((x) => x !== id));
}
export const clearSave = deleteSave;

/** The slot as text, for moving a game to another computer. */
export const exportSave = (s: Storage, id: string): string | null => s.getItem(SLOT_PREFIX + id);

/** Add a slot from exported text. Returns its campaign id, or null when the text isn't a valid save. */
export function importSave(s: Storage, text: string): string | null {
  const loaded = deserialize(text);
  if (!loaded) return null;
  s.setItem(SLOT_PREFIX + loaded.campaign.id, text);
  writeIndex(s, [...readIndex(s), loaded.campaign.id]);
  return loaded.campaign.id;
}

import { levelUp, rest, removeItem, MAX_ITEMS, type LevelUpResult } from './character';
import { CONTENT, listPacks, usePack } from './data';
import { carryFlag, type Dungeon } from './dungeon';
import { Rng } from './rng';
import type { Hero, ItemId } from './types';

export const SAVE_VERSION = 1;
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

/** Returns null when the save is missing, damaged, or from a pack this build does not have. */
export function deserialize(text: string | null): Loaded | null {
  if (!text) return null;
  try {
    const f = JSON.parse(text) as SaveFile;
    if (f.version !== SAVE_VERSION || !f.campaign) return null;
    usePack(f.campaign.packId);
    let dungeon: Dungeon | null = null;
    if (f.dungeon) {
      const { chapterId, ...rest } = f.dungeon;
      const chapter = CONTENT.chapters.find((ch) => ch.id === chapterId);
      if (!chapter) return null;
      dungeon = { ...rest, chapter, heroes: f.campaign.party } as Dungeon;
      // Saves from before the lantern wick existed.
      dungeon.plugins ??= {};
      const old = (f.dungeon as unknown as { wick?: { left: number; max: number; surged: boolean } }).wick;
      if (old && !dungeon.plugins.lanternWick) dungeon.plugins.lanternWick = old;
      dungeon.drawn ??= chapter.story.map((r) => r.id);
      dungeon.friends ??= [];
    }
    const rng = new Rng(1);
    rng.setState(f.rng);
    return { campaign: f.campaign, dungeon, rng };
  } catch {
    return null;
  }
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
    }
  } catch {
    // damaged: drop it
  }
  s.removeItem(SAVE_KEY);
}

export function listSaves(s: Storage): SaveSummary[] {
  migrateLegacy(s);
  const out: SaveSummary[] = [];
  for (const id of readIndex(s)) {
    const text = s.getItem(SLOT_PREFIX + id);
    if (!text) continue;
    try {
      const f = JSON.parse(text) as SaveFile;
      if (f.version !== SAVE_VERSION || !f.campaign) continue;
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
    } catch {
      // skip damaged slots
    }
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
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

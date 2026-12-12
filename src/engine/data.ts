import type { Chapter, CorridorEvent } from './dungeon';
import { setPackText, type PackText } from '../i18n';
import type { Armor, Background, HeroClass, ItemDef, ItemId, MonsterDef, RelicDef, Species, Spell, Weapon } from './types';

/** Everything in data/ as { 'genres/fantasy/species.json': [...] }, bundled by Vite. */
const files = import.meta.glob('../../data/**/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

export interface PackManifest {
  id: string;
  name: string;
  genre: string;
  chapters: number;
  chaptersPlanned?: number;
  ageHint?: string;
  languages: string[];
  tones: string[];
  startLevel: number;
  levelCap: number;
  /** Engine version range this pack needs, e.g. "^1". */
  engine: string;
  version: string;
  /** Friend cards: who they are and what they do when called in the finale. Befriended monsters not listed use their own name. */
  friendCards?: Record<string, { name: string; emoji: string; effect: FriendEffect }>;
}

export type FriendEffect = 'heal' | 'strike' | 'guard' | 'stun' | 'expose' | 'courage';
export const FRIEND_EFFECTS: FriendEffect[] = ['heal', 'strike', 'guard', 'stun', 'expose', 'courage'];

export interface Theme {
  id: string;
  name: string;
  terms: Record<string, string>;
  colors?: Record<string, string>;
}

/** All content for one adventure pack: the genre's rules content, with the pack's own on top (same id = pack wins). */
export interface Content {
  pack: PackManifest;
  theme: Theme;
  species: Species[];
  classes: HeroClass[];
  backgrounds: Background[];
  weapons: Weapon[];
  armors: Armor[];
  spells: Spell[];
  items: ItemDef[];
  monsters: MonsterDef[];
  relics: RelicDef[];
  chapters: Chapter[];
  /** Corridor event cards: generic ones from the genre, plus the pack's own (a card with `chapter` only shows up in that chapter). */
  events: CorridorEvent[];
  /** Wording that belongs to the genre and the pack (English). */
  text: PackText;
}

/** Pure: turns a { relative path: json } map into a pack's Content. Used by the game, tests and validate-pack. */
export function buildContent(all: Record<string, unknown>, packId: string): Content {
  const get = <T>(path: string): T | undefined => all[`../../data/${path}`] as T | undefined;
  const pack = get<PackManifest>(`packs/${packId}/pack.json`);
  if (!pack) throw new Error(`Unknown pack: ${packId}`);
  const g = `genres/${pack.genre}`;
  const p = `packs/${packId}`;
  const layer = <T extends { id: string }>(file: string): T[] => {
    const base = get<T[]>(`${g}/${file}`) ?? [];
    const own = get<T[]>(`${p}/${file}`) ?? [];
    const ids = new Set(own.map((x) => x.id));
    return [...base.filter((x) => !ids.has(x.id)), ...own];
  };
  const chapterPaths = Object.keys(all)
    .filter((k) => k.startsWith(`../../data/${p}/chapters/`))
    .sort();
  return {
    pack,
    theme: get<Theme>(`${g}/theme.json`) ?? { id: pack.genre, name: pack.genre, terms: {} },
    species: layer<Species>('species.json'),
    classes: layer<HeroClass>('classes.json'),
    backgrounds: layer<Background>('backgrounds.json'),
    weapons: layer<Weapon>('weapons.json'),
    armors: layer<Armor>('armor.json'),
    spells: layer<Spell>('spells.json'),
    items: layer<ItemDef>('items.json'),
    monsters: layer<MonsterDef>('monsters.json'),
    relics: layer<RelicDef>('relics.json'),
    chapters: chapterPaths.map((k) => all[k] as Chapter),
    events: layer<CorridorEvent>('events.json'),
    text: { ...get<PackText>(`${g}/text.en.json`), ...get<PackText>(`${p}/text.en.json`) },
  };
}

export function listPacks(): PackManifest[] {
  return Object.entries(files)
    .filter(([k]) => /\/packs\/[^/]+\/pack\.json$/.test(k))
    .map(([, v]) => v as PackManifest);
}

export const DEFAULT_PACK = 'lantern-of-dawn';
export const allData = files;

export let CONTENT: Content = buildContent(files, DEFAULT_PACK);
export let SPECIES = CONTENT.species;
export let CLASSES = CONTENT.classes;
export let BACKGROUNDS = CONTENT.backgrounds;
export let WEAPONS = CONTENT.weapons;
export let ARMORS = CONTENT.armors;
export let SPELLS = CONTENT.spells;
export let ITEMS = CONTENT.items;
export let MONSTERS = CONTENT.monsters;

/** Switch the game to another adventure pack. */
export function usePack(id: string): Content {
  CONTENT = buildContent(files, id);
  SPECIES = CONTENT.species;
  CLASSES = CONTENT.classes;
  BACKGROUNDS = CONTENT.backgrounds;
  WEAPONS = CONTENT.weapons;
  ARMORS = CONTENT.armors;
  SPELLS = CONTENT.spells;
  ITEMS = CONTENT.items;
  MONSTERS = CONTENT.monsters;
  setPackText(CONTENT.text);
  return CONTENT;
}

function find<T extends { id: string }>(list: T[], id: string, what: string): T {
  const found = list.find((x) => x.id === id);
  if (!found) throw new Error(`Unknown ${what}: ${id}`);
  return found;
}

export const getSpecies = (id: string) => find(SPECIES, id, 'species');
export const getClass = (id: string) => find(CLASSES, id, 'class');
export const getBackground = (id: string) => find(BACKGROUNDS, id, 'background');
export const getWeapon = (id: string) => find(WEAPONS, id, 'weapon');
export const getArmor = (id: string) => find(ARMORS, id, 'armor');
export const getSpell = (id: string) => find(SPELLS, id, 'spell');
export const getItem = (id: ItemId) => find(ITEMS, id, 'item');
export const getMonster = (id: string) => find(MONSTERS, id, 'monster');
export const getRelic = (id: string) => find(CONTENT.relics, id, 'relic');

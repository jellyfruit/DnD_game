import type { Battle } from './combat';
import { canWearArmor, earnCourage, heal, isUp, MAX_ITEMS, MAX_WEAPONS, passivePerception, rest, slotsUsedByGear, awardStar } from './character';
import { saveSpec, skillSpec } from './checks';
import { CONTENT, getArmor, getItem, getMonster, getRelic, getWeapon } from './data';
import { rollDamage, type CheckSpec } from './dice';
import { CHOICE_KINDS, DOOR_SYMBOLS, clearPot, clearSymbols, addToPot, createPuzzle, pickShadow, pressEcho, pressSymbol, replayEcho, serveSoup, useHint, type Puzzle, type PuzzleKind } from './puzzle';
import { PLUGINS, type PluginApi } from './plugins';
import type { Rng } from './rng';
import type { Ability, Hero, ItemId, LogEvent, Skill } from './types';

// ---------------------------------------------------------------- types

export type Dir = 'N' | 'E' | 'S' | 'W';
export const DIRS: Dir[] = ['N', 'E', 'S', 'W'];
const DELTA: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const OPPOSITE: Record<Dir, Dir> = { N: 'S', E: 'W', S: 'N', W: 'E' };

export type TileKind = 'start' | 'corridor' | 'monster' | 'treasure' | 'trap' | 'campfire' | 'mystery' | 'story' | 'boss';
export type MysteryKind = 'owl' | 'fountain';
/** Parts of the cave. Deeper zones have nastier monsters and their own feel. */
export type Zone = 'mouth' | 'warren' | 'throne';
export const ZONES: Zone[] = ['mouth', 'warren', 'throne'];
/** How close the throne room sounds: drums get louder as you get near. */
export type SenseLevel = 'far' | 'mid' | 'near' | 'close';

export interface Pos {
  x: number;
  y: number;
}

export interface Tile extends Pos {
  kind: TileKind;
  exits: Dir[];
  /** Monster id waiting on this tile, if any. */
  monster?: string | null;
  /** Treasure opened, trap sprung, mystery used. */
  done?: boolean;
  mystery?: MysteryKind;
  /** Story room id when kind is 'story'. */
  story?: string;
  /** The boss room's door has been opened. */
  opened?: boolean;
  zone?: Zone;
  /** Seed picking this room's description lines. */
  flavor?: number;
  /** Corridor event card waiting on this tile (id from events.json). */
  event?: string;
  /** Quiet corridor: the little shiny thing you can tap to search (an emoji). */
  sparkle?: string;
  /** The party has been here before (so the one-line welcome is only said once). */
  visited?: boolean;
}

export type Loot = { type: 'resource'; id: string; amount: number } | { type: 'weapon'; id: string } | { type: 'armor'; id: string } | { type: 'item'; id: ItemId } | { type: 'gold'; amount: number };

export type Pending =
  | { type: 'fight'; pos: Pos; monster: string; heroIds: string[]; oneShot: boolean }
  | { type: 'loot'; heroId: string; loot: Loot; afterFight: boolean }
  | { type: 'trap'; heroId: string }
  | { type: 'chest'; heroId: string; pos: Pos }
  | { type: 'event'; heroId: string; event: string; pos: Pos }
  | { type: 'story'; heroId: string; story: string; pos: Pos }
  | { type: 'puzzle'; heroId: string; room: string; pos: Pos; puzzle: Puzzle };

/** One way to deal with a story room. */
export interface StoryOption {
  id: string;
  /** Roll this ability (plus the skill, if the hero is trained in it) against the DC... */
  ability?: Ability;
  skill?: Skill;
  dc?: number;
  /** ...with advantage for heroes carrying Thieves' Tools (lockpicking, disarming)... */
  advTool?: boolean;
  /** ...or for heroes carrying this item (it isn't used up)... */
  advItem?: ItemId;
  /** ...or use this item for an automatic success (it's used up). */
  item?: ItemId;
}

/**
 * Effects: 'clue', 'loot', 'star', 'gold:N', 'hurt', 'back' (pushed back where you came from),
 * 'fight:monsterId' (the noise brings a guard). A failed room stays open to try again.
 */
export interface StoryRoom {
  id: string;
  emoji: string;
  zone: Zone;
  options: StoryOption[];
  success: string[];
  fail: string[];
  /** Saying "not now" pushes you back (you can't stand on a broken bridge). */
  blocking?: boolean;
  /** A thinking puzzle instead of dice options (options stays empty). */
  puzzle?: PuzzleKind;
  /** Always part of the chapter, even when the pool is bigger than the draw. */
  always?: boolean;
  /** Only in the pool when a campaign flag has this value (set by an earlier chapter's fork). */
  ifFlag?: { key: string; value: string | number | boolean };
  /** Solving this makes a friend who can help in the last chapter. */
  friend?: string;
}

/**
 * A corridor event card: one big icon, one line for the grown-up to read, and one or two buttons.
 * An option with an ability is a roll; without one it is a plain choice that always works.
 * Effects (same words as story rooms, no hurting): 'star', 'gold:N', 'courage', 'loot', 'clue'.
 * Text keys: event.<id>.text, event.<id>.opt.<opt>, event.<id>.win.<opt>, event.<id>.fail.<opt>.
 */
export interface EventOption {
  id: string;
  ability?: Ability;
  skill?: Skill;
  dc?: number;
  success: string[];
  fail?: string[];
}

export interface CorridorEvent {
  id: string;
  emoji: string;
  /** Only in this chapter (chapter id). Missing = any chapter. */
  chapter?: string;
  options: EventOption[];
}

export interface ZoneDef {
  tiles: Partial<Record<TileKind, number>>;
  monsters: string[];
}

export interface Chapter {
  id: string;
  name: string;
  emoji: string;
  intro: string;
  boss: string;
  bossDistance: [number, number];
  mimicChance: number;
  zones: Record<Zone, ZoneDef>;
  story: StoryRoom[];
  /** How many story rooms to draw from the pool each game. Missing = all. */
  storyDraw?: number;
  /** The throne room has a symbol-lock door (puzzle) that must be opened first. */
  door?: boolean;
  /**
   * Shared pools for this chapter (lantern light, rune gems...): start, max, and how much a campfire adds.
   * carry: what is left when the chapter is won is kept, and added to the start of the next chapter that uses it.
   */
  resources?: Record<string, { start: number; max: number; campfire?: number; spells?: string[]; carry?: boolean }>;
  /** Chapter plugins to run (ids from plugins.ts), e.g. ["lanternWick"]. */
  plugins?: string[];
  /** Options for plugins. wick = lantern wick segments (default 12). */
  wick?: number;
  /** A choice offered at camp after this chapter; the answer is stored as flags[fork.id]. */
  fork?: { id: string; options: string[] };
  loot: Loot[];
}

export interface Clue {
  /** i18n key of the direction, e.g. 'dir.NE'. */
  dirKey: string;
  distance: number;
}

export interface Dungeon {
  chapter: Chapter;
  tiles: Record<string, Tile>;
  /** Per zone: tiles still to flip ('story:<id>' for story rooms) and monsters to meet. */
  /** Shared pools like lantern light. Battles spend from this same object. */
  resources: Record<string, number>;
  /** Friends made in this chapter (monster ids, and people like Bram). Saved to the campaign at camp. */
  friends: string[];
  /** Relics the party already owns when the chapter starts (so none drops twice), and the new ones found in this chapter. Older saves don't have them. */
  relicsHave?: string[];
  relicsFound?: string[];
  /** Chests opened so far with no relic: each one makes the next relic a bit more likely. */
  chestMiss?: number;
  /** Saved state of each running chapter plugin. */
  plugins: Record<string, Record<string, number | boolean | string>>;
  /** A plugin has called the boss (the next turn starts with a fight). */
  bossCalled?: boolean;
  /** The symbol-lock door: the code, when each symbol shows up on a wall (by rooms flipped), and which are found. */
  door?: { code: string[]; revealAt: number[]; found: boolean[] };
  /** Rooms flipped so far. */
  flips: number;
  /** Ids of the story rooms drawn for this game. */
  drawn: string[];
  /** The shadow surge has already brought the boss. */
  surgeDone?: boolean;
  decks: Record<Zone, string[]>;
  /** Corridor event cards still to draw this chapter (reshuffled when used up). Older saves don't have it. */
  eventDeck?: string[];
  monsterDecks: Record<Zone, string[]>;
  /** Random number that varies the narration from game to game. */
  salt: number;
  lootDeck: Loot[];
  heroes: Hero[];
  pos: Record<string, Pos>;
  /** Where each hero stepped from, for retreating. */
  from: Record<string, Pos>;
  turn: number;
  steps: number;
  round: number;
  bossCell: Pos;
  bossFound: boolean;
  clue: Clue | null;
  /** How many turns each dizzy hero has already sat out. */
  dizzyWaits: Record<string, number>;
  outcome: 'exploring' | 'won' | 'failed';
  pending: Pending | null;
  log: LogEvent[];
}

/** Chapter n (1-based) of the current pack. */
export const chapterOf = (n: number): Chapter => CONTENT.chapters[n - 1];
export const CHAPTER_1: Chapter = chapterOf(1);
export const STEPS_PER_TURN = 4;
export const TRAP_DC = 12;
export const CHEST_DC = 10;
export const CHEST_CONSOLATION_GOLD = 2;
export const SEARCH_DC = 10;
/** About one corridor in three has an event card; the rest are quiet. */
export const EVENT_CHANCE = 1 / 3;
/** The little shiny things on quiet tiles: something to tap, nothing to read. */
export const SPARKLES = ['🧦', '🪙', '👣', '🪨', '🍄', '🥄', '🪶', '🐚', '🎀', '🔔'];
/** A dizzy hero sits out this many turns, then wakes up on their own. */
export const DIZZY_WAKE_AFTER = 2;
export const DIZZY_WAKE_HP = 1;

export const key = (p: Pos) => `${p.x},${p.y}`;
const step = (p: Pos, d: Dir): Pos => ({ x: p.x + DELTA[d][0], y: p.y + DELTA[d][1] });
const same = (a: Pos, b: Pos) => a.x === b.x && a.y === b.y;

function shuffle<T>(list: T[], rng: Rng): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function log(d: Dungeon, key: string, params?: LogEvent['params'], tone?: LogEvent['tone']) {
  d.log.push({ key, params, tone, v: d.salt + d.log.length * 7 });
}

const dist = (a: Pos, b: Pos) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** The cave mouth is near the entrance, the throne approach is next to the throne room, the warrens are in between. */
export function zoneOf(d: Dungeon, p: Pos): Zone {
  if (dist(p, d.bossCell) <= 1) return 'throne';
  if (dist(p, { x: 0, y: 0 }) <= 1) return 'mouth';
  return 'warren';
}

export function storyRoom(d: Dungeon, id: string): StoryRoom {
  const room = d.chapter.story.find((r) => r.id === id);
  if (!room) throw new Error(`Unknown story room ${id}`);
  return room;
}

// ---------------------------------------------------------------- setup

/** The story rooms for this game: the "always" ones, then random others from the pool up to the chapter's draw. */
export function drawStoryRooms(chapter: Chapter, flags: Record<string, unknown>, rng: Rng): StoryRoom[] {
  const pool = chapter.story.filter((r) => !r.ifFlag || flags[r.ifFlag.key] === r.ifFlag.value);
  if (chapter.storyDraw === undefined) return pool;
  const always = pool.filter((r) => r.always);
  const rest = shuffle(pool.filter((r) => !r.always), rng);
  const drawn = [...always, ...rest.slice(0, Math.max(0, chapter.storyDraw - always.length))];
  // Every chapter has at least one thinking puzzle.
  if (!drawn.some((r) => r.puzzle)) {
    const spare = rest.filter((r) => r.puzzle && !drawn.includes(r));
    if (spare.length && drawn.length) drawn[drawn.length - 1] = rng.pick(spare);
  }
  return drawn;
}

/** Campaign flag holding what is left of a carried resource (lantern light) after the last chapter that used it. */
export const carryFlag = (id: string) => `carry:${id}`;

export function createDungeon(chapter: Chapter, heroes: Hero[], rng: Rng, flags: Record<string, unknown> = {}, relicsHave: string[] = []): Dungeon {
  const rooms = drawStoryRooms(chapter, flags, rng);
  // Each zone shuffles its own tiles. Story rooms go near the top so every game gets them.
  const decks = {} as Record<Zone, string[]>;
  const monsterDecks = {} as Record<Zone, string[]>;
  for (const zone of ZONES) {
    const list: string[] = [];
    for (const [kind, n] of Object.entries(chapter.zones[zone].tiles)) for (let i = 0; i < (n ?? 0); i++) list.push(kind);
    const deck = shuffle(list, rng);
    for (const room of rooms.filter((r) => r.zone === zone)) {
      // Drawn within the first couple of rooms of the cave mouth, or the first few of the warrens.
      deck.splice(Math.max(0, deck.length - rng.int(0, zone === 'mouth' ? 1 : 3)), 0, `story:${room.id}`);
    }
    decks[zone] = deck;
    monsterDecks[zone] = shuffle(chapter.zones[zone].monsters, rng);
  }

  // The throne room hides at a fixed spot a few rooms from the entrance, so clues can point to it.
  const [minD, maxD] = chapter.bossDistance;
  const cells: Pos[] = [];
  for (let x = -maxD; x <= maxD; x++)
    for (let y = -maxD; y <= maxD; y++) {
      const dist = Math.abs(x) + Math.abs(y);
      if (dist >= minD && dist <= maxD) cells.push({ x, y });
    }

  const d: Dungeon = {
    chapter,
    tiles: { '0,0': { x: 0, y: 0, kind: 'start', exits: [...DIRS], zone: 'mouth', flavor: rng.int(0, 999) } },
    plugins: {},
    friends: [],
    relicsHave: [...relicsHave],
    relicsFound: [],
    chestMiss: 0,
    resources: Object.fromEntries(Object.entries(chapter.resources ?? {}).map(([k, v]) => [k, v.start])),
    drawn: rooms.map((r) => r.id),
    flips: 0,
    decks,
    monsterDecks,
    salt: rng.int(0, 999),
    lootDeck: shuffle(chapter.loot, rng),
    heroes,
    pos: {},
    from: {},
    turn: 0,
    steps: STEPS_PER_TURN,
    round: 1,
    bossCell: rng.pick(cells),
    bossFound: false,
    clue: null,
    dizzyWaits: {},
    outcome: 'exploring',
    pending: null,
    log: [],
  };
  for (const h of heroes) {
    d.pos[h.id] = { x: 0, y: 0 };
    d.from[h.id] = { x: 0, y: 0 };
  }
  if (chapter.door) {
    const code = shuffle([...DOOR_SYMBOLS], rng).slice(0, 3);
    const revealAt = shuffle([1, 2, 3, 4, 5, 6, 7, 8], rng).slice(0, 3);
    d.door = { code, revealAt, found: [false, false, false] };
  }
  runPlugins(d, 'start');
  log(d, 'dlog.enter', { chapter: chapter.name }, 'info');
  for (const [id, def] of Object.entries(chapter.resources ?? {})) {
    const saved = def.carry ? Number(flags[carryFlag(id)] ?? 0) : 0;
    if (saved <= 0) continue;
    const before = d.resources[id];
    d.resources[id] = Math.min(def.max, before + saved);
    if (d.resources[id] > before) log(d, `dlog.resourceCarried.${id}`, { n: d.resources[id] - before }, 'good');
  }
  d.turn = Math.max(0, heroes.findIndex(isUp));
  log(d, 'dlog.turn', { hero: currentHero(d).name }, 'info');
  return d;
}

export function currentHero(d: Dungeon): Hero {
  return d.heroes[d.turn];
}

export function tileAt(d: Dungeon, p: Pos): Tile | undefined {
  return d.tiles[key(p)];
}

export function heroesAt(d: Dungeon, p: Pos): Hero[] {
  return d.heroes.filter((h) => same(d.pos[h.id], p));
}

/** Two explored tiles are connected when both have a doorway facing each other. */
function connected(d: Dungeon, a: Pos, dir: Dir): boolean {
  const ta = tileAt(d, a);
  const tb = tileAt(d, step(a, dir));
  return !!ta && !!tb && ta.exits.includes(dir) && tb.exits.includes(OPPOSITE[dir]);
}

// ---------------------------------------------------------------- moving

export interface MoveTarget extends Pos {
  dir: Dir;
  /** Moving there flips a new tile. */
  reveal: boolean;
}

export function moveTargets(d: Dungeon): MoveTarget[] {
  if (d.outcome !== 'exploring' || d.pending || d.steps <= 0) return [];
  const hero = currentHero(d);
  if (!isUp(hero)) return [];
  const p = d.pos[hero.id];
  const tile = tileAt(d, p)!;
  const out: MoveTarget[] = [];
  for (const dir of tile.exits) {
    const n = step(p, dir);
    if (!tileAt(d, n)) out.push({ ...n, dir, reveal: true });
    else if (connected(d, p, dir)) out.push({ ...n, dir, reveal: false });
  }
  return out;
}

export function move(d: Dungeon, dir: Dir, rng: Rng): void {
  const target = moveTargets(d).find((t) => t.dir === dir);
  if (!target) throw new Error(`Can't move ${dir}`);
  const hero = currentHero(d);
  d.from[hero.id] = { ...d.pos[hero.id] };
  d.pos[hero.id] = { x: target.x, y: target.y };
  d.steps--;
  if (target.reveal) {
    placeTile(d, target, dir, rng);
    d.steps = 0; // Flipping a new tile ends your movement.
  }
  enterTile(d, hero, tileAt(d, target)!, rng);
}

function openFrontier(d: Dungeon): number {
  let n = 0;
  for (const t of Object.values(d.tiles)) for (const dir of t.exits) if (!tileAt(d, step(t, dir))) n++;
  return n;
}

function placeTile(d: Dungeon, p: Pos, enteredBy: Dir, rng: Rng): void {
  const back = OPPOSITE[enteredBy];
  const zone = zoneOf(d, p);
  const flavor = rng.int(0, 999);
  if (same(p, d.bossCell)) {
    d.tiles[key(p)] = { ...p, kind: 'boss', exits: [...DIRS], monster: d.chapter.boss, zone: 'throne', flavor };
    d.bossFound = true;
    log(d, 'dlog.bossRoom', { monster: getMonster(d.chapter.boss).name }, 'bad');
    return;
  }
  d.flips++;
  if (d.door) {
    d.door.revealAt.forEach((at, i) => {
      if (at !== d.flips) return;
      d.door!.found[i] = true;
      log(d, 'dlog.glyph', { hero: currentHero(d).name, glyph: d.door!.code[i], n: i + 1 }, 'info');
    });
  }
  const card = d.decks[zone].pop() ?? 'corridor';
  const kind = (card.startsWith('story:') ? 'story' : card) as TileKind;
  const counts = kind === 'corridor' || kind === 'monster' || kind === 'story' ? [2, 2, 3, 3, 4] : [1, 2, 3, 3, 4];
  const others = shuffle(DIRS.filter((x) => x !== back), rng);
  const exits: Dir[] = [back, ...others.slice(0, rng.pick(counts) - 1)];
  // Every new room has at least one open door leading closer to the throne room,
  // so it can always be reached (and rooms next to it always open into it).
  if (!d.bossFound) {
    const closer = DIRS.filter((dir) => dist(step(p, dir), d.bossCell) < dist(p, d.bossCell) && !tileAt(d, step(p, dir)));
    if (closer.length && !closer.some((dir) => exits.includes(dir))) exits.push(rng.pick(closer));
  }
  const tile: Tile = { ...p, kind, exits, zone, flavor };
  if (kind === 'monster') tile.monster = d.monsterDecks[zone].pop() ?? 'goblin';
  if (kind === 'story') tile.story = card.slice('story:'.length);
  if (kind === 'mystery') tile.mystery = rng.pick<MysteryKind>(['owl', 'fountain']);
  if (kind === 'corridor') {
    const card = rng.next() < EVENT_CHANCE ? drawEvent(d, rng) : null;
    if (card) tile.event = card;
    else tile.sparkle = rng.pick(SPARKLES);
  }
  d.tiles[key(p)] = tile;

  // Never let the cave close up before the throne room is found.
  if (!d.bossFound && openFrontier(d) === 0) {
    for (const t of [tile, ...Object.values(d.tiles)]) {
      const free = DIRS.filter((dir) => !t.exits.includes(dir) && !tileAt(d, step(t, dir)));
      if (free.length) {
        t.exits.push(free[0]);
        break;
      }
    }
  }
}

// ---------------------------------------------------------------- path preview

/** What kind of room is next in the pile for an unexplored spot (a hint for the fork, never which monster or prize). Null = no hint. */
export function previewKind(d: Dungeon, p: Pos): TileKind | null {
  if (same(p, d.bossCell)) return null;
  const card = d.decks[zoneOf(d, p)].at(-1) ?? 'corridor';
  return (card.startsWith('story:') ? 'story' : card) as TileKind;
}

// ---------------------------------------------------------------- corridor events

export function eventCard(id: string): CorridorEvent {
  const card = CONTENT.events.find((e) => e.id === id);
  if (!card) throw new Error(`Unknown event: ${id}`);
  return card;
}

/** The next event card: no repeats in a chapter until the whole pile has been used. Null when the pack has none. */
function drawEvent(d: Dungeon, rng: Rng): string | null {
  if (!d.eventDeck?.length) {
    const ids = CONTENT.events.filter((e) => !e.chapter || e.chapter === d.chapter.id).map((e) => e.id);
    if (!ids.length) return null;
    d.eventDeck = shuffle(ids, rng);
  }
  return d.eventDeck.pop() ?? null;
}

/** The roll for an event option, or null for a plain choice. */
export function eventCheck(d: Dungeon, optId: string): CheckSpec | null {
  const p = d.pending;
  if (!p || p.type !== 'event') return null;
  const opt = eventCard(p.event).options.find((o) => o.id === optId);
  if (!opt?.ability || !opt.dc) return null;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  const spec = skillSpec(hero, opt.ability, opt.skill, opt.dc, `event.${p.event}.opt.${opt.id}`);
  if (hero.difficulty === 'story') spec.adv.push('adv.story');
  return spec;
}

/** Hand out an effect list (shared by events and the search roll). Never takes HP away. */
function giveEffects(d: Dungeon, hero: Hero, tile: Tile, effects: string[]): void {
  for (const effect of effects) {
    const [what, arg] = effect.split(':');
    switch (what) {
      case 'star':
        awardStar(hero);
        log(d, 'dlog.star', { hero: hero.name }, 'good');
        break;
      case 'gold':
        hero.gold += Number(arg);
        log(d, 'dlog.gold', { hero: hero.name, gold: Number(arg) }, 'good');
        break;
      case 'courage':
        if (earnCourage(hero)) log(d, 'dlog.courage', { hero: hero.name }, 'good');
        break;
      case 'loot':
        offerLoot(d, hero, false);
        break;
      case 'clue':
        giveClue(d, tile);
        break;
    }
  }
}

export function resolveEvent(d: Dungeon, optId: string, success: boolean): void {
  const p = d.pending;
  if (!p || p.type !== 'event') return;
  const opt = eventCard(p.event).options.find((o) => o.id === optId);
  if (!opt) return;
  d.pending = null;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  const tile = tileAt(d, p.pos)!;
  if (!opt.ability) success = true;
  tile.done = true;
  log(d, `event.${p.event}.${success ? 'win' : 'fail'}.${opt.id}`, { hero: hero.name }, success ? 'good' : 'funny');
  giveEffects(d, hero, tile, (success ? opt.success : opt.fail) ?? []);
}

// ---------------------------------------------------------------- quiet tiles: the optional search

/** Can the current hero tap the sparkle here? */
export function canSearch(d: Dungeon): boolean {
  const hero = currentHero(d);
  const tile = tileAt(d, d.pos[hero.id]);
  return !!tile?.sparkle && !tile.done && !d.pending && d.outcome === 'exploring';
}

/** A look-around roll (Investigation, DC 10). */
export function searchCheck(d: Dungeon): CheckSpec {
  const hero = currentHero(d);
  const spec = skillSpec(hero, 'int', 'investigation', SEARCH_DC, 'dungeon.searchCheck');
  if (hero.difficulty === 'story') spec.adv.push('adv.story');
  return spec;
}

/** Win: 1 gold or 1 star. Lose: it was only a stone. Either way the sparkle is used up. */
export function resolveSearch(d: Dungeon, success: boolean, rng: Rng): void {
  if (!canSearch(d)) return;
  const hero = currentHero(d);
  const tile = tileAt(d, d.pos[hero.id])!;
  tile.done = true;
  if (!success) {
    log(d, 'dlog.searchFail', { hero: hero.name, thing: tile.sparkle! }, 'funny');
    return;
  }
  log(d, 'dlog.searchWin', { hero: hero.name, thing: tile.sparkle! }, 'good');
  giveEffects(d, hero, tile, [rng.pick(['gold:1', 'star'])]);
}

// ---------------------------------------------------------------- tile events

function enterTile(d: Dungeon, hero: Hero, tile: Tile, rng: Rng): void {
  const name = { hero: hero.name };
  if (tile.kind === 'boss' && d.chapter.door && !tile.opened) {
    d.steps = 0;
    d.pending = { type: 'puzzle', heroId: hero.id, room: 'codeDoor', pos: { x: tile.x, y: tile.y }, puzzle: createPuzzle('door', rng, d.door) };
    return;
  }
  if (tile.monster) {
    startFight(d, hero, tile, tile.monster);
    return;
  }
  switch (tile.kind) {
    case 'treasure':
      if (tile.done) return;
      tile.done = true;
      if (rng.next() < d.chapter.mimicChance) {
        tile.monster = 'mimic';
        log(d, 'dlog.mimic', name, 'funny');
        startFight(d, hero, tile, 'mimic');
        return;
      }
      log(d, 'dlog.chest', name, 'good');
      d.pending = { type: 'chest', heroId: hero.id, pos: { x: tile.x, y: tile.y } };
      return;
    case 'trap':
      if (tile.done) return;
      tile.done = true;
      log(d, 'dlog.trap', name, 'bad');
      d.pending = { type: 'trap', heroId: hero.id };
      return;
    case 'story':
      if (tile.done) return;
      d.steps = 0;
      if (storyRoom(d, tile.story!).puzzle) {
        d.pending = { type: 'puzzle', heroId: hero.id, room: tile.story!, pos: { x: tile.x, y: tile.y }, puzzle: createPuzzle(storyRoom(d, tile.story!).puzzle!, rng) };
        return;
      }
      d.pending = { type: 'story', heroId: hero.id, story: tile.story!, pos: { x: tile.x, y: tile.y } };
      return;
    case 'campfire': {
      const healed = heal(hero, hero.maxHp);
      log(d, 'dlog.campfire', { ...name, hp: healed }, 'good');
      runPlugins(d, 'campfire', hero);
      for (const [id, def] of Object.entries(d.chapter.resources ?? {})) {
        if (!def.campfire || (d.resources[id] ?? 0) >= def.max) continue;
        d.resources[id] = Math.min(def.max, (d.resources[id] ?? 0) + def.campfire);
        log(d, `dlog.resourceCampfire.${id}`, { n: def.campfire }, 'good');
      }
      return;
    }
    case 'mystery':
      if (tile.done) return;
      tile.done = true;
      if (tile.mystery === 'owl') {
        log(d, 'dlog.owl', name, 'info');
        giveClue(d, tile);
      } else {
        const healed = heal(hero, rollDamage('1d4', rng) + 1);
        awardStar(hero);
        log(d, 'dlog.fountain', { ...name, hp: healed }, 'good');
      }
      return;
    case 'corridor':
      if (tile.visited) return;
      tile.visited = true;
      if (tile.event && !tile.done) {
        d.pending = { type: 'event', heroId: hero.id, event: tile.event, pos: { x: tile.x, y: tile.y } };
        return;
      }
      log(d, 'dlog.quiet', name, 'info');
      return;
    default: {
      const dizzy = heroesAt(d, tile).filter((h) => !isUp(h));
      if (dizzy.length) log(d, 'dlog.foundFriend', { ...name, target: dizzy[0].name }, 'info');
    }
  }
}

function startFight(d: Dungeon, hero: Hero, tile: Tile, monsterId: string) {
  const m = getMonster(monsterId);
  d.steps = 0;
  if (m.kind === 'minion') {
    d.pending = { type: 'fight', pos: { x: tile.x, y: tile.y }, monster: monsterId, heroIds: [hero.id], oneShot: true };
    return;
  }
  // Friends on this tile or next door rush in to help with big monsters.
  const helpers = d.heroes.filter((h) => {
    if (h.id === hero.id || !isUp(h)) return false;
    const p = d.pos[h.id];
    if (same(p, tile)) return true;
    return DIRS.some((dir) => same(step(p, dir), tile) && connected(d, p, dir));
  });
  if (helpers.length) log(d, 'dlog.helpers', { names: helpers.map((h) => h.name).join(', ') }, 'good');
  d.pending = { type: 'fight', pos: { x: tile.x, y: tile.y }, monster: monsterId, heroIds: [hero.id, ...helpers.map((h) => h.id)], oneShot: false };
}

/** A relic joins the party's treasures (never twice). */
function awardRelic(d: Dungeon, hero: Hero, id: string): boolean {
  d.relicsHave ??= [];
  d.relicsFound ??= [];
  if (d.relicsHave.includes(id) || d.relicsFound.includes(id)) return false;
  d.relicsFound.push(id);
  log(d, 'dlog.relicFound', { hero: hero.name, relic: getRelic(id).name, emoji: getRelic(id).emoji }, 'good');
  return true;
}

/** A chest that opens may hold one of this chapter's relics: a fair chance that grows with every chest that held none. */
function maybeChestRelic(d: Dungeon, hero: Hero, rng?: Rng): void {
  if (!rng) return;
  const left = CONTENT.relics.filter((r) => r.chapter === d.chapter.id && r.from === 'chest' && !d.relicsHave?.includes(r.id) && !d.relicsFound?.includes(r.id));
  if (!left.length) return;
  d.chestMiss ??= 0;
  if (rng.next() < 0.35 + 0.25 * d.chestMiss) {
    awardRelic(d, hero, rng.pick(left).id);
    d.chestMiss = 0;
  } else d.chestMiss++;
}

function offerLoot(d: Dungeon, hero: Hero, afterFight: boolean) {
  const loot = d.lootDeck.pop() ?? { type: 'gold', amount: 2 };
  if (loot.type === 'gold') {
    hero.gold += loot.amount;
    log(d, 'dlog.gold', { hero: hero.name, gold: loot.amount }, 'good');
    return;
  }
  if (loot.type === 'resource') {
    const max = d.chapter.resources?.[loot.id]?.max ?? 99;
    d.resources[loot.id] = Math.min(max, (d.resources[loot.id] ?? 0) + loot.amount);
    log(d, `dlog.resourceFound.${loot.id}`, { hero: hero.name, n: loot.amount }, 'good');
    return;
  }
  d.pending = { type: 'loot', heroId: hero.id, loot, afterFight };
}

const DIR_KEYS: Record<string, string> = {
  N: 'dir.N', S: 'dir.S', E: 'dir.E', W: 'dir.W', NE: 'dir.NE', NW: 'dir.NW', SE: 'dir.SE', SW: 'dir.SW',
};

export function clueFrom(d: Dungeon, p: Pos): Clue {
  const dx = d.bossCell.x - p.x;
  const dy = d.bossCell.y - p.y;
  const ns = dy < 0 ? 'N' : dy > 0 ? 'S' : '';
  const ew = dx > 0 ? 'E' : dx < 0 ? 'W' : '';
  return { dirKey: DIR_KEYS[ns + ew] ?? 'dir.here', distance: Math.abs(dx) + Math.abs(dy) };
}

/** Remember a friend. Also copes with a dungeon that was started before friends were tracked. */
function addFriend(d: Dungeon, id: string): void {
  d.friends ??= [];
  if (!d.friends.includes(id)) d.friends.push(id);
}

function giveClue(d: Dungeon, p: Pos) {
  if (d.bossFound) return;
  d.clue = clueFrom(d, p);
  log(d, 'dlog.clue', { distance: d.clue.distance, dirKey: d.clue.dirKey }, 'info');
}

// ---------------------------------------------------------------- resolving what the UI asked for

/** Called when the battle screen finishes. */
export function resolveFight(d: Dungeon, b: Battle): void {
  const p = d.pending;
  if (!p || p.type !== 'fight') return;
  d.pending = null;
  const hero = d.heroes.find((h) => h.id === p.heroIds[0])!;
  const tile = tileAt(d, p.pos)!;
  const monster = getMonster(p.monster);
  if (b.ending) log(d, 'log.ending', { text: b.ending.text }, 'info');

  if (b.outcome === 'befriended') addFriend(d, monster.id);
  switch (b.outcome) {
    case 'won':
    case 'befriended':
      tile.monster = null;
      if (monster.kind === 'boss') {
        d.outcome = 'won';
        log(d, 'dlog.victory', { monster: monster.name }, 'good');
        for (const r of CONTENT.relics) if (r.chapter === d.chapter.id && r.from === 'boss') awardRelic(d, hero, r.id);
        return;
      }
      if (b.log.some((e) => e.key === 'log.bribed' || e.key === 'log.persuaded' || e.key === 'log.snackFriend')) {
        log(d, 'dlog.friendlyClue', { monster: monster.name }, 'info');
        giveClue(d, tile);
      }
      if (monster.kind === 'elite' || p.monster === 'mimic') offerLoot(d, hero, true);
      else {
        hero.gold += 1;
        log(d, 'dlog.gold', { hero: hero.name, gold: 1 }, 'good');
      }
      break;
    case 'fled':
      log(d, 'dlog.slipped', { hero: hero.name, monster: monster.name }, 'info');
      break;
    case 'retreat':
    case 'lost':
    case 'ongoing': // left the fight
      d.pos[hero.id] = { ...d.from[hero.id] };
      log(d, 'dlog.steppedBack', { hero: hero.name, monster: monster.name }, 'info');
      break;
  }
  if (tile.kind === 'story' && !tile.done && !tile.monster && same(d.pos[hero.id], tile) && !d.pending && !storyRoom(d, tile.story!).puzzle) {
    d.pending = { type: 'story', heroId: hero.id, story: tile.story!, pos: { x: tile.x, y: tile.y } };
    return;
  }
  if (!d.pending) endTurn(d);
}

/** The Dexterity saving throw to jump clear of a trap. Heroes with Thieves' Tools disarm it with advantage. */
export function trapCheck(d: Dungeon): CheckSpec {
  const p = d.pending;
  const hero = d.heroes.find((h) => p?.type === 'trap' && h.id === p.heroId) ?? currentHero(d);
  const spec = saveSpec(hero, 'dex', TRAP_DC, 'dungeon.trapCheck');
  if (hero.items.includes('thievesTools')) spec.adv.push('adv.tools');
  if (passivePerception(hero) >= TRAP_DC) spec.adv.push('adv.sharpEyes');
  if (hero.difficulty === 'story') spec.adv.push('adv.story');
  return spec;
}

/** The roll to open a chest (Dexterity, Thieves' Tools help). */
export function chestCheck(d: Dungeon): CheckSpec {
  const p = d.pending;
  const hero = d.heroes.find((h) => p?.type === 'chest' && h.id === p.heroId) ?? currentHero(d);
  const spec = skillSpec(hero, 'dex', 'sleightOfHand', CHEST_DC, 'dungeon.chestCheck');
  if (hero.items.includes('thievesTools')) spec.adv.push('adv.tools');
  if (hero.difficulty === 'story') spec.adv.push('adv.story');
  return spec;
}

/** Picked the lock: the chest's best treasure. Missed: still something (2 gold), and the treasure stays in the pile for the next chest. */
export function resolveChest(d: Dungeon, success: boolean, rng?: Rng): void {
  const p = d.pending;
  if (!p || p.type !== 'chest') return;
  d.pending = null;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  if (success) {
    log(d, 'dlog.chestOpen', { hero: hero.name }, 'good');
    maybeChestRelic(d, hero, rng);
    offerLoot(d, hero, false);
    return;
  }
  log(d, 'dlog.chestStuck', { hero: hero.name }, 'funny');
  hero.gold += CHEST_CONSOLATION_GOLD;
  log(d, 'dlog.gold', { hero: hero.name, gold: CHEST_CONSOLATION_GOLD }, 'good');
}

export function resolveTrap(d: Dungeon, success: boolean, rng: Rng): void {
  const p = d.pending;
  if (!p || p.type !== 'trap') return;
  d.pending = null;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  if (success) {
    log(d, 'dlog.trapDodged', { hero: hero.name }, 'good');
    awardStar(hero);
    log(d, 'dlog.star', { hero: hero.name }, 'good');
    return;
  }
  const dmg = rollDamage('1d4', rng);
  hero.hp = Math.max(0, hero.hp - dmg);
  log(d, 'dlog.trapHit', { hero: hero.name, dmg }, 'bad');
  if (!isUp(hero)) {
    log(d, 'log.dizzy', { hero: hero.name }, 'bad');
    endTurn(d);
  }
}

// ---------------------------------------------------------------- story rooms

export function storyOptionUsable(hero: Hero, opt: StoryOption): boolean {
  return !opt.item || hero.items.includes(opt.item);
}

/** The roll for a story room option, or null when it needs no roll (using an item). */
export function storyCheck(d: Dungeon, optId: string): CheckSpec | null {
  const p = d.pending;
  if (!p || p.type !== 'story') return null;
  const opt = storyRoom(d, p.story).options.find((o) => o.id === optId);
  if (!opt?.ability || !opt.dc) return null;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  const spec = skillSpec(hero, opt.ability, opt.skill, opt.dc, `story.${p.story}.opt.${opt.id}`);
  if (opt.advTool && hero.items.includes('thievesTools')) spec.adv.push('adv.tools');
  if (opt.advItem && hero.items.includes(opt.advItem)) spec.adv.push(`adv.${opt.advItem}`);
  if (hero.difficulty === 'story') spec.adv.push('adv.story');
  return spec;
}

// ---------------------------------------------------------------- puzzles

export type PuzzleAction =
  | { type: 'hint' }
  | { type: 'pick'; i: number }
  | { type: 'add'; v: string }
  | { type: 'clear' }
  | { type: 'serve' }
  | { type: 'symbol'; v: string };

/** The puzzle buttons on screen (data-act) and the puzzle action each one does. "pz-force" (a dice roll) is handled by the app. */
export const PUZZLE_BUTTONS = ['pz-hint', 'pz-pick', 'pz-add', 'pz-clear', 'pz-serve', 'pz-symbol', 'pz-skip'] as const;

/** Do what a puzzle button asks. Returns false for a button this does not know. */
export function puzzleButton(d: Dungeon, act: string, v: string): boolean {
  switch (act) {
    case 'pz-hint': puzzleAction(d, { type: 'hint' }); return true;
    case 'pz-pick': puzzleAction(d, { type: 'pick', i: Number(v) }); return true;
    case 'pz-add': puzzleAction(d, { type: 'add', v }); return true;
    case 'pz-clear': puzzleAction(d, { type: 'clear' }); return true;
    case 'pz-serve': puzzleAction(d, { type: 'serve' }); return true;
    case 'pz-symbol': puzzleAction(d, { type: 'symbol', v }); return true;
    case 'pz-skip': puzzleSkip(d); return true;
    default: return false;
  }
}

const FORCE: Record<PuzzleKind, { ability: Ability; dc: number }> = {
  shadow: { ability: 'int', dc: 8 },
  pattern: { ability: 'dex', dc: 9 },
  tracks: { ability: 'int', dc: 8 },
  scale: { ability: 'str', dc: 9 },
  echo: { ability: 'int', dc: 8 },
  mirrors: { ability: 'int', dc: 9 },
  alchemy: { ability: 'int', dc: 8 },
  stars: { ability: 'int', dc: 9 },
  riddle: { ability: 'int', dc: 9 },
  clocks: { ability: 'int', dc: 8 },
  prints: { ability: 'int', dc: 8 },
  soup: { ability: 'cha', dc: 8 },
  door: { ability: 'str', dc: 9 },
};

function puzzlePending(d: Dungeon) {
  const p = d.pending;
  return p?.type === 'puzzle' ? p : null;
}

export function puzzleAction(d: Dungeon, a: PuzzleAction): void {
  const p = puzzlePending(d);
  if (!p) return;
  const pz = p.puzzle;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  let solved = false;
  switch (a.type) {
    case 'hint':
      useHint(pz);
      return;
    case 'pick':
      if (CHOICE_KINDS.includes(pz.kind)) solved = pickShadow(pz, a.i);
      break;
    case 'add':
      if (pz.kind === 'soup' || pz.kind === 'scale') addToPot(pz, a.v);
      return;
    case 'clear':
      if (pz.kind === 'soup' || pz.kind === 'scale') clearPot(pz);
      else if (pz.kind === 'door') clearSymbols(pz);
      else if (pz.kind === 'echo') replayEcho(pz);
      return;
    case 'serve':
      if (pz.kind === 'soup' || pz.kind === 'scale') solved = serveSoup(pz);
      break;
    case 'symbol':
      if (pz.kind === 'door' || pz.kind === 'echo') {
        const r = pz.kind === 'door' ? pressSymbol(pz, a.v) : pressEcho(pz, a.v);
        if (r === 'more') return;
        solved = r === 'open';
      }
      break;
  }
  if (!solved) {
    log(d, `story.${p.room}.wrong`, { hero: hero.name }, 'funny');
    return;
  }
  log(d, `story.${p.room}.solved`, { hero: hero.name }, 'good');
  awardStar(hero);
  log(d, 'dlog.star', { hero: hero.name }, 'good');
  if (pz.kind !== 'door') offerLoot(d, hero, false);
  finishPuzzle(d, p, hero);
}

/** The roll for forcing the puzzle (less rewarding than solving it). */
export function puzzleForceCheck(d: Dungeon): CheckSpec | null {
  const p = puzzlePending(d);
  if (!p) return null;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  const f = FORCE[p.puzzle.kind];
  const spec = skillSpec(hero, f.ability, undefined, f.dc, 'puzzle.forceAction');
  if (hero.difficulty === 'story') spec.adv.push('adv.story');
  return spec;
}

export function puzzleForceInfo(kind: PuzzleKind): { ability: Ability; dc: number } {
  return FORCE[kind];
}

export function puzzleForceResolve(d: Dungeon, success: boolean): void {
  const p = puzzlePending(d);
  if (!p) return;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  if (!success) {
    log(d, `story.${p.room}.forceFail`, { hero: hero.name }, 'bad');
    return;
  }
  log(d, `story.${p.room}.forced`, { hero: hero.name }, 'info');
  if (p.puzzle.kind !== 'door') {
    hero.gold += 1;
    log(d, 'dlog.gold', { hero: hero.name, gold: 1 }, 'good');
  }
  finishPuzzle(d, p, hero);
}

function finishPuzzle(d: Dungeon, p: Extract<Pending, { type: 'puzzle' }>, hero: Hero): void {
  const tile = tileAt(d, p.pos)!;
  if (p.puzzle.kind === 'door') {
    tile.opened = true;
    d.pending = null;
    startFight(d, hero, tile, d.chapter.boss);
    return;
  }
  tile.done = true;
  if (d.pending?.type === 'puzzle') d.pending = null;
  if (!d.pending) endTurn(d);
}

/** "Not now": leave the puzzle for later. The door sends you back a step. */
export function puzzleSkip(d: Dungeon): void {
  const p = puzzlePending(d);
  if (!p) return;
  d.pending = null;
  if (p.puzzle.kind === 'door') d.pos[p.heroId] = { ...d.from[p.heroId] };
}

export function resolveStory(d: Dungeon, optId: string, success: boolean, rng: Rng): void {
  const p = d.pending;
  if (!p || p.type !== 'story') return;
  const room = storyRoom(d, p.story);
  const opt = room.options.find((o) => o.id === optId);
  if (!opt) return;
  d.pending = null;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  const tile = tileAt(d, p.pos)!;
  if (opt.item) {
    if (!hero.items.includes(opt.item)) return;
    hero.items.splice(hero.items.indexOf(opt.item), 1);
    success = true;
  }
  const params = { hero: hero.name };
  log(d, `story.${room.id}.${success ? 'win' : 'fail'}.${opt.id}`, params, success ? 'good' : 'bad');
  if (success) tile.done = true;
  if (success && room.friend) addFriend(d, room.friend);
  let turnOver = !success;
  for (const effect of success ? room.success : room.fail) {
    const [what, arg] = effect.split(':');
    switch (what) {
      case 'clue':
        giveClue(d, tile);
        break;
      case 'star':
        awardStar(hero);
        log(d, 'dlog.star', params, 'good');
        break;
      case 'gold':
        hero.gold += Number(arg);
        log(d, 'dlog.gold', { hero: hero.name, gold: Number(arg) }, 'good');
        break;
      case 'loot':
        offerLoot(d, hero, false);
        break;
      case 'hurt': {
        const dmg = rollDamage('1d4', rng);
        hero.hp = Math.max(0, hero.hp - dmg);
        log(d, 'dlog.hurt', { ...params, dmg }, 'bad');
        break;
      }
      case 'back':
        d.pos[hero.id] = { ...d.from[hero.id] };
        break;
      case 'fight':
        tile.monster = arg;
        startFight(d, hero, tile, arg);
        turnOver = false;
        break;
    }
  }
  if (!isUp(hero)) {
    log(d, 'log.dizzy', params, 'bad');
    d.pending = null;
    endTurn(d);
    return;
  }
  if (turnOver && !d.pending) endTurn(d);
}

/** "Not now": walk away from the story room. Blocking rooms (a broken bridge) push you back. */
export function skipStory(d: Dungeon): void {
  const p = d.pending;
  if (!p || p.type !== 'story') return;
  d.pending = null;
  if (storyRoom(d, p.story).blocking) d.pos[p.heroId] = { ...d.from[p.heroId] };
}

// ---------------------------------------------------------------- what the heroes sense

/** How the throne room sounds from here: louder and clearer the closer you are. Null once it's found. */
export function senseFrom(d: Dungeon, p: Pos): { level: SenseLevel; dirKey: string } | null {
  if (d.bossFound) return null;
  const n = dist(p, d.bossCell);
  const level: SenseLevel = n >= 4 ? 'far' : n === 3 ? 'mid' : n === 2 ? 'near' : 'close';
  return { level, dirKey: clueFrom(d, p).dirKey };
}

export interface LootChoice {
  /** null = take into a free slot. Otherwise the slot index to swap out. */
  replace: number | null;
  /** What gets dropped (weapon or item id) when swapping. */
  drops?: string;
}

/** Ways the hero can take the loot. Empty when they can't use it at all. */
export function lootChoices(hero: Hero, loot: Loot): LootChoice[] {
  if (loot.type === 'weapon') {
    if (hero.weapons.includes(loot.id)) return [];
    if (slotsUsedByGear(hero) < MAX_WEAPONS) return [{ replace: null }];
    return hero.weapons.map((w, i) => ({ replace: i, drops: w }));
  }
  if (loot.type === 'armor') {
    if (!canWearArmor(hero, loot.id) || hero.armorId === loot.id) return [];
    return [{ replace: null, drops: hero.armorId ?? undefined }];
  }
  if (loot.type === 'item') {
    if (hero.items.length < MAX_ITEMS) return [{ replace: null }];
    return hero.items.map((it, i) => ({ replace: i, drops: it }));
  }
  return [{ replace: null }];
}

export function takeLoot(d: Dungeon, choice: LootChoice | null): void {
  const p = d.pending;
  if (!p || p.type !== 'loot') return;
  d.pending = null;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  const loot = p.loot;
  if (!choice || loot.type === 'gold') {
    if (loot.type === 'gold') hero.gold += loot.amount;
    else log(d, 'dlog.leftLoot', { hero: hero.name }, 'info');
  } else if (loot.type === 'weapon') {
    if (choice.replace === null) hero.weapons.push(loot.id);
    else hero.weapons[choice.replace] = loot.id;
    log(d, 'dlog.tookLoot', { hero: hero.name, item: getWeapon(loot.id).name }, 'good');
  } else if (loot.type === 'armor') {
    hero.armorId = loot.id;
    log(d, 'dlog.tookLoot', { hero: hero.name, item: getArmor(loot.id).name }, 'good');
  } else if (loot.type === 'item') {
    if (choice.replace === null) hero.items.push(loot.id);
    else hero.items[choice.replace] = loot.id;
    log(d, 'dlog.tookLoot', { hero: hero.name, item: getItem(loot.id).name }, 'good');
  }
  // A fight uses up the turn; a chest found while exploring doesn't.
  if (p.afterFight) endTurn(d);
}

// ---------------------------------------------------------------- actions on the map

/** Dizzy friends on the current hero's tile. */
export function dizzyHere(d: Dungeon): Hero[] {
  const hero = currentHero(d);
  return heroesAt(d, d.pos[hero.id]).filter((h) => h.id !== hero.id && !isUp(h));
}

/** Friends on the current hero's tile (including the hero) who could use a potion. */
export function potionTargets(d: Dungeon): Hero[] {
  const hero = currentHero(d);
  if (!hero.items.includes('potion')) return [];
  return heroesAt(d, d.pos[hero.id]).filter((h) => h.hp < h.maxHp);
}

export function helpUp(d: Dungeon, targetId: string, rng: Rng): void {
  const hero = currentHero(d);
  const target = dizzyHere(d).find((h) => h.id === targetId);
  if (!target) return;
  target.hp = Math.min(target.maxHp, rollDamage('1d4', rng) + 1);
  d.dizzyWaits[target.id] = 0;
  log(d, 'log.helpedUp', { hero: hero.name, target: target.name }, 'good');
  endTurn(d);
}

export function usePotion(d: Dungeon, targetId: string, rng: Rng): void {
  const hero = currentHero(d);
  const target = potionTargets(d).find((h) => h.id === targetId);
  if (!target) return;
  hero.items.splice(hero.items.indexOf('potion'), 1);
  if (!isUp(target)) d.dizzyWaits[target.id] = 0;
  const amount = rollDamage('2d4+2', rng);
  if (isUp(target)) heal(target, amount);
  else target.hp = Math.min(target.maxHp, amount);
  log(d, 'log.potion', { hero: hero.name, target: target.name, hp: amount }, 'good');
}

export function endTurn(d: Dungeon): void {
  if (d.outcome !== 'exploring') return;
  d.pending = null;
  if (!d.heroes.some(isUp)) {
    d.outcome = 'failed';
    log(d, 'log.allDizzy', {}, 'bad');
    return;
  }
  // Anyone back on their feet (healed in a fight, potion, ...) starts fresh next time.
  for (const h of d.heroes) if (isUp(h)) d.dizzyWaits[h.id] = 0;
  let idx = d.turn;
  for (let i = 0; i < d.heroes.length; i++) {
    idx = (idx + 1) % d.heroes.length;
    if (idx === 0) {
      d.round++;
      runPlugins(d, 'roundEnd');
    }
    const h = d.heroes[idx];
    if (!isUp(h)) {
      const waited = (d.dizzyWaits[h.id] ?? 0) + 1;
      if (waited <= DIZZY_WAKE_AFTER) {
        d.dizzyWaits[h.id] = waited;
        log(d, 'dlog.dizzyWaits', { hero: h.name, n: DIZZY_WAKE_AFTER - waited + 1 }, 'info');
        continue;
      }
      // Waited long enough: shake it off and play this turn.
      h.hp = DIZZY_WAKE_HP;
      d.dizzyWaits[h.id] = 0;
      log(d, 'dlog.wokeUp', { hero: h.name, hp: DIZZY_WAKE_HP }, 'good');
    }
    if (isUp(h)) {
      d.turn = idx;
      d.steps = STEPS_PER_TURN;
      log(d, 'dlog.turn', { hero: h.name }, 'info');
      summonBoss(d, h);
      return;
    }
  }
}

/** Runs one hook of every plugin the chapter uses. */
function runPlugins(d: Dungeon, hook: 'start' | 'roundEnd' | 'campfire', hero?: Hero): void {
  for (const id of d.chapter.plugins ?? []) {
    const plugin = PLUGINS[id];
    if (!plugin) continue;
    const state = (d.plugins[id] ??= {});
    const api: PluginApi = {
      state,
      options: { wick: d.chapter.wick },
      round: d.round,
      log: (key, params, tone) => log(d, key, params, tone),
      callBoss: () => {
        d.bossCalled = true;
      },
    };
    if (hook === 'campfire') plugin.campfire?.(api, hero!);
    else plugin[hook]?.(api);
  }
}

/** A plugin called the boss: it comes to find the party. It is never a loss. */
function summonBoss(d: Dungeon, hero: Hero): void {
  if (!d.bossCalled || d.surgeDone || d.pending || d.bossFound && same(d.pos[hero.id], d.bossCell)) return;
  d.surgeDone = true;
  const tile = tileAt(d, d.pos[hero.id])!;
  if (tile.monster) return;
  tile.monster = d.chapter.boss;
  log(d, 'dlog.bossComes', { monster: getMonster(d.chapter.boss).name }, 'bad');
  startFight(d, hero, tile, d.chapter.boss);
}

/** Turns until a dizzy hero wakes up on their own (0 = wakes on their next turn). */
export function turnsUntilWake(d: Dungeon, hero: Hero): number {
  return Math.max(0, DIZZY_WAKE_AFTER - (d.dizzyWaits[hero.id] ?? 0));
}

/** After the chapter: everyone heads back to camp and rests. */
export function leaveDungeon(d: Dungeon): void {
  d.heroes.forEach(rest);
}

import type { Effect } from './effects';
// NOTE (packs): trait/feature/item ids below are fantasy-specific unions kept for M1.5; M2 turns them into pack data. See docs/05-architecture/03-packs-and-genres.md §5.
export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export type Skill =
  | 'athletics' | 'acrobatics' | 'sleightOfHand' | 'stealth'
  | 'arcana' | 'history' | 'investigation' | 'nature' | 'religion'
  | 'animalHandling' | 'insight' | 'medicine' | 'perception' | 'survival'
  | 'deception' | 'intimidation' | 'performance' | 'persuasion';

export const SKILL_ABILITY: Record<Skill, Ability> = {
  athletics: 'str',
  acrobatics: 'dex', sleightOfHand: 'dex', stealth: 'dex',
  arcana: 'int', history: 'int', investigation: 'int', nature: 'int', religion: 'int',
  animalHandling: 'wis', insight: 'wis', medicine: 'wis', perception: 'wis', survival: 'wis',
  deception: 'cha', intimidation: 'cha', performance: 'cha', persuasion: 'cha',
};

export type DamageType = 'slashing' | 'piercing' | 'bludgeoning' | 'fire' | 'radiant' | 'psychic' | 'force' | 'poison';
export type ItemId = 'potion' | 'smokeBomb' | 'torch' | 'rope' | 'key' | 'snack' | 'clover' | 'thievesTools' | 'waterFlask';
export type Difficulty = 'story' | 'standard' | 'hero';
export type MathMode = 'quiz' | 'show';
export type DiceMode = 'virtual' | 'physical';
export type Row = 'front' | 'back';
export type ArmorKind = 'light' | 'medium' | 'heavy' | 'shield';


export interface Species {
  id: string;
  name: string;
  emoji: string;
  /** What makes this species special, as effect blocks (see effects.ts). */
  effects: Effect[];
  desc: string;
}

export interface Background {
  id: string;
  name: string;
  emoji: string;
  /** +2 goes to the class's best of these, +1 to the next. */
  abilities: Ability[];
  skills: Skill[];
  desc: string;
}

export interface ClassFeature {
  id: 'secondWind' | 'rage' | 'sneakAttack' | 'huntersMark' | 'bardicInspiration' | 'actionSurge' | 'cunningAction';
  name: string;
  uses: number;
  passive?: boolean;
  effects?: Effect[];
  desc: string;
}

export interface HeroClass {
  id: string;
  name: string;
  emoji: string;
  hitDie: number;
  row: Row;
  array: Record<Ability, number>;
  saves: Ability[];
  skills: Skill[];
  armorProf: ArmorKind[];
  martial: 'all' | 'finesseLight' | 'none';
  kit: { armor: string | null; shield: boolean; weapons: string[]; items: ItemId[] };
  spellAbility?: Ability;
  cantrip?: string;
  spells: string[];
  slots: number;
  feature?: ClassFeature;
  /** Extra powers by level, e.g. { "2": [ ... ] }. */
  unlocks?: Record<string, ClassFeature[]>;
  desc: string;
}

export interface Weapon {
  id: string;
  name: string;
  emoji: string;
  dice: string;
  versatile?: string;
  damageType: DamageType;
  finesse?: boolean;
  light?: boolean;
  ranged?: boolean;
  martial?: boolean;
  twoHanded?: boolean;
}

export interface Armor {
  id: string;
  name: string;
  emoji: string;
  kind: ArmorKind;
  ac: number;
  dex: 'full' | 'max2' | 'none';
}

export interface Spell {
  id: string;
  name: string;
  emoji: string;
  /**
   * Page spells (cast by spending a chapter resource, any class, no roll) can also be:
   * stun (the monster skips its next turn; a small monster is beaten), ward (a friend's next hit is blocked),
   * frog (a small monster turns into a frog and the fight is won).
   */
  kind: 'attack' | 'save' | 'auto' | 'heal' | 'buff' | 'stun' | 'ward' | 'frog';
  dice?: string;
  damageType?: DamageType;
  cantrip?: boolean;
  free?: boolean;
  desc: string;
}

export interface ItemDef {
  id: ItemId;
  name: string;
  emoji: string;
  desc: string;
}

/** A relic: a small passive power a hero can wear (two at most), found in chests and from bosses. Effects use the same blocks as species. */
export interface RelicDef {
  id: string;
  name: string;
  emoji: string;
  /** One short line shown on the card. */
  desc: string;
  /** Chapter id it is found in. */
  chapter: string;
  from: 'chest' | 'boss';
  effects: Effect[];
}

/** What a weapon or spell is, for monster weaknesses. `melee` = non-ranged weapon. */
export type AttackTag = DamageType | 'melee' | 'ranged' | 'magic';

export type MonsterTrait =
  | 'fearsTorch' | 'greedy' | 'splits' | 'fireKills'
  | 'regen' | 'armWrestle' | 'befriend' | 'enrage';

/**
 * A shadow or shield that must be dealt with before weapons and spells work (needs a pool of resources, like lantern light).
 * 'lit': one counter exposes it for the whole fight. 'tell': every round it hides behind one of the options,
 * the log hints which one, and the right counter exposes it for that round.
 * If every counter's resource runs out, the shield fades so the fight can never get stuck.
 */
export interface ShieldDef {
  mode: 'lit' | 'tell';
  options: { id: string; icon: string; resource: string }[];
  /** Hitting it with fire makes it angry (+1 damage). */
  fireBackfires?: boolean;
}

export type IntentType = 'attack' | 'charge' | 'guard' | 'breath';
export type MonsterKind = 'minion' | 'elite' | 'boss';
/** How a meeting with a monster ended. Each monster can have its own lines for each. */
export type EndingKind = 'shared' | 'together' | 'defeated' | 'befriended' | 'armWrestle' | 'tricked' | 'scared' | 'bribed' | 'fled' | 'surrender';

export interface ParleyOption {
  id: string;
  icon: string;
  ending: EndingKind;
  /** Friends the party must have made earlier: a specific one, or at least this many. */
  needs?: { friend?: string; friends?: number; anyFriend?: string[] };
}

/** A real, data-driven weakness: something the party can do (or spend) that a monster is specifically bad at. */
export interface WeaknessDef {
  id: string;
  icon: string;
  /** Spent when used. Gold, a backpack item, or a chapter resource (like light). Nothing = free to use. */
  cost?: { gold?: number; item?: ItemId; resource?: string };
  /** A free team action instead of a hero's turn. */
  free?: boolean;
  /** Small monsters: the fight ends this way. */
  minion?: 'won' | 'befriended' | 'tricked' | 'scared' | 'expose';
  /** Elite/boss: stun (skips its next turn), expose (the next hits have advantage this round), burn (no regeneration). */
  elite?: ('stun' | 'expose' | 'burn')[];
}

export interface MonsterDef {
  id: string;
  name: string;
  emoji: string;
  kind: MonsterKind;
  ac: number;
  /** Attack roll bonus. */
  attack: number;
  /** Damage dice, e.g. "1d6+2". */
  damage: string;
  /** Rounds an elite/boss fight should last; hit points are scaled to the party to match. */
  rounds?: number;
  /** null = can't be talked to. */
  talk: { dc: number } | null;
  tags: string[];
  traits: MonsterTrait[];
  shield?: ShieldDef;
  weaknesses?: WeaknessDef[];
  /** Elite/boss: right after it does this, its weak spot shows and the next round's hits have advantage (gears after an attack). Needs text "opening.<id>". */
  opening?: IntentType;
  /** Elite/boss: instead of its pattern, it copies the last hero who acted (a strike is copied back at that hero; anything else, it guards). */
  mimic?: boolean;
  /** Fire on this monster also burns 1 of this chapter resource (a paper dragon burns your magic pages). Needs text "burn.<id>". */
  burns?: string;
  /** Finale: friends the party made can each be called once as a free team action. */
  friendCards?: boolean;
  /** A turning point: at half HP (or when the bottle is shown) the fight pauses and the party picks how it ends. */
  parley?: { options: ParleyOption[] };
  /** Effect blocks: venom, easy to fool... */
  effects?: Effect[];
  adv?: AttackTag[];
  dis?: AttackTag[];
  saveMod?: number;
  intents?: IntentType[];
  breath?: { dice: string; dc: number; type: DamageType };
  /** The monster's own ending lines (random pick). {hero} and {monster} are filled in. */
  endings?: Partial<Record<EndingKind, string[]>>;
  /** Own reactions when hit (hurt) or when an attack misses (dodge). Falls back to generic lines. */
  reactions?: Partial<Record<'hurt' | 'dodge', string[]>>;
  desc: string;
  hint: string;
}

export interface Hero {
  id: string;
  name: string;
  speciesId: string;
  classId: string;
  backgroundId: string;
  difficulty: Difficulty;
  mathMode: MathMode;
  level: number;
  abilities: Record<Ability, number>;
  maxHp: number;
  hp: number;
  armorId: string | null;
  shield: boolean;
  /** Weapon ids. Weapons + shield use at most 2 slots. */
  weapons: string[];
  /** Item ids, at most 4. */
  items: ItemId[];
  gold: number;
  /** Stars from the math quiz; 5 make Heroic Inspiration. */
  stars: number;
  /** Heroic Inspiration: reroll one die. 0 or 1. */
  inspiration: number;
  /** Uses left per camp: feature, breath, relentless, stone. */
  uses: Record<string, number>;
  slots: number;
  row: Row;
  /** Courage tokens (0-3): earned on a failed roll, spent for advantage or given to a friend. */
  courage?: number;
  /** Relic ids worn (at most 2). Missing in older saves. */
  relics?: string[];
}

/** Message for the battle log; text comes from the i18n table. */
export interface LogEvent {
  key: string;
  params?: Record<string, string | number>;
  tone?: 'good' | 'bad' | 'info' | 'funny';
  /** Picks one of several ways the narrator can say this line. */
  v?: number;
}

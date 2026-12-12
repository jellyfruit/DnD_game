import { abilityMods, finishSpec, skillSpec } from './checks';
import {
  armorClass,
  attackBonus,
  classFeatures,
  fireEffects,
  hasAction,
  heal,
  isUp,
  mod,
  prof,
  removeItem,
  saveBonus,
  spellAbility,
  spellAttackBonus,
  spellSaveDc,
  weaponAbility,
  weaponDice,
  weaponProficient,
} from './character';
import { MONSTER_INIT_BONUS, initiativeBonus } from './rules';
import { runEffects } from './effects';
import { CONTENT, FRIEND_EFFECTS, getClass, getItem, getSpell, getWeapon, type FriendEffect } from './data';
import { avgDice, newSpec, parseDice, rollDamage, type CheckResult, type CheckSpec, type Modifier } from './dice';
import type { Rng } from './rng';
import type { AttackTag, EndingKind, Hero, IntentType, ItemId, LogEvent, MonsterDef, Row, Skill } from './types';

export type TalkHow = 'persuade' | 'deceive' | 'intimidate' | 'armWrestle';

export type Action =
  | { type: 'attack'; weapon: string }
  | { type: 'spell'; spell: string; target?: string; /** Cast from a chapter resource (a magic page), not a spell slot. */ page?: string }
  | { type: 'breath' }
  | { type: 'help'; target: string }
  | { type: 'dodge' }
  | { type: 'talk'; how: TalkHow }
  | { type: 'sneak' }
  | { type: 'bribe' }
  | { type: 'row' }
  | { type: 'counter'; id: string }
  | { type: 'weak'; id: string }
  | { type: 'friend'; id: string }
  | { type: 'parley' }
  | { type: 'parleyPick'; id: string }
  | { type: 'feature'; id?: string; target?: string }
  | { type: 'helpUp'; target: string }
  | { type: 'item'; item: ItemId; target?: string };

/** retreat = a dungeon minion fight missed: the hero steps back and the monster stays. */
export type Outcome = 'ongoing' | 'won' | 'befriended' | 'fled' | 'lost' | 'retreat';

export type Personality = 'foodie' | 'shy' | 'proud' | 'chatty' | 'sleepy' | 'strong';
const PERSONALITIES: Personality[] = ['foodie', 'shy', 'proud', 'chatty', 'sleepy', 'strong'];

export interface Intent {
  type: IntentType;
  /** Hero id the monster is aiming at (attack only). */
  target: string | null;
  /** Row hit by a breath attack. */
  row: Row | null;
}

export interface InitiativeSlot {
  /** Hero id, or 'monster'. */
  id: string;
  /** The d20 that was rolled (typed in by physical-dice players). */
  d20: number;
  /** d20 + Dexterity modifier (or the monster's bonus). */
  total: number;
}

export const MONSTER_SLOT = 'monster';

/**
 * What happened, beat by beat, for the screen to play back. The engine settles a whole action at once;
 * these events keep the order and the numbers so the stage can show one thing at a time.
 */
export type BattleEvent =
  | { t: 'say'; line: LogEvent }
  | { t: 'act'; hero: string; kind: Action['type'] }
  | { t: 'crit' }
  | { t: 'miss' }
  | { t: 'mhp'; hp: number; delta: number }
  | { t: 'hp'; hero: string; hp: number; delta: number }
  | { t: 'count'; count: number; delta: number }
  | { t: 'monster'; intent: IntentType; target: string | null }
  | { t: 'mroll'; d20: number; total: number; ac: number; hit: boolean }
  | { t: 'monsterMiss'; hero: string }
  | { t: 'round'; round: number; intent: Intent | null }
  /** The caption before this waits for a tap ("Next"). */
  | { t: 'hold' };

/** The numbers on screen as of the last event (so the next change can be told as a difference). */
export interface ShownState {
  mhp: number;
  count: number;
  hp: Record<string, number>;
}

export interface Battle {
  /** Everything that happened, in order, for the stage to play. Only ever appended to. */
  events: BattleEvent[];
  shown: ShownState;
  /** The numbers at the very start, before any event. */
  start: ShownState;
  monster: MonsterDef;
  heroes: Hero[];
  monsterHp: number;
  monsterMaxHp: number;
  /** How many of this monster are left (slimes split). */
  count: number;
  round: number;
  /** Index into heroes of whose turn it is. */
  turn: number;
  acted: string[];
  /** Tier 2+ elite and boss fights: the turn order (heroes and the monster), best roll first. Null = team turns. */
  order: InitiativeSlot[] | null;
  /** Index into `order` of whose turn it is. */
  slot: number;
  intent: Intent | null;
  intentStep: number;
  personality: Personality | null;
  /** Heroes dodging until their next turn (enemies attack at disadvantage). */
  dodging: string[];
  /** Heroes whose next roll has advantage (a friend helped). */
  helped: string[];
  /** Heroes holding a Bardic Inspiration die (value = sides). */
  inspired: Record<string, number>;
  blessed: string[];
  raging: string[];
  markedBy: string | null;
  /** Heroes whose story-mode advantage was already used in this fight. */
  boosted: string[];
  /** Rogues that already used Sneak Attack this round. */
  /** Once-per-round effects already used this round (owner id + effect id). */
  effectUsed: string[];
  /** Heroes who already used their free action this turn. */
  freeUsed: string[];
  /** Heroes with an Action Surge waiting: they act again before the round moves on. */
  surge: string[];
  frightened: boolean;
  burned: boolean;
  stunned: boolean;
  /** A weakness was used: this round's attacks on the monster have advantage. */
  exposed: boolean;
  /** The monster just did its `opening` move: next round it is exposed. */
  opening: boolean;
  /** Spells anyone can cast by spending a resource (magic pages). */
  pageSpells: PageSpells;
  /** Heroes inside a bubble: their next hit is blocked. */
  warded: string[];
  /** Mimic monsters: the hero it is copying right now. */
  copying: string | null;
  /** Friend cards already played this fight. */
  cardsUsed: string[];
  tired: boolean;
  chargeBonus: number;
  outcome: Outcome;
  /** Who landed the last blow (hero id) when the fight was won, for the victory screen. */
  finisher: string | null;
  /** The monster's closing scene, once the meeting is over. */
  ending: { kind: EndingKind; text: string } | null;
  log: LogEvent[];
  /** Dungeon rule: a small-monster fight is one roll; a miss means stepping back. */
  oneShot: boolean;
  enraged: boolean;
  /** Turning point state (bosses with a parley): not yet, waiting for the party's choice, or already chosen. */
  parley: 'none' | 'open' | 'done';
  /** Friends made so far (monster ids and others), for the parley choices. */
  friends: string[];
  /** Shared pools like lantern light (same object as the dungeon's, so spending sticks). */
  resources: Record<string, number> | null;
  /** Shadow state: is it exposed to weapons, and which option is it hiding behind this round. */
  shield: { exposed: boolean; tell: string | null } | null;
  /** Varies the narration from fight to fight. */
  salt: number;
}

/** Resource id → the spells it can cast. */
export type PageSpells = { resource: string; spells: string[] }[];

/** The page spells a chapter offers (resources that list spells). */
export function pageSpellsOf(resources?: Record<string, { spells?: string[] }>): PageSpells {
  return Object.entries(resources ?? {}).filter(([, r]) => r.spells?.length).map(([resource, r]) => ({ resource, spells: r.spells! }));
}

export interface BattleOptions {
  pageSpells?: PageSpells;
  oneShot?: boolean;
  resources?: Record<string, number>;
  friends?: string[];
  /** Roll initiative (tier 2+ elite and boss fights). */
  initiative?: boolean;
  /** Physical dice: the d20 for each hero id and for 'monster'. Missing ones are rolled for you. */
  initRolls?: Record<string, number>;
}

export const BRIBE_COST = 2;
export const BOSS_BRIBE_COST = 3;
export const SNEAK_DC = 12;
export const MAX_SPLIT = 3;
export const ROUNDS_BEFORE_TIRED = 2;
export const ROUNDS_BEFORE_SURRENDER = 4;

// ---------------------------------------------------------------- setup

/** Average damage the party deals in a round, used to size elite and boss hit points. */
function partyDamagePerRound(m: MonsterDef, heroes: Hero[]): number {
  let total = 0;
  for (const h of heroes) {
    let best = 0;
    for (const wid of h.weapons) {
      const w = getWeapon(wid);
      const chance = Math.min(1, Math.max(0.05, (21 - (m.ac - attackBonus(h, w))) / 20));
      best = Math.max(best, chance * (avgDice(weaponDice(h, w)) + mod(h, weaponAbility(h, w))));
    }
    const cls = getClass(h.classId);
    if (cls.cantrip) {
      const sp = getSpell(cls.cantrip);
      const chance = sp.kind === 'attack' ? Math.min(1, Math.max(0.05, (21 - (m.ac - spellAttackBonus(h))) / 20)) : 0.55;
      best = Math.max(best, chance * avgDice(sp.dice ?? '1d4'));
    }
    total += best;
  }
  return Math.max(2, total);
}

export function startBattle(monster: MonsterDef, heroes: Hero[], rng: Rng, opts: BattleOptions = {}): Battle {
  const elite = monster.kind !== 'minion';
  const hp = elite ? Math.max(6, Math.round((monster.rounds ?? 3) * partyDamagePerRound(monster, heroes.filter(isUp)))) : 1;
  const personality = monster.talk && monster.kind !== 'boss' ? rng.pick(PERSONALITIES) : null;
  const first: ShownState = { mhp: hp, count: 1, hp: Object.fromEntries(heroes.map((h) => [h.id, h.hp])) };
  const b: Battle = {
    events: [],
    shown: { ...first, hp: { ...first.hp } },
    start: first,
    monster,
    heroes,
    monsterHp: hp,
    monsterMaxHp: hp,
    count: 1,
    round: 1,
    turn: 0,
    acted: [],
    order: null,
    slot: 0,
    intent: null,
    intentStep: 0,
    personality,
    dodging: [],
    helped: [],
    inspired: {},
    blessed: [],
    raging: [],
    markedBy: null,
    boosted: [],
    effectUsed: [],
    freeUsed: [],
    surge: [],
    frightened: false,
    burned: false,
    stunned: personality === 'sleepy' && elite,
    exposed: false,
    opening: false,
    pageSpells: opts.resources ? opts.pageSpells ?? [] : [],
    warded: [],
    copying: null,
    cardsUsed: [],
    tired: false,
    chargeBonus: 0,
    outcome: 'ongoing',
    finisher: null,
    ending: null,
    log: [],
    oneShot: !!opts.oneShot && monster.kind === 'minion',
    enraged: false,
    parley: 'none',
    friends: opts.friends ?? [],
    resources: opts.resources ?? null,
    shield: monster.shield && opts.resources ? { exposed: false, tell: null } : null,
    salt: rng.int(0, 999),
  };
  log(b, 'log.appears', { monster: monster.name }, 'info');
  if (personality) log(b, `log.tag.${personality}`, { monster: monster.name }, 'info');
  b.turn = firstUpIndex(b, 0);
  if (elite) chooseIntent(b, rng);
  if (b.turn < 0) b.outcome = 'lost';
  else if (elite && opts.initiative) {
    b.order = rollInitiative(b, rng, opts.initRolls ?? {});
    log(b, 'log.initiative', { order: b.order.map((s) => (s.id === MONSTER_SLOT ? monster.name : heroById(b, s.id).name)).join(' → ') }, 'info');
    b.slot = -1;
    nextInOrder(b, rng);
  }
  return b;
}

/** d20 + Dexterity for every hero who can fight, and the monster. Ties go to the heroes. */
function rollInitiative(b: Battle, rng: Rng, given: Record<string, number>): InitiativeSlot[] {
  const roll = (id: string) => {
    const g = given[id];
    return g !== undefined && g >= 1 && g <= 20 ? Math.round(g) : rng.int(1, 20);
  };
  const slots: InitiativeSlot[] = b.heroes.map((h) => ({ id: h.id, d20: roll(h.id), total: 0 }));
  for (const [i, s] of slots.entries()) s.total = s.d20 + initiativeBonus(b.heroes[i]);
  const m = roll(MONSTER_SLOT);
  slots.push({ id: MONSTER_SLOT, d20: m, total: m + MONSTER_INIT_BONUS[b.monster.kind === 'boss' ? 'boss' : 'elite'] });
  // Stable sort: higher total first; on a tie the heroes (earlier in the list) come before the monster.
  return slots.map((s, i) => ({ s, i })).sort((x, y) => y.s.total - x.s.total || x.i - y.i).map((x) => x.s);
}

/** Tier 2: move to the next turn in the order. The monster acts when its turn comes; a new round starts at the end. */
function nextInOrder(b: Battle, rng: Rng) {
  const order = b.order!;
  for (let guard = 0; guard < order.length * 2 + 2; guard++) {
    b.slot++;
    if (b.slot >= order.length) {
      endRound(b, rng);
      if (b.outcome !== 'ongoing') return;
      b.slot = -1;
      continue;
    }
    const s = order[b.slot];
    if (s.id === MONSTER_SLOT) {
      monsterTurn(b, rng);
      if (b.outcome !== 'ongoing') return;
      continue;
    }
    const idx = b.heroes.findIndex((h) => h.id === s.id);
    if (idx >= 0 && isUp(b.heroes[idx])) {
      b.turn = idx;
      return;
    }
  }
}

/** Elites and bosses fight in rounds. */
export const isElite = (b: Battle) => b.monster.kind !== 'minion';
const bribeCost = (b: Battle) => (b.monster.kind === 'boss' ? BOSS_BRIBE_COST : BRIBE_COST);

export function currentHero(b: Battle): Hero {
  return b.heroes[b.turn];
}

function log(b: Battle, key: string, params?: LogEvent['params'], tone?: LogEvent['tone']) {
  syncShown(b);
  if (key === 'log.miss') emit(b, { t: 'miss' });
  const line: LogEvent = { key, params, tone, v: b.salt + b.log.length * 7 };
  b.log.push(line);
  emit(b, { t: 'say', line });
}

function pushLine(b: Battle, line: LogEvent) {
  b.log.push(line);
  emit(b, { t: 'say', line });
}

function emit(b: Battle, e: BattleEvent) {
  b.events.push(e);
}

/** Close the caption so far: the screen waits for a tap before going on. */
function hold(b: Battle) {
  const last = b.events[b.events.length - 1];
  if (last && last.t !== 'hold') emit(b, { t: 'hold' });
}

/** Tell the stage about any numbers that changed since the last event (hit points, how many are left). */
function syncShown(b: Battle) {
  const s = b.shown;
  if (b.monsterHp !== s.mhp) {
    emit(b, { t: 'mhp', hp: b.monsterHp, delta: b.monsterHp - s.mhp });
    s.mhp = b.monsterHp;
  }
  if (b.count !== s.count) {
    emit(b, { t: 'count', count: b.count, delta: b.count - s.count });
    s.count = b.count;
  }
  for (const h of b.heroes) {
    if (h.hp !== s.hp[h.id]) {
      emit(b, { t: 'hp', hero: h.id, hp: h.hp, delta: h.hp - (s.hp[h.id] ?? h.hp) });
      s.hp[h.id] = h.hp;
    }
  }
}

function heroById(b: Battle, id: string): Hero {
  const h = b.heroes.find((x) => x.id === id);
  if (!h) throw new Error(`No hero ${id}`);
  return h;
}

function firstUpIndex(b: Battle, from: number): number {
  for (let i = 0; i < b.heroes.length; i++) {
    const idx = (from + i) % b.heroes.length;
    if (isUp(b.heroes[idx])) return idx;
  }
  return -1;
}

/** AC the heroes have to beat: guarding adds 2, a tired monster loses 2. */
export function monsterAc(b: Battle): number {
  const m = b.monster;
  return m.ac + (b.intent?.type === 'guard' ? 2 : 0) - (b.tired ? 2 : 0);
}

// ---------------------------------------------------------------- monster intent

/** Monsters aim at the front row first. */
function pickTarget(b: Battle, rng: Rng): string | null {
  const up = b.heroes.filter(isUp);
  const front = up.filter((h) => h.row === 'front');
  const pool = front.length ? front : up;
  return pool.length ? rng.pick(pool).id : null;
}

function breathRow(b: Battle): Row {
  const front = b.heroes.some((h) => isUp(h) && h.row === 'front');
  return front ? 'front' : 'back';
}

/** Weapons and spells can't touch a shadow that is still hidden (and the party still has a way to expose it). */
export function isShielded(b: Battle): boolean {
  const s = b.monster.shield;
  if (!s || !b.shield || !b.resources || b.shield.exposed) return false;
  return s.options.some((o) => (b.resources![o.resource] ?? 0) > 0);
}

function chooseIntent(b: Battle, rng: Rng) {
  if (b.monster.shield && b.shield && b.monster.shield.mode === 'tell') {
    b.shield.exposed = false;
    b.shield.tell = rng.pick(b.monster.shield.options).id;
    log(b, `tell.${b.monster.id}.${b.shield.tell}`, { monster: b.monster.name }, 'info');
  }
  if (b.monster.mimic && b.copying && b.intent) {
    // Keeps copying the last hero until someone else acts.
    if (b.intent.type === 'attack') b.intent.target = isUp(heroById(b, b.copying)) ? b.copying : pickTarget(b, rng);
    return;
  }
  const pattern = b.monster.intents ?? ['attack'];
  const type = pattern[b.intentStep % pattern.length];
  b.intentStep++;
  b.intent = {
    type,
    target: type === 'attack' ? pickTarget(b, rng) : null,
    row: type === 'breath' ? breathRow(b) : null,
  };
}

// ---------------------------------------------------------------- what can the hero do?

export type ActionGroup = 'attack' | 'magic' | 'team' | 'talk' | 'item';

export interface ActionOption {
  action: Action;
  group: ActionGroup;
  /** i18n key for the button label. */
  labelKey: string;
  labelParams?: Record<string, string | number>;
  icon: string;
  enabled: boolean;
  /** Free actions don't end the turn. */
  free?: boolean;
  /** i18n key explaining why it's disabled. */
  reasonKey?: string;
  /** Hero ids this action can be aimed at; the UI asks when there's more than one. */
  targets?: string[];
}

const attackTagsOf = (type: string, ranged: boolean, magic: boolean): AttackTag[] => {
  const tags: AttackTag[] = [type as AttackTag];
  if (!magic) tags.push(ranged ? 'ranged' : 'melee');
  else tags.push('magic');
  return tags;
};

/** Can the party pick this ending, given the friends they made? */
export function parleyAllowed(b: Battle, o: NonNullable<MonsterDef['parley']>['options'][number]): boolean {
  if (o.needs?.friend && !b.friends.includes(o.needs.friend)) return false;
  if (o.needs?.anyFriend && !o.needs.anyFriend.some((f) => b.friends.includes(f))) return false;
  if (o.needs?.friends && new Set(b.friends).size < o.needs.friends) return false;
  return true;
}

export function actionOptions(b: Battle): ActionOption[] {
  const hero = currentHero(b);
  const m = b.monster;
  if (m.parley && b.parley === 'open') {
    const picks: ActionOption[] = m.parley.options.map((o) => {
      const ok = parleyAllowed(b, o);
      return { action: { type: 'parleyPick', id: o.id }, group: 'team', labelKey: `parley.${o.id}`, icon: o.icon, enabled: ok, reasonKey: ok ? undefined : 'reason.parleyNeeds' };
    });
    picks.push({ action: { type: 'parleyPick', id: 'fight' }, group: 'team', labelKey: 'parley.fight', icon: '⚔️', enabled: true });
    return picks;
  }
  const elite = isElite(b);
  const cls = getClass(hero.classId);
  const opts: ActionOption[] = [];
  const allies = b.heroes;
  const others = allies.filter((h) => h.id !== hero.id && isUp(h));
  const hurt = allies.filter((h) => isUp(h) && h.hp < h.maxHp).map((h) => h.id);
  const dizzy = allies.filter((h) => !isUp(h)).map((h) => h.id);
  const freeUsed = b.freeUsed.includes(hero.id);
  const reason = (ok: boolean, key: string) => (ok ? undefined : key);

  // --- attack
  for (const wid of hero.weapons) {
    const w = getWeapon(wid);
    opts.push({ action: { type: 'attack', weapon: wid }, group: 'attack', labelKey: 'action.attackWith', labelParams: { weapon: w.name }, icon: w.emoji, enabled: !isShielded(b), reasonKey: isShielded(b) ? 'reason.shielded' : undefined });
  }
  if (hasAction(hero, 'breath')) {
    const ok = (hero.uses.breath ?? 0) > 0;
    opts.push({ action: { type: 'breath' }, group: 'attack', labelKey: 'action.breath', labelParams: { n: hero.uses.breath ?? 0 }, icon: '🐲', enabled: ok, reasonKey: reason(ok, 'reason.noUses') });
  }
  if (elite) {
    opts.push({ action: { type: 'row' }, group: 'team', labelKey: hero.row === 'front' ? 'action.toBack' : 'action.toFront', icon: '↔️', enabled: true });
  }

  // --- magic
  const spellIds = [...(cls.cantrip ? [cls.cantrip] : []), ...cls.spells];
  for (const sid of spellIds) {
    const sp = getSpell(sid);
    const slotOk = sp.cantrip || hero.slots > 0;
    const needsTarget = sp.kind === 'heal';
    const targets = needsTarget ? [...hurt, ...dizzy] : undefined;
    const noTarget = needsTarget && !targets!.length;
    const freeBlocked = !!sp.free && freeUsed;
    const blocked = isShielded(b) && (sp.kind === 'attack' || sp.kind === 'save');
    const enabled = slotOk && !noTarget && !freeBlocked && !blocked;
    opts.push({
      action: { type: 'spell', spell: sid, target: targets?.[0] },
      group: 'magic',
      labelKey: `spell.${sid}`,
      icon: sp.emoji,
      enabled,
      free: sp.free,
      reasonKey: blocked ? 'reason.shielded' : !slotOk ? 'reason.noSlots' : noTarget ? 'reason.nobodyHurt' : freeBlocked ? 'reason.freeUsed' : undefined,
      targets,
    });
  }

  // --- magic pages: anyone can read one (no roll, no spell slot)
  for (const ps of b.pageSpells) {
    const left = b.resources?.[ps.resource] ?? 0;
    for (const sid of ps.spells) {
      const sp = getSpell(sid);
      const damaging = sp.kind === 'auto' || sp.kind === 'attack' || sp.kind === 'save';
      const targets = sp.kind === 'ward' ? allies.filter((h) => isUp(h) && !b.warded.includes(h.id)).map((h) => h.id) : undefined;
      let why: string | undefined;
      if (left <= 0) why = 'reason.noPages';
      else if (damaging && isShielded(b)) why = 'reason.shielded';
      else if (sp.kind === 'frog' && elite) why = 'reason.tooBigForFrog';
      else if (sp.kind === 'ward' && (!elite || !targets!.length)) why = 'reason.noEffect';
      opts.push({
        action: { type: 'spell', spell: sid, page: ps.resource, target: targets?.[0] },
        group: 'magic',
        labelKey: `page.${sid}`,
        labelParams: { n: left },
        icon: sp.emoji,
        enabled: !why,
        reasonKey: why,
        targets: targets && targets.length > 1 ? targets : undefined,
      });
    }
  }

  // --- class powers (free actions)
  for (const f of classFeatures(hero)) {
    if (f.passive) continue;
    const left = f === cls.feature ? (hero.uses.feature ?? 0) : (hero.uses[f.id] ?? 0);
    const base = { group: 'team' as const, free: true, labelKey: `feature.${f.id}`, labelParams: { n: left } };
    let ok = left > 0 && !freeUsed;
    let why = left <= 0 ? 'reason.noUses' : freeUsed ? 'reason.freeUsed' : undefined;
    let icon = '⭐';
    let targets: string[] | undefined;
    if (f.id === 'secondWind') {
      icon = '💨';
      if (hero.hp >= hero.maxHp) { ok = false; why = 'reason.nobodyHurt'; }
    } else if (f.id === 'rage') {
      icon = '😡';
      if (b.raging.includes(hero.id)) { ok = false; why = 'reason.alreadyOn'; }
    } else if (f.id === 'huntersMark') {
      icon = '🎯';
      if (!elite) { ok = false; why = 'reason.noEffect'; } else if (b.markedBy === hero.id) { ok = false; why = 'reason.alreadyOn'; }
    } else if (f.id === 'bardicInspiration') {
      icon = '🎶';
      targets = others.map((h) => h.id);
      if (!targets.length) { ok = false; why = 'reason.noFriends'; }
    } else if (f.id === 'actionSurge') {
      icon = '⚡';
      if (b.surge.includes(hero.id)) { ok = false; why = 'reason.alreadyOn'; }
    } else if (f.id === 'cunningAction') {
      icon = '🥷';
      if (!elite || b.dodging.includes(hero.id)) { ok = false; why = elite ? 'reason.alreadyOn' : 'reason.noEffect'; }
    }
    opts.push({ ...base, action: { type: 'feature', id: f.id, target: targets?.[0] }, icon, enabled: ok, reasonKey: why, targets });
  }

  if (m.parley && b.parley === 'none') {
    opts.push({ action: { type: 'parley' }, group: 'team', free: true, labelKey: 'parley.show', icon: '🍶', enabled: !freeUsed, reasonKey: freeUsed ? 'reason.freeUsed' : undefined });
  }
  // --- counters: expose a hidden shadow
  if (m.shield && b.resources && b.shield && !b.shield.exposed) {
    for (const o of m.shield.options) {
      const left = b.resources[o.resource] ?? 0;
      opts.push({ action: { type: 'counter', id: o.id }, group: 'team', free: true, labelKey: `counter.${o.id}`, labelParams: { n: left }, icon: o.icon, enabled: left > 0 && !freeUsed, reasonKey: left <= 0 ? 'reason.noUses' : freeUsed ? 'reason.freeUsed' : undefined });
    }
  }

  // --- team
  if (others.length) {
    opts.push({ action: { type: 'help', target: others[0].id }, group: 'team', labelKey: 'action.help', icon: '🤝', enabled: true, targets: others.map((h) => h.id) });
  }
  if (elite) {
    opts.push({ action: { type: 'dodge' }, group: 'team', labelKey: 'action.dodge', icon: '💨', enabled: !b.dodging.includes(hero.id), reasonKey: undefined });
  }
  if (dizzy.length) {
    opts.push({ action: { type: 'helpUp', target: dizzy[0] }, group: 'team', labelKey: 'action.helpUp', icon: '🫶', enabled: true, targets: dizzy });
  }

  // --- friend cards (finale only): each friend helps once
  if (m.friendCards && elite) {
    for (const id of new Set(b.friends)) {
      const card = friendCard(id);
      const used = b.cardsUsed.includes(id);
      opts.push({ action: { type: 'friend', id }, group: 'team', free: true, labelKey: 'friend.card', labelParams: { name: card.name }, icon: card.emoji, enabled: !used && !freeUsed, reasonKey: used ? 'reason.cardUsed' : freeUsed ? 'reason.freeUsed' : undefined });
    }
  }

  // --- weaknesses: things this monster is specifically bad at
  for (const w of m.weaknesses ?? []) {
    if (elite ? !w.elite?.length : !w.minion) continue;
    const c = w.cost ?? {};
    let why: string | undefined;
    if (c.gold && hero.gold < c.gold) why = 'reason.noGold';
    else if (c.item && !hero.items.includes(c.item)) why = 'reason.noItem';
    else if (c.resource && (b.resources?.[c.resource] ?? 0) < 1) why = 'reason.noUses';
    else if (w.free && freeUsed) why = 'reason.freeUsed';
    opts.push({ action: { type: 'weak', id: w.id }, group: w.free ? 'team' : 'talk', free: w.free, labelKey: `weak.${m.id}.${w.id}`, labelParams: { cost: c.gold ?? 1, n: c.resource ? b.resources?.[c.resource] ?? 0 : 0 }, icon: w.icon, enabled: !why, reasonKey: why });
  }

  // --- talk
  const talkable = m.talk !== null;
  const talkReason = talkable ? undefined : 'reason.noTalk';
  const canPersuade = talkable && (!elite || m.traits.includes('befriend') || m.traits.includes('armWrestle'));
  opts.push({ action: { type: 'talk', how: 'persuade' }, group: 'talk', labelKey: 'action.persuade', icon: '💬', enabled: canPersuade, reasonKey: talkReason ?? reason(canPersuade, 'reason.wontListen') });
  opts.push({ action: { type: 'talk', how: 'deceive' }, group: 'talk', labelKey: 'action.deceive', icon: '🎭', enabled: talkable, reasonKey: talkReason });
  opts.push({ action: { type: 'talk', how: 'intimidate' }, group: 'talk', labelKey: 'action.intimidate', icon: '😠', enabled: talkable, reasonKey: talkReason });
  if (talkable && (m.traits.includes('armWrestle') || b.personality === 'strong')) {
    opts.push({ action: { type: 'talk', how: 'armWrestle' }, group: 'talk', labelKey: 'action.armWrestle', icon: '💪', enabled: true });
  }
  if (!elite) opts.push({ action: { type: 'sneak' }, group: 'talk', labelKey: 'action.sneak', icon: '🤫', enabled: true });
  if (m.traits.includes('greedy')) {
    const ok = hero.gold >= bribeCost(b);
    opts.push({ action: { type: 'bribe' }, group: 'talk', labelKey: elite ? 'action.throwGold' : 'action.bribe', labelParams: { cost: bribeCost(b) }, icon: '🪙', enabled: ok, reasonKey: reason(ok, 'reason.noGold') });
  }

  // --- items
  for (const item of new Set(hero.items)) {
    const def = getItem(item);
    const base = { group: 'item' as const, labelKey: `item.${item}`, icon: def.emoji };
    switch (item) {
      case 'potion': {
        const t = [...hurt, ...dizzy];
        opts.push({ ...base, action: { type: 'item', item, target: t[0] }, enabled: t.length > 0, reasonKey: reason(t.length > 0, 'reason.nobodyHurt'), targets: t });
        break;
      }
      case 'torch': {
        const ok = m.traits.includes('fearsTorch') || m.traits.includes('fireKills') || (m.traits.includes('regen') && !b.burned);
        opts.push({ ...base, action: { type: 'item', item }, enabled: ok, reasonKey: reason(ok, 'reason.noEffect') });
        break;
      }
      case 'smokeBomb':
        opts.push({ ...base, action: { type: 'item', item }, enabled: true });
        break;
      case 'snack': {
        const ok = talkable && (m.traits.includes('greedy') || b.personality === 'foodie' || !elite);
        opts.push({ ...base, action: { type: 'item', item }, enabled: ok, reasonKey: reason(ok, 'reason.noEffect') });
        break;
      }
      case 'clover': {
        const ok = hero.inspiration < 1;
        opts.push({ ...base, action: { type: 'item', item }, enabled: ok, reasonKey: reason(ok, 'reason.alreadyOn') });
        break;
      }
      default:
        // Key, Rope and Thieves' Tools are used in the dungeon, not in fights.
        break;
    }
  }
  return opts;
}

// ---------------------------------------------------------------- checks

function weaknessMods(b: Battle, spec: CheckSpec, tags: AttackTag[]) {
  if (b.exposed) spec.adv.push('adv.exposed');
  const m = b.monster;
  if (tags.some((t) => m.adv?.includes(t))) spec.adv.push('adv.weakness');
  if (tags.some((t) => m.dis?.includes(t))) spec.dis.push('dis.resist');
}

/** Story mode, a friend's Help and Bardic Inspiration, applied to any roll the hero makes. */
function addTeamEffects(b: Battle, hero: Hero, spec: CheckSpec) {
  if (hero.difficulty === 'story' && !b.boosted.includes(hero.id)) spec.adv.push('adv.story');
  if (b.helped.includes(hero.id)) spec.adv.push('adv.help');
  if (b.inspired[hero.id]) spec.bonusDice.push({ key: 'bonus.inspiration', icon: '🎶', sides: b.inspired[hero.id] });
}

function addBless(b: Battle, hero: Hero, spec: CheckSpec) {
  if (b.blessed.includes(hero.id)) spec.bonusDice.push({ key: 'bonus.bless', icon: '🙏', sides: 4 });
}

function talkSkill(how: TalkHow): { skill: Skill; ability: 'cha' | 'str'; key: string } {
  switch (how) {
    case 'persuade': return { skill: 'persuasion', ability: 'cha', key: 'action.persuade' };
    case 'deceive': return { skill: 'deception', ability: 'cha', key: 'action.deceive' };
    case 'intimidate': return { skill: 'intimidation', ability: 'cha', key: 'action.intimidate' };
    case 'armWrestle': return { skill: 'athletics', ability: 'str', key: 'action.armWrestle' };
  }
}

/** The dice check an action needs, or null if it just happens. */
export function buildCheck(b: Battle, action: Action): CheckSpec | null {
  const hero = currentHero(b);
  const m = b.monster;
  const ac = monsterAc(b);

  switch (action.type) {
    case 'attack': {
      const w = getWeapon(action.weapon);
      const mods: Modifier[] = abilityMods(hero, weaponAbility(hero, w));
      if (weaponProficient(hero, w)) mods.push({ key: 'mod.prof', icon: '🎓', value: prof(hero) });
      const spec = finishSpec(hero, newSpec('action.attack', ac, mods));
      spec.attack = true;
      weaknessMods(b, spec, attackTagsOf(w.damageType, !!w.ranged, false));
      addTeamEffects(b, hero, spec);
      addBless(b, hero, spec);
      return spec;
    }
    case 'spell': {
      if (action.page) return null;
      const sp = getSpell(action.spell);
      if (sp.kind === 'attack') {
        const a = spellAbility(hero);
        const mods = [...abilityMods(hero, a), { key: 'mod.prof', icon: '🎓', value: prof(hero) }];
        const spec = finishSpec(hero, newSpec('action.spellAttack', ac, mods));
        spec.attack = true;
        weaknessMods(b, spec, attackTagsOf(sp.damageType ?? 'force', true, true));
        addTeamEffects(b, hero, spec);
        addBless(b, hero, spec);
        return spec;
      }
      return null;
    }
    case 'talk': {
      if (!m.talk) return null;
      const { skill, ability, key } = talkSkill(action.how);
      const spec = skillSpec(hero, ability, skill, m.talk.dc, key);
      spec.adv.push(...runEffects(m.effects ?? [], 'check', { action: action.how }, undefined, m.name).adv);
      spec.adv.push(...fireEffects(hero, 'check', { action: action.how, targetTags: m.tags }).adv);
      if (action.how === 'persuade' && (b.personality === 'proud' || b.personality === 'chatty')) spec.adv.push('adv.personality');
      if (action.how === 'intimidate' && b.personality === 'shy') spec.adv.push('adv.personality');
      if (action.how === 'armWrestle' && b.raging.includes(hero.id)) spec.adv.push('adv.rage');
      addTeamEffects(b, hero, spec);
      return spec;
    }
    case 'sneak': {
      const spec = skillSpec(hero, 'dex', 'stealth', SNEAK_DC, 'action.sneak');
      spec.adv.push(...fireEffects(hero, 'check', { action: 'sneak', targetTags: m.tags }).adv);
      if (b.personality === 'sleepy') spec.adv.push('adv.personality');
      addTeamEffects(b, hero, spec);
      return spec;
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- rerolls

export type RerollSource = 'inspiration';

export function rerollSources(hero: Hero): RerollSource[] {
  return hero.inspiration > 0 ? ['inspiration'] : [];
}

export function spendReroll(hero: Hero, source: RerollSource): void {
  if (source === 'inspiration') hero.inspiration = 0;
}

// ---------------------------------------------------------------- resolving actions

function consumeTeamEffects(b: Battle, hero: Hero) {
  b.boosted.push(hero.id);
  b.helped = b.helped.filter((id) => id !== hero.id);
  delete b.inspired[hero.id];
}

const isFree = (b: Battle, action: Action): boolean => {
  if (action.type === 'feature' || action.type === 'counter' || action.type === 'parley' || action.type === 'friend') return true;
  if (action.type === 'weak') return !!b.monster.weaknesses?.find((w) => w.id === action.id)?.free;
  if (action.type === 'spell') return !!getSpell(action.spell).free;
  return false;
};

/**
 * Apply the current hero's action. `result` is required when buildCheck() returned a check.
 * Moves the turn on and, for elite fights, runs the monster's turn at the end of each round.
 */
/** What the player rolled for the main damage dice of a hit (the rest, like Sneak Attack, is rolled for them). */
export interface PerformOptions {
  damage?: number[];
}

/** A hit that lets the player roll their own damage dice: how many of which die, and what is added. */
export interface DamageRoll {
  n: number;
  sides: number;
  bonus: number;
  crit: boolean;
}

/** Will this action, with this attack roll, ask for a damage roll? Only hits on elites and bosses do. */
export function pendingDamage(b: Battle, action: Action, result?: CheckResult): DamageRoll | null {
  if (b.outcome !== 'ongoing' || !isElite(b) || !result?.success) return null;
  const hero = currentHero(b);
  const crit = result.nat20;
  if (action.type === 'attack') {
    const w = getWeapon(action.weapon);
    const d = parseDice(weaponDice(hero, w));
    return { n: d.n * (crit ? 2 : 1), sides: d.sides, bonus: d.plus + mod(hero, weaponAbility(hero, w)), crit };
  }
  if (action.type === 'spell' && !action.page) {
    const sp = getSpell(action.spell);
    if (sp.kind !== 'attack') return null;
    const d = parseDice(sp.dice!);
    return { n: d.n * (crit ? 2 : 1), sides: d.sides, bonus: d.plus, crit };
  }
  return null;
}

export function performAction(b: Battle, action: Action, rng: Rng, result?: CheckResult, opts: PerformOptions = {}): void {
  if (b.outcome !== 'ongoing') return;
  const hero = currentHero(b);
  const spec = buildCheck(b, action);
  if (spec && !result) throw new Error(`Action ${action.type} needs a dice result`);
  const ok = result?.success ?? true;
  given = opts.damage ?? null;
  emit(b, { t: 'act', hero: hero.id, kind: action.type });

  if (result?.nat1) log(b, 'log.nat1', { hero: hero.name }, 'funny');
  if (result?.nat20) log(b, 'log.nat20', { hero: hero.name }, 'good');
  if (spec) consumeTeamEffects(b, hero);

  const attempt = !!spec || isSaveAttempt(action);
  try {
    if (isElite(b)) resolveElite(b, hero, action, ok, rng, result);
    else resolveMinion(b, hero, action, ok, rng, result);
  } finally {
    given = null;
  }
  syncShown(b);

  if (isFree(b, action)) {
    b.freeUsed.push(hero.id);
    return hold(b);
  }
  if (b.outcome === 'ongoing' && b.oneShot && attempt) {
    b.outcome = 'retreat';
    log(b, 'log.retreat', { hero: hero.name }, 'info');
    return hold(b);
  }
  if (b.outcome === 'ongoing' && b.monster.mimic && isElite(b)) mimic(b, hero, action);
  const mark = b.events.length;
  if (b.outcome === 'ongoing') advance(b, rng);
  if (b.outcome !== 'ongoing') writeEnding(b, hero, rng);
  syncShown(b);
  // The result waits for a tap, unless all that came after it was the new round starting.
  const tail = b.events.slice(mark);
  const lastRound = tail.map((e) => e.t).lastIndexOf('round');
  const lastHold = tail.map((e) => e.t).lastIndexOf('hold');
  if (b.outcome !== 'ongoing' || lastRound < 0 || lastHold > lastRound) hold(b);
}

/** The damage dice the player rolled for the hit being settled right now (null = roll them here). */
let given: number[] | null = null;

const ENDING_BY_LOG: Record<string, EndingKind> = {
  'log.defeated': 'defeated',
  'log.melted': 'defeated',
  'log.persuaded': 'befriended',
  'log.befriended': 'befriended',
  'log.snackFriend': 'befriended',
  'log.armWrestleWin': 'armWrestle',
  'log.trickedAway': 'tricked',
  'log.scaredAway': 'scared',
  'log.scared': 'scared',
  'log.bribed': 'bribed',
  'log.sneaked': 'fled',
  'log.smokeEscape': 'fled',
  'log.surrender': 'surrender',
  'log.parley.share': 'shared',
  'log.parley.together': 'together',
};

/** Pick one of the monster's own ending lines for how this meeting ended (fallback: a generic line). */
function writeEnding(b: Battle, hero: Hero, rng: Rng) {
  if (b.ending || (b.outcome !== 'won' && b.outcome !== 'befriended' && b.outcome !== 'fled')) return;
  let kind: EndingKind | undefined;
  for (let i = b.log.length - 1; i >= 0 && !kind; i--) kind = ENDING_BY_LOG[b.log[i].key];
  kind ??= b.outcome === 'fled' ? 'fled' : b.outcome === 'befriended' ? 'befriended' : 'defeated';
  const lines = b.monster.endings?.[kind] ?? b.monster.endings?.[kind === 'armWrestle' ? 'befriended' : 'defeated'];
  if (!lines?.length) return;
  const text = rng.pick(lines).replace(/\{hero\}/g, hero.name).replace(/\{monster\}/g, b.monster.name);
  b.ending = { kind, text };
  b.log.push({ key: 'log.ending', params: { text }, tone: kind === 'defeated' ? 'good' : 'info', v: 0 });
}

function isSaveAttempt(action: Action): boolean {
  if (action.type === 'breath') return true;
  return action.type === 'spell' && getSpell(action.spell).kind === 'save';
}

function win(b: Battle, outcome: Outcome, key: string, params: LogEvent['params']) {
  b.outcome = outcome;
  // The hero named in the log line did it; otherwise whoever's turn it was.
  const named = b.heroes.find((h) => h.name === params?.hero);
  b.finisher = (named ?? b.heroes[b.turn] ?? b.heroes.find(isUp))?.id ?? null;
  log(b, key, params, 'good');
}

/** Damage to a hero, with Rage, Stone's Endurance and Relentless Endurance. */
function hurtHero(b: Battle, hero: Hero, dmg: number, rng: Rng, physical = true, type?: string) {
  if (dmg <= 0) return;
  if (b.warded.includes(hero.id)) {
    b.warded = b.warded.filter((id) => id !== hero.id);
    return log(b, 'log.bubblePop', { hero: hero.name }, 'good');
  }
  if (physical && b.raging.includes(hero.id)) dmg = Math.floor(dmg / 2);
  const fx = fireEffects(hero, 'damageTaken', { damage: dmg, damageType: type, rng });
  if (fx.immune) {
    for (const l of fx.logs) log(b, l.key, { hero: hero.name }, 'info');
    return;
  }
  if (fx.halve) dmg = Math.floor(dmg / 2);
  if (fx.reduce > 0) {
    dmg = Math.max(0, dmg - fx.reduce);
    for (const l of fx.logs) log(b, l.key, { hero: hero.name, n: fx.reduce }, 'good');
    if (dmg <= 0) return;
  }
  hero.hp = Math.max(0, hero.hp - dmg);
  log(b, 'log.hurt', { hero: hero.name, dmg }, 'bad');
  if (hero.hp === 0) {
    const last = fireEffects(hero, 'dropToZero');
    if (last.setHp !== undefined) {
      hero.hp = last.setHp;
      for (const l of last.logs) log(b, l.key, { hero: hero.name }, 'good');
      return;
    }
    log(b, 'log.dizzy', { hero: hero.name }, 'bad');
  }
}

function minionHits(b: Battle, hero: Hero, rng: Rng) {
  const m = b.monster;
  hold(b);
  emit(b, { t: 'monster', intent: 'attack', target: hero.id });
  let dmg = rollDamage(m.damage, rng);
  // Venom and the like: extra damage of some type, which the hero's own effects may shrug off.
  for (const x of runEffects(m.effects ?? [], 'monsterHit', {}, undefined, m.name).extraDamage) {
    const shield = fireEffects(hero, 'damageTaken', { damage: x.amount, damageType: x.type });
    if (shield.immune) for (const l of shield.logs) log(b, l.key, { hero: hero.name }, 'info');
    else {
      log(b, `log.${x.type}`, { hero: hero.name }, 'bad');
      dmg += x.amount;
    }
  }
  hurtHero(b, hero, dmg, rng);
}

/** The monster rolls a saving throw against a hero's spell or breath. True = the monster resists. */
function monsterSaves(b: Battle, dc: number, rng: Rng, hero: Hero): boolean {
  const r = rng.int(1, 20);
  const total = r + (b.monster.saveMod ?? 0);
  const saved = r !== 1 && (r === 20 || total >= dc);
  log(b, saved ? 'log.monsterSaved' : 'log.monsterFailedSave', { monster: b.monster.name, hero: hero.name, roll: total, dc }, saved ? 'bad' : 'good');
  return saved;
}

function resolveMinion(b: Battle, hero: Hero, action: Action, ok: boolean, rng: Rng, result?: CheckResult) {
  const m = b.monster;
  const name = { hero: hero.name, monster: m.name };
  const kill = (key = 'log.defeated') => {
    b.count--;
    if (b.count > 0) return log(b, 'log.oneDown', { ...name, left: b.count }, 'good');
    return win(b, 'won', key, name);
  };
  const missed = (splitter = false) => {
    log(b, 'log.miss', name, 'bad');
    react(b, 'dodge', hero);
    if (splitter && m.traits.includes('splits') && b.count < MAX_SPLIT) {
      b.count++;
      log(b, 'log.split', { ...name, count: b.count }, 'funny');
    }
    minionHits(b, hero, rng);
  };
  switch (action.type) {
    case 'attack': {
      const w = getWeapon(action.weapon);
      if (ok) {
        if (result?.nat20) {
          hero.gold += 2;
          log(b, 'log.bonusGold', { hero: hero.name, gold: 2 }, 'good');
        }
        return kill();
      }
      return missed(w.damageType === 'slashing');
    }
    case 'spell': {
      const sp = getSpell(action.spell);
      if (action.page) {
        readPage(b, hero, action);
        if (sp.damageType === 'fire') burnPage(b);
        if (sp.kind === 'frog') {
          b.count = 0;
          return win(b, 'won', 'log.frogged', name);
        }
        if (sp.damageType === 'fire' && m.traits.includes('fireKills')) {
          b.count = 0;
          return win(b, 'won', 'log.melted', name);
        }
        return kill();
      }
      if (sp.kind === 'attack') {
        if (sp.damageType === 'fire' && m.traits.includes('fireKills')) {
          b.count = 0;
          return win(b, 'won', 'log.melted', name);
        }
        return ok ? kill() : missed();
      }
      if (sp.kind === 'save') {
        const saved = monsterSaves(b, spellSaveDc(hero), rng, hero);
        if (!saved) return kill();
        return missed();
      }
      if (sp.kind === 'auto') return kill();
      useSupportSpell(b, hero, action, rng);
      return;
    }
    case 'breath': {
      hero.uses.breath--;
      const dc = 8 + mod(hero, 'con') + prof(hero);
      if (m.traits.includes('fireKills')) {
        b.count = 0;
        return win(b, 'won', 'log.melted', name);
      }
      if (!monsterSaves(b, dc, rng, hero)) return kill();
      return missed();
    }
    case 'talk': {
      if (ok) {
        if (action.how === 'persuade' || action.how === 'armWrestle') return win(b, 'befriended', 'log.persuaded', name);
        return win(b, 'won', action.how === 'deceive' ? 'log.trickedAway' : 'log.scaredAway', name);
      }
      log(b, 'log.talkFail', name, 'bad');
      return minionHits(b, hero, rng);
    }
    case 'sneak':
      if (ok) {
        b.outcome = 'fled';
        return log(b, 'log.sneaked', name, 'good');
      }
      log(b, 'log.sneakFail', name, 'bad');
      return minionHits(b, hero, rng);
    case 'bribe':
      hero.gold -= BRIBE_COST;
      return win(b, 'won', 'log.bribed', { ...name, cost: BRIBE_COST });
    case 'help':
      return doHelp(b, hero, action.target);
    case 'counter':
      return doCounter(b, hero, action.id);
    case 'friend':
      return doFriend(b, hero, action.id, rng);
    case 'weak':
      return doWeak(b, hero, action.id);
    case 'feature':
      return useFeature(b, hero, action, rng);
    case 'helpUp':
      return doHelpUp(b, hero, action.target, rng);
    case 'item':
      return useItem(b, hero, action.item, action.target, rng);
    default:
      return;
  }
}

function resolveElite(b: Battle, hero: Hero, action: Action, ok: boolean, rng: Rng, result?: CheckResult) {
  const m = b.monster;
  const name = { hero: hero.name, monster: m.name };
  switch (action.type) {
    case 'attack': {
      if (!ok) {
        log(b, 'log.miss', name, 'bad');
        return react(b, 'dodge', hero);
      }
      const w = getWeapon(action.weapon);
      const ability = weaponAbility(hero, w);
      return strike(b, hero, weaponDice(hero, w), mod(hero, ability), w.damageType, !w.ranged, !!result?.nat20, result?.kind === 'adv', rng);
    }
    case 'spell': {
      const sp = getSpell(action.spell);
      if (action.page) {
        readPage(b, hero, action);
        if (sp.kind === 'stun') {
          b.stunned = true;
          return log(b, 'log.pageStun', { monster: b.monster.name }, 'good');
        }
        if (sp.kind === 'ward') {
          const t = heroById(b, action.target ?? hero.id);
          b.warded.push(t.id);
          return log(b, 'log.bubbleUp', { hero: t.name }, 'good');
        }
        return damageMonster(b, hero, rollDamage(sp.dice ?? '2d6', rng), sp.damageType ?? 'force');
      }
      if (sp.kind === 'attack') {
        if (!ok) {
          log(b, 'log.miss', name, 'bad');
          return react(b, 'dodge', hero);
        }
        return strike(b, hero, sp.dice!, 0, sp.damageType!, false, !!result?.nat20, result?.kind === 'adv', rng);
      }
      if (sp.kind === 'save') {
        if (monsterSaves(b, spellSaveDc(hero), rng, hero)) return;
        return damageMonster(b, hero, rollDamage(sp.dice!, rng), sp.damageType!);
      }
      if (sp.kind === 'auto') {
        hero.slots--;
        return damageMonster(b, hero, rollDamage(sp.dice!, rng), sp.damageType!);
      }
      return useSupportSpell(b, hero, action, rng);
    }
    case 'breath': {
      hero.uses.breath--;
      const dc = 8 + mod(hero, 'con') + prof(hero);
      const dmg = rollDamage('1d10', rng);
      if (monsterSaves(b, dc, rng, hero)) return damageMonster(b, hero, Math.floor(dmg / 2), 'fire');
      return damageMonster(b, hero, dmg, 'fire');
    }
    case 'dodge':
      b.dodging.push(hero.id);
      return log(b, 'log.dodgeReady', name, 'good');
    case 'talk': {
      if (!ok) return log(b, 'log.talkFail', name, 'bad');
      if (action.how === 'persuade') {
        if (m.traits.includes('armWrestle')) return win(b, 'won', 'log.armWrestleWin', name);
        return win(b, 'befriended', 'log.befriended', name);
      }
      if (action.how === 'armWrestle') return win(b, 'won', 'log.armWrestleWin', name);
      if (action.how === 'deceive') {
        b.stunned = true;
        return log(b, 'log.confused', name, 'good');
      }
      b.frightened = true;
      return log(b, 'log.frightened', name, 'good');
    }
    case 'bribe':
      hero.gold -= bribeCost(b);
      b.stunned = true;
      return log(b, 'log.throwGold', { ...name, cost: bribeCost(b) }, 'good');
    case 'help':
      return doHelp(b, hero, action.target);
    case 'counter':
      return doCounter(b, hero, action.id);
    case 'friend':
      return doFriend(b, hero, action.id, rng);
    case 'weak':
      return doWeak(b, hero, action.id);
    case 'parley':
      return openParley(b, hero);
    case 'parleyPick':
      return doParleyPick(b, hero, action.id);
    case 'feature':
      return useFeature(b, hero, action, rng);
    case 'row':
      hero.row = hero.row === 'front' ? 'back' : 'front';
      return log(b, 'log.rowMoved', { hero: hero.name, row: hero.row }, 'info');
    case 'helpUp':
      return doHelpUp(b, hero, action.target, rng);
    case 'item':
      return useItem(b, hero, action.item, action.target, rng);
    default:
      return;
  }
}

/** A hit on an elite or boss: dice + modifier, Rage, Hunter's Mark, Sneak Attack; critical hits double the dice. */
function strike(b: Battle, hero: Hero, dice: string, bonus: number, type: string, melee: boolean, crit: boolean, hadAdvantage: boolean, rng: Rng) {
  const own = given;
  given = null; // only the main dice are the player's; Sneak Attack and friends are rolled for them
  let dmg = (own ? own.reduce((a, n) => a + n, 0) + parseDice(dice).plus : rollDamage(dice, rng, crit)) + bonus;
  const extras: string[] = [];
  if (melee && b.raging.includes(hero.id) && bonus > 0) {
    dmg += 2;
    extras.push('rage');
  }
  if (b.markedBy === hero.id) {
    dmg += rollDamage('1d6', rng, crit);
    extras.push('mark');
  }
  const friend = b.heroes.some((h) => h.id !== hero.id && isUp(h) && h.row === hero.row);
  const hit = fireEffects(hero, 'attackHit', { advantage: hadAdvantage, ally: friend, crit, rng, used: b.effectUsed });
  for (const dice of hit.addDamage) dmg += rollDamage(dice, rng, crit);
  if (crit) {
    emit(b, { t: 'crit' });
    log(b, 'log.crit', { hero: hero.name }, 'good');
  }
  for (const e of extras) log(b, `log.extra.${e}`, { hero: hero.name }, 'good');
  for (const l of hit.logs) log(b, l.key, { hero: hero.name }, 'good');
  damageMonster(b, hero, dmg, type);
}

/** A short reaction line from the monster after a hit (hurt) or a miss (dodge): its own, or a generic one. */
function react(b: Battle, kind: 'hurt' | 'dodge', hero: Hero) {
  const v = b.salt + b.log.length * 7;
  const own = b.monster.reactions?.[kind];
  // Half the time use a generic line so even a favourite monster keeps surprising you.
  if (own?.length && (v % 3 !== 0)) {
    const text = own[v % own.length].replace(/\{hero\}/g, hero.name).replace(/\{monster\}/g, b.monster.name);
    pushLine(b, { key: 'log.reaction', params: { text }, tone: kind === 'hurt' ? 'good' : 'bad', v: 0 });
  } else {
    pushLine(b, { key: `react.${kind}`, params: { monster: b.monster.name, hero: hero.name }, tone: kind === 'hurt' ? 'good' : 'bad', v });
  }
}

function burn(b: Battle) {
  if (b.burned) return;
  b.burned = true;
  if (b.monster.traits.includes('regen')) log(b, 'log.burnedNoRegen', { monster: b.monster.name }, 'good');
}

/** Spend a resource to expose a shadow: always right in 'lit' mode, a guess against the round's tell in 'tell' mode. */
function openParley(b: Battle, hero: Hero) {
  if (b.parley !== 'none') return;
  b.parley = 'open';
  log(b, 'log.parleyBottle', { hero: hero.name, monster: b.monster.name }, 'good');
}

function doParleyPick(b: Battle, hero: Hero, id: string) {
  const o = b.monster.parley?.options.find((x) => x.id === id);
  b.parley = 'done';
  if (!o) {
    // Fight on: the monster is faster and angrier.
    b.enraged = true;
    return log(b, 'log.parleyFight', { monster: b.monster.name }, 'bad');
  }
  if (!parleyAllowed(b, o)) return;
  b.outcome = 'befriended';
  log(b, `log.parley.${o.id}`, { hero: hero.name, monster: b.monster.name }, 'good');
}

/** Who a friend is and what their card does. Befriended monsters use their own name; the rest come from the pack. */
export function friendCard(id: string): { name: string; emoji: string; effect: FriendEffect } {
  const own = CONTENT.pack.friendCards?.[id];
  if (own) return own;
  const mon = CONTENT.monsters.find((x) => x.id === id);
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { name: mon?.name ?? id, emoji: mon?.emoji ?? '💛', effect: FRIEND_EFFECTS[h % FRIEND_EFFECTS.length] };
}

/** A friend steps in. Each card works once per fight. */
function doFriend(b: Battle, hero: Hero, id: string, rng: Rng) {
  if (b.cardsUsed.includes(id)) return;
  b.cardsUsed.push(id);
  const card = friendCard(id);
  const params = { hero: hero.name, friend: card.name, monster: b.monster.name };
  log(b, `friend.log.${card.effect}`, params, 'good');
  switch (card.effect) {
    case 'heal':
      for (const h of b.heroes) {
        if (isUp(h)) heal(h, rollDamage('1d4+2', rng));
        else h.hp = Math.min(h.maxHp, rollDamage('1d4', rng) + 1);
      }
      break;
    case 'strike': {
      const dmg = Math.max(1, Math.round(b.monsterMaxHp * 0.15));
      b.monsterHp = Math.max(1, b.monsterHp - dmg);
      log(b, 'log.hitMonster', { hero: card.name, monster: b.monster.name, dmg }, 'good');
      break;
    }
    case 'guard':
      for (const h of b.heroes) if (isUp(h) && !b.dodging.includes(h.id)) b.dodging.push(h.id);
      break;
    case 'stun':
      b.stunned = true;
      break;
    case 'expose':
      b.exposed = true;
      break;
    case 'courage':
      for (const h of b.heroes) h.courage = Math.min(3, (h.courage ?? 0) + 1);
      break;
  }
}

const WEAK_KEY = { won: 'log.defeated', befriended: 'log.befriended', tricked: 'log.trickedAway', scared: 'log.scaredAway' } as const;

/** Use a weakness: pay its cost, then end a small fight or apply the effects to a big one. */
function doWeak(b: Battle, hero: Hero, id: string) {
  const w = b.monster.weaknesses?.find((x) => x.id === id);
  if (!w) return;
  const c = w.cost ?? {};
  if (c.gold) hero.gold -= c.gold;
  if (c.item) removeItem(hero, c.item);
  if (c.resource && b.resources) b.resources[c.resource] = Math.max(0, (b.resources[c.resource] ?? 0) - 1);
  const name = { hero: hero.name, monster: b.monster.name };
  log(b, `weak.${b.monster.id}.${w.id}.log`, name, 'good');
  if (!isElite(b)) {
    const kind = w.minion ?? 'won';
    if (kind === 'expose') {
      b.exposed = true;
      return;
    }
    b.outcome = kind === 'befriended' ? 'befriended' : 'won';
    return log(b, WEAK_KEY[kind], name, 'good');
  }
  for (const e of w.elite ?? []) {
    if (e === 'stun') b.stunned = true;
    else if (e === 'expose') b.exposed = true;
    else burn(b);
  }
}

function doCounter(b: Battle, hero: Hero, id: string) {
  const s = b.monster.shield;
  const opt = s?.options.find((o) => o.id === id);
  if (!s || !opt || !b.resources || !b.shield) return;
  b.resources[opt.resource] = Math.max(0, (b.resources[opt.resource] ?? 0) - 1);
  const right = s.mode === 'lit' || b.shield.tell === id;
  if (right) b.shield.exposed = true;
  log(b, right ? 'log.counterHit' : 'log.counterMiss', { hero: hero.name, monster: b.monster.name }, right ? 'good' : 'bad');
}

function damageMonster(b: Battle, hero: Hero, dmg: number, type: string) {
  dmg = Math.max(1, dmg);
  if (type === 'fire' && b.monster.shield?.fireBackfires && !b.enraged) {
    b.enraged = true;
    log(b, 'log.fireAngry', { monster: b.monster.name }, 'bad');
  }
  if (type === 'fire') {
    burn(b);
    burnPage(b);
  }
  b.monsterHp = Math.max(0, b.monsterHp - dmg);
  log(b, 'log.hitMonster', { hero: hero.name, monster: b.monster.name, dmg }, 'good');
  if (b.monsterHp === 0) return win(b, 'won', 'log.defeated', { hero: hero.name, monster: b.monster.name });
  react(b, 'hurt', hero);
  if (b.monster.parley && b.parley === 'none' && b.monsterHp <= b.monsterMaxHp / 2) {
    b.parley = 'open';
    log(b, 'log.parleyHalf', { monster: b.monster.name }, 'good');
  }
  if (b.monster.traits.includes('enrage') && !b.enraged && b.monsterHp <= b.monsterMaxHp / 2) {
    b.enraged = true;
    log(b, 'log.enraged', { monster: b.monster.name }, 'bad');
  }
}

/** Spend the page and say which spell was read. The page flies away afterwards. */
function readPage(b: Battle, hero: Hero, action: Extract<Action, { type: 'spell' }>) {
  b.resources![action.page!] = Math.max(0, (b.resources![action.page!] ?? 0) - 1);
  log(b, 'log.pageRead', { hero: hero.name, spell: getSpell(action.spell).name }, 'good');
}

/** Fire on a monster made of paper burns one of the party's pages too. */
function burnPage(b: Battle) {
  const r = b.monster.burns;
  if (!r || !b.resources || (b.resources[r] ?? 0) <= 0) return;
  b.resources[r]--;
  log(b, `burn.${b.monster.id}`, { monster: b.monster.name }, 'funny');
}

function useSupportSpell(b: Battle, hero: Hero, action: Extract<Action, { type: 'spell' }>, rng: Rng) {
  const sp = getSpell(action.spell);
  if (!sp.cantrip) hero.slots--;
  if (sp.kind === 'buff') {
    const team = [hero, ...b.heroes.filter((h) => h.id !== hero.id && isUp(h))].filter(isUp).slice(0, 3);
    for (const h of team) if (!b.blessed.includes(h.id)) b.blessed.push(h.id);
    return log(b, 'log.bless', { hero: hero.name }, 'good');
  }
  if (sp.kind === 'heal') {
    const t = heroById(b, action.target ?? hero.id);
    const amount = rollDamage(sp.dice!, rng) + mod(hero, spellAbility(hero));
    const wasDown = !isUp(t);
    t.hp = Math.min(t.maxHp, Math.max(1, wasDown ? Math.max(1, amount) : t.hp + amount));
    log(b, wasDown ? 'log.revived' : 'log.healed', { hero: hero.name, target: t.name, hp: Math.max(1, amount) }, 'good');
  }
}

function useFeature(b: Battle, hero: Hero, action: Extract<Action, { type: 'feature' }>, rng: Rng) {
  const cls = getClass(hero.classId);
  const f = classFeatures(hero).find((x) => x.id === (action.id ?? cls.feature?.id))!;
  if (f === cls.feature) hero.uses.feature--;
  else if (f.uses < 99) hero.uses[f.id]--;
  switch (f.id) {
    case 'secondWind': {
      const healed = heal(hero, rollDamage('1d10', rng) + hero.level);
      return log(b, 'log.secondWind', { hero: hero.name, hp: healed }, 'good');
    }
    case 'rage':
      b.raging.push(hero.id);
      return log(b, 'log.rage', { hero: hero.name }, 'good');
    case 'huntersMark':
      b.markedBy = hero.id;
      return log(b, 'log.mark', { hero: hero.name, monster: b.monster.name }, 'good');
    case 'bardicInspiration': {
      const t = heroById(b, action.target ?? hero.id);
      b.inspired[t.id] = 6;
      return log(b, 'log.inspire', { hero: hero.name, target: t.name }, 'good');
    }
    case 'actionSurge':
      b.surge.push(hero.id);
      return log(b, 'log.surge', { hero: hero.name }, 'good');
    case 'cunningAction':
      b.dodging.push(hero.id);
      return log(b, 'log.dodgeReady', { hero: hero.name, monster: b.monster.name }, 'good');
    default:
      return;
  }
}

function doHelp(b: Battle, hero: Hero, targetId: string) {
  const t = heroById(b, targetId);
  if (!b.helped.includes(t.id)) b.helped.push(t.id);
  log(b, 'log.help', { hero: hero.name, target: t.name }, 'good');
}

function doHelpUp(b: Battle, hero: Hero, targetId: string, rng: Rng) {
  const t = heroById(b, targetId);
  if (isUp(t)) return;
  t.hp = Math.min(t.maxHp, rollDamage('1d4', rng) + 1);
  log(b, 'log.helpedUp', { hero: hero.name, target: t.name }, 'good');
}

function useItem(b: Battle, hero: Hero, item: ItemId, target: string | undefined, rng: Rng) {
  const m = b.monster;
  const name = { hero: hero.name, monster: m.name };
  const elite = isElite(b);
  switch (item) {
    case 'potion': {
      const t = heroById(b, target ?? hero.id);
      removeItem(hero, 'potion');
      const amount = rollDamage('2d4+2', rng);
      if (!isUp(t)) t.hp = Math.min(t.maxHp, amount);
      else heal(t, amount);
      return log(b, 'log.potion', { hero: hero.name, target: t.name, hp: amount }, 'good');
    }
    case 'torch':
      removeItem(hero, item);
      if (elite) return burn(b);
      return win(b, 'won', m.traits.includes('fireKills') ? 'log.melted' : 'log.scared', name);
    case 'smokeBomb':
      removeItem(hero, item);
      if (elite) {
        b.dodging.push(hero.id);
        return log(b, 'log.smokeHide', name, 'good');
      }
      b.outcome = 'fled';
      return log(b, 'log.smokeEscape', name, 'info');
    case 'snack':
      removeItem(hero, item);
      if (elite) {
        // Only greedy or hungry monsters take the bait.
        b.stunned = true;
        return log(b, 'log.snackDistract', name, 'good');
      }
      return win(b, 'befriended', 'log.snackFriend', name);
    case 'clover':
      removeItem(hero, item);
      hero.inspiration = 1;
      return log(b, 'log.clover', { hero: hero.name }, 'good');
    default:
      return;
  }
}

// ---------------------------------------------------------------- turn order and monster turn

function advance(b: Battle, rng: Rng) {
  if (!b.heroes.some(isUp)) {
    b.outcome = 'lost';
    return log(b, 'log.allDizzy', {}, 'bad');
  }
  // The turning point: everything waits until the party picks how this ends.
  if (b.parley === 'open') return;
  b.freeUsed = [];
  if (b.surge.includes(currentHero(b).id)) {
    // Action Surge: the same hero goes again.
    b.surge = b.surge.filter((id) => id !== currentHero(b).id);
    log(b, 'log.surgeAgain', { hero: currentHero(b).name }, 'good');
    return;
  }
  if (!isElite(b)) {
    b.turn = firstUpIndex(b, b.turn + 1);
    return;
  }
  b.acted.push(currentHero(b).id);
  if (b.order) return nextInOrder(b, rng);
  const next = b.heroes.findIndex((h) => isUp(h) && !b.acted.includes(h.id));
  if (next >= 0) {
    b.turn = next;
    return;
  }
  monsterTurn(b, rng);
  if (b.outcome !== 'ongoing') return;
  endRound(b, rng);
}

/** Striking moves are copied back at the hero; anything calmer is copied as guarding. */
function isStrike(action: Action): boolean {
  if (action.type === 'attack' || action.type === 'breath' || action.type === 'sneak') return true;
  return action.type === 'spell' && !action.target;
}

/** A mimic copies whoever acted last: the next thing it does is that hero's move. */
function mimic(b: Battle, hero: Hero, action: Action) {
  const type: IntentType = isStrike(action) ? 'attack' : 'guard';
  b.copying = hero.id;
  b.intent = { type, target: type === 'attack' ? hero.id : null, row: null };
  log(b, `log.mimic.${type}`, { monster: b.monster.name, hero: hero.name }, 'info');
}

/** The monster rolls to hit. Returns the damage dealt to the hero (before Rage etc.), or 0 on a miss. */
function monsterAttack(b: Battle, hero: Hero, rng: Rng) {
  const m = b.monster;
  const dis = b.dodging.includes(hero.id) || b.frightened;
  const r1 = rng.int(1, 20);
  const r2 = rng.int(1, 20);
  const d20 = dis ? Math.min(r1, r2) : r1;
  const ac = armorClass(hero);
  const total = d20 + m.attack;
  const nat20 = d20 === 20;
  const hit = nat20 || (d20 !== 1 && total >= ac);
  const params = { monster: m.name, hero: hero.name, roll: total, ac };
  emit(b, { t: 'monster', intent: 'attack', target: hero.id });
  emit(b, { t: 'mroll', d20, total, ac, hit });
  if (!hit) {
    emit(b, { t: 'monsterMiss', hero: hero.id });
    return log(b, 'log.monsterMisses', params, 'good');
  }
  const dmg = rollDamage(m.damage, rng, nat20) + b.chargeBonus + (b.enraged ? 1 : 0);
  log(b, 'log.monsterHits', { ...params, dmg }, 'bad');
  hurtHero(b, hero, dmg, rng);
}

function monsterTurn(b: Battle, rng: Rng) {
  const m = b.monster;
  const intent = b.intent;
  hold(b);
  if (intent && intent.type !== 'attack' && !b.stunned) emit(b, { t: 'monster', intent: intent.type, target: null });
  if (b.stunned) {
    b.stunned = false;
    log(b, 'log.stunnedSkip', { monster: m.name }, 'good');
  } else if (intent) {
    if (m.opening === intent.type) b.opening = true;
    switch (intent.type) {
      case 'attack': {
        let targetId = intent.target;
        if (!targetId || !isUp(heroById(b, targetId))) targetId = pickTarget(b, rng);
        if (targetId) monsterAttack(b, heroById(b, targetId), rng);
        b.chargeBonus = 0;
        break;
      }
      case 'charge':
        b.chargeBonus += 2;
        log(b, 'log.charging', { monster: m.name }, 'info');
        break;
      case 'guard':
        log(b, 'log.guarding', { monster: m.name }, 'info');
        break;
      case 'breath': {
        log(b, 'log.breath', { monster: m.name }, 'info');
        const br = m.breath ?? { dice: '2d4', dc: 12, type: 'fire' as const };
        const row = intent.row;
        const targets = b.heroes.filter((h) => isUp(h) && (!row || h.row === row));
        for (const h of targets.length ? targets : b.heroes.filter(isUp)) {
          const adv = b.dodging.includes(h.id);
          const r1 = rng.int(1, 20);
          const r = adv ? Math.max(r1, rng.int(1, 20)) : r1;
          const total = r + saveBonus(h, 'dex');
          const saved = r !== 1 && (r === 20 || total >= br.dc);
          let dmg = rollDamage(br.dice, rng);
          if (saved) dmg = Math.floor(dmg / 2);
          log(b, saved ? 'log.breathSaved' : 'log.breathHit', { hero: h.name, roll: total, dc: br.dc }, saved ? 'good' : 'bad');
          hurtHero(b, h, dmg, rng, false, br.type);
        }
        break;
      }
    }
  }
  if (b.frightened && intent?.type === 'attack') b.frightened = false;
  if (m.traits.includes('regen') && !b.burned && b.monsterHp < b.monsterMaxHp && b.monsterHp > 0) {
    b.monsterHp = Math.min(b.monsterMaxHp, b.monsterHp + 2);
    log(b, 'log.regen', { monster: m.name }, 'bad');
  }
  if (!b.heroes.some(isUp)) {
    b.outcome = 'lost';
    log(b, 'log.allDizzy', {}, 'bad');
  }
  syncShown(b);
  hold(b);
}

function endRound(b: Battle, rng: Rng) {
  b.dodging = [];
  b.exposed = b.opening;
  if (b.opening) log(b, `opening.${b.monster.id}`, { monster: b.monster.name }, 'good');
  b.opening = false;
  b.acted = [];
  b.effectUsed = [];
  b.round++;
  const target = b.monster.rounds ?? 3;
  // Fail-safe so a fight can't drag on: the monster gets tired, then gives up.
  if (b.round > target + ROUNDS_BEFORE_SURRENDER) {
    b.outcome = 'won';
    log(b, 'log.surrender', { monster: b.monster.name }, 'good');
    return;
  }
  if (!b.tired && b.round > target + ROUNDS_BEFORE_TIRED) {
    b.tired = true;
    log(b, 'log.tired', { monster: b.monster.name }, 'good');
  }
  chooseIntent(b, rng);
  b.turn = firstUpIndex(b, 0);
  emit(b, { t: 'round', round: b.round, intent: b.intent ? { ...b.intent } : null });
  log(b, 'log.newRound', { round: b.round }, 'info');
}

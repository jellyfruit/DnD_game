import { runEffects, type Effect, type EffectContext, type EffectResult, type Trigger } from './effects';
import { CONTENT, getArmor, getBackground, getClass, getSpecies } from './data';
import { SKILL_ABILITY } from './types';
import type { Ability, ArmorKind, ClassFeature, Difficulty, Hero, ItemId, MathMode, Skill, Weapon } from './types';

export const MAX_COURAGE = 3;
export const MAX_SLOTS = 2;
export const MAX_ITEMS = 4;
/** Weapons plus the shield share two slots. */
export const MAX_WEAPONS = 2;
export const STARTING_GOLD = 3;
export const STARS_PER_INSPIRATION = 5;
/** Relics a hero can wear at once. */
export const MAX_RELICS = 2;

export interface NewHero {
  name: string;
  speciesId: string;
  classId: string;
  backgroundId: string;
  extraWeaponId?: string;
  difficulty?: Difficulty;
  mathMode?: MathMode;
}

let nextId = 1;

export const abilityMod = (score: number): number => Math.floor((score - 10) / 2);
export const profBonus = (level: number): number => (level >= 5 ? 3 : 2);

/** Every effect block the hero carries: from the species and from class powers they have unlocked. */
export function heroEffects(hero: Hero): Effect[] {
  const relics = (hero.relics ?? []).flatMap((id) => CONTENT.relics.find((r) => r.id === id)?.effects ?? []);
  return [...getSpecies(hero.speciesId).effects, ...classFeatures(hero).flatMap((f) => f.effects ?? []), ...relics];
}

/** Run the hero's effects for a trigger. */
export const fireEffects = (hero: Hero, trigger: Trigger, ctx: EffectContext = {}): EffectResult => runEffects(heroEffects(hero), trigger, ctx, hero);

/** Put on a relic (the caller checks there is room). Bonus HP comes with it. */
export function wearRelic(hero: Hero, id: string): void {
  const before = passive(hero).hp;
  hero.relics = [...(hero.relics ?? []), id];
  const gain = passive(hero).hp - before;
  hero.maxHp += gain;
  hero.hp += gain;
}

/** Take a relic off; the HP it gave goes too (never below 1). */
export function takeOffRelic(hero: Hero, id: string): void {
  const before = passive(hero).hp;
  hero.relics = (hero.relics ?? []).filter((r) => r !== id);
  const loss = before - passive(hero).hp;
  hero.maxHp = Math.max(1, hero.maxHp - loss);
  hero.hp = Math.min(hero.hp, hero.maxHp);
}

/** Always-on bonuses (extra HP, extra skills, granted actions). */
const passive = (hero: Hero): EffectResult => fireEffects(hero, 'passive');
export const hasAction = (hero: Hero, id: string): boolean => passive(hero).actions.includes(id);

/** Every hero starts with their standard array; the background adds +2 and +1 to its best two abilities. */
function buildAbilities(classId: string, backgroundId: string): Record<Ability, number> {
  const abilities = { ...getClass(classId).array };
  const bg = getBackground(backgroundId);
  const ranked = [...bg.abilities].sort((a, b) => abilities[b] - abilities[a]);
  abilities[ranked[0]] += 2;
  abilities[ranked[1]] += 1;
  return abilities;
}

export function createHero(opts: NewHero): Hero {
  const species = getSpecies(opts.speciesId);
  const cls = getClass(opts.classId);
  const abilities = buildAbilities(opts.classId, opts.backgroundId);
  const weapons = [...cls.kit.weapons];
  const slotsUsed = () => weapons.length + (cls.kit.shield ? 1 : 0);
  if (opts.extraWeaponId && !weapons.includes(opts.extraWeaponId) && slotsUsed() < MAX_WEAPONS) weapons.push(opts.extraWeaponId);
  const hero: Hero = {
    id: `hero${nextId++}`,
    name: opts.name.trim() || `${species.name} ${cls.name}`,
    speciesId: species.id,
    classId: cls.id,
    backgroundId: opts.backgroundId,
    difficulty: opts.difficulty ?? 'standard',
    mathMode: opts.mathMode ?? 'quiz',
    level: 1,
    abilities,
    maxHp: 1,
    hp: 1,
    armorId: cls.kit.armor,
    shield: cls.kit.shield,
    weapons,
    items: [...cls.kit.items],
    gold: STARTING_GOLD,
    stars: 0,
    inspiration: 0,
    uses: {},
    slots: 0,
    courage: 0,
    row: cls.row,
  };
  hero.maxHp = cls.hitDie + mod(hero, 'con') + passive(hero).hp;
  rest(hero);
  return hero;
}

// ---------------------------------------------------------------- numbers

export const mod = (hero: Hero, a: Ability): number => abilityMod(hero.abilities[a]);
export const prof = (hero: Hero): number => profBonus(hero.level);

export function skillList(hero: Hero): Skill[] {
  const set = new Set<Skill>([...getClass(hero.classId).skills, ...getBackground(hero.backgroundId).skills]);
  for (const s of passive(hero).skills) set.add(s);
  return [...set];
}

export const hasSkill = (hero: Hero, skill: Skill): boolean => skillList(hero).includes(skill);

export const skillBonus = (hero: Hero, skill: Skill): number =>
  mod(hero, SKILL_ABILITY[skill]) + (hasSkill(hero, skill) ? prof(hero) : 0);

export const hasSave = (hero: Hero, a: Ability): boolean => getClass(hero.classId).saves.includes(a);
export const saveBonus = (hero: Hero, a: Ability): number => mod(hero, a) + (hasSave(hero, a) ? prof(hero) : 0);

export const passivePerception = (hero: Hero): number => 10 + skillBonus(hero, 'perception');

export function armorClass(hero: Hero): number {
  const cls = getClass(hero.classId);
  const dex = mod(hero, 'dex');
  let ac: number;
  if (hero.armorId) {
    const a = getArmor(hero.armorId);
    ac = a.ac + (a.dex === 'full' ? dex : a.dex === 'max2' ? Math.min(2, dex) : 0);
  } else if (cls.id === 'barbarian') ac = 10 + dex + mod(hero, 'con');
  else ac = 10 + dex;
  return ac + (hero.shield ? 2 : 0);
}

export function canWearArmor(hero: Hero, armorId: string): boolean {
  const kind = getArmor(armorId).kind as ArmorKind;
  return getClass(hero.classId).armorProf.includes(kind);
}

export function weaponProficient(hero: Hero, w: Weapon): boolean {
  if (!w.martial) return true;
  const m = getClass(hero.classId).martial;
  return m === 'all' || (m === 'finesseLight' && !!w.finesse && !!w.light);
}

export function weaponAbility(hero: Hero, w: Weapon): Ability {
  if (w.ranged) return 'dex';
  if (w.finesse) return mod(hero, 'dex') >= mod(hero, 'str') ? 'dex' : 'str';
  return 'str';
}

export const attackBonus = (hero: Hero, w: Weapon): number =>
  mod(hero, weaponAbility(hero, w)) + (weaponProficient(hero, w) ? prof(hero) : 0);

/** Versatile weapons use the bigger die when there's no shield in the other hand. */
export const weaponDice = (hero: Hero, w: Weapon): string => (w.versatile && !hero.shield ? w.versatile : w.dice);

export function spellAbility(hero: Hero): Ability {
  return getClass(hero.classId).spellAbility ?? 'int';
}
export const spellAttackBonus = (hero: Hero): number => mod(hero, spellAbility(hero)) + prof(hero);
export const spellSaveDc = (hero: Hero): number => 8 + mod(hero, spellAbility(hero)) + prof(hero);

export function slotsUsedByGear(hero: Hero): number {
  return hero.weapons.length + (hero.shield ? 1 : 0);
}

// ---------------------------------------------------------------- state

export const isUp = (hero: Hero): boolean => hero.hp > 0;

export function heal(hero: Hero, amount: number): number {
  const before = hero.hp;
  hero.hp = Math.min(hero.maxHp, hero.hp + amount);
  return hero.hp - before;
}

/** Spell slots at this level: +1 at level 2 and again at level 4 (for classes that have spells). */
export function maxSlots(hero: Hero): number {
  const base = getClass(hero.classId).slots;
  return base ? base + (hero.level >= 2 ? 1 : 0) + (hero.level >= 4 ? 1 : 0) : 0;
}

/** The class's main power plus anything unlocked by level. Passive ones are listed too. */
export function classFeatures(hero: Hero): ClassFeature[] {
  const cls = getClass(hero.classId);
  const out: ClassFeature[] = cls.feature ? [cls.feature] : [];
  for (const [lvl, list] of Object.entries(cls.unlocks ?? {})) if (hero.level >= Number(lvl)) out.push(...list);
  return out;
}

/** Camp: HP, spells and class powers come back. Humans get Heroic Inspiration. */
export function rest(hero: Hero): void {
  const cls = getClass(hero.classId);
  hero.hp = hero.maxHp;
  hero.slots = maxSlots(hero);
  const fx = fireEffects(hero, 'rest');
  hero.uses = { feature: cls.feature && !cls.feature.passive ? cls.feature.uses : 0, ...fx.resources };
  for (const f of classFeatures(hero)) if (f !== cls.feature && !f.passive) hero.uses[f.id] = f.uses;
  if (fx.inspiration) hero.inspiration = 1;
}

export interface LevelUpResult {
  level: number;
  hpGain: number;
  newFeatures: ClassFeature[];
  /** Ability that went up at level 4, if any. */
  abilityUp?: { ability: Ability; amount: number };
  profUp: boolean;
  newSlots: number;
}

/** Milestone level-up: HP (average die + Con), new powers, a bigger proficiency bonus at 5. Does not rest. */
export function levelUp(hero: Hero, levelCap = 5): LevelUpResult | null {
  if (hero.level >= levelCap) return null;
  const cls = getClass(hero.classId);
  const before = { prof: prof(hero), slots: maxSlots(hero) };
  hero.level++;
  const hpGain = Math.max(1, Math.floor(cls.hitDie / 2) + 1 + mod(hero, 'con') + passive(hero).hp);
  hero.maxHp += hpGain;
  hero.hp += hpGain;
  const result: LevelUpResult = {
    level: hero.level,
    hpGain,
    newFeatures: cls.unlocks?.[String(hero.level)] ?? [],
    profUp: prof(hero) > before.prof,
    newSlots: maxSlots(hero) - before.slots,
  };
  if (hero.level === 4) {
    // Ability Score Improvement: +2 to the class's main ability.
    const main = (Object.keys(cls.array) as Ability[]).reduce((a, b) => (cls.array[b] > cls.array[a] ? b : a));
    hero.abilities[main] = Math.min(20, hero.abilities[main] + 2);
    result.abilityUp = { ability: main, amount: 2 };
  }
  for (const f of result.newFeatures) if (!f.passive) hero.uses[f.id] = f.uses;
  hero.slots += result.newSlots;
  return result;
}

export const courageOf = (hero: Hero): number => hero.courage ?? 0;

/** A failed roll gives a courage token (up to 3). Returns true if one was gained. */
export function earnCourage(hero: Hero): boolean {
  if (courageOf(hero) >= MAX_COURAGE) return false;
  hero.courage = courageOf(hero) + 1;
  return true;
}

/** Spend a token to roll with advantage. Does nothing if the roll already has advantage. */
export function spendCourage(hero: Hero, spec: { adv: string[] }): boolean {
  if (courageOf(hero) < 1 || spec.adv.length) return false;
  hero.courage = courageOf(hero) - 1;
  spec.adv.push('adv.courage');
  return true;
}

/** Give one token to a friend who has room. */
export function giveCourage(from: Hero, to: Hero): boolean {
  if (from === to || courageOf(from) < 1 || courageOf(to) >= MAX_COURAGE) return false;
  from.courage = courageOf(from) - 1;
  to.courage = courageOf(to) + 1;
  return true;
}

export function removeItem(hero: Hero, item: ItemId): void {
  const i = hero.items.indexOf(item);
  if (i >= 0) hero.items.splice(i, 1);
}

/** A correct quiz answer. 5 stars turn into Heroic Inspiration (you can hold one). */
export function awardStar(hero: Hero): boolean {
  hero.stars++;
  if (hero.stars >= STARS_PER_INSPIRATION && hero.inspiration < 1) {
    hero.stars -= STARS_PER_INSPIRATION;
    hero.inspiration = 1;
    return true;
  }
  hero.stars = Math.min(hero.stars, STARS_PER_INSPIRATION);
  return false;
}

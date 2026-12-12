import { parseDice, rollDamage } from './dice';
import type { Rng } from './rng';
import type { Hero, Skill } from './types';

/**
 * Effect blocks: a trigger, a condition and a list of actions. Species, class powers and monsters are
 * described with these in data, so a new pack can add "Cyborg: shrugs off the first hit" without new code.
 * The engine only knows the blocks below, not "goblin" or "fire".
 */
export const TRIGGERS = ['passive', 'rest', 'check', 'damageTaken', 'dropToZero', 'attackHit', 'monsterHit'] as const;
export type Trigger = (typeof TRIGGERS)[number];

export interface Condition {
  /** Which kind of roll: 'sneak', 'persuade', 'deceive', 'intimidate'... */
  action?: string;
  /** The other side has this tag (beast, undead...). */
  targetTag?: string;
  damageType?: string;
  /** Damage is at least this much. */
  minDamage?: number;
  /** The attack had advantage. */
  advantage?: boolean;
  /** A friend stands in the same row. */
  ally?: boolean;
  /** True if any of these holds (instead of all of the fields above). */
  any?: Condition[];
}

export type EffectAction =
  | { adv: string }
  | { lucky: true }
  | { skill: Skill }
  | { hp: number }
  | { resource: { id: string; amount: number | 'prof' } }
  | { inspiration: number }
  | { immune: true }
  | { halve: true }
  /** Cut incoming damage by dice plus an ability modifier, e.g. "1d12+con". */
  | { reduce: string }
  | { setHp: number }
  | { addDamage: string }
  | { extraDamage: { amount: number; type: string } }
  | { grantAction: string }
  | { log: string };

export interface Effect {
  id: string;
  on: Trigger;
  when?: Condition;
  /** Spends one of the owner's uses (hero.uses[key]); needs at least one left. */
  uses?: string;
  /** Only once per round per owner. */
  once?: 'round';
  do: EffectAction[];
}

export interface EffectContext {
  action?: string;
  targetTags?: string[];
  damageType?: string;
  damage?: number;
  advantage?: boolean;
  ally?: boolean;
  crit?: boolean;
  rng?: Rng;
  /** Keys of "once per round" effects already used (owner id + effect id). Shared by the caller across the round. */
  used?: string[];
}

export interface EffectResult {
  adv: string[];
  lucky: boolean;
  skills: Skill[];
  hp: number;
  resources: Record<string, number>;
  inspiration: number;
  immune: boolean;
  halve: boolean;
  reduce: number;
  setHp?: number;
  addDamage: string[];
  extraDamage: { amount: number; type: string }[];
  actions: string[];
  logs: { key: string; params: Record<string, string | number> }[];
  fired: string[];
}

export const emptyResult = (): EffectResult => ({
  adv: [], lucky: false, skills: [], hp: 0, resources: {}, inspiration: 0, immune: false, halve: false, reduce: 0,
  addDamage: [], extraDamage: [], actions: [], logs: [], fired: [],
});

export function conditionHolds(c: Condition | undefined, ctx: EffectContext): boolean {
  if (!c) return true;
  if (c.any) return c.any.some((x) => conditionHolds(x, ctx));
  if (c.action !== undefined && c.action !== ctx.action) return false;
  if (c.targetTag !== undefined && !ctx.targetTags?.includes(c.targetTag)) return false;
  if (c.damageType !== undefined && c.damageType !== ctx.damageType) return false;
  if (c.minDamage !== undefined && (ctx.damage ?? 0) < c.minDamage) return false;
  if (c.advantage !== undefined && !!ctx.advantage !== c.advantage) return false;
  if (c.ally !== undefined && !!ctx.ally !== c.ally) return false;
  return true;
}

const abilityMod = (score: number) => Math.floor((score - 10) / 2);

/** "1d12+con" → a number. Dice are rolled, an ability name adds that modifier (owner = the hero). */
function rollReduce(spec: string, owner: Hero | undefined, rng: Rng | undefined): number {
  const [dice, ab] = spec.split('+');
  const base = rng && parseDice(dice) ? rollDamage(dice, rng) : 0;
  const bonus = ab && owner ? abilityMod(owner.abilities[ab as keyof Hero['abilities']] ?? 10) : 0;
  return Math.max(0, base + bonus);
}

/**
 * Runs every effect on `trigger` whose condition holds and collects what they do.
 * `owner` is the hero carrying the effects (undefined for a monster); it pays for `uses` and gets named in logs.
 */
export function runEffects(effects: Effect[], trigger: Trigger, ctx: EffectContext = {}, owner?: Hero, ownerName = owner?.name ?? ''): EffectResult {
  const out = emptyResult();
  for (const e of effects) {
    if (e.on !== trigger || !conditionHolds(e.when, ctx)) continue;
    const onceKey = `${owner?.id ?? ownerName}:${e.id}`;
    if (e.once === 'round' && ctx.used?.includes(onceKey)) continue;
    if (e.uses) {
      if (!owner || (owner.uses[e.uses] ?? 0) <= 0) continue;
      owner.uses[e.uses]--;
    }
    if (e.once === 'round') ctx.used?.push(onceKey);
    out.fired.push(e.id);
    for (const a of e.do) {
      if ('adv' in a) out.adv.push(a.adv);
      else if ('lucky' in a) out.lucky = true;
      else if ('skill' in a) out.skills.push(a.skill);
      else if ('hp' in a) out.hp += a.hp;
      else if ('resource' in a) out.resources[a.resource.id] = (out.resources[a.resource.id] ?? 0) + (a.resource.amount === 'prof' ? profFor(owner) : a.resource.amount);
      else if ('inspiration' in a) out.inspiration += a.inspiration;
      else if ('immune' in a) out.immune = true;
      else if ('halve' in a) out.halve = true;
      else if ('reduce' in a) out.reduce += rollReduce(a.reduce, owner, ctx.rng);
      else if ('setHp' in a) out.setHp = a.setHp;
      else if ('addDamage' in a) out.addDamage.push(a.addDamage);
      else if ('extraDamage' in a) out.extraDamage.push(a.extraDamage);
      else if ('grantAction' in a) out.actions.push(a.grantAction);
      else if ('log' in a) out.logs.push({ key: a.log, params: { hero: ownerName, n: out.reduce } });
    }
  }
  return out;
}

const profFor = (hero?: Hero): number => ((hero?.level ?? 1) >= 5 ? 3 : 2);

export const EFFECT_ACTIONS = ['adv', 'lucky', 'skill', 'hp', 'resource', 'inspiration', 'immune', 'halve', 'reduce', 'setHp', 'addDamage', 'extraDamage', 'grantAction', 'log'];

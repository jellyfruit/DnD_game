import type { Rng } from './rng';

export interface Modifier {
  /** i18n key for the modifier's label, e.g. 'stat.str'. */
  key: string;
  icon: string;
  value: number;
}

/** An extra die added after the d20, e.g. Bless (d4) or Bardic Inspiration (d6). */
export interface BonusDie {
  key: string;
  icon: string;
  sides: number;
}

export interface CheckSpec {
  /** What the roll is for (i18n key, e.g. 'action.attack'). */
  actionKey: string;
  /** DC or AC to meet or beat. */
  target: number;
  mods: Modifier[];
  /** i18n keys saying why the roll has advantage / disadvantage. */
  adv: string[];
  dis: string[];
  bonusDice: BonusDie[];
  /** Halfling Lucky: a natural 1 is rolled again. */
  lucky?: boolean;
  /** An attack roll: a natural 20 is a critical hit. */
  attack?: boolean;
  /** A saving throw (shown with its proper name from tier 2). */
  save?: boolean;
}

export type RollKind = 'adv' | 'dis' | 'normal';

export interface CheckResult {
  /** The d20(s) rolled. With advantage or disadvantage there are two. */
  rolls: number[];
  /** The d20 that counts. */
  d20: number;
  kind: RollKind;
  bonus: { key: string; icon: string; sides: number; value: number }[];
  total: number;
  success: boolean;
  /** Natural 20. Always succeeds; on an attack it is a critical hit. */
  nat20: boolean;
  /** Natural 1. Always fails (funny, no penalty). */
  nat1: boolean;
  /** Halfling Lucky is waiting to reroll this 1. */
  luckyPending?: boolean;
}

export const newSpec = (actionKey: string, target: number, mods: Modifier[] = []): CheckSpec => ({
  actionKey, target, mods, adv: [], dis: [], bonusDice: [],
});

export function rollKind(spec: CheckSpec): RollKind {
  if (spec.adv.length && spec.dis.length) return 'normal';
  if (spec.adv.length) return 'adv';
  if (spec.dis.length) return 'dis';
  return 'normal';
}

/** How many d20s the player rolls for this check. */
export const d20Count = (spec: CheckSpec): number => (rollKind(spec) === 'normal' ? 1 : 2);

export const rollD20 = (rng: Rng): number => rng.int(1, 20);

export function modTotal(spec: CheckSpec): number {
  return spec.mods.reduce((sum, m) => sum + m.value, 0);
}

/** Roll "NdM" or "NdM+K" and return the total. A critical hit doubles the dice, not the bonus. */
export function rollDamage(expr: string, rng: Rng, crit = false): number {
  const { n, sides, plus } = parseDice(expr);
  let total = plus;
  for (let i = 0; i < n * (crit ? 2 : 1); i++) total += rng.int(1, sides);
  return Math.max(0, total);
}

export function parseDice(expr: string): { n: number; sides: number; plus: number } {
  const m = /^(\d+)d(\d+)(?:\+(\d+))?$/.exec(expr.trim());
  if (!m) throw new Error(`Bad dice expression: ${expr}`);
  return { n: Number(m[1]), sides: Number(m[2]), plus: Number(m[3] ?? 0) };
}

/** Average damage of a dice expression (for sizing monster hit points). */
export function avgDice(expr: string): number {
  const { n, sides, plus } = parseDice(expr);
  return (n * (sides + 1)) / 2 + plus;
}

/**
 * Work out a check from the d20(s) rolled. `rolls` has one d20, or two for advantage / disadvantage.
 * Bonus dice are rolled here (physical-dice players only roll the d20).
 */
export function evaluateCheck(spec: CheckSpec, rolls: number[], rng: Rng, bonusRolls?: number[]): CheckResult {
  const kind = rollKind(spec);
  const d20 = kind === 'adv' ? Math.max(...rolls) : kind === 'dis' ? Math.min(...rolls) : rolls[0];
  const bonus = spec.bonusDice.map((b, i) => ({ ...b, value: bonusRolls?.[i] ?? rng.int(1, b.sides) }));
  const total = d20 + modTotal(spec) + bonus.reduce((s, b) => s + b.value, 0);
  const nat20 = d20 === 20;
  const nat1 = d20 === 1;
  const success = nat20 || (!nat1 && total >= spec.target);
  return { rolls, d20, kind, bonus, total, success, nat20, nat1, luckyPending: nat1 && !!spec.lucky };
}

/** Chance (0–1) of meeting `target` with d20 + bonus, counting natural 20 / 1. Ignores advantage. */
export function successChance(bonus: number, target: number): number {
  let hits = 0;
  for (let d = 1; d <= 20; d++) if (d === 20 || (d !== 1 && d + bonus >= target)) hits++;
  return hits / 20;
}

import { mod } from './character';
import type { Hero } from './types';

/**
 * Rule tiers: the rules grow with the party's level.
 * Tier 1 (level 1-2): d20 basics. Tier 2 (3-4): initiative, Bonus Action, proper names. Tier 3 (5): Big Move.
 */
export type RuleTier = 1 | 2 | 3;

export function rulesTier(heroes: Hero[]): RuleTier {
  if (!heroes.length) return 1;
  const lowest = Math.min(...heroes.map((h) => h.level));
  return lowest >= 5 ? 3 : lowest >= 3 ? 2 : 1;
}

/** Initiative is for elite and boss fights, from tier 2, unless the "team turns" setting is on. */
export function usesInitiative(heroes: Hero[], kind: 'minion' | 'elite' | 'boss', teamTurns: boolean): boolean {
  return !teamTurns && kind !== 'minion' && rulesTier(heroes) >= 2;
}

/** The monster's initiative bonus (monsters have no Dexterity score in this game). */
export const MONSTER_INIT_BONUS = { elite: 1, boss: 2 } as const;

export const initiativeBonus = (hero: Hero): number => mod(hero, 'dex');

// ---------------------------------------------------------------- rule cards

/** A new rule, taught one at a time and read aloud by a grown-up. Text keys: rulecard.<id>.icon/title/rule/example. */
export interface RuleCard {
  id: string;
  /** Lowest party level that unlocks the card. */
  minLevel: number;
}

export const RULE_CARDS: RuleCard[] = [
  { id: 'initiative', minLevel: 3 },
  { id: 'bonus', minLevel: 4 },
  { id: 'bigmove', minLevel: 5 },
];

export const cardFlag = (id: string) => `rulecard:${id}`;

/**
 * Camp: pick the new rule card for this session (at most one) and remember it.
 * The flag stores the chapter that comes next, so that chapter's opening can remind the party.
 */
export function introduceRuleCard(flags: Record<string, boolean | number | string>, heroes: Hero[], nextChapter: number): RuleCard | null {
  if (!heroes.length) return null;
  const lowest = Math.min(...heroes.map((h) => h.level));
  const card = RULE_CARDS.find((c) => lowest >= c.minLevel && flags[cardFlag(c.id)] === undefined);
  if (!card) return null;
  flags[cardFlag(card.id)] = nextChapter;
  return card;
}

/** The card to remind the party of when this chapter opens. */
export function reminderCard(flags: Record<string, boolean | number | string>, chapter: number): RuleCard | null {
  return RULE_CARDS.find((c) => flags[cardFlag(c.id)] === chapter) ?? null;
}

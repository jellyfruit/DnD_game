import type { MonsterData } from '../engine/cartridge/types';
import type { MonsterState } from '../engine/core';
import { DEFAULT_HEAL } from '../engine/core/monsterTurn';
import { currentIntent } from '../engine/systems/monster';

export type IntentShown = {
  /** attack, charge, guard, heal, special, or heavy (a queued charge). */
  type: string;
  amount?: number;
  /** Who it aims at; null when it aims at no one (guard, heal, charge wind-up) or has no target. */
  targetId: string | null;
  stunned: boolean;
  text?: string;
};

const AIMED = ['attack', 'heavy', 'special'];

/** What the monster card shows as the next move, with the same numbers the engine will use (monsterTurn.ts). */
export function intentView(monster: MonsterState, data: MonsterData): IntentShown {
  const intent = currentIntent(monster, data);
  const amount =
    intent.type === 'attack'
      ? (intent.amount ?? data.damage)
      : intent.type === 'heavy'
        ? intent.amount
        : intent.type === 'charge'
          ? (intent.amount ?? data.damage * 2)
          : intent.type === 'heal'
            ? (intent.amount ?? DEFAULT_HEAL)
            : undefined;
  return {
    type: intent.type,
    ...(amount !== undefined ? { amount } : {}),
    targetId: AIMED.includes(intent.type) ? monster.targetId : null,
    stunned: monster.stunned,
    ...(intent.text !== undefined ? { text: intent.text } : {}),
  };
}

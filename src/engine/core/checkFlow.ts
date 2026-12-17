import type { Cartridge } from '../cartridge/types';
import type { CheckInput, CheckResult } from '../rules/check';
import { skillOf } from '../systems/skills';
import type { Outcome } from './combatContext';
import type { GameEvent } from './events';
import type { CheckContext, GameState, RerollSource } from './state';

/** What happens once a check has its final result. */
export type Continue = (
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  context: CheckContext,
  result: CheckResult,
  events: GameEvent[],
) => Outcome;

export const REROLL_SKILL_COST = 1;

export function rerollItemOf(bag: string[], items: Cartridge['byId']['items']): string | undefined {
  return bag.find((id) => items[id]?.reroll === true);
}

/** Ways the player could reroll a failed check right now. */
export function rerollSources(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  result: CheckResult,
): RerollSource[] {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || result.success || result.rerolled) return [];
  const sources: RerollSource[] = [];
  if (skillOf(player, cartridge)?.id === 'reroll_or_hint' && player.energy >= REROLL_SKILL_COST) {
    sources.push('skill');
  }
  if (rerollItemOf(player.bag, cartridge.byId.items) !== undefined) sources.push('item');
  return sources;
}

/**
 * Every consumer calls this between the roll and its continuation: after a failed check
 * the roller may be offered a reroll, in which case the game waits in `rerollOffer`.
 */
export function settleCheck(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  context: CheckContext,
  input: CheckInput,
  result: CheckResult,
  events: GameEvent[],
  next: Continue,
): Outcome {
  const sources = rerollSources(state, cartridge, playerId, result);
  if (sources.length === 0) return next(state, cartridge, playerId, context, result, events);
  return {
    state: { ...state, rerollOffer: { playerId, context, input, result, sources } },
    events: [...events, { type: 'rerollOffered', playerId, sources }],
  };
}

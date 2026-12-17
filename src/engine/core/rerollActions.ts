import type { Cartridge } from '../cartridge/types';
import { rerollCheck } from '../rules/check';
import { diceFor, rngAfter } from '../systems/checkPipeline';
import { continueCheck } from './checkContinue';
import { REROLL_SKILL_COST, rerollItemOf } from './checkFlow';
import { type Outcome, reject } from './combatContext';
import type { GameState, Player, RerollSource } from './state';

/** Pay for a reroll; null when the player cannot. */
function pay(player: Player, source: RerollSource, cartridge: Cartridge): Player | null {
  if (source === 'skill') {
    return player.energy >= REROLL_SKILL_COST
      ? { ...player, energy: player.energy - REROLL_SKILL_COST }
      : null;
  }
  const item = rerollItemOf(player.bag, cartridge.byId.items);
  if (item === undefined) return null;
  const at = player.bag.indexOf(item);
  return { ...player, bag: player.bag.filter((_, i) => i !== at) };
}

/** Pay (1 energy or one reroll item), reroll keeping the higher die, then continue. */
export function reroll(
  state: GameState,
  cartridge: Cartridge,
  source: RerollSource,
  rolls: number[] | undefined,
): Outcome {
  const offer = state.rerollOffer;
  if (!offer?.sources.includes(source)) return reject('notAllowedNow');
  const player = state.players.find((p) => p.id === offer.playerId);
  const paid = player && pay(player, source, cartridge);
  if (!paid) return reject(source === 'skill' ? 'noEnergy' : 'noItem');
  const dice = diceFor(state, rolls);
  const out = rerollCheck(offer.result, offer.input, dice);
  if ('error' in out) return reject(out.error);
  const next: GameState = {
    ...state,
    rng: rngAfter(state, out.dice),
    rerollOffer: null,
    players: state.players.map((p) => (p.id === paid.id ? paid : p)),
  };
  return continueCheck(next, cartridge, offer.playerId, offer.context, out.result, [
    { type: 'rerolled', playerId: offer.playerId, source, result: out.result },
  ]);
}

/** Keep the original result and carry on. */
export function declineReroll(state: GameState, cartridge: Cartridge): Outcome {
  const offer = state.rerollOffer;
  if (!offer) return reject('notAllowedNow');
  return continueCheck(
    { ...state, rerollOffer: null },
    cartridge,
    offer.playerId,
    offer.context,
    offer.result,
    [{ type: 'rerollDeclined', playerId: offer.playerId }],
  );
}

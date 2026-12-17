import type { Cartridge } from '../cartridge/types';
import { actorOf, isRejected, patchPlayer, tileTarget } from './actor';
import { type Outcome, reject } from './combatContext';
import type { GameState } from './state';

export const CHEER_COST = 1;
export const CHEER_PRESENCE = 3;
const PRESENCE_SLOT = 3;

/** EXPLORE free action: a conscious ally on the tile gets inspired; strong presence adds +1. */
export function cheer(state: GameState, cartridge: Cartridge, targetId: string): Outcome {
  const who = actorOf(state, cartridge);
  if (isRejected(who)) return who;
  const { player } = who;
  const target = tileTarget(state, player, targetId, false);
  if (isRejected(target)) return target;
  if (player.energy < CHEER_COST) return reject('noEnergy');
  const bonus = (player.stats[PRESENCE_SLOT] ?? 0) >= CHEER_PRESENCE ? 1 : 0;
  let next = patchPlayer(state, player.id, (p) => ({ ...p, energy: p.energy - CHEER_COST }));
  next = patchPlayer(next, target.id, (p) => ({
    ...p,
    inspired: { bonus: Math.max(p.inspired?.bonus ?? 0, bonus) },
  }));
  return { state: next, events: [{ type: 'cheered', playerId: player.id, targetId: target.id }] };
}

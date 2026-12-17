import type { Cartridge } from '../cartridge/types';
import { advanceQueue } from './attack';
import {
  type Fight,
  fightOf,
  type Outcome,
  participate,
  type Rejected,
  readyFight,
  reject,
  withMonster,
} from './combatContext';
import type { GameEvent } from './events';
import type { GameState, Player } from './state';

export type Actor = { player: Player; fight: Fight | null };

/**
 * Who acts: in a monster fight the front of the queue (their action), in EXPLORE the
 * active player (a free action). Anything else is not allowed now.
 */
export function actorOf(state: GameState, cartridge: Cartridge): Actor | Rejected {
  if (state.phase === 'ENCOUNTER') {
    const fight = readyFight(state, cartridge);
    const player = state.players.find((p) => p.id === fight?.enc.queue[0]);
    return fight && player ? { player, fight } : reject('notAllowedNow');
  }
  const player = state.players[state.turn.current];
  if (state.phase !== 'EXPLORE' || state.turn.koNotice || !player) return reject('notAllowedNow');
  return { player, fight: null };
}

export const isRejected = (x: Actor | Player | Rejected): x is Rejected => 'rejected' in x;

/** A conscious player on the actor's tile (the actor too when `allowSelf`). */
export function tileTarget(
  state: GameState,
  actor: Player,
  targetId: string | undefined,
  allowSelf: boolean,
): Player | Rejected {
  const target = state.players.find((p) => p.id === (targetId ?? (allowSelf ? actor.id : '')));
  if (!target || (!allowSelf && target.id === actor.id)) return reject('targetNotFound');
  if (target.ko) return reject('targetKnockedOut');
  if (target.position.row !== actor.position.row || target.position.col !== actor.position.col) {
    return reject('notSameCell');
  }
  return target;
}

export const patchPlayer = (state: GameState, id: string, f: (p: Player) => Player): GameState => ({
  ...state,
  players: state.players.map((p) => (p.id === id ? f(p) : p)),
});

/** End of an action: in a fight the actor takes part and the queue moves on; in EXPLORE nothing more. */
export function completeAction(
  state: GameState,
  cartridge: Cartridge,
  inFight: boolean,
  actorId: string,
  events: GameEvent[],
): Outcome {
  if (!inFight) return { state, events };
  const fight = fightOf(state, cartridge);
  if (!fight) return { state, events };
  const marked = withMonster(state, fight, participate(fight.monster, actorId));
  return advanceQueue(marked, cartridge, events);
}

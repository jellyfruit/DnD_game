import { levelUp, nextLevelUp, statBlocked } from '../systems/level';
import type { Action } from './actions';
import { patchPlayer } from './actor';
import type { Outcome } from './combatContext';
import type { GameState } from './state';

const reject = (code: string): Outcome => ({ rejected: { code } });

/** The level-up choice (C6): +2 max health or +1 to one stat (max 4). Null when not one. */
export function applyLevelAction(state: GameState, action: Action): Outcome | null {
  if (action.type !== 'levelUp') return null;
  const who = nextLevelUp(state);
  if (!who || who.id !== action.playerId) return reject('notAllowedNow');
  if (statBlocked(who, action.pick)) return reject('statMax');
  const next = levelUp(who, action.pick);
  return {
    state: patchPlayer(state, who.id, () => next),
    events: [{ type: 'leveledUp', playerId: who.id, level: next.level, pick: action.pick }],
  };
}

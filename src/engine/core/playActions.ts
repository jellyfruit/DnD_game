import type { Cartridge } from '../cartridge/types';
import type { Action } from './actions';
import { breath } from './breath';
import type { Outcome } from './combatContext';
import { resolveEvent } from './eventActions';
import { useItem } from './itemActions';
import { pacify } from './pacify';
import { replayPuzzle, rollClue, submitAnswer, usePuzzleHint } from './puzzleActions';
import { declineReroll, reroll } from './rerollActions';
import { useSkill } from './skillActions';
import type { GameState } from './state';

/** Skills, race breath, pacify, consumables, events and the reroll offer. Null when not one. */
export function applyPlayAction(
  state: GameState,
  action: Action,
  cartridge: Cartridge,
): Outcome | null {
  switch (action.type) {
    case 'useSkill':
      return useSkill(state, cartridge, action.targetId, action.rolls);
    case 'breath':
      return breath(state, cartridge);
    case 'pacify':
      return pacify(state, cartridge, action.rolls);
    case 'useItem':
      return useItem(state, cartridge, action.itemId, action.targetId);
    case 'resolveEvent':
      return resolveEvent(state, cartridge, action.rolls);
    case 'rollClue':
      return rollClue(state, cartridge, action.rolls);
    case 'submitAnswer':
      return submitAnswer(state, cartridge, action.answer);
    case 'replayPuzzle':
      return replayPuzzle(state, cartridge);
    case 'usePuzzleHint':
      return usePuzzleHint(state, cartridge);
    case 'reroll':
      return reroll(state, cartridge, action.source, action.rolls);
    case 'declineReroll':
      return declineReroll(state, cartridge);
    default:
      return null;
  }
}

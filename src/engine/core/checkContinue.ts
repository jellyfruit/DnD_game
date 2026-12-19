import type { Cartridge } from '../cartridge/types';
import type { CheckResult } from '../rules/check';
import { continueAttack } from './attack';
import { continueBreach } from './breach';
import type { Outcome } from './combatContext';
import { continueEvent } from './eventActions';
import type { GameEvent } from './events';
import { continueDodge } from './monsterTurn';
import { continuePacify } from './pacify';
import { continueClue } from './puzzleActions';
import type { CheckContext, GameState } from './state';

/** Resume the consumer that rolled a check, now that its result is final. */
export function continueCheck(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  context: CheckContext,
  result: CheckResult,
  events: GameEvent[],
): Outcome {
  switch (context.kind) {
    case 'attack':
    case 'skill':
      return continueAttack(state, cartridge, playerId, context, result, events);
    case 'dodge':
      return continueDodge(state, cartridge, playerId, context, result, events);
    case 'pacify':
      return continuePacify(state, cartridge, playerId, context, result, events);
    case 'event':
      return continueEvent(state, cartridge, playerId, context, result, events);
    case 'puzzleClue':
      return continueClue(state, cartridge, playerId, context, result, events);
    case 'breach':
      return continueBreach(state, cartridge, playerId, context, result, events);
  }
}

import type { Cartridge } from '../cartridge/types';
import { firstIncompleteSlot } from '../systems/party';
import type { Action } from './actions';
import { LEGAL_ACTIONS } from './fsm';
import type { GameState } from './state';

export type AvailableAction = { type: Action['type']; enabled: boolean; reason?: string };

export function getAvailableActions(state: GameState, _cartridge: Cartridge): AvailableAction[] {
  return LEGAL_ACTIONS[state.phase].map((type): AvailableAction => {
    if (type === 'startAdventure' && firstIncompleteSlot(state.setup ?? []) >= 0) {
      return { type, enabled: false, reason: 'setupIncomplete' };
    }
    return { type, enabled: true };
  });
}

import type { Cartridge } from '../cartridge/types';
import { firstIncompleteSlot } from '../systems/party';
import type { Action } from './actions';
import { LEGAL_ACTIONS } from './fsm';
import type { GameState } from './state';

export type AvailableAction = {
  type: Action['type'];
  enabled: boolean;
  reason?: string;
  targetId?: string;
};

function exploreActions(state: GameState): AvailableAction[] {
  const active = state.players[state.turn.current];
  const list: AvailableAction[] = [{ type: 'setDiceMode', enabled: true }];
  if (state.turn.koNotice) {
    return [
      { type: 'endTurn', enabled: false, reason: 'acknowledgeFirst' },
      { type: 'acknowledgeKo', enabled: true },
      ...list,
    ];
  }
  const rescues = state.players
    .filter(
      (p) =>
        active &&
        p.id !== active.id &&
        p.ko &&
        p.position.row === active.position.row &&
        p.position.col === active.position.col,
    )
    .map(
      (p): AvailableAction => ({
        type: 'rescue',
        enabled: true,
        targetId: p.id,
      }),
    );
  return [{ type: 'endTurn', enabled: true }, ...rescues, ...list];
}

export function getAvailableActions(state: GameState, _cartridge: Cartridge): AvailableAction[] {
  if (state.phase === 'EXPLORE') return exploreActions(state);
  return LEGAL_ACTIONS[state.phase].map((type): AvailableAction => {
    if (type === 'startAdventure' && firstIncompleteSlot(state.setup ?? []) >= 0) {
      return { type, enabled: false, reason: 'setupIncomplete' };
    }
    return { type, enabled: true };
  });
}

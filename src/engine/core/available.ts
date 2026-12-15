import type { Cartridge } from '../cartridge/types';
import type { Dir } from '../systems/grid';
import { firstIncompleteSlot } from '../systems/party';
import type { Action } from './actions';
import { combatActions, engageActions } from './availableCombat';
import { mapExploreActions, previewActionsList } from './availableMap';
import { liveBossTile } from './combatContext';
import { LEGAL_ACTIONS } from './fsm';
import type { Cell, GameState } from './state';

export type AvailableAction = {
  type: Action['type'];
  enabled: boolean;
  reason?: string;
  targetId?: string;
  playerId?: string;
  need?: number;
  targetCell?: Cell;
  dir?: Dir;
};

function exploreActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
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
  const onBoss = liveBossTile(state, cartridge) !== null;
  return [
    { type: 'endTurn', enabled: true },
    ...rescues,
    ...(onBoss ? engageActions() : mapExploreActions(state, cartridge)),
    ...list,
  ];
}

export function getAvailableActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  if (state.phase === 'EXPLORE') return exploreActions(state, cartridge);
  if (state.phase === 'TILE_PREVIEW') {
    return [...previewActionsList(state), { type: 'setDiceMode', enabled: true }];
  }
  if (state.phase === 'ENCOUNTER') return combatActions(state, cartridge);
  return LEGAL_ACTIONS[state.phase].map((type): AvailableAction => {
    if (type === 'startAdventure' && firstIncompleteSlot(state.setup ?? []) >= 0) {
      return { type, enabled: false, reason: 'setupIncomplete' };
    }
    return { type, enabled: true };
  });
}

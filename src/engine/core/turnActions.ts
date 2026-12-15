import type { Cartridge } from '../cartridge/types';
import { RESCUE_HEALTH, startTurn } from '../systems/turns';
import type { Action } from './actions';
import type { GameEvent } from './events';
import type { Rejection } from './setup';
import type { GameState } from './state';

export type TurnOutcome = { state: GameState; events: GameEvent[] } | { rejected: Rejection };

export function passTurn(state: GameState, cartridge: Cartridge): TurnOutcome {
  const active = state.players[state.turn.current];
  if (!active) return { rejected: { code: 'notAllowedNow' } };
  const next = (state.turn.current + 1) % state.players.length;
  const round = next === 0 ? state.turn.round + 1 : state.turn.round;
  const begun = startTurn({ ...state, turn: { ...state.turn, round } }, next, cartridge);
  return {
    state: begun.state,
    events: [{ type: 'turnEnded', playerId: active.id }, ...begun.events],
  };
}

export function applyTurnAction(
  state: GameState,
  action: Action,
  cartridge: Cartridge,
): TurnOutcome | null {
  const { koNotice } = state.turn;
  switch (action.type) {
    case 'endTurn':
      if (koNotice) return { rejected: { code: 'acknowledgeFirst' } };
      return passTurn(state, cartridge);
    case 'acknowledgeKo':
      if (!koNotice) return { rejected: { code: 'nothingToAcknowledge' } };
      return passTurn(state, cartridge);
    case 'rescue': {
      if (koNotice) return { rejected: { code: 'acknowledgeFirst' } };
      const active = state.players[state.turn.current];
      const idx = state.players.findIndex((p) => p.id === action.targetId);
      const target = state.players[idx];
      if (!active || !target || target.id === active.id)
        return { rejected: { code: 'targetNotFound' } };
      if (!target.ko) return { rejected: { code: 'targetNotKnockedOut' } };
      if (
        target.position.row !== active.position.row ||
        target.position.col !== active.position.col
      )
        return { rejected: { code: 'notSameCell' } };
      const revived = {
        ...target,
        ko: null,
        health: Math.min(RESCUE_HEALTH, target.maxHealth),
      };
      return {
        state: {
          ...state,
          players: state.players.map((p, i) => (i === idx ? revived : p)),
        },
        events: [{ type: 'rescued', playerId: active.id, targetId: target.id }],
      };
    }
    default:
      return null;
  }
}

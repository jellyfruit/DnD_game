import type { Cartridge } from '../cartridge/types';
import type { GameEvent } from '../core/events';
import type { GameState, Player } from '../core/state';
import { campCell } from './map';

export const MOVES_PER_TURN = 3;
export const KO_TURNS = 2;
export const KO_RETURN_HEALTH = 6;
export const RESCUE_HEALTH = 4;

export type Step = { state: GameState; events: GameEvent[] };

const withPlayer = (state: GameState, index: number, player: Player): GameState => ({
  ...state,
  players: state.players.map((p, i) => (i === index ? player : p)),
});

/** Start of turn for player `index`, including the knock-out countdown. */
export function startTurn(state: GameState, index: number, cartridge: Cartridge): Step {
  const player = state.players[index];
  if (!player) return { state, events: [] };
  const events: GameEvent[] = [
    { type: 'turnStarted', playerId: player.id, round: state.turn.round },
  ];
  const turn = {
    ...state.turn,
    current: index,
    movesLeft: MOVES_PER_TURN,
    koNotice: false,
    lastCell: null,
  };
  if (player.ko && player.ko.turnsRemaining > 1) {
    const turnsRemaining = player.ko.turnsRemaining - 1;
    events.push({ type: 'koTurnSkipped', playerId: player.id, turnsRemaining });
    return {
      state: withPlayer({ ...state, turn: { ...turn, movesLeft: 0, koNotice: true } }, index, {
        ...player,
        ko: { turnsRemaining },
      }),
      events,
    };
  }
  if (player.ko) {
    events.push({ type: 'returnedToCamp', playerId: player.id });
    const back: Player = {
      ...player,
      ko: null,
      health: Math.min(KO_RETURN_HEALTH, player.maxHealth),
      position: campCell(cartridge),
    };
    return { state: withPlayer({ ...state, turn }, index, back), events };
  }
  return { state: { ...state, turn }, events };
}

/** Knock a player out; DEFEAT when every player is knocked out. */
export function knockOut(state: GameState, playerId: string): Step {
  const index = state.players.findIndex((p) => p.id === playerId);
  const player = state.players[index];
  if (!player) return { state, events: [] };
  const events: GameEvent[] = [{ type: 'knockedOut', playerId }];
  let next = withPlayer(state, index, {
    ...player,
    health: 0,
    ko: { turnsRemaining: KO_TURNS },
  });
  if (next.players.every((p) => p.ko)) {
    events.push({ type: 'phaseChanged', from: next.phase, to: 'DEFEAT' });
    next = { ...next, phase: 'DEFEAT' };
  }
  return { state: next, events };
}

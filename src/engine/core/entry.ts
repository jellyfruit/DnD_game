import type { GameEvent } from './events';
import type { Cell, GameState, Phase, PlacedTile } from './state';

/** Put the active player on `tile` (having stood on `lastCell`); start an encounter if one waits. */
export function enterTile(
  state: GameState,
  from: Phase,
  tile: PlacedTile,
  lastCell: Cell,
  movesLeft: number,
): { state: GameState; events: GameEvent[] } {
  const players = state.players.map((p, i) =>
    i === state.turn.current ? { ...p, position: tile.cell } : p,
  );
  const base: GameState = {
    ...state,
    players,
    turn: { ...state.turn, lastCell, movesLeft },
  };
  if (tile.encounterId && !tile.resolved) {
    return {
      state: {
        ...base,
        phase: 'ENCOUNTER',
        turn: { ...base.turn, movesLeft: 0 },
        encounter: { cell: tile.cell, encounterId: tile.encounterId },
      },
      events: [
        { type: 'encounterStarted', cell: tile.cell, encounterId: tile.encounterId },
        { type: 'phaseChanged', from, to: 'ENCOUNTER' },
      ],
    };
  }
  const events: GameEvent[] =
    from === 'EXPLORE' ? [] : [{ type: 'phaseChanged', from, to: 'EXPLORE' }];
  return { state: { ...base, phase: 'EXPLORE' }, events };
}

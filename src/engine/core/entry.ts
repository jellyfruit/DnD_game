import type { Cartridge } from '../cartridge/types';
import { monsterKind } from './combatContext';
import type { GameEvent } from './events';
import { openFight } from './round';
import type { Cell, GameState, Phase, PlacedTile } from './state';

/** Put the active player on `tile` (having stood on `lastCell`); start an encounter if one waits. */
export function enterTile(
  state: GameState,
  from: Phase,
  tile: PlacedTile,
  lastCell: Cell,
  movesLeft: number,
  cartridge: Cartridge,
): { state: GameState; events: GameEvent[] } {
  const players = state.players.map((p, i) =>
    i === state.turn.current ? { ...p, position: tile.cell, lastCell } : p,
  );
  const base: GameState = {
    ...state,
    players,
    turn: { ...state.turn, movesLeft },
  };
  if (tile.encounterId && !tile.resolved && monsterKind(tile.encounterId, cartridge)) {
    return openFight(base, cartridge, tile, from, tile.encounterId);
  }
  if (tile.encounterId && !tile.resolved) {
    return {
      state: {
        ...base,
        phase: 'ENCOUNTER',
        turn: { ...base.turn, movesLeft: 0 },
        encounter: {
          cell: tile.cell,
          encounterId: tile.encounterId,
          queue: [],
          pending: null,
          summary: null,
        },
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

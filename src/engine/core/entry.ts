import type { Cartridge } from '../cartridge/types';
import { monsterKind, withTile } from './combatContext';
import { eventOf, eventOpen } from './eventContext';
import type { GameEvent } from './events';
import { newPuzzle, puzzleOf } from './puzzleActions';
import { openFight } from './round';
import type { Cell, GameState, Phase, PlacedTile } from './state';

type Step = { state: GameState; events: GameEvent[] };

const fromEvents = (from: Phase): GameEvent[] =>
  from === 'EXPLORE' ? [] : [{ type: 'phaseChanged', from, to: 'EXPLORE' }];

/** Put the active player on `tile` (having stood on `lastCell`); start an encounter if one waits. */
export function enterTile(
  state: GameState,
  from: Phase,
  tile: PlacedTile,
  lastCell: Cell,
  movesLeft: number,
  cartridge: Cartridge,
): Step {
  const players = state.players.map((p, i) =>
    i === state.turn.current ? { ...p, position: tile.cell, lastCell } : p,
  );
  return openAt({ ...state, players, turn: { ...state.turn, movesLeft } }, from, tile, cartridge);
}

/** Start the encounter waiting on `tile`, if any; the players stay where they are. */
export function openAt(base: GameState, from: Phase, tile: PlacedTile, cartridge: Cartridge): Step {
  if (tile.encounterId && !tile.resolved && monsterKind(tile.encounterId, cartridge)) {
    return openFight(base, cartridge, tile, from, tile.encounterId);
  }
  const event = tile.resolved ? null : eventOf(tile.encounterId, cartridge);
  const active = base.players[base.turn.current];
  if (event && active && !eventOpen(event, active, base)) {
    // A condition the player does not meet: the tile counts as empty.
    const emptied = withTile(base, { ...tile, resolved: true });
    return { state: { ...emptied, phase: 'EXPLORE' }, events: fromEvents(from) };
  }
  const puzzle = tile.resolved ? null : puzzleOf(tile.encounterId, cartridge);
  const fresh = puzzle ? newPuzzle(base, puzzle, cartridge) : null;
  if (puzzle && !fresh) {
    // A puzzle type this engine does not know: the tile counts as empty.
    const emptied = withTile(base, { ...tile, resolved: true });
    return { state: { ...emptied, phase: 'EXPLORE' }, events: fromEvents(from) };
  }
  if (tile.encounterId && !tile.resolved) {
    const [run, ready] = fresh ?? [null, base];
    return {
      state: {
        ...ready,
        phase: 'ENCOUNTER',
        turn: { ...ready.turn, movesLeft: 0 },
        encounter: {
          cell: tile.cell,
          encounterId: tile.encounterId,
          queue: [],
          pending: null,
          summary: null,
          event: event ? { eventId: event.id } : null,
          ...(run ? { puzzle: run } : {}),
        },
      },
      events: [
        { type: 'encounterStarted', cell: tile.cell, encounterId: tile.encounterId },
        { type: 'phaseChanged', from, to: 'ENCOUNTER' },
      ],
    };
  }
  return { state: { ...base, phase: 'EXPLORE' }, events: fromEvents(from) };
}

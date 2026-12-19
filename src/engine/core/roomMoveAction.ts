import type { Cartridge } from '../cartridge/types';
import { cellKey } from '../systems/grid';
import { pathTo } from '../systems/path';
import { monstersNear, roomReach } from '../systems/room/walk';
import type { AvailableAction } from './available';
import type { Rejection } from './setup';
import type { Cell, GameState } from './state';
import type { TurnOutcome } from './turnActions';

const reject = (code: string): { rejected: Rejection } => ({ rejected: { code } });

/** Walk the active player to `to` on the room map (M3). Next to a live monster the walk ends. */
export function roomMove(state: GameState, cartridge: Cartridge, to: Cell): TurnOutcome {
  const player = state.players[state.turn.current];
  if (!player) return reject('notAllowedNow');
  if (state.turn.movesLeft < 1) return reject('noMovesLeft');
  const reach = roomReach(state, cartridge, player.position);
  const steps = reach.dist[cellKey(to)];
  if (steps === undefined || steps < 1) return reject('noPath');
  if (steps > state.turn.movesLeft) return reject('tooFar');
  const path = pathTo(reach, player.position, to);
  const before = path.length > 1 ? (path[path.length - 2] as Cell) : player.position;
  const stopped = monstersNear(state, to).length > 0;
  const moved: GameState = {
    ...state,
    players: state.players.map((p, i) =>
      i === state.turn.current ? { ...p, position: to, lastCell: before } : p,
    ),
    turn: { ...state.turn, movesLeft: stopped ? 0 : state.turn.movesLeft - steps },
  };
  return { state: moved, events: [{ type: 'moved', playerId: player.id, path }] };
}

/** One `move` entry per cell the active player can walk to this turn. */
export function roomMoveActions(targets: Record<string, number>): AvailableAction[] {
  return Object.keys(targets).map((key): AvailableAction => {
    const [row, col] = key.split(',').map(Number) as [number, number];
    return { type: 'move', enabled: true, targetCell: { row, col } };
  });
}

import type { Cartridge } from '../cartridge/types';
import { cellKey } from '../systems/grid';
import { explore, pathTo } from '../systems/path';
import { isRoomMode } from '../systems/room/cells';
import type { Action } from './actions';
import { breach } from './breach';
import { liveBossTile } from './combatContext';
import { enterTile } from './entry';
import { applyPreviewAction } from './previewActions';
import { roomMove } from './roomMoveAction';
import type { Rejection } from './setup';
import type { Cell, GameState } from './state';
import { useThing } from './thingActions';
import type { TurnOutcome } from './turnActions';

const reject = (code: string): { rejected: Rejection } => ({ rejected: { code } });

function move(state: GameState, cartridge: Cartridge, to: Cell): TurnOutcome {
  const player = state.players[state.turn.current];
  if (!player) return reject('notAllowedNow');
  const dest = state.map.tiles[cellKey(to)];
  if (!dest) return reject('notRevealed');
  if (state.turn.movesLeft < 1) return reject('noMovesLeft');
  const reach = explore(state, cartridge, player.position);
  const path = pathTo(reach, player.position, to);
  if (path.length < 1) return reject('noPath');
  if (path.length > state.turn.movesLeft) return reject('tooFar');
  const before = path.length > 1 ? (path[path.length - 2] as Cell) : player.position;
  const entered = enterTile(
    state,
    'EXPLORE',
    dest,
    before,
    state.turn.movesLeft - path.length,
    cartridge,
  );
  return {
    state: entered.state,
    events: [{ type: 'moved', playerId: player.id, path }, ...entered.events],
  };
}

/** Map-phase actions: movement, tile preview and breach. Null when not a map action. */
export function applyMapAction(
  state: GameState,
  action: Action,
  cartridge: Cartridge,
): TurnOutcome | null {
  if (action.type === 'useThing') return useThing(state, cartridge, action.at);
  switch (action.type) {
    case 'move':
    case 'revealTile':
    case 'breach': {
      if (state.turn.koNotice) return reject('acknowledgeFirst');
      if (liveBossTile(state, cartridge)) return reject('notAllowedNow');
      if (isRoomMode(cartridge)) {
        return action.type === 'move'
          ? roomMove(state, cartridge, action.to)
          : reject('notAllowedNow');
      }
      if (action.type === 'move') return move(state, cartridge, action.to);
      if (action.type === 'breach') return breach(state, cartridge, action.dir, action.rolls);
      return applyPreviewAction(state, action, cartridge);
    }
    default:
      return applyPreviewAction(state, action, cartridge);
  }
}

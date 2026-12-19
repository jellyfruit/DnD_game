import type { Cartridge } from '../cartridge/types';
import { cellKey, DIRS, inBounds, step } from '../systems/grid';
import { isStuck, reachable, visibleFog } from '../systems/map';
import { isRoomMode } from '../systems/room/cells';
import { roomTargets } from '../systems/room/walk';
import type { AvailableAction } from './available';
import { connects } from './previewActions';
import { roomMoveActions } from './roomMoveAction';
import type { GameState } from './state';
import { thingActions } from './thingActions';

/** Move, reveal and breach entries for the active player in EXPLORE. */
export function mapExploreActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  if (isRoomMode(cartridge))
    return [...thingActions(state), ...roomMoveActions(roomTargets(state, cartridge))];
  const player = state.players[state.turn.current];
  const here = player && state.map.tiles[cellKey(player.position)];
  if (!player || !here) return [];
  const moves = Object.keys(reachable(state, cartridge)).map((key): AvailableAction => {
    const [row, col] = key.split(',').map(Number) as [number, number];
    return { type: 'move', enabled: true, targetCell: { row, col } };
  });
  const noMoves = state.turn.movesLeft < 1;
  const adjacent = DIRS.filter((d) => here.exits[d]).map((d) => cellKey(step(player.position, d)));
  const reveals = visibleFog(state, cartridge)
    .filter((c) => adjacent.includes(cellKey(c)))
    .map(
      (c): AvailableAction =>
        noMoves
          ? { type: 'revealTile', enabled: false, reason: 'noMovesLeft', targetCell: c }
          : { type: 'revealTile', enabled: true, targetCell: c },
    );
  const breaches = isStuck(state, cartridge)
    ? DIRS.filter((d) => !here.exits[d] && inBounds(step(player.position, d), cartridge)).map(
        (dir): AvailableAction => ({ type: 'breach', enabled: true, dir }),
      )
    : [];
  return [...moves, ...reveals, ...breaches];
}

/** Rotate, place, redraw and cancel entries while a tile is previewed. */
export function previewActionsList(state: GameState): AvailableAction[] {
  const p = state.preview;
  if (!p) return [];
  const connectable = [0, 1, 2, 3].some((r) => connects(p, r));
  const redraw: AvailableAction = p.redrawUsed
    ? { type: 'redrawPreview', enabled: false, reason: 'redrawUsed' }
    : connectable
      ? { type: 'redrawPreview', enabled: false, reason: 'alreadyConnectable' }
      : { type: 'redrawPreview', enabled: true };
  return [
    { type: 'rotatePreview', enabled: true },
    connects(p, p.rotation)
      ? { type: 'placeTile', enabled: true }
      : { type: 'placeTile', enabled: false, reason: 'noConnection' },
    redraw,
    { type: 'cancelPreview', enabled: false, reason: 'mustPlace' },
  ];
}

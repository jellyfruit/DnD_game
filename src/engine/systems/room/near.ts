import type { Cell, GameState } from '../../core/state';
import { chebyshev } from './cells';

/** Allies this many steps (8 directions) from a monster join its fight (M6). */
export const FIGHT_RANGE = 2;
/** "Together" (trade, give, rescue, cheer, joint puzzles) means next to each other (M7). */
export const TOGETHER_RANGE = 1;

/** A game on the room map remembers seen cells; the tile map has none. */
export const isRoomState = (state: GameState): boolean => state.map.seen !== undefined;

/** Within `range` steps on the room map; the same cell on the tile map. */
export function within(state: GameState, a: Cell, b: Cell, range: number): boolean {
  return chebyshev(a, b) <= (isRoomState(state) ? range : 0);
}

/** Next to each other (room map) or on the same cell (tile map): trade, give, rescue, cheer, joint puzzles (M7). */
export const together = (state: GameState, a: { position: Cell }, b: { position: Cell }): boolean =>
  within(state, a.position, b.position, TOGETHER_RANGE);

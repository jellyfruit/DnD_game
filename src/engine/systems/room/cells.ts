import type { Cartridge } from '../../cartridge/types';
import type { Cell, GameState } from '../../core/state';
import { cellKey } from '../grid';

/** A cartridge with `map.json` plays on the room map (M1); without one, on the tile map. */
export const isRoomMode = (cartridge: Cartridge): boolean => cartridge.map !== undefined;

/** The map character at a cell: `#`, `.` or `+`; undefined outside the map. */
export const cellAt = (cartridge: Cartridge, c: Cell): string | undefined =>
  cartridge.map?.rows[c.row]?.[c.col];

/** Where the party starts and wakes up: the first camp on the map. */
export function firstCamp(cartridge: Cartridge): Cell {
  const camp = cartridge.map?.things.find((t) => t.kind === 'camp');
  return camp ? { row: camp.y, col: camp.x } : { row: 0, col: 0 };
}

/** Steps in 8 directions (king moves). Next to each other = 1. */
export const chebyshev = (a: Cell, b: Cell): number =>
  Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col));

/** A door cell stays shut while its door thing is locked (not yet resolved). */
export function doorShut(state: GameState, c: Cell): boolean {
  const thing = state.map.tiles[cellKey(c)];
  return thing?.kind === 'door' && !thing.resolved;
}

/** Walls, shut doors and the outside block sight. */
export function blocksSight(state: GameState, cartridge: Cartridge, c: Cell): boolean {
  const ch = cellAt(cartridge, c);
  return ch === undefined || ch === '#' || (ch === '+' && doorShut(state, c));
}

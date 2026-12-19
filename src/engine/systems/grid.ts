import type { Cartridge } from '../cartridge/types';
import type { Cell } from '../core/state';

/** Directions: 0 north, 1 east, 2 south, 3 west. */
export type Dir = 0 | 1 | 2 | 3;
export type Exits = [boolean, boolean, boolean, boolean];

export const DIRS: readonly Dir[] = [0, 1, 2, 3];
const DELTAS: readonly (readonly [number, number])[] = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
];

/** The camp cell: the middle of the tile map grid, or the first camp on the room map. */
export function campCell(cartridge: Cartridge): Cell {
  const camp = cartridge.map?.things.find((t) => t.kind === 'camp');
  if (camp) return { row: camp.y, col: camp.x };
  const { width, height } = cartridge.manifest.map;
  return { row: Math.floor(height / 2), col: Math.floor(width / 2) };
}

export const cellKey = (c: Cell): string => `${c.row},${c.col}`;

export function step(c: Cell, d: Dir): Cell {
  const [dr, dc] = DELTAS[d] as readonly [number, number];
  return { row: c.row + dr, col: c.col + dc };
}

export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;

/** Rotate clockwise by one quarter turn: new[(i+1)%4] = old[i]. */
export function rotateCW(e: Exits): Exits {
  return [e[3], e[0], e[1], e[2]];
}

export function rotateBy(e: Exits, times: number): Exits {
  let out = e;
  for (let i = 0; i < times; i++) out = rotateCW(out);
  return out;
}

export function inBounds(c: Cell, cartridge: Cartridge): boolean {
  const { width, height } = cartridge.manifest.map;
  return c.row >= 0 && c.row < height && c.col >= 0 && c.col < width;
}

export function distanceFromCamp(c: Cell, cartridge: Cartridge): number {
  const camp = campCell(cartridge);
  return Math.abs(c.row - camp.row) + Math.abs(c.col - camp.col);
}

/** Direction from `a` to the adjacent cell `b`, or null when not adjacent. */
export function dirBetween(a: Cell, b: Cell): Dir | null {
  return DIRS.find((d) => step(a, d).row === b.row && step(a, d).col === b.col) ?? null;
}

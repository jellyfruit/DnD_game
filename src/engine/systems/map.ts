import type { Cartridge } from '../cartridge/types';
import type { Cell } from '../core/state';

/** The camp cell: the middle of the map grid. */
export function campCell(cartridge: Cartridge): Cell {
  const { width, height } = cartridge.manifest.map;
  return { row: Math.floor(height / 2), col: Math.floor(width / 2) };
}

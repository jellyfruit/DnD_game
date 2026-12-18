import type { Cartridge } from '../engine/cartridge';
import type { Cell } from '../engine/core';

export type Zoom = { dir: 'in' | 'out'; cell: Cell } | null;

/** Zoom from the tile into the encounter stage when it starts, back out to the map when it ends; none with reduced motion. */
export function zoomStep(prev: Cell | null, next: Cell | null, reduce: boolean): Zoom {
  if (reduce) return null;
  if (!prev && next) return { dir: 'in', cell: next };
  if (prev && !next) return { dir: 'out', cell: prev };
  return null;
}

/** CSS variables that place the zoom's origin on the tile (the map board is a centred square, see layout.css). */
export function zoomVars(zoom: Zoom, cart: Cartridge): Record<string, number> {
  const { width, height } = cart.manifest.map;
  return zoom
    ? { '--zc': zoom.cell.col, '--zr': zoom.cell.row, '--cols': width, '--rows': height }
    : {};
}

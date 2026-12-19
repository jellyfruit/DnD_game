import type { Cartridge } from '../../cartridge/types';
import type { GameEvent } from '../../core/events';
import type { Cell, GameState } from '../../core/state';
import { cellKey } from '../grid';
import { blocksSight } from './cells';

/** How far a player sees without a light value (M2). */
export const SIGHT_RADIUS = 4;

/** True when nothing blocks the straight line between two cells (the ends never block). */
function lineClear(state: GameState, cartridge: Cartridge, a: Cell, b: Cell): boolean {
  const dx = Math.abs(b.col - a.col);
  const dy = Math.abs(b.row - a.row);
  const sx = a.col < b.col ? 1 : -1;
  const sy = a.row < b.row ? 1 : -1;
  let err = dx - dy;
  let col = a.col;
  let row = a.row;
  while (col !== b.col || row !== b.row) {
    if ((col !== a.col || row !== a.row) && blocksSight(state, cartridge, { row, col }))
      return false;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      col += sx;
    }
    if (e2 < dx) {
      err += dx;
      row += sy;
    }
  }
  return true;
}

/** Cells one cell sees: within the radius and in line of sight. Walls hit by the sight are seen. */
export function seenFrom(
  state: GameState,
  cartridge: Cartridge,
  from: Cell,
  radius: number,
): string[] {
  const rows = cartridge.map?.rows ?? [];
  const out: string[] = [];
  for (
    let row = Math.max(0, from.row - radius);
    row <= Math.min(rows.length - 1, from.row + radius);
    row++
  ) {
    const width = rows[row]?.length ?? 0;
    for (
      let col = Math.max(0, from.col - radius);
      col <= Math.min(width - 1, from.col + radius);
      col++
    ) {
      const c = { row, col };
      if (
        Math.hypot(row - from.row, col - from.col) <= radius &&
        lineClear(state, cartridge, from, c)
      )
        out.push(cellKey(c));
    }
  }
  return out;
}

/** Every cell some conscious player sees right now. */
export function visibleCells(state: GameState, cartridge: Cartridge): Set<string> {
  const out = new Set<string>();
  for (const p of state.players) {
    if (p.ko) continue;
    for (const key of seenFrom(state, cartridge, p.position, SIGHT_RADIUS)) out.add(key);
  }
  return out;
}

/** Add what the party sees now to the remembered cells. */
export function updateSight(
  state: GameState,
  cartridge: Cartridge,
): { state: GameState; events: GameEvent[]; fresh: string[] } {
  const seen = new Set(state.map.seen ?? []);
  const fresh = [...visibleCells(state, cartridge)].filter((k) => !seen.has(k));
  if (fresh.length === 0) return { state, events: [], fresh };
  return {
    state: { ...state, map: { ...state.map, seen: [...seen, ...fresh] } },
    events: [{ type: 'cellsSeen', count: fresh.length }],
    fresh,
  };
}

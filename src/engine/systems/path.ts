import type { Cartridge } from '../cartridge/types';
import type { Cell, GameState, PlacedTile } from '../core/state';
import { cellKey, DIRS, opposite, step } from './grid';

const MONSTER_KINDS = ['minion', 'elite', 'boss'];

/** An unresolved monster encounter: may be entered but not passed through. */
export function blocksPassing(tile: PlacedTile, cartridge: Cartridge): boolean {
  if (tile.resolved || !tile.encounterId) return false;
  const kind = cartridge.byId.encounters[tile.encounterId]?.kind;
  return kind !== undefined && MONSTER_KINDS.includes(kind);
}

export type Reach = {
  dist: Record<string, number>;
  prev: Record<string, Cell>;
  order: Cell[];
};

/** Breadth-first search over revealed tiles whose exits match on both sides. */
export function explore(state: GameState, cartridge: Cartridge, from: Cell): Reach {
  const { tiles } = state.map;
  const dist: Record<string, number> = { [cellKey(from)]: 0 };
  const prev: Record<string, Cell> = {};
  const order: Cell[] = [from];
  for (let i = 0; i < order.length; i++) {
    const cell = order[i] as Cell;
    const here = tiles[cellKey(cell)];
    if (!here) continue;
    if (i > 0 && blocksPassing(here, cartridge)) continue;
    for (const d of DIRS) {
      if (!here.exits[d]) continue;
      const next = step(cell, d);
      const key = cellKey(next);
      const there = tiles[key];
      if (!there?.exits[opposite(d)] || key in dist) continue;
      dist[key] = (dist[cellKey(cell)] as number) + 1;
      prev[key] = cell;
      order.push(next);
    }
  }
  return { dist, prev, order };
}

/** Cells stepped into on the shortest path, excluding the start. */
export function pathTo(reach: Reach, from: Cell, to: Cell): Cell[] {
  const path: Cell[] = [];
  let cur = to;
  while (cellKey(cur) !== cellKey(from)) {
    path.unshift(cur);
    const back = reach.prev[cellKey(cur)];
    if (!back) return [];
    cur = back;
  }
  return path;
}

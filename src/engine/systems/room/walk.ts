import type { Cartridge } from '../../cartridge/types';
import type { Cell, GameState, PlacedTile } from '../../core/state';
import { cellKey, DIRS, step } from '../grid';
import type { Reach } from '../path';
import { cellAt, chebyshev, doorShut } from './cells';

/** Steps a player gets each turn on the room map (M3). */
export const ROOM_MOVES_PER_TURN = 4;

/** A monster thing still waiting for its fight. */
export const liveMonster = (t: PlacedTile | undefined): boolean =>
  t?.kind === 'monster' && !t.resolved;

/** Things block their cell until used; camps never block, doors only while locked. */
function thingBlocks(t: PlacedTile | undefined): boolean {
  if (!t || t.kind === 'camp' || t.kind === 'door') return false;
  return !t.resolved;
}

export function walkable(state: GameState, cartridge: Cartridge, c: Cell): boolean {
  const ch = cellAt(cartridge, c);
  if (ch === '.') return !thingBlocks(state.map.tiles[cellKey(c)]);
  return ch === '+' && !doorShut(state, c);
}

/** Live monsters next to (8 directions) a cell. */
export function monstersNear(state: GameState, c: Cell): PlacedTile[] {
  return Object.values(state.map.tiles).filter((t) => liveMonster(t) && chebyshev(t.cell, c) <= 1);
}

/** Breadth-first search north/east/south/west. A cell next to a live monster ends the walk (M5). */
export function roomReach(state: GameState, cartridge: Cartridge, from: Cell): Reach {
  const dist: Record<string, number> = { [cellKey(from)]: 0 };
  const prev: Record<string, Cell> = {};
  const order: Cell[] = [from];
  for (let i = 0; i < order.length; i++) {
    const cell = order[i] as Cell;
    if (i > 0 && monstersNear(state, cell).length > 0) continue;
    for (const d of DIRS) {
      const next = step(cell, d);
      const key = cellKey(next);
      if (key in dist || !walkable(state, cartridge, next)) continue;
      dist[key] = (dist[cellKey(cell)] as number) + 1;
      prev[key] = cell;
      order.push(next);
    }
  }
  return { dist, prev, order };
}

/** Where a retreating player goes: their last cell if no live monster is next to it, else the nearest such cell. */
export function stepAway(
  state: GameState,
  cartridge: Cartridge,
  from: Cell,
  last: Cell | null,
): Cell {
  const free = (c: Cell) => monstersNear(state, c).length === 0;
  if (last && free(last) && walkable(state, cartridge, last)) return last;
  const seen = new Set([cellKey(from)]);
  const queue: Cell[] = [from];
  for (let c = queue.shift(); c !== undefined; c = queue.shift()) {
    if (free(c)) return c;
    for (const d of DIRS) {
      const next = step(c, d);
      if (seen.has(cellKey(next)) || !walkable(state, cartridge, next)) continue;
      seen.add(cellKey(next));
      queue.push(next);
    }
  }
  return from;
}

/** Cells the active player can walk to this turn, with their step count. */
export function roomTargets(state: GameState, cartridge: Cartridge): Record<string, number> {
  const p = state.players[state.turn.current];
  if (!p) return {};
  const out: Record<string, number> = {};
  for (const [key, n] of Object.entries(roomReach(state, cartridge, p.position).dist)) {
    if (n >= 1 && n <= state.turn.movesLeft) out[key] = n;
  }
  return out;
}

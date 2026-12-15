import type { Cartridge } from '../cartridge/types';
import type { Cell, GameState } from '../core/state';
import { campCell, cellKey, DIRS, inBounds, step } from './grid';
import { explore } from './path';

export { campCell };

const activeCell = (state: GameState): Cell | null =>
  state.players[state.turn.current]?.position ?? null;

/** Cells the active player can `move` to this turn, with their path length. */
export function reachable(state: GameState, cartridge: Cartridge): Record<string, number> {
  const from = activeCell(state);
  if (!from) return {};
  const { dist } = explore(state, cartridge, from);
  const out: Record<string, number> = {};
  for (const [key, n] of Object.entries(dist)) {
    if (n >= 1 && n <= state.turn.movesLeft) out[key] = n;
  }
  return out;
}

/** Unrevealed in-bounds cells next to an exit of any tile reachable (ignoring movesLeft). */
export function visibleFog(state: GameState, cartridge: Cartridge): Cell[] {
  const from = activeCell(state);
  if (!from) return [];
  const seen = new Set<string>();
  const fog: Cell[] = [];
  for (const cell of explore(state, cartridge, from).order) {
    const tile = state.map.tiles[cellKey(cell)];
    if (!tile) continue;
    for (const d of DIRS) {
      const next = step(cell, d);
      const key = cellKey(next);
      if (!tile.exits[d] || seen.has(key) || state.map.tiles[key] || !inBounds(next, cartridge))
        continue;
      seen.add(key);
      fog.push(next);
    }
  }
  return fog;
}

/** Stuck: nothing reachable has an exit into unrevealed ground. */
export const isStuck = (state: GameState, cartridge: Cartridge): boolean =>
  visibleFog(state, cartridge).length === 0;

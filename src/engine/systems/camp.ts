import type { Cartridge } from '../cartridge/types';
import type { Cell, GameState, Player } from '../core/state';
import { cellKey } from './grid';
import { chebyshev } from './room/cells';
import { isRoomState } from './room/near';

export type RestKind = 'nap' | 'feast';

/** Gold a feast costs unless the player's race trait sets `feastCost`. */
export const FEAST_COST = 2;

/** True when the player stands on a camp tile, or on or next to a camp on the room map (M8). */
export function onCamp(state: GameState, player: Player): boolean {
  if (!isRoomState(state)) return state.map.tiles[cellKey(player.position)]?.kind === 'camp';
  return Object.values(state.map.tiles).some(
    (t) => t.kind === 'camp' && chebyshev(t.cell, player.position) <= 1,
  );
}

/** Room map: the camp nearest to `from` (8-direction steps, the first listed on a tie). */
export function nearestCamp(state: GameState, from: Cell): Cell | null {
  let best: Cell | null = null;
  for (const t of Object.values(state.map.tiles)) {
    if (t.kind !== 'camp') continue;
    if (!best || chebyshev(t.cell, from) < chebyshev(best, from)) best = t.cell;
  }
  return best;
}

export function restCost(kind: RestKind, player: Player, cartridge: Cartridge): number {
  if (kind === 'nap') return 0;
  const param = cartridge.byId.races[player.raceId]?.trait?.params?.feastCost;
  return typeof param === 'number' ? Math.max(0, param) : FEAST_COST;
}

/** Health a rest brings back: a nap half the max (rounded up), a feast all of it. */
export function restedHealth(kind: RestKind, player: Player): number {
  const gain = kind === 'nap' ? Math.ceil(player.maxHealth / 2) : player.maxHealth;
  return Math.min(player.maxHealth, player.health + gain);
}

/** Why the player cannot take this rest now, or null when they can. */
export function restBlock(kind: RestKind, player: Player, cartridge: Cartridge): string | null {
  if (player.health >= player.maxHealth && player.energy >= player.maxEnergy)
    return 'alreadyRested';
  if (player.gold < restCost(kind, player, cartridge)) return 'notEnoughGold';
  return null;
}

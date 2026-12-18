import type { Cartridge } from '../cartridge/types';
import type { GameState, Player } from '../core/state';
import { cellKey } from './grid';

export type RestKind = 'nap' | 'feast';

/** Gold a feast costs unless the player's race trait sets `feastCost`. */
export const FEAST_COST = 2;

/** True when the player stands on a camp tile (the start camp or one from the deck). */
export const onCamp = (state: GameState, player: Player): boolean =>
  state.map.tiles[cellKey(player.position)]?.kind === 'camp';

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

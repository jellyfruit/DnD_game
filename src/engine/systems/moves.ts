import type { Cartridge, MoveData } from '../cartridge/types';
import type { Player } from '../core/state';

export type MoveTier = 'light' | 'normal' | 'heavy';

/** Risk and reward per tier. David: tune after playtest. */
export const MOVE_TIERS: Record<
  MoveTier,
  { dcMod: number; damage: (weaponDamage: number) => number }
> = {
  light: { dcMod: -2, damage: () => 1 },
  normal: { dcMod: 0, damage: (w) => w },
  heavy: { dcMod: 3, damage: (w) => w + 2 },
};

/** The attack moves of a player's archetype, in cartridge order (empty when it has none). */
export const movesOf = (player: Player, cartridge: Cartridge): MoveData[] =>
  cartridge.byId.archetypes[player.archetypeId]?.moves ?? [];

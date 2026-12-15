import type { Player } from '../core/state';
import type { Modifier } from '../rules/check';

export const MAX_MOMENTUM = 2;

/** Every check the player rolls adds their momentum. */
export const momentumModifier = (player: Player): Modifier => ({
  source: 'momentum',
  bonus: player.momentum,
});

/** A failed check gives +1 momentum (max 2); a success resets it to 0. */
export const afterCheck = (player: Player, success: boolean): Player => ({
  ...player,
  momentum: success ? 0 : Math.min(MAX_MOMENTUM, player.momentum + 1),
});

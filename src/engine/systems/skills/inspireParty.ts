import type { Player } from '../../core/state';

/** Inspired for everyone conscious (keeping a higher bonus) and +1 energy, capped. */
export function inspire(player: Player): Player {
  if (player.ko) return player;
  return {
    ...player,
    inspired: { bonus: Math.max(player.inspired?.bonus ?? 0, 0) },
    energy: Math.min(player.maxEnergy, player.energy + 1),
  };
}

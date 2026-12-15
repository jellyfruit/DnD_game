import type { Cartridge, MonsterData } from '../cartridge/types';
import type { Player } from '../core/state';
import type { CheckInput } from '../rules/check';
import { gearDodgeBonus, gearStatBonus, weaponStats } from './gear';
import { momentumModifier } from './momentum';

export const GUARD_BONUS = 2;
export const DODGE_STAT = 1;

/** To-hit check for a basic attack. `guarded` adds the guard intent's evasion bonus. */
export function attackInput(
  player: Player,
  monster: MonsterData,
  guarded: boolean,
  cartridge: Cartridge,
): CheckInput {
  const weapon = weaponStats(player, cartridge);
  return {
    dc: monster.evasion + (guarded ? GUARD_BONUS : 0),
    stat: player.stats[weapon.stat as 0 | 1 | 2 | 3],
    modifiers: [
      { source: 'gear', bonus: gearStatBonus(player, weapon.stat, cartridge) },
      momentumModifier(player),
    ],
  };
}

/** Dodge check against a monster attack. */
export function dodgeInput(player: Player, hitValue: number, cartridge: Cartridge): CheckInput {
  return {
    dc: hitValue,
    stat: player.stats[DODGE_STAT],
    modifiers: [
      { source: 'gear', bonus: gearDodgeBonus(player, cartridge) },
      momentumModifier(player),
    ],
  };
}

import type { Cartridge, MonsterData } from '../cartridge/types';
import type { Player } from '../core/state';
import type { CheckInput } from '../rules/check';
import { buildCheck } from './checkPipeline';
import { weaponStats } from './gear';
import type { AttackSkill } from './skills/types';

export const GUARD_BONUS = 2;
export const DODGE_STAT = 1;
export const PACIFY_STAT = 3;
export const DEFAULT_PACIFY_DC = 8;

/** To-hit check for a basic attack or an attack skill. `guarded` adds the guard intent's evasion bonus. */
export function attackInput(
  player: Player,
  monster: MonsterData,
  guarded: boolean,
  cartridge: Cartridge,
  skill?: AttackSkill,
): CheckInput {
  const weapon = weaponStats(player, cartridge);
  return buildCheck(
    player,
    {
      dc: monster.evasion + (guarded ? GUARD_BONUS : 0),
      stat: player.stats[weapon.stat as 0 | 1 | 2 | 3],
      gear: { slot: weapon.stat },
      ...(skill?.advantage ? { extra: [{ source: 'skill', advantage: true }] } : {}),
      ...(skill?.critOn ? { critOn: skill.critOn } : {}),
    },
    cartridge,
  );
}

/** Dodge check against a monster attack. */
export function dodgeInput(player: Player, hitValue: number, cartridge: Cartridge): CheckInput {
  return buildCheck(
    player,
    { dc: hitValue, stat: player.stats[DODGE_STAT], gear: 'dodge' },
    cartridge,
  );
}

/** Presence check to pacify a monster. */
export function pacifyInput(
  player: Player,
  monster: MonsterData,
  cartridge: Cartridge,
): CheckInput {
  return buildCheck(
    player,
    {
      dc: monster.pacifyDc ?? DEFAULT_PACIFY_DC,
      stat: player.stats[PACIFY_STAT],
      gear: { slot: PACIFY_STAT },
    },
    cartridge,
  );
}

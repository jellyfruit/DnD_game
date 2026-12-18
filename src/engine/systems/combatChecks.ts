import type { Cartridge, MonsterData, MoveData } from '../cartridge/types';
import type { Player } from '../core/state';
import type { CheckInput } from '../rules/check';
import { buildCheck } from './checkPipeline';
import { weaponStats } from './gear';
import { MOVE_TIERS } from './moves';
import type { AttackSkill } from './skills/types';

export const GUARD_BONUS = 2;
export const DODGE_STAT = 1 as const;
export const PACIFY_STAT = 3 as const;
export const DEFAULT_PACIFY_DC = 8;

/**
 * To-hit check for a basic attack, an attack move or an attack skill. `guarded` adds the guard
 * intent's evasion bonus; a move adds its tier's DC modifier and may pick its own stat slot.
 */
export function attackInput(
  player: Player,
  monster: MonsterData,
  guarded: boolean,
  cartridge: Cartridge,
  pick: { skill?: AttackSkill; move?: MoveData } = {},
): CheckInput {
  const { skill, move } = pick;
  const weapon = weaponStats(player, cartridge);
  const slot = (move?.stat ?? weapon.stat) as 0 | 1 | 2 | 3;
  const dcMod = move ? MOVE_TIERS[move.tier].dcMod : 0;
  return buildCheck(
    player,
    {
      dc: monster.evasion + (guarded ? GUARD_BONUS : 0) + dcMod,
      stat: player.stats[slot],
      statSlot: slot,
      gear: { slot },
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
    { dc: hitValue, stat: player.stats[DODGE_STAT], statSlot: DODGE_STAT, gear: 'dodge' },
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
      statSlot: PACIFY_STAT,
      gear: { slot: PACIFY_STAT },
    },
    cartridge,
  );
}

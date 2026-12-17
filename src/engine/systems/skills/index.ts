import type { Cartridge } from '../../cartridge/types';
import type { Player } from '../../core/state';
import type { Params } from '../traits';
import { advantageCrit } from './advantageCrit';
import { heavySmash } from './heavySmash';
import { stunAndDamage } from './stunAndDamage';
import type { AttackSkill } from './types';

export type { AttackSkill } from './types';

export const ATTACK_SKILLS: Record<string, AttackSkill> = {
  stun_and_damage: stunAndDamage,
  advantage_crit: advantageCrit,
  heavy_smash: heavySmash,
};

/** Skills that act through the reroll offer, not as an action. */
export const PASSIVE_SKILLS = ['reroll_or_hint'];

export const SKILL_COST = 1;

export function skillOf(
  player: Player,
  cartridge: Cartridge,
): { id: string; params: Params } | null {
  const skill = cartridge.byId.archetypes[player.archetypeId]?.skill;
  return skill ? { id: skill.id, params: skill.params ?? {} } : null;
}

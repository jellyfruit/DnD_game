import type { Player } from '../../core/state';
import type { CheckResult } from '../../rules/check';
import type { Params } from '../traits';

export type DamageInput = {
  params: Params;
  player: Player;
  result: CheckResult;
  /** Damage of the equipped weapon (bare hands when none). */
  weaponDamage: number;
};

/** A skill that rolls to hit. Flanking and immunity are applied by the attack code. */
export type AttackSkill = {
  advantage?: boolean;
  critOn?: number[];
  /** Interrupt a charging monster and stun it on a hit. */
  interrupts?: boolean;
  damage: (input: DamageInput) => number;
};

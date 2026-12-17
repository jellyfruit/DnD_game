import { numParam } from '../params';
import type { AttackSkill } from './types';

export const CRIT_ON = [9, 10];

/** Advantage, crits on 9 or 10, and a crit doubles the base damage (instead of +1). */
export const advantageCrit: AttackSkill = {
  advantage: true,
  critOn: CRIT_ON,
  damage: ({ params, result, weaponDamage }) => {
    const base = numParam(params, 'damage', weaponDamage);
    return result.crit ? base * 2 : base;
  },
};

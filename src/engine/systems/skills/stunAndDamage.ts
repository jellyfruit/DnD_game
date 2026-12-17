import { numParam } from '../params';
import type { AttackSkill } from './types';

export const DEFAULT_DAMAGE = 3;

export const stunAndDamage: AttackSkill = {
  interrupts: true,
  damage: ({ params, result }) =>
    numParam(params, 'damage', DEFAULT_DAMAGE) + (result.natural === 10 ? 1 : 0),
};

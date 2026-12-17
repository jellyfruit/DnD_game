import { numParam } from '../params';
import type { AttackSkill } from './types';

export const DEFAULT_DAMAGE = 4;
export const DEFAULT_DESPERATE_DAMAGE = 5;

export const heavySmash: AttackSkill = {
  damage: ({ params, player, result }) => {
    const hurt = player.health < player.maxHealth / 2;
    const base = hurt
      ? numParam(params, 'desperateDamage', DEFAULT_DESPERATE_DAMAGE)
      : numParam(params, 'damage', DEFAULT_DAMAGE);
    return base + (result.natural === 10 ? 1 : 0);
  },
};

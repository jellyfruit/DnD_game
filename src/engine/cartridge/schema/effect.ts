import * as v from 'valibot';
import { Id, Int } from './common';

const Flag = v.pipe(v.string(), v.minLength(1));

export const Effect = v.variant('type', [
  v.strictObject({ type: v.literal('modifyHealth'), amount: Int }),
  v.strictObject({ type: v.literal('modifyEnergy'), amount: Int }),
  v.strictObject({ type: v.literal('modifyGold'), amount: Int }),
  v.strictObject({
    type: v.literal('grantStars'),
    amount: v.pipe(Int, v.minValue(1)),
  }),
  v.strictObject({ type: v.literal('grantItem'), item: Id }),
  v.strictObject({ type: v.literal('removeItem'), item: Id }),
  v.strictObject({ type: v.literal('setFlag'), flag: Flag }),
  v.strictObject({ type: v.literal('clearTile') }),
  v.strictObject({ type: v.literal('damageMonster'), amount: v.pipe(Int, v.minValue(1)) }),
  v.strictObject({ type: v.literal('winGame') }),
]);

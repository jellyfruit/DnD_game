import * as v from 'valibot';
import { Id, Int } from './common';

const Flag = v.pipe(v.string(), v.minLength(1));

export const Effect = v.variant('type', [
  v.object({ type: v.literal('modifyHealth'), amount: Int }),
  v.object({ type: v.literal('modifyEnergy'), amount: Int }),
  v.object({ type: v.literal('modifyGold'), amount: Int }),
  v.object({ type: v.literal('grantStars'), amount: v.pipe(Int, v.minValue(1)) }),
  v.object({ type: v.literal('grantItem'), item: Id }),
  v.object({ type: v.literal('removeItem'), item: Id }),
  v.object({ type: v.literal('setFlag'), flag: Flag }),
  v.object({ type: v.literal('clearTile') }),
  v.object({ type: v.literal('winGame') }),
]);

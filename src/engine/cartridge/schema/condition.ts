import * as v from 'valibot';
import { Id, Int } from './common';

const Flag = v.pipe(v.string(), v.minLength(1));

export const Condition = v.variant('type', [
  v.strictObject({ type: v.literal('hasFlag'), flag: Flag }),
  v.strictObject({ type: v.literal('notFlag'), flag: Flag }),
  v.strictObject({ type: v.literal('hasItem'), item: Id }),
  v.strictObject({
    type: v.literal('statAtLeast'),
    stat: v.pipe(Int, v.minValue(0), v.maxValue(3)),
    value: v.pipe(Int, v.minValue(1), v.maxValue(4)),
  }),
  v.strictObject({ type: v.literal('raceIs'), race: Id }),
]);

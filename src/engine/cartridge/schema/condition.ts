import * as v from 'valibot';
import { Id, Int } from './common';

const Flag = v.pipe(v.string(), v.minLength(1));

export const Condition = v.variant('type', [
  v.object({ type: v.literal('hasFlag'), flag: Flag }),
  v.object({ type: v.literal('notFlag'), flag: Flag }),
  v.object({ type: v.literal('hasItem'), item: Id }),
  v.object({
    type: v.literal('statAtLeast'),
    stat: v.pipe(Int, v.minValue(0), v.maxValue(3)),
    value: v.pipe(Int, v.minValue(1), v.maxValue(4)),
  }),
  v.object({ type: v.literal('raceIs'), race: Id }),
]);

import * as v from 'valibot';
import { Id, Int, Narration, StatIndex } from './common';
import { Condition } from './condition';
import { Effect } from './effect';

export const GameEvent = v.pipe(
  v.strictObject({
    id: Id,
    condition: v.optional(Condition),
    check: v.optional(
      v.strictObject({
        stat: StatIndex,
        dc: v.pipe(Int, v.minValue(1), v.maxValue(15)),
        onSuccess: v.array(Effect),
        onFail: v.array(Effect),
        onCrit: v.optional(v.array(Effect)),
        failNarration: Narration,
      }),
    ),
    trap: v.optional(v.boolean()),
    effects: v.optional(v.array(Effect)),
    repeatable: v.optional(v.boolean()),
    narration: Narration,
  }),
  v.check((e) => e.check !== undefined || e.effects !== undefined, 'Add a "check" or "effects".'),
);

export const Events = v.array(GameEvent);

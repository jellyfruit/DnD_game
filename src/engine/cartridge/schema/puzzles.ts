import * as v from 'valibot';
import { Id, Int, Narration, Params, StatIndex } from './common';
import { Effect } from './effect';

export const Puzzle = v.strictObject({
  id: Id,
  type: v.string(),
  stat: StatIndex,
  /** DC of the clue check on entering (default 7). */
  dc: v.optional(v.pipe(Int, v.minValue(2), v.maxValue(10))),
  params: Params,
  onSolve: v.array(Effect),
  onFail: v.array(Effect),
  narration: Narration,
});

export const Puzzles = v.array(Puzzle);

import * as v from 'valibot';
import { Id, Narration, Params, StatIndex } from './common';
import { Effect } from './effect';

export const Puzzle = v.strictObject({
  id: Id,
  type: v.string(),
  stat: StatIndex,
  params: Params,
  onSolve: v.array(Effect),
  onFail: v.array(Effect),
  narration: Narration,
});

export const Puzzles = v.array(Puzzle);

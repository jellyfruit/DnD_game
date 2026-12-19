import * as v from 'valibot';
import { Id, NamedIcon } from './common';

export const Labels = v.strictObject({
  stats: v.tuple([NamedIcon, NamedIcon, NamedIcon, NamedIcon]),
  health: NamedIcon,
  energy: NamedIcon,
  gold: NamedIcon,
  stars: NamedIcon,
  /** The two camp rests (ENGINE section 7, camp): a free short one and a paid full one. */
  rest: v.strictObject({ nap: NamedIcon, feast: NamedIcon }),
  /** The 4 symbols of `sequence_match` puzzles; the engine has a default set. */
  puzzleSymbols: v.optional(v.tuple([NamedIcon, NamedIcon, NamedIcon, NamedIcon])),
  damageTypes: v.record(Id, NamedIcon),
});

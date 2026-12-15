import * as v from 'valibot';
import { Id, NamedIcon } from './common';

export const Labels = v.strictObject({
  stats: v.tuple([NamedIcon, NamedIcon, NamedIcon, NamedIcon]),
  health: NamedIcon,
  energy: NamedIcon,
  gold: NamedIcon,
  stars: NamedIcon,
  damageTypes: v.record(Id, NamedIcon),
});

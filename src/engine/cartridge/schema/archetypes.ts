import * as v from 'valibot';
import { Icon, Id, ImagePath, Int, Params, StatIndex, TextKey } from './common';

const StatValue = v.pipe(Int, v.minValue(1), v.maxValue(4));

export const Move = v.strictObject({
  id: Id,
  name: TextKey,
  icon: Icon,
  tier: v.picklist(['light', 'normal', 'heavy']),
  stat: v.optional(StatIndex),
});

export const Archetype = v.strictObject({
  id: Id,
  name: TextKey,
  icon: Icon,
  image: ImagePath,
  stats: v.tuple([StatValue, StatValue, StatValue, StatValue]),
  health: v.pipe(Int, v.minValue(1)),
  energy: v.pipe(Int, v.minValue(0)),
  skill: v.strictObject({ id: v.string(), params: v.optional(Params) }),
  startingItems: v.optional(v.array(Id)),
  moves: v.optional(v.pipe(v.array(Move), v.maxLength(4))),
});

export const Archetypes = v.array(Archetype);

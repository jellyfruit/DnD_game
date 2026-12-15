import * as v from 'valibot';
import { Icon, Id, ImagePath, Params, TextKey } from './common';

export const Race = v.strictObject({
  id: Id,
  name: TextKey,
  icon: Icon,
  image: ImagePath,
  trait: v.strictObject({ id: v.string(), params: v.optional(Params) }),
});

export const Races = v.array(Race);

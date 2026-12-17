import * as v from 'valibot';
import { Icon, Id, ImagePath, Int, TextKey } from './common';
import { Effect } from './effect';

const Bonus = v.pipe(Int, v.minValue(0), v.maxValue(2));

export const Item = v.strictObject({
  id: Id,
  name: TextKey,
  icon: Icon,
  image: ImagePath,
  kind: v.picklist(['weapon', 'armor', 'trinket', 'consumable']),
  price: v.optional(v.pipe(Int, v.minValue(1), v.maxValue(4))),
  shop: v.optional(v.boolean()),
  statBonus: v.optional(v.tuple([Bonus, Bonus, Bonus, Bonus])),
  dodgeBonus: v.optional(v.pipe(Int, v.minValue(0), v.maxValue(3))),
  weapon: v.optional(
    v.strictObject({
      stat: v.picklist([0, 1, 2]),
      damage: v.pipe(Int, v.minValue(1)),
      damageType: v.optional(Id),
    }),
  ),
  use: v.optional(v.array(Effect)),
  reroll: v.optional(v.boolean()),
});

export const Items = v.array(Item);

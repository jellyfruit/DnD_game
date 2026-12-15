import * as v from 'valibot';
import { Icon, Id, ImagePath, Int, Narration, TextKey } from './common';
import { Effect } from './effect';

export const Intent = v.strictObject({
  type: v.string(),
  amount: v.optional(Int),
  effects: v.optional(v.array(Effect)),
  text: TextKey,
});

export const Monster = v.strictObject({
  id: Id,
  name: TextKey,
  icon: Icon,
  image: ImagePath,
  tier: v.picklist(['minion', 'elite', 'boss']),
  health: v.pipe(Int, v.minValue(1)),
  evasion: v.pipe(Int, v.minValue(5), v.maxValue(9)),
  hitValue: v.pipe(Int, v.minValue(1)),
  damage: v.pipe(Int, v.minValue(0)),
  damageType: v.optional(Id),
  telegraph: v.pipe(v.array(Intent), v.minLength(1)),
  targeting: v.string(),
  unpacifiable: v.optional(v.boolean()),
  immuneTo: v.optional(v.array(Id)),
  stars: v.optional(Int),
  gold: v.optional(Int),
  loot: v.optional(v.array(Id)),
  onDefeat: v.optional(v.array(Effect)),
  narration: v.strictObject({
    intro: Narration,
    defeat: TextKey,
    miss: Narration,
    pacified: v.optional(TextKey),
  }),
});

export const Monsters = v.array(Monster);

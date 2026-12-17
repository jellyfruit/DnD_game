import * as v from 'valibot';
import { Icon, Id, ImagePath, Int, Narration, TextKey } from './common';
import { Effect } from './effect';

export const Intent = v.strictObject({
  type: v.string(),
  amount: v.optional(Int),
  effects: v.optional(v.array(Effect)),
  text: TextKey,
});

const MonsterShape = v.strictObject({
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
  pacifyDc: v.optional(Int),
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
    pacifyFail: v.optional(Narration),
  }),
});

export const Monster = v.pipe(
  MonsterShape,
  v.check(
    (m) => m.unpacifiable === true || m.narration.pacifyFail !== undefined,
    'Add "narration.pacifyFail" (1 to 3 lines) or set "unpacifiable".',
  ),
);

export const Monsters = v.array(Monster);

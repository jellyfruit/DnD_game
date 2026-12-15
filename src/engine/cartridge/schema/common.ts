import * as v from 'valibot';

export const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/));
export const TextKey = v.pipe(v.string(), v.minLength(1));
export const Icon = v.pipe(v.string(), v.minLength(1));
export const ImagePath = v.optional(v.pipe(v.string(), v.minLength(1)));
export const Int = v.pipe(v.number(), v.integer());
export const StatIndex = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(3));
/** Stat slots by index: 0 might, 1 agility, 2 mind, 3 presence. */
export const Stats = v.tuple([Int, Int, Int, Int]);
export const Params = v.record(v.string(), v.union([v.number(), v.string(), v.boolean()]));
export const Exits = v.tuple([v.boolean(), v.boolean(), v.boolean(), v.boolean()]);
export const Narration = v.pipe(v.array(TextKey), v.minLength(1), v.maxLength(3));
export const NamedIcon = v.strictObject({ name: TextKey, icon: Icon });
export const HexColor = v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{6}$/));

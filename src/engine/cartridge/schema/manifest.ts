import * as v from 'valibot';
import { HexColor, Int, TextKey } from './common';
import { Condition } from './condition';

const Path = v.pipe(v.string(), v.minLength(1));

export const Manifest = v.strictObject({
  id: v.pipe(v.string(), v.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)),
  version: v.pipe(v.string(), v.regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/)),
  engine: v.pipe(Int, v.minValue(0)),
  title: TextKey,
  theme: v.strictObject({
    primary: HexColor,
    accent: HexColor,
    background: HexColor,
  }),
  files: v.strictObject({
    labels: Path,
    races: Path,
    archetypes: Path,
    items: Path,
    monsters: Path,
    tiles: Path,
    encounters: Path,
    events: Path,
    puzzles: Path,
    map: v.optional(Path),
  }),
  text: v.pipe(
    v.record(v.string(), Path),
    v.check((t) => typeof t.en === 'string', 'The "en" text file is required.'),
  ),
  party: v.optional(v.strictObject({ startingGold: v.optional(Int, 3) }), {
    startingGold: 3,
  }),
  map: v.optional(
    v.strictObject({
      width: v.optional(v.pipe(Int, v.minValue(5), v.maxValue(15)), 7),
      height: v.optional(v.pipe(Int, v.minValue(5), v.maxValue(15)), 7),
      storyAfterReveals: v.optional(v.pipe(Int, v.minValue(0)), 12),
      campTiles: v.optional(v.pipe(Int, v.minValue(1), v.maxValue(2)), 1),
    }),
    { width: 7, height: 7, storyAfterReveals: 12, campTiles: 1 },
  ),
  victory: v.array(Condition),
  chapters: v.optional(v.pipe(v.array(v.unknown()), v.maxLength(0))),
});

export const FILE_KEYS = [
  'labels',
  'races',
  'archetypes',
  'items',
  'monsters',
  'tiles',
  'encounters',
  'events',
  'puzzles',
] as const;

/** Files a cartridge may leave out. */
export const OPTIONAL_FILE_KEYS = ['map'] as const;

import * as v from 'valibot';
import { Id, Int, TextKey } from './common';
import { Condition } from './condition';
import { Effect } from './effect';

/** One row of the map: `#` wall, `.` floor, `+` door. x is the column, y the row, both from 0. */
const Row = v.pipe(v.string(), v.minLength(1));
const Cell = { id: Id, x: Int, y: Int };

/** Things that open an encounter from `encounters.json` (M4, M5). */
const EncounterThing = v.strictObject({
  ...Cell,
  kind: v.picklist(['monster', 'chest', 'event', 'puzzle']),
  encounter: Id,
});

export const Thing = v.variant('kind', [
  EncounterThing,
  v.strictObject({
    ...Cell,
    kind: v.literal('note'),
    text: TextKey,
    effects: v.optional(v.array(Effect)),
  }),
  v.strictObject({ ...Cell, kind: v.literal('camp') }),
  v.strictObject({ ...Cell, kind: v.literal('door'), opensWhen: v.optional(Condition) }),
  v.strictObject({ ...Cell, kind: v.literal('random') }),
]);

export const Room = v.strictObject({
  id: Id,
  name: TextKey,
  x: v.pipe(Int, v.minValue(0)),
  y: v.pipe(Int, v.minValue(0)),
  w: v.pipe(Int, v.minValue(1)),
  h: v.pipe(Int, v.minValue(1)),
});

export const RoomMap = v.strictObject({
  rows: v.array(Row),
  rooms: v.array(Room),
  things: v.array(Thing),
});

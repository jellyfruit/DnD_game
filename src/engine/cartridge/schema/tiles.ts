import * as v from 'valibot';
import { Exits, Id, Int } from './common';

export const Tiles = v.strictObject({
  shapes: v.array(
    v.strictObject({
      id: Id,
      exits: v.pipe(
        Exits,
        v.check((e) => e.some(Boolean), 'At least one exit must be true.'),
      ),
      kind: v.picklist(['corridor', 'room']),
      count: v.pipe(Int, v.minValue(1)),
    }),
  ),
  camp: v.strictObject({ exits: Exits }),
  story: v.pipe(v.array(v.strictObject({ id: Id, exits: Exits, encounter: Id })), v.minLength(1)),
});

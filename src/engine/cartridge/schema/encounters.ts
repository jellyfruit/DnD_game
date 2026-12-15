import * as v from 'valibot';
import { Id, Int, Narration } from './common';

export const Encounter = v.strictObject({
  id: Id,
  kind: v.picklist(['minion', 'elite', 'boss', 'event', 'puzzle', 'treasure', 'empty']),
  ref: v.optional(Id),
  weight: v.pipe(Int, v.minValue(1)),
  minDistance: v.optional(v.pipe(Int, v.minValue(0))),
  narration: Narration,
});

export const Encounters = v.array(Encounter);

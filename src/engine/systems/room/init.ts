import type { Cartridge } from '../../cartridge/types';
import type { MapState, PlacedTile } from '../../core/state';
import type { RngState } from '../../rules/rng';
import { pickOne } from '../encounters';
import { cellKey } from '../grid';

const OPEN: PlacedTile['exits'] = [true, true, true, true];

/** Start-of-adventure room map: one entry per thing, keyed by its cell. Nothing seen yet. */
export function initRoomMap(cartridge: Cartridge, rng: RngState): { map: MapState; rng: RngState } {
  const tiles: Record<string, PlacedTile> = {};
  let r = rng;
  for (const t of cartridge.map?.things ?? []) {
    const cell = { row: t.y, col: t.x };
    const encounterId = 'encounter' in t ? t.encounter : null;
    let narration: string | null = null;
    if (encounterId !== null) {
      [narration, r] = pickOne(cartridge.byId.encounters[encounterId]?.narration ?? [], r);
    }
    tiles[cellKey(cell)] = {
      cell,
      kind: t.kind,
      exits: OPEN,
      shapeId: null,
      encounterId,
      storyIndex: null,
      // Camps are always ready; a door is open unless it has a lock.
      resolved: t.kind === 'camp' || (t.kind === 'door' && t.opensWhen === undefined),
      narration,
      monster: null,
      thingId: t.id,
    };
  }
  return { map: { tiles, deck: [], reveals: 0, nextStory: 0, seen: [] }, rng: r };
}

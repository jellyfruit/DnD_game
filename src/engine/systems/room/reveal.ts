import type { Cartridge } from '../../cartridge/types';
import type { GameEvent } from '../../core/events';
import type { GameState, PlacedTile, ThingKind } from '../../core/state';
import { checkCondition } from '../../rules/conditions';
import { drawEncounter } from '../encounters';
import { cellKey } from '../grid';

type Step = { state: GameState; events: GameEvent[] };

/** Which thing a drawn encounter kind becomes (M9). */
const AS_THING: Record<string, ThingKind> = {
  minion: 'monster',
  elite: 'monster',
  boss: 'monster',
  treasure: 'chest',
  event: 'event',
  puzzle: 'puzzle',
};

/** A locked door opens when any conscious player meets its condition (flags are the party's). */
function doorMeets(state: GameState, cartridge: Cartridge, tile: PlacedTile): boolean {
  const thing = cartridge.map?.things.find((t) => t.id === tile.thingId);
  if (!thing || thing.kind !== 'door' || thing.opensWhen === undefined) return true;
  const when = thing.opensWhen;
  return state.players.some(
    (p) =>
      !p.ko &&
      checkCondition(when, {
        flags: state.flags,
        items: [...p.bag, ...Object.values(p.equipment).filter((x): x is string => x !== null)],
        stats: p.stats,
        race: p.raceId,
      }),
  );
}

/** Open every locked door whose condition is met now (M10). */
export function openDoors(state: GameState, cartridge: Cartridge): Step {
  const opened = Object.values(state.map.tiles).filter(
    (t) => t.kind === 'door' && !t.resolved && doorMeets(state, cartridge, t),
  );
  if (opened.length === 0) return { state, events: [] };
  const tiles = { ...state.map.tiles };
  for (const t of opened) tiles[cellKey(t.cell)] = { ...t, resolved: true };
  return {
    state: { ...state, map: { ...state.map, tiles } },
    events: opened.map((t) => ({ type: 'doorOpened', cell: t.cell })),
  };
}

/** Random marks on newly seen cells draw from the encounter deck (M9). */
export function revealRandom(state: GameState, cartridge: Cartridge, fresh: string[]): Step {
  let rng = state.rng;
  const tiles = { ...state.map.tiles };
  const events: GameEvent[] = [];
  for (const key of fresh) {
    const t = tiles[key];
    if (t?.kind !== 'random' || t.resolved || t.encounterId) continue;
    const drawn = drawEncounter(cartridge, t.cell, rng);
    rng = drawn.rng;
    const kind = drawn.encounterId
      ? AS_THING[cartridge.byId.encounters[drawn.encounterId]?.kind ?? '']
      : undefined;
    tiles[key] =
      kind && !drawn.resolved
        ? { ...t, kind, encounterId: drawn.encounterId, narration: drawn.narration }
        : { ...t, resolved: true };
    events.push({ type: 'randomRevealed', cell: t.cell, kind: kind ?? null });
  }
  if (events.length === 0) return { state, events };
  return { state: { ...state, rng, map: { ...state.map, tiles } }, events };
}

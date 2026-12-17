import type {
  ArchetypeData,
  Cartridge,
  EventData,
  ItemData,
  ManifestData,
  RaceData,
} from '../cartridge/types';
import type { Action } from './actions';
import { addItems, mapPlayer, TILE } from './combatTestHelpers';
import { cell, F, started, T, tile, withTiles } from './mapTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';

/** Replace one scout/guard archetype skill. */
export function withSkill(
  cart: Cartridge,
  skillId: string,
  params?: Record<string, number>,
  archetype = 'scout',
): Cartridge {
  const base = cart.byId.archetypes[archetype] as ArchetypeData;
  const patched = { ...base, skill: { id: skillId, ...(params ? { params } : {}) } };
  return {
    ...cart,
    archetypes: cart.archetypes.map((a) => (a.id === archetype ? patched : a)),
    byId: { ...cart.byId, archetypes: { ...cart.byId.archetypes, [archetype]: patched } },
  };
}

/** Give the traveler race another trait (the extra energy of the original is gone). */
export function withTrait(
  cart: Cartridge,
  id: string,
  params: Record<string, number | string> = {},
): Cartridge {
  const base = cart.byId.races.traveler as RaceData;
  const patched = { ...base, trait: { id, params } };
  return {
    ...cart,
    races: cart.races.map((r) => (r.id === 'traveler' ? patched : r)),
    byId: { ...cart.byId, races: { ...cart.byId.races, traveler: patched } },
  };
}

export function patchEvent(cart: Cartridge, id: string, patch: Partial<EventData>): Cartridge {
  const event = { ...(cart.byId.events[id] as EventData), ...patch };
  return {
    ...cart,
    events: cart.events.map((e) => (e.id === id ? event : e)),
    byId: { ...cart.byId, events: { ...cart.byId.events, [id]: event } },
  };
}

export function withVictory(cart: Cartridge, victory: ManifestData['victory']): Cartridge {
  return { ...cart, manifest: { ...cart.manifest, victory } };
}

export const withItem = (cart: Cartridge, item: ItemData): Cartridge => addItems(cart, item);

export const bag = (s: GameState, i: number, items: string[]): GameState =>
  mapPlayer(s, i, (p) => ({ ...p, bag: items }));

export const stat = (s: GameState, i: number, patch: Partial<GameState['players'][number]>) =>
  mapPlayer(s, i, (p) => ({ ...p, ...patch }));

/** A scout standing next to an unresolved event tile, manual dice. */
export function eventTileState(cart: Cartridge, encounterId: string, count: 1 | 2 = 1): GameState {
  const placed = tile(TILE.row, TILE.col, [F, T, F, T], { encounterId, resolved: false });
  const s = withTiles(started(cart, 1, count), placed);
  return { ...s, diceMode: 'manual' };
}

/** Walk the active player onto the event tile. */
export function enterEvent(s: GameState, cart: Cartridge): GameState {
  const r = reduce(s, { type: 'move', to: cell(TILE.row, TILE.col) }, cart);
  if (r.rejected) throw new Error(`move rejected: ${r.rejected.code}`);
  return r.state;
}

export const resolve = (...rolls: number[]): Action => ({ type: 'resolveEvent', rolls });
export const skill = (rolls?: number[], targetId?: string): Action => ({
  type: 'useSkill',
  ...(rolls ? { rolls } : {}),
  ...(targetId ? { targetId } : {}),
});
export const codeOf = (s: GameState, a: Action, cart: Cartridge) =>
  reduce(s, a, cart).rejected?.code;
export const typesOf = (events: { type: string }[]) => events.map((e) => e.type);

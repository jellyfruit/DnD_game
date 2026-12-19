import { loadCartridge } from '../cartridge/load';
import { ENGINE_MAJOR, fetchFromDisk } from '../cartridge/testFixture';
import type { Cartridge } from '../cartridge/types';
import type { KeyValueStore } from '../persistence/storage';
import type { Action } from './actions';
import { createGame, reduce } from './reduce';
import type { GameState } from './state';

/** test-mini on its room map (`map.json`). */
export async function miniRoom(): Promise<Cartridge> {
  const res = await loadCartridge('test-mini', fetchFromDisk, ENGINE_MAJOR);
  if (!res.ok) throw new Error('test-mini failed to load');
  return res.value;
}

/** test-mini on the tile map: its room map left out. */
export async function mini(): Promise<Cartridge> {
  const { map: _room, ...tiles } = await miniRoom();
  return tiles;
}

export function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
}

export function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/** Apply actions, asserting each is accepted. */
export function run(state: GameState, cart: Cartridge, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = reduce(s, a, cart);
    if (r.rejected) throw new Error(`rejected ${a.type}: ${r.rejected.code}`);
    s = r.state;
  }
  return s;
}

export function readyGame(cart: Cartridge): GameState {
  return run(
    createGame(cart, { seed: 1 }),
    cart,
    {
      type: 'setSlot',
      index: 0,
      name: 'Ann',
      color: '#e6194b',
      raceId: 'traveler',
    },
    { type: 'setSlot', index: 0, archetypeId: 'scout' },
  );
}

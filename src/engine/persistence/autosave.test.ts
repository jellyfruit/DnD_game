import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { createGame } from '../core/reduce';
import type { GameState } from '../core/state';
import { memoryStore, mini } from '../core/testHelpers';
import { clearAutosave, readAutosave, writeAutosave } from './autosave';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});
const A = 'dnd_engine_autosave:test-mini:a';
const B = 'dnd_engine_autosave:test-mini:b';
const at = (seq: number): GameState => ({
  ...createGame(cart, { seed: 1 }),
  seq,
});

describe('autosave', () => {
  it('returns null with nothing saved or for another cartridge', () => {
    const store = memoryStore();
    expect(readAutosave(store, 'test-mini')).toBeNull();
    writeAutosave(store, at(1), 10);
    expect(readAutosave(store, 'other')).toBeNull();
  });
  it('alternates a/b and reads the newest', () => {
    const store = memoryStore();
    writeAutosave(store, at(1), 10);
    expect(store.data.has(A)).toBe(true);
    writeAutosave(store, at(2), 11);
    expect(store.data.has(B)).toBe(true);
    writeAutosave(store, at(3), 12);
    expect(JSON.parse(store.data.get(A) as string).seq).toBe(3);
    expect(JSON.parse(store.data.get(B) as string).seq).toBe(2);
    expect(readAutosave(store, 'test-mini')?.seq).toBe(3);
  });
  it('stores a summary and savedAt', () => {
    const store = memoryStore();
    writeAutosave(store, at(1), 99);
    const env = JSON.parse(store.data.get(A) as string);
    expect(env).toMatchObject({
      format: 1,
      savedAt: 99,
      summary: { names: [''], round: 1 },
    });
  });
  it('falls back when the newest is corrupt', () => {
    const store = memoryStore();
    writeAutosave(store, at(1), 1);
    writeAutosave(store, at(2), 2);
    store.set(B, '{not json');
    expect(readAutosave(store, 'test-mini')?.seq).toBe(1);
    store.set(A, JSON.stringify({ format: 2 }));
    expect(readAutosave(store, 'test-mini')).toBeNull();
  });
  it('overwrites a corrupt slot first', () => {
    const store = memoryStore();
    writeAutosave(store, at(5), 1);
    store.set(B, 'garbage');
    writeAutosave(store, at(6), 2);
    expect(JSON.parse(store.data.get(B) as string).seq).toBe(6);
  });
  it('never throws, even if the store does', () => {
    const bad = {
      get: () => {
        throw new Error('boom');
      },
      set: () => {},
      remove: () => {},
    };
    expect(readAutosave(bad, 'test-mini')).toBeNull();
    const nulls = memoryStore();
    nulls.set(A, 'null');
    nulls.set(B, '42');
    expect(readAutosave(nulls, 'test-mini')).toBeNull();
  });
  it('clears both copies', () => {
    const store = memoryStore();
    writeAutosave(store, at(1), 1);
    writeAutosave(store, at(2), 2);
    clearAutosave(store, 'test-mini');
    expect(readAutosave(store, 'test-mini')).toBeNull();
    expect(store.data.size).toBe(0);
  });
});

describe('fitsCartridge (W13)', () => {
  it('refuses a tile-map save on a room-map cartridge and the other way round', async () => {
    const { fitsCartridge } = await import('./autosave');
    const { mini, miniRoom } = await import('../core/testHelpers');
    const { started } = await import('../core/mapTestHelpers');
    const room = started(await miniRoom());
    const tile = started(await mini());
    expect(fitsCartridge(room, true)).toBe(true);
    expect(fitsCartridge(tile, false)).toBe(true);
    expect(fitsCartridge(tile, true)).toBe(false);
    expect(fitsCartridge(room, false)).toBe(false);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { readAutosave } from '../persistence/autosave';
import { createEngine } from './engine';
import { createGame } from './reduce';
import { memoryStore, mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

describe('createEngine', () => {
  it('dispatches, autosaves and notifies on accepted actions', () => {
    const store = memoryStore();
    const eng = createEngine(cart, createGame(cart, { seed: 1 }), {
      store,
      now: () => 123,
    });
    const seen: number[] = [];
    eng.subscribe((s, ev) => seen.push(s.seq + ev.length * 100));
    const r = eng.dispatch({ type: 'setDiceMode', mode: 'manual' });
    expect(r.rejected).toBeUndefined();
    expect(eng.getState().diceMode).toBe('manual');
    expect(seen).toEqual([101]);
    expect(readAutosave(store, 'test-mini')?.seq).toBe(1);
    expect(eng.available().length).toBeGreaterThan(0);
  });
  it('rejected actions neither save nor notify', () => {
    const store = memoryStore();
    const eng = createEngine(cart, createGame(cart, { seed: 1 }), { store });
    let calls = 0;
    eng.subscribe(() => calls++);
    const before = eng.getState();
    const r = eng.dispatch({ type: 'startAdventure' });
    expect(r.rejected?.code).toBe('setupIncomplete');
    expect(calls).toBe(0);
    expect(store.data.size).toBe(0);
    expect(eng.getState()).toBe(before);
  });
  it('unsubscribe stops notifications; works without a store', () => {
    const eng = createEngine(cart, createGame(cart, { seed: 1 }));
    let calls = 0;
    const off = eng.subscribe(() => calls++);
    eng.dispatch({ type: 'setPlayerCount', count: 2 });
    off();
    eng.dispatch({ type: 'setPlayerCount', count: 3 });
    expect(calls).toBe(1);
  });
});

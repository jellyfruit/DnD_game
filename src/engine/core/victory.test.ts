import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { step } from './combatTestHelpers';
import { started } from './mapTestHelpers';
import { bag, enterEvent, eventTileState, resolve, typesOf, withVictory } from './playTestHelpers';
import { mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const gateOpen = { type: 'hasFlag', flag: 'gate-open' } as const;

describe('manifest victory', () => {
  it('is checked after the summary closes, not while it is open', () => {
    const c = withVictory(cart, [gateOpen]);
    const s = enterEvent(eventTileState(c, 'enc-gate'), c);
    const shown = step(s, c, resolve());
    expect(shown.state.phase).toBe('ENCOUNTER');
    const r = step(shown.state, c, { type: 'closeSummary' });
    expect(r.state.phase).toBe('VICTORY');
    expect(typesOf(r.events)).toEqual(expect.arrayContaining(['victory', 'phaseChanged']));
  });
  it('an empty list never wins', () => {
    const s = enterEvent(eventTileState(cart, 'enc-gate'), cart);
    const closed = step(step(s, cart, resolve()).state, cart, { type: 'closeSummary' }).state;
    expect(closed.phase).toBe('EXPLORE');
  });
  it('needs every condition to hold for the same player; flags are global', () => {
    const c = withVictory(cart, [gateOpen, { type: 'hasItem', item: 'tonic' }]);
    let s = { ...started(c, 1, 2), flags: ['gate-open'] };
    s = step(s, c, { type: 'endTurn' }).state;
    expect(s.phase).toBe('EXPLORE');
    const r = step(bag(s, 1, ['tonic']), c, { type: 'endTurn' });
    expect(r.state.phase).toBe('VICTORY');
    expect(r.events.find((e) => e.type === 'victory')).toMatchObject({ playerId: 'p2' });
  });
  it('conditions held by different players do not add up', () => {
    const c = withVictory(cart, [gateOpen, { type: 'hasItem', item: 'tonic' }]);
    const s = bag(started(c, 1, 2), 0, []);
    expect(step({ ...s, flags: [] }, c, { type: 'endTurn' }).state.phase).toBe('EXPLORE');
  });
  it('checks every accepted action in EXPLORE', () => {
    const c = withVictory(cart, [{ type: 'hasItem', item: 'tonic' }]);
    const s = bag(started(c, 1), 0, ['tonic']);
    expect(step(s, c, { type: 'endTurn' }).state.phase).toBe('VICTORY');
  });
});

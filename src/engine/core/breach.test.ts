import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { isStuck, visibleFog } from '../systems/map';
import { traitCheckModifiers } from '../systems/traits';
import { cell, code, F, started, T, tile, withDeck, withPos, withTiles } from './mapTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

let cart: Cartridge;
let stone: Cartridge;
beforeAll(async () => {
  cart = await mini();
  const race = cart.byId.races.traveler as NonNullable<(typeof cart.byId.races)['traveler']>;
  stone = {
    ...cart,
    byId: {
      ...cart.byId,
      races: { traveler: { ...race, trait: { id: 'stone_craft', params: {} } } },
    },
  };
});

const walled = (c: Cartridge, seed = 1, count: 1 | 2 = 1): GameState =>
  withDeck(withTiles(started(c, seed, count), tile(3, 3, [F, F, F, F], { kind: 'camp' })), [
    'hall',
  ]);
const manual = (s: GameState): GameState => ({ ...s, diceMode: 'manual' });
const breach = (dir: 0 | 1 | 2 | 3, rolls?: number[]) =>
  ({ type: 'breach', dir, ...(rolls ? { rolls } : {}) }) as const;

describe('breach', () => {
  it('is only allowed when stuck', () => {
    const s = manual(started(cart));
    expect(isStuck(s, cart)).toBe(false);
    expect(code(s, breach(0, [10]), cart)).toBe('notStuck');
    expect(isStuck(walled(cart), cart)).toBe(true);
    expect(visibleFog(walled(cart), cart)).toEqual([]);
  });
  it('rejects out of bounds, already open and a missing manual roll', () => {
    const edge = manual(withPos(withTiles(walled(cart), tile(0, 3, [F, F, F, F])), cell(0, 3)));
    expect(code(edge, breach(0, [10]), cart)).toBe('outOfBounds');
    const open = manual(
      withTiles(walled(cart), tile(3, 3, [F, T, F, F], { kind: 'camp' }), tile(3, 4, [F, F, F, F])),
    );
    expect(code(open, breach(1, [10]), cart)).toBe('alreadyOpen');
    expect(code(manual(walled(cart)), breach(1), cart)).toBe('needManualRoll');
    expect(code(manual(walled(cart)), breach(1, []), cart)).toBe('needManualRoll');
  });
  it('success into fog opens the exit and previews the tile', () => {
    const r = reduce(manual(walled(cart)), breach(1, [10]), cart);
    expect(r.rejected).toBeUndefined();
    expect(r.state.phase).toBe('TILE_PREVIEW');
    expect(r.state.map.tiles['3,3']?.exits).toEqual([F, T, F, F]);
    expect(r.state.preview).toMatchObject({ from: cell(3, 3), tile: { cell: cell(3, 4) } });
    expect(r.events.map((e) => e.type)).toEqual([
      'checkRolled',
      'passageOpened',
      'tileRevealed',
      'phaseChanged',
    ]);
    const first = r.events[0];
    expect(first).toMatchObject({
      type: 'checkRolled',
      result: { dc: 7, natural: 10, success: true },
    });
    const placed = run(r.state, cart, { type: 'placeTile' });
    expect(placed.map.tiles['3,4']?.exits[3]).toBe(true);
  });
  it('success into a walled neighbour opens both sides and stays in EXPLORE', () => {
    const s = manual(withTiles(walled(cart), tile(3, 4, [F, F, F, F])));
    const r = reduce(s, breach(1, [9]), cart); // 9 + stat 1 = 10 >= 7
    expect(r.state.phase).toBe('EXPLORE');
    expect(r.state.map.tiles['3,3']?.exits).toEqual([F, T, F, F]);
    expect(r.state.map.tiles['3,4']?.exits).toEqual([F, F, F, T]);
    expect(r.events.map((e) => e.type)).toEqual(['checkRolled', 'passageOpened']);
    expect(code(r.state, { type: 'move', to: cell(3, 4) }, cart)).toBeUndefined();
  });
  it('failure ends the turn', () => {
    const s = manual(walled(cart, 1, 2));
    const r = reduce(s, breach(1, [1]), cart); // 1 + stat 1 = 2 < 7
    expect(r.state.phase).toBe('EXPLORE');
    expect(r.state.turn.current).toBe(1);
    expect(r.state.map.tiles['3,3']?.exits).toEqual([F, F, F, F]);
    expect(r.events.map((e) => e.type)).toEqual(['checkRolled', 'turnEnded', 'turnStarted']);
  });
  it('digital mode rolls from the state rng and advances it', () => {
    const s = walled(cart);
    const r = reduce(s, breach(1), cart);
    expect(r.rejected).toBeUndefined();
    expect(r.state.rng.calls).toBeGreaterThan(s.rng.calls);
    expect(reduce(s, breach(1), cart)).toEqual(r);
  });
  it('stone_craft gives advantage on breach', () => {
    const s = manual(walled(stone));
    const lowFirst = reduce(s, breach(1, [1, 10]), stone);
    expect(lowFirst.events[0]).toMatchObject({ result: { mode: 'advantage', natural: 10 } });
    expect(lowFirst.state.phase).toBe('TILE_PREVIEW');
    const plain = manual(walled(cart));
    expect(reduce(plain, breach(1, [1, 10]), cart).state.phase).toBe('EXPLORE');
    const player = s.players[0] as GameState['players'][number];
    expect(traitCheckModifiers(player, 'breach', stone)).toEqual([
      { source: 'stone_craft', advantage: true },
    ]);
    expect(traitCheckModifiers(player, 'puzzle', stone)).toEqual([]);
    expect(traitCheckModifiers(player, 'breach', cart)).toEqual([]);
  });
  it('rejects while a knock-out notice is up', () => {
    const s = manual(walled(cart));
    const k = { ...s, turn: { ...s.turn, koNotice: true } };
    expect(code(k, breach(1, [10]), cart)).toBe('acknowledgeFirst');
  });
});

describe('breach momentum', () => {
  it('a failed breach adds momentum, which then boosts the next breach', () => {
    const failed = reduce(manual(walled(cart)), breach(1, [5]), cart);
    expect(failed.state.players[0]?.momentum).toBe(1);
    const again = reduce(manual(failed.state), breach(1, [5]), cart);
    expect(again.events[0]).toMatchObject({
      type: 'checkRolled',
      result: {
        success: true,
        breakdown: expect.arrayContaining([{ source: 'momentum', value: 1 }]),
      },
    });
    expect(again.state.players[0]?.momentum).toBe(0);
  });
});

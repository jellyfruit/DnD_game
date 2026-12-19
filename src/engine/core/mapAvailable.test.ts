import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge, PuzzleData } from '../cartridge/types';
import type { Action } from './actions';
import { type AvailableAction, getAvailableActions } from './available';
import { cell, F, started, T, tile, withDeck, withMoves, withTiles } from './mapTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { deepFreeze, mini, run } from './testHelpers';

let cart: Cartridge;
let sealed: Cartridge;
beforeAll(async () => {
  cart = await mini();
  sealed = { ...cart, tiles: { ...cart.tiles, camp: { exits: [F, F, F, F] } } };
});

function toAction(av: AvailableAction): Action {
  switch (av.type) {
    case 'move':
      return { type: 'move', to: av.targetCell as never };
    case 'revealTile':
      return { type: 'revealTile', to: av.targetCell as never };
    case 'breach':
      return { type: 'breach', dir: av.dir as never, rolls: [10] };
    case 'rescue':
      return { type: 'rescue', targetId: av.targetId ?? '' };
    case 'setDiceMode':
      return { type: 'setDiceMode', mode: 'manual' };
    case 'unequip':
      return { type: 'unequip', slot: av.slot ?? 'weapon' };
    default:
      return { type: av.type } as Action;
  }
}

function agrees(s: GameState, c: Cartridge = cart) {
  const list = getAvailableActions(s, c);
  for (const av of list) {
    const state = av.type === 'breach' ? { ...s, diceMode: 'manual' as const } : s;
    const rej = reduce(state, toAction(av), c).rejected;
    if (av.enabled) expect(rej, av.type).toBeUndefined();
    else expect(rej?.code, av.type).toBe(av.reason);
  }
  return list;
}

describe('available map actions', () => {
  it('EXPLORE lists moves and reveals with targets', () => {
    const s = withTiles(started(cart), tile(3, 4, [F, T, F, T]), tile(3, 5, [F, F, F, T]));
    const list = agrees(s);
    expect(list.filter((a) => a.type === 'move').map((a) => a.targetCell)).toEqual([
      cell(3, 4),
      cell(3, 5),
    ]);
    expect(list.filter((a) => a.type === 'revealTile').map((a) => a.targetCell)).toEqual([
      cell(2, 3),
      cell(4, 3),
      cell(3, 2),
    ]);
    expect(list.some((a) => a.type === 'breach')).toBe(false);
  });
  it('reveals are disabled without moves left', () => {
    const list = agrees(withMoves(started(cart), 0));
    const reveals = list.filter((a) => a.type === 'revealTile');
    expect(reveals).toHaveLength(4);
    expect(reveals.every((a) => !a.enabled && a.reason === 'noMovesLeft')).toBe(true);
    expect(list.some((a) => a.type === 'move')).toBe(false);
  });
  it('breach appears only when stuck, one per wall direction', () => {
    const s = started(sealed);
    const list = agrees(s, sealed);
    expect(list.filter((a) => a.type === 'breach').map((a) => a.dir)).toEqual([0, 1, 2, 3]);
    expect(list.filter((a) => a.type === 'revealTile')).toHaveLength(0);
  });
  it('TILE_PREVIEW lists rotate, place, redraw, cancel and setDiceMode', () => {
    const s = run(withDeck(started(cart), ['corner']), cart, {
      type: 'revealTile',
      to: cell(3, 4),
    });
    const list = agrees(s);
    expect(list).toEqual([
      { type: 'rotatePreview', enabled: true },
      { type: 'placeTile', enabled: true },
      { type: 'redrawPreview', enabled: false, reason: 'alreadyConnectable' },
      { type: 'cancelPreview', enabled: false, reason: 'mustPlace' },
      { type: 'setDiceMode', enabled: true },
    ]);
    const turned = run(s, cart, { type: 'rotatePreview' }, { type: 'rotatePreview' });
    const l2 = agrees(turned);
    expect(l2.find((a) => a.type === 'placeTile')).toEqual({
      type: 'placeTile',
      enabled: false,
      reason: 'noConnection',
    });
  });
  it('redraw is enabled only for an unconnectable tile, once', () => {
    const s = run(withDeck(started(cart), ['camp', 'camp']), sealed, {
      type: 'revealTile',
      to: cell(3, 4),
    });
    expect(agrees(s, sealed).find((a) => a.type === 'redrawPreview')?.enabled).toBe(true);
    const used = run(s, sealed, { type: 'redrawPreview' });
    expect(agrees(used, sealed).find((a) => a.type === 'redrawPreview')).toEqual({
      type: 'redrawPreview',
      enabled: false,
      reason: 'redrawUsed',
    });
  });
  it('a puzzle of a type the engine does not know counts as an empty tile (no dead end)', () => {
    const s = withTiles(
      started(cart),
      tile(3, 4, [F, T, F, T], { encounterId: 'enc-puzzle', resolved: false }),
    );
    const c = {
      ...cart,
      byId: {
        ...cart.byId,
        puzzles: { scales: { ...(cart.byId.puzzles.scales as PuzzleData), type: 'unknown_type' } },
      },
    };
    const e = run(s, c, { type: 'move', to: cell(3, 4) });
    expect(e.phase).toBe('EXPLORE');
    expect(e.map.tiles['3,4']?.resolved).toBe(true);
  });
});

describe('purity', () => {
  it('map actions do not mutate frozen input', () => {
    const s = deepFreeze(
      withDeck(withTiles(started(cart), tile(3, 4, [F, T, F, T])), ['corner', 'hall']),
    );
    const sealedState = deepFreeze({ ...started(sealed), diceMode: 'manual' as const });
    expect(() => {
      reduce(s, { type: 'move', to: cell(3, 4) }, cart);
      const p = reduce(s, { type: 'revealTile', to: cell(2, 3) }, cart).state;
      reduce(p, { type: 'rotatePreview' }, cart);
      reduce(p, { type: 'placeTile' }, cart);
      reduce(sealedState, { type: 'breach', dir: 1, rolls: [10] }, sealed);
      reduce(sealedState, { type: 'breach', dir: 1, rolls: [1] }, sealed);
      getAvailableActions(p, cart);
    }).not.toThrow();
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { reachable } from '../systems/map';
import { cell, code, F, started, T, tile, withMoves, withPos, withTiles } from './mapTestHelpers';
import { reduce } from './reduce';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const EW = [F, T, F, T] as const;
const row = () =>
  withTiles(started(cart), tile(3, 4, [...EW]), tile(3, 5, [...EW]), tile(3, 6, [F, F, F, T]));

describe('move', () => {
  it('takes the shortest path, spends moves and records lastCell', () => {
    const r = reduce(row(), { type: 'move', to: cell(3, 5) }, cart);
    expect(r.rejected).toBeUndefined();
    expect(r.state.players[0]?.position).toEqual(cell(3, 5));
    expect(r.state.turn.movesLeft).toBe(1);
    expect(r.state.players[0]?.lastCell).toEqual(cell(3, 4));
    expect(r.state.phase).toBe('EXPLORE');
    expect(r.events).toEqual([{ type: 'moved', playerId: 'p1', path: [cell(3, 4), cell(3, 5)] }]);
  });
  it('a single step records the start cell as lastCell', () => {
    const s = run(row(), cart, { type: 'move', to: cell(3, 4) });
    expect(s.turn.movesLeft).toBe(2);
    expect(s.players[0]?.lastCell).toEqual(cell(3, 3));
  });
  it('finds the shortest of several routes', () => {
    const s = withTiles(
      started(cart),
      tile(2, 3, [F, T, T, F]),
      tile(2, 4, [F, F, T, T]),
      tile(3, 4, [T, F, F, T]),
    );
    const r = reduce(s, { type: 'move', to: cell(3, 4) }, cart);
    expect(r.events[0]).toEqual({ type: 'moved', playerId: 'p1', path: [cell(3, 4)] });
  });
  it('exits must match on both sides', () => {
    const s = withTiles(started(cart), tile(3, 4, [T, F, T, F]));
    expect(code(s, { type: 'move', to: cell(3, 4) }, cart)).toBe('noPath');
    const oneWay = withTiles(started(cart), tile(3, 4, [...EW]), tile(3, 5, [F, F, F, F]));
    expect(code(oneWay, { type: 'move', to: cell(3, 5) }, cart)).toBe('noPath');
  });
  it('rejects unrevealed, own cell, too far and out of moves', () => {
    const s = row();
    expect(code(s, { type: 'move', to: cell(0, 0) }, cart)).toBe('notRevealed');
    expect(code(s, { type: 'move', to: cell(3, 3) }, cart)).toBe('noPath');
    expect(code(withMoves(s, 2), { type: 'move', to: cell(3, 6) }, cart)).toBe('tooFar');
    expect(code(withMoves(s, 3), { type: 'move', to: cell(3, 6) }, cart)).toBeUndefined();
    expect(code(withMoves(s, 0), { type: 'move', to: cell(3, 4) }, cart)).toBe('noMovesLeft');
  });
  it('unresolved monster tiles block passing but can be entered', () => {
    const s = withTiles(
      started(cart),
      tile(3, 4, [...EW], { encounterId: 'enc-blob', resolved: false }),
      tile(3, 5, [...EW]),
    );
    expect(code(s, { type: 'move', to: cell(3, 5) }, cart)).toBe('noPath');
    const r = reduce(s, { type: 'move', to: cell(3, 4) }, cart);
    expect(r.state.phase).toBe('ENCOUNTER');
    expect(r.state.encounter).toMatchObject({ cell: cell(3, 4), encounterId: 'enc-blob' });
    expect(r.state.turn.movesLeft).toBe(0);
    expect(r.state.players[0]?.lastCell).toEqual(cell(3, 3));
    expect(r.events).toEqual([
      { type: 'moved', playerId: 'p1', path: [cell(3, 4)] },
      { type: 'encounterStarted', cell: cell(3, 4), encounterId: 'enc-blob' },
      { type: 'phaseChanged', from: 'EXPLORE', to: 'ENCOUNTER' },
      {
        type: 'roundStarted',
        intent: { type: 'attack', text: 'intent.blob.attack' },
        targetId: 'p1',
      },
    ]);
  });
  it('resolved monster tiles can be passed through; non-monster ones too', () => {
    const resolved = withTiles(
      started(cart),
      tile(3, 4, [...EW], { encounterId: 'enc-blob', resolved: true }),
      tile(3, 5, [...EW]),
    );
    expect(code(resolved, { type: 'move', to: cell(3, 5) }, cart)).toBeUndefined();
    const event = withTiles(
      started(cart),
      tile(3, 4, [...EW], { encounterId: 'enc-puzzle', resolved: false }),
      tile(3, 5, [...EW]),
    );
    expect(code(event, { type: 'move', to: cell(3, 5) }, cart)).toBeUndefined();
    expect(run(event, cart, { type: 'move', to: cell(3, 4) }).phase).toBe('ENCOUNTER');
  });
  it('rejects while a knock-out notice is up', () => {
    const s = { ...row(), turn: { ...row().turn, koNotice: true } };
    expect(code(s, { type: 'move', to: cell(3, 4) }, cart)).toBe('acknowledgeFirst');
  });
  it('lastCell stays on the player across turns', () => {
    const s = run(row(), cart, { type: 'move', to: cell(3, 4) }, { type: 'endTurn' });
    expect(s.players[0]?.lastCell).toEqual(cell(3, 3));
  });
});

describe('reachable', () => {
  it('lists cells with path lengths within movesLeft', () => {
    expect(reachable(row(), cart)).toEqual({ '3,4': 1, '3,5': 2, '3,6': 3 });
    expect(reachable(withMoves(row(), 1), cart)).toEqual({ '3,4': 1 });
    expect(reachable(withPos(row(), cell(3, 5)), cart)).toEqual({ '3,4': 1, '3,3': 2, '3,6': 1 });
  });
});

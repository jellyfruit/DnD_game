import { describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { cellKey } from '../systems/grid';
import { getAvailableActions } from './available';
import { code, started } from './mapTestHelpers';
import { reduce } from './reduce';
import type { Cell, GameState } from './state';
import { miniRoom } from './testHelpers';

const at = (s: GameState, row: number, col: number, movesLeft = 4): GameState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, position: { row, col } })),
  turn: { ...s.turn, movesLeft },
});

/** Mark the things on these cells as used (they stop blocking). */
const used = (s: GameState, ...keys: string[]): GameState => {
  const tiles = { ...s.map.tiles };
  for (const k of keys) tiles[k] = { ...(tiles[k] as (typeof tiles)[string]), resolved: true };
  return { ...s, map: { ...s.map, tiles } };
};

const targets = (s: GameState, cart: Cartridge): string[] =>
  getAvailableActions(s, cart)
    .filter((a) => a.type === 'move' && a.enabled && a.targetCell)
    .map((a) => cellKey(a.targetCell as Cell));

describe('room map: moving (W3, M3)', () => {
  it('gives 4 steps a turn', async () => {
    const cart = await miniRoom();
    expect(started(cart).turn.movesLeft).toBe(4);
  });

  it('walks floor and open doors, north/east/south/west, up to the steps left', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    const list = targets(s, cart);
    expect(list).toContain('5,2'); // through the open doorway at 4,2
    expect(list).toContain('3,3');
    expect(list).not.toContain('2,5'); // behind the locked door
    expect(list).not.toContain('0,2'); // wall
    expect(list).not.toContain('1,1'); // the unread note stands there
    expect(list).not.toContain('5,6'); // too far
  });

  it('moves by the shortest path and spends the steps', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    const r = reduce(s, { type: 'move', to: { row: 5, col: 2 } }, cart);
    expect(r.rejected).toBeUndefined();
    expect(r.state.players[0]?.position).toEqual({ row: 5, col: 2 });
    expect(r.state.turn.movesLeft).toBe(1);
    expect(r.events[0]).toMatchObject({
      type: 'moved',
      path: [
        { row: 3, col: 2 },
        { row: 4, col: 2 },
        { row: 5, col: 2 },
      ],
    });
  });

  it('refuses walls, blocked cells and cells too far', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    expect(code(s, { type: 'move', to: { row: 0, col: 2 } }, cart)).toBe('noPath');
    expect(code(s, { type: 'move', to: { row: 2, col: 5 } }, cart)).toBe('noPath');
    expect(code(at(s, 2, 2, 2), { type: 'move', to: { row: 5, col: 2 } }, cart)).toBe('tooFar');
  });

  it('a used thing no longer blocks', async () => {
    const cart = await miniRoom();
    const s = used(started(cart), '1,1');
    expect(targets(s, cart)).toContain('1,1');
  });

  it('stops next to a monster: no walking past it, no steps left', async () => {
    const cart = await miniRoom();
    const s = used(at(started(cart), 5, 2), '5,3', '5,5');
    const list = targets(s, cart);
    expect(list).toContain('5,6'); // next to the boss at 5,7
    expect(list).not.toContain('3,6'); // only reachable past the boss
    const r = reduce(s, { type: 'move', to: { row: 5, col: 6 } }, cart);
    expect(r.state.turn.movesLeft).toBe(0);
  });

  it('can walk away from a monster it starts next to', async () => {
    const cart = await miniRoom();
    const s = used(at(started(cart), 5, 6), '5,3', '5,5');
    expect(targets(s, cart)).toContain('5,4');
  });
});

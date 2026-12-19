import { describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { cellKey } from '../systems/grid';
import { firstCamp, isRoomMode } from '../systems/room/cells';
import { SIGHT_RADIUS, visibleCells } from '../systems/room/sight';
import { started } from './mapTestHelpers';
import type { GameState } from './state';
import { miniRoom } from './testHelpers';

const at = (s: GameState, row: number, col: number): GameState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, position: { row, col } })),
});

describe('room map: state and sight (W2, M1, M2)', () => {
  let cart: Cartridge;
  const start = async () => {
    cart = await miniRoom();
    return started(cart);
  };

  it('is used when the cartridge has a map', async () => {
    await start();
    expect(isRoomMode(cart)).toBe(true);
  });

  it('starts the party at the first camp, with every thing on the map', async () => {
    const s = await start();
    expect(s.players[0]?.position).toEqual(firstCamp(cart));
    expect(firstCamp(cart)).toEqual({ row: 2, col: 2 });
    const chest = s.map.tiles['3,7'];
    expect(chest).toMatchObject({ kind: 'chest', thingId: 'chest', encounterId: 'enc-chest' });
    expect(chest?.resolved).toBe(false);
    expect(s.map.tiles['2,2']).toMatchObject({ kind: 'camp', resolved: true });
  });

  it('sees its own room at the start, but not through walls or a locked door', async () => {
    const s = await start();
    const seen = new Set(s.map.seen);
    expect(seen.has('1,1')).toBe(true);
    expect(seen.has('3,3')).toBe(true);
    // The locked east door itself is seen, the east room behind it is not.
    expect(seen.has('2,4')).toBe(true);
    expect(seen.has('2,5')).toBe(false);
    expect(seen.has('5,4')).toBe(false);
  });

  it('sees no farther than the sight radius', async () => {
    const s = await start();
    const vis = visibleCells(at(s, 5, 1), cart);
    expect(vis.has('5,1')).toBe(true);
    expect(vis.has(`5,${1 + SIGHT_RADIUS}`)).toBe(true);
    expect(vis.has(`5,${2 + SIGHT_RADIUS}`)).toBe(false);
  });

  it('keeps cells once seen (remembered), adding new ones after a move', async () => {
    const s = await start();
    const before = s.map.seen ?? [];
    const moved = at(s, 5, 2);
    const vis = visibleCells(moved, cart);
    expect(vis.has(cellKey({ row: 5, col: 5 }))).toBe(true);
    expect(before.includes('5,5')).toBe(false);
  });

  it('a knocked-out player sees nothing', async () => {
    const s = await start();
    const ko = {
      ...at(s, 5, 1),
      players: at(s, 5, 1).players.map((p) => ({ ...p, ko: { turnsRemaining: 2 } })),
    };
    expect(visibleCells(ko, cart).size).toBe(0);
  });
});

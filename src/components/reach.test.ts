import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../engine/cartridge/types';
import { type AvailableAction, getAvailableActions } from '../engine/core/available';
import { cell, F, started, T, tile, withMoves, withTiles } from '../engine/core/mapTestHelpers';
import { mini } from '../engine/core/testHelpers';
import { openableFog, reachableCells } from './reach';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const EW = [F, T, F, T] as const;
const keys = (cells: { row: number; col: number }[]) =>
  cells.map((c) => `${c.row},${c.col}`).sort();

describe('reachableCells', () => {
  it('is exactly the target cells of the enabled move actions', () => {
    const avail: AvailableAction[] = [
      { type: 'move', enabled: true, targetCell: cell(1, 2) },
      { type: 'move', enabled: false, reason: 'tooFar', targetCell: cell(1, 3) },
      { type: 'revealTile', enabled: true, targetCell: cell(2, 2) },
      { type: 'endTurn', enabled: true },
    ];
    expect(reachableCells(avail)).toEqual([cell(1, 2)]);
  });

  it('matches what the engine offers on a real map', () => {
    const s = withTiles(started(cart), tile(3, 4, [...EW]), tile(3, 5, [F, F, F, T]));
    expect(keys(reachableCells(getAvailableActions(s, cart)))).toEqual(['3,4', '3,5']);
  });

  it('is empty with no moves left', () => {
    const s = withMoves(withTiles(started(cart), tile(3, 4, [...EW])), 0);
    expect(reachableCells(getAvailableActions(s, cart))).toEqual([]);
  });

  it('stops at a monster tile: it can be entered, not passed', () => {
    const s = withTiles(
      started(cart),
      tile(3, 4, [...EW], { encounterId: 'enc-blob', resolved: false }),
      tile(3, 5, [...EW]),
    );
    expect(keys(reachableCells(getAvailableActions(s, cart)))).toEqual(['3,4']);
  });
});

describe('openableFog', () => {
  it('is the enabled reveal targets only', () => {
    const avail: AvailableAction[] = [
      { type: 'revealTile', enabled: true, targetCell: cell(2, 2) },
      { type: 'revealTile', enabled: false, reason: 'noMovesLeft', targetCell: cell(2, 3) },
      { type: 'move', enabled: true, targetCell: cell(1, 2) },
    ];
    expect(openableFog(avail)).toEqual([cell(2, 2)]);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { mini } from '../core/testHelpers';
import {
  campCell,
  cellKey,
  distanceFromCamp,
  inBounds,
  opposite,
  rotateBy,
  rotateCW,
  step,
} from './grid';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

describe('grid', () => {
  it('cellKey and step', () => {
    expect(cellKey({ row: 2, col: 5 })).toBe('2,5');
    const c = { row: 3, col: 3 };
    expect(step(c, 0)).toEqual({ row: 2, col: 3 });
    expect(step(c, 1)).toEqual({ row: 3, col: 4 });
    expect(step(c, 2)).toEqual({ row: 4, col: 3 });
    expect(step(c, 3)).toEqual({ row: 3, col: 2 });
  });
  it('opposite', () => {
    expect([0, 1, 2, 3].map((d) => opposite(d as 0 | 1 | 2 | 3))).toEqual([2, 3, 0, 1]);
  });
  it('rotateCW moves each exit one side clockwise', () => {
    expect(rotateCW([true, false, false, false])).toEqual([false, true, false, false]);
    expect(rotateCW([false, false, false, true])).toEqual([true, false, false, false]);
    expect(rotateBy([true, true, false, false], 2)).toEqual([false, false, true, true]);
    expect(rotateBy([true, true, false, false], 4)).toEqual([true, true, false, false]);
  });
  it('inBounds and distanceFromCamp', () => {
    expect(inBounds({ row: 0, col: 6 }, cart)).toBe(true);
    expect(inBounds({ row: 7, col: 0 }, cart)).toBe(false);
    expect(inBounds({ row: 0, col: -1 }, cart)).toBe(false);
    expect(campCell(cart)).toEqual({ row: 3, col: 3 });
    expect(distanceFromCamp({ row: 0, col: 5 }, cart)).toBe(5);
  });
});

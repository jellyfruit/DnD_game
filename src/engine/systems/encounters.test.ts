import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge, EncounterData } from '../cartridge/types';
import { mini } from '../core/testHelpers';
import { createRng } from '../rules/rng';
import { drawEncounter } from './encounters';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const enc = (id: string, kind: EncounterData['kind'], weight: number, minDistance?: number) =>
  ({
    id,
    kind,
    weight,
    narration: ['n'],
    ...(minDistance === undefined ? {} : { minDistance }),
  }) as EncounterData;

const withPool = (encounters: EncounterData[]): Cartridge => ({ ...cart, encounters });
const near = { row: 3, col: 4 };
const far = { row: 0, col: 6 };

describe('drawEncounter', () => {
  it('never draws story-referenced or boss encounters', () => {
    for (let seed = 0; seed < 200; seed++) {
      const d = drawEncounter(cart, far, createRng(seed));
      expect(['enc-gate', 'enc-boss']).not.toContain(d.encounterId);
    }
  });
  it('respects minDistance', () => {
    const c = withPool([enc('a', 'minion', 1), enc('b', 'minion', 50, 4)]);
    for (let seed = 0; seed < 100; seed++) {
      expect(drawEncounter(c, near, createRng(seed)).encounterId).toBe('a');
    }
    const ids = new Set<string | null>();
    for (let seed = 0; seed < 100; seed++)
      ids.add(drawEncounter(c, far, createRng(seed)).encounterId);
    expect(ids.has('b')).toBe(true);
  });
  it('elite weighting grows with distance', () => {
    const c = withPool([enc('m', 'minion', 4), enc('e', 'elite', 1)]);
    const share = (cell: { row: number; col: number }) => {
      let n = 0;
      for (let seed = 0; seed < 400; seed++) {
        if (drawEncounter(c, cell, createRng(seed)).encounterId === 'e') n++;
      }
      return n;
    };
    expect(share(far)).toBeGreaterThan(share(near) + 40);
  });
  it('empty result is resolved; others are not', () => {
    const c = withPool([enc('x', 'empty', 1)]);
    expect(drawEncounter(c, near, createRng(1))).toMatchObject({
      encounterId: 'x',
      resolved: true,
      narration: 'n',
    });
    const m = withPool([enc('m', 'minion', 1)]);
    expect(drawEncounter(m, near, createRng(1)).resolved).toBe(false);
  });
  it('an empty pool gives no encounter, resolved', () => {
    const c = withPool([enc('b', 'boss', 1)]);
    expect(drawEncounter(c, near, createRng(1))).toMatchObject({
      encounterId: null,
      resolved: true,
    });
  });
  it('is deterministic per seed', () => {
    expect(drawEncounter(cart, near, createRng(9))).toEqual(
      drawEncounter(cart, near, createRng(9)),
    );
  });
});

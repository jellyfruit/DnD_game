import { describe, expect, it } from 'vitest';
import { rollD10 } from './dice';
import { createRng } from './rng';

describe('rollD10', () => {
  it('digital rolls 1-10 and advances the rng', () => {
    const r = rollD10({ kind: 'digital', rng: createRng(3) });
    if (!Array.isArray(r)) throw new Error('expected roll');
    expect(r[0]).toBeGreaterThanOrEqual(1);
    expect(r[0]).toBeLessThanOrEqual(10);
    expect(r[1]).toEqual({ kind: 'digital', rng: { seed: 3, calls: 1 } });
  });
  it('manual consumes values in order', () => {
    const a = rollD10({ kind: 'manual', values: [4, 9] });
    expect(a).toEqual([4, { kind: 'manual', values: [9] }]);
    const b = rollD10({ kind: 'manual', values: [9] });
    expect(b).toEqual([9, { kind: 'manual', values: [] }]);
  });
  it.each([0, 11, 2.5])('rejects %s', (value) => {
    expect(rollD10({ kind: 'manual', values: [value] })).toEqual({
      error: 'invalidManualRoll',
      value,
    });
  });
  it('accepts 1 and 10', () => {
    expect(Array.isArray(rollD10({ kind: 'manual', values: [1] }))).toBe(true);
    expect(Array.isArray(rollD10({ kind: 'manual', values: [10] }))).toBe(true);
  });
  it('empty manual values need a roll', () => {
    expect(rollD10({ kind: 'manual', values: [] })).toEqual({
      error: 'needManualRoll',
    });
  });
  it('does not mutate manual input', () => {
    const values = [3, 4];
    rollD10({ kind: 'manual', values });
    expect(values).toEqual([3, 4]);
  });
});

import { describe, expect, it } from 'vitest';
import { createRng, nextInt, type RngState } from './rng';

function draw(start: RngState, n: number): number[] {
  const out: number[] = [];
  let r = start;
  for (let i = 0; i < n; i++) {
    const [v, next] = nextInt(r, 1, 10);
    out.push(v);
    r = next;
  }
  return out;
}

describe('rng', () => {
  it('same seed gives the same sequence', () => {
    expect(draw(createRng(42), 20)).toEqual(draw(createRng(42), 20));
  });
  it('same (seed, calls) gives the same value', () => {
    const a = nextInt({ seed: 7, calls: 5 }, 1, 10);
    const b = nextInt({ seed: 7, calls: 5 }, 1, 10);
    expect(a).toEqual(b);
    expect(a[1]).toEqual({ seed: 7, calls: 6 });
  });
  it('different seeds differ', () => {
    expect(draw(createRng(1), 20)).not.toEqual(draw(createRng(2), 20));
  });
  it('stays within range over 10,000 draws and hits both ends', () => {
    const values = draw(createRng(123), 10000);
    expect(values.every((v) => Number.isInteger(v) && v >= 1 && v <= 10)).toBe(true);
    expect(values).toContain(1);
    expect(values).toContain(10);
  });
  it('respects arbitrary inclusive ranges', () => {
    let r = createRng(9);
    for (let i = 0; i < 1000; i++) {
      const [v, next] = nextInt(r, -2, 3);
      expect(v).toBeGreaterThanOrEqual(-2);
      expect(v).toBeLessThanOrEqual(3);
      r = next;
    }
  });
  it('does not mutate the input', () => {
    const r = createRng(5);
    const frozen = Object.freeze({ ...r });
    nextInt(frozen, 1, 10);
    expect(r).toEqual({ seed: 5, calls: 0 });
    expect(frozen).toEqual({ seed: 5, calls: 0 });
  });
});

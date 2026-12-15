import { describe, expect, it } from 'vitest';
import { splitEvenly, splitLoot } from './rewards';

describe('rewards', () => {
  it('splits evenly, remainder one by one in order', () => {
    expect(splitEvenly(5, ['a', 'b', 'c'])).toEqual({ a: 2, b: 2, c: 1 });
    expect(splitEvenly(2, ['a', 'b', 'c'])).toEqual({ a: 1, b: 1, c: 0 });
    expect(splitEvenly(3, ['a'])).toEqual({ a: 3 });
    expect(splitEvenly(3, [])).toEqual({});
  });
  it('loot fills the bag then spills', () => {
    expect(splitLoot(['x', 'y'], 5)).toEqual({ items: ['x'], stashed: ['y'] });
    expect(splitLoot(['x'], 6)).toEqual({ items: [], stashed: ['x'] });
  });
});

import { describe, expect, it } from 'vitest';
import { heartPips } from './heartPips';

describe('heartPips (D2: 1 heart = 1 health point)', () => {
  it('shows lost health as empty hearts', () => {
    expect(heartPips(4, 5)).toEqual({ kind: 'pips', full: 4, empty: 1 });
  });

  it('shows all hearts empty at 0', () => {
    expect(heartPips(0, 3)).toEqual({ kind: 'pips', full: 0, empty: 3 });
  });

  it('keeps pips up to a max of 10', () => {
    expect(heartPips(7, 10)).toEqual({ kind: 'pips', full: 7, empty: 3 });
  });

  it('switches to one heart and the number over 10', () => {
    expect(heartPips(12, 12)).toEqual({ kind: 'count', value: 12, max: 12 });
    expect(heartPips(3, 11)).toEqual({ kind: 'count', value: 3, max: 11 });
  });

  it('caps a value above max and below 0', () => {
    expect(heartPips(7, 5)).toEqual({ kind: 'pips', full: 5, empty: 0 });
    expect(heartPips(-2, 4)).toEqual({ kind: 'pips', full: 0, empty: 4 });
    expect(heartPips(15, 12)).toEqual({ kind: 'count', value: 12, max: 12 });
  });
});

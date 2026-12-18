import { expect, it, describe as suite } from 'vitest';
import type { CheckResult } from '../engine/rules/check';
import { neededRoll } from '../engine/rules/check';
import { needOfResult, needText } from './actions';

const result = (dc: number, bonus: number, natural = 2): CheckResult => ({
  rolls: [natural],
  natural,
  mode: 'normal',
  bonus,
  total: natural + bonus,
  dc,
  success: natural + bonus >= dc || natural === 10,
  crit: natural === 10,
  rerolled: false,
  breakdown: [
    { source: 'die', value: natural },
    { source: 'stat', value: bonus },
  ],
});

suite('need after the roll (ENGINE.md 7, one need number per roll)', () => {
  it('is the die face needed, the same number the action button showed', () => {
    const before = neededRoll({ dc: 6, stat: 3, modifiers: [] });
    expect(needOfResult(result(6, 3))).toBe(before);
    expect(needText(needOfResult(result(6, 3)))).toBe('Need 3+');
  });

  it('counts every bonus, not only the stat', () => {
    const before = neededRoll({
      dc: 6,
      stat: 2,
      modifiers: [
        { source: 'gear', bonus: 1 },
        { source: 'momentum', bonus: 1 },
      ],
    });
    expect(needOfResult(result(6, 4))).toBe(before);
    expect(needText(needOfResult(result(6, 4)))).toBe('Need 2+');
  });

  it('says "always" and "only a 10" at the edges', () => {
    expect(needText(needOfResult(result(4, 3)))).toBe(needText(1));
    expect(needText(needOfResult(result(14, 3)))).toBe(needText(11));
    expect(needText(1)).not.toBe(needText(10));
  });

  it('a die at or above the need succeeds', () => {
    for (const natural of [1, 2, 3, 4, 9]) {
      const r = result(6, 3, natural);
      expect(natural >= needOfResult(r)).toBe(r.success);
    }
  });
});

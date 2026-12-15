import { describe, expect, it } from 'vitest';
import { type CheckInput, type CheckResult, neededRoll, rerollCheck, resolveCheck } from './check';
import type { DiceSource } from './dice';

const manual = (...values: number[]): DiceSource => ({
  kind: 'manual',
  values,
});

function ok(r: ReturnType<typeof resolveCheck>) {
  if ('error' in r) throw new Error(r.error);
  return r;
}

const base: CheckInput = { dc: 8, stat: 2, modifiers: [] };

describe('resolveCheck', () => {
  it('computes total and breakdown', () => {
    const { result, dice } = ok(
      resolveCheck(
        {
          ...base,
          modifiers: [
            { source: 'gear:rope', bonus: 1 },
            { source: 'coop', bonus: 2 },
          ],
        },
        manual(5, 7),
      ),
    );
    expect(result.natural).toBe(5);
    expect(result.bonus).toBe(5);
    expect(result.total).toBe(10);
    expect(result.mode).toBe('normal');
    expect(result.rolls).toEqual([5]);
    expect(result.breakdown).toEqual([
      { source: 'die', value: 5 },
      { source: 'stat', value: 2 },
      { source: 'gear:rope', value: 1 },
      { source: 'coop', value: 2 },
    ]);
    expect(dice).toEqual(manual(7));
  });
  it('meeting the DC exactly succeeds, one short fails', () => {
    expect(ok(resolveCheck(base, manual(6))).result.success).toBe(true);
    expect(ok(resolveCheck(base, manual(5))).result.success).toBe(false);
  });
  it('natural 10 succeeds even when total < dc', () => {
    const { result } = ok(resolveCheck({ ...base, dc: 20 }, manual(10)));
    expect(result.total).toBeLessThan(20);
    expect(result.success).toBe(true);
  });
  it('natural 1 is not an automatic failure', () => {
    const { result } = ok(resolveCheck({ ...base, stat: 8 }, manual(1)));
    expect(result.success).toBe(true);
  });
  it('advantage keeps the higher of two dice', () => {
    const { result } = ok(
      resolveCheck({ ...base, modifiers: [{ source: 'trait:x', advantage: true }] }, manual(3, 9)),
    );
    expect(result.mode).toBe('advantage');
    expect(result.rolls).toEqual([3, 9]);
    expect(result.natural).toBe(9);
  });
  it('disadvantage keeps the lower of two dice', () => {
    const { result } = ok(
      resolveCheck({ ...base, modifiers: [{ source: 'x', disadvantage: true }] }, manual(9, 3)),
    );
    expect(result.mode).toBe('disadvantage');
    expect(result.natural).toBe(3);
  });
  it('advantage and disadvantage cancel to normal with one die', () => {
    const { result, dice } = ok(
      resolveCheck(
        {
          ...base,
          modifiers: [
            { source: 'a', advantage: true },
            { source: 'b', disadvantage: true },
          ],
        },
        manual(4, 9),
      ),
    );
    expect(result.mode).toBe('normal');
    expect(result.rolls).toEqual([4]);
    expect(dice).toEqual(manual(9));
  });
  it('crit defaults to 10 only; critOn [9,10] makes 9 a crit', () => {
    expect(ok(resolveCheck(base, manual(9))).result.crit).toBe(false);
    expect(ok(resolveCheck(base, manual(10))).result.crit).toBe(true);
    expect(ok(resolveCheck({ ...base, critOn: [9, 10] }, manual(9))).result.crit).toBe(true);
  });
  it('passes dice errors through', () => {
    expect(resolveCheck(base, manual())).toEqual({ error: 'needManualRoll' });
    expect(resolveCheck(base, manual(11))).toEqual({
      error: 'invalidManualRoll',
      value: 11,
    });
    expect(
      resolveCheck({ ...base, modifiers: [{ source: 'a', advantage: true }] }, manual(5)),
    ).toEqual({ error: 'needManualRoll' });
  });
  it('works with a digital source', () => {
    const r = ok(resolveCheck(base, { kind: 'digital', rng: { seed: 1, calls: 0 } }));
    expect(r.dice).toEqual({ kind: 'digital', rng: { seed: 1, calls: 1 } });
  });
});

describe('rerollCheck', () => {
  const input: CheckInput = { ...base, canReroll: true };
  const failed = (dice: DiceSource, inp = input): CheckResult => ok(resolveCheck(inp, dice)).result;

  it('keeps the higher natural when the new die is higher', () => {
    const first = ok(resolveCheck(input, manual(2, 8)));
    expect(first.result.success).toBe(false);
    const { result, dice } = ok(rerollCheck(first.result, input, first.dice));
    expect(result.natural).toBe(8);
    expect(result.rolls).toEqual([2, 8]);
    expect(result.rerolled).toBe(true);
    expect(result.success).toBe(true);
    expect(dice).toEqual(manual());
  });
  it('keeps the old natural when the new die is lower', () => {
    const first = ok(resolveCheck(input, manual(4, 1)));
    const { result } = ok(rerollCheck(first.result, input, first.dice));
    expect(result.natural).toBe(4);
    expect(result.rerolled).toBe(true);
  });
  it('rerolls in the same mode (advantage rolls two more)', () => {
    const inp: CheckInput = {
      ...input,
      dc: 15,
      modifiers: [{ source: 'a', advantage: true }],
    };
    const first = ok(resolveCheck(inp, manual(2, 3, 6, 5)));
    const { result } = ok(rerollCheck(first.result, inp, first.dice));
    expect(result.rolls).toEqual([2, 3, 6, 5]);
    expect(result.natural).toBe(6);
  });
  it('is refused when already rerolled', () => {
    const first = ok(resolveCheck(input, manual(1, 1, 1)));
    const second = ok(rerollCheck(first.result, input, first.dice));
    expect(rerollCheck(second.result, input, second.dice)).toEqual({
      error: 'rerollNotAllowed',
    });
  });
  it('is refused when already successful', () => {
    expect(rerollCheck(failed(manual(9)), input, manual(5))).toEqual({
      error: 'rerollNotAllowed',
    });
  });
  it('is refused when not allowed', () => {
    const prev = failed(manual(1), base);
    expect(rerollCheck(prev, base, manual(5))).toEqual({
      error: 'rerollNotAllowed',
    });
  });
  it('passes dice errors through', () => {
    expect(rerollCheck(failed(manual(1)), input, manual())).toEqual({
      error: 'needManualRoll',
    });
  });
});

describe('neededRoll', () => {
  it('is dc minus stat and all modifier bonuses', () => {
    expect(neededRoll({ dc: 8, stat: 2, modifiers: [{ source: 'gear', bonus: 1 }] })).toBe(5);
    expect(neededRoll({ dc: 8, stat: 2, modifiers: [{ source: 'x', advantage: true }] })).toBe(6);
  });
  it('can be at or below 1 (always) or at 10 and above (only 10)', () => {
    expect(neededRoll({ dc: 5, stat: 4, modifiers: [{ source: 'm', bonus: 2 }] })).toBe(-1);
    expect(neededRoll({ dc: 11, stat: 1, modifiers: [] })).toBe(10);
  });
});

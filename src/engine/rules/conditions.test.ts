import { describe, expect, it } from 'vitest';
import { type ConditionContext, checkAll, checkCondition } from './conditions';

const ctx: ConditionContext = {
  flags: ['met-guide'],
  items: ['rope'],
  stats: [1, 2, 3, 4],
  race: 'human',
};

describe('checkCondition', () => {
  it('hasFlag', () => {
    expect(checkCondition({ type: 'hasFlag', flag: 'met-guide' }, ctx)).toBe(true);
    expect(checkCondition({ type: 'hasFlag', flag: 'other' }, ctx)).toBe(false);
  });
  it('notFlag', () => {
    expect(checkCondition({ type: 'notFlag', flag: 'other' }, ctx)).toBe(true);
    expect(checkCondition({ type: 'notFlag', flag: 'met-guide' }, ctx)).toBe(false);
  });
  it('hasItem', () => {
    expect(checkCondition({ type: 'hasItem', item: 'rope' }, ctx)).toBe(true);
    expect(checkCondition({ type: 'hasItem', item: 'key' }, ctx)).toBe(false);
  });
  it('statAtLeast', () => {
    expect(checkCondition({ type: 'statAtLeast', stat: 2, value: 3 }, ctx)).toBe(true);
    expect(checkCondition({ type: 'statAtLeast', stat: 2, value: 4 }, ctx)).toBe(false);
    expect(checkCondition({ type: 'statAtLeast', stat: 0, value: 2 }, ctx)).toBe(false);
  });
  it('raceIs', () => {
    expect(checkCondition({ type: 'raceIs', race: 'human' }, ctx)).toBe(true);
    expect(checkCondition({ type: 'raceIs', race: 'other' }, ctx)).toBe(false);
  });
});

describe('checkAll', () => {
  it('empty or undefined is true', () => {
    expect(checkAll([], ctx)).toBe(true);
    expect(checkAll(undefined, ctx)).toBe(true);
  });
  it('requires every condition', () => {
    const yes = { type: 'hasItem', item: 'rope' } as const;
    const no = { type: 'hasItem', item: 'key' } as const;
    expect(checkAll([yes, yes], ctx)).toBe(true);
    expect(checkAll([yes, no], ctx)).toBe(false);
  });
});

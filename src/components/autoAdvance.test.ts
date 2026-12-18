import { expect, it, describe as suite } from 'vitest';
import type { CheckResult } from '../engine/rules/check';
import { autoAdvanceMs, type Beat } from './beats';

const result: CheckResult = {
  rolls: [6],
  natural: 6,
  mode: 'normal',
  bonus: 2,
  total: 8,
  dc: 6,
  success: true,
  crit: false,
  rerolled: false,
  breakdown: [{ source: 'die', value: 6 }],
};

const text = (win: boolean): Beat => ({ kind: 'text', from: 0, lines: ['A line.'], win });
const roll: Beat = {
  kind: 'roll',
  from: 0,
  rollKind: 'attack',
  name: 'P1',
  color: '#fff',
  result,
  tumble: false,
  moveName: null,
  stats: [],
};

suite('beat pacing (ENGINE.md 7, narration moves on by itself)', () => {
  it('a narration beat moves on after about 1.5 s', () => {
    expect(autoAdvanceMs(text(false), false)).toBe(1500);
  });

  it('a won-fight narration beat still waits for a tap', () => {
    expect(autoAdvanceMs(text(true), false)).toBeNull();
  });

  it('roll, damage and monster-acts beats wait for a tap', () => {
    const damage = { kind: 'damage', from: 0 } as unknown as Beat;
    const acts = { kind: 'acts', from: 0 } as unknown as Beat;
    for (const b of [roll, damage, acts]) expect(autoAdvanceMs(b, false)).toBeNull();
  });

  it('auto-play still moves every beat on, narration no slower than before', () => {
    expect(autoAdvanceMs(roll, true)).toBe(1800);
    expect(autoAdvanceMs(text(true), true)).toBe(1800);
    expect(autoAdvanceMs(text(false), true)).toBe(1500);
  });
});

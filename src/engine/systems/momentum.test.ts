import { describe, expect, it } from 'vitest';
import type { Player } from '../core/state';
import { afterCheck, momentumModifier } from './momentum';

const p = (momentum: number) => ({ momentum }) as Player;

describe('momentum', () => {
  it('failure adds 1, capped at 2', () => {
    expect(afterCheck(p(0), false).momentum).toBe(1);
    expect(afterCheck(p(1), false).momentum).toBe(2);
    expect(afterCheck(p(2), false).momentum).toBe(2);
  });
  it('success resets to 0', () => {
    expect(afterCheck(p(2), true).momentum).toBe(0);
  });
  it('adds its value as a bonus with source momentum', () => {
    expect(momentumModifier(p(2))).toEqual({ source: 'momentum', bonus: 2 });
  });
});

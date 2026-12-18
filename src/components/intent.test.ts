import { describe, expect, it } from 'vitest';
import type { MonsterData } from '../engine/cartridge/types';
import { DEFAULT_HEAL } from '../engine/core/monsterTurn';
import { createMonster } from '../engine/systems/monster';
import { intentView } from './intent';

const data = (telegraph: MonsterData['telegraph']): MonsterData =>
  ({ id: 'm', damage: 2, telegraph, tier: 'minion', health: 5 }) as unknown as MonsterData;

const monster = (d: MonsterData, extra: Partial<ReturnType<typeof createMonster>> = {}) => ({
  ...createMonster(d, 1),
  targetId: 'p1',
  ...extra,
});

describe('intentView (next move on the monster card)', () => {
  it('attack: the monster damage, aimed at its target', () => {
    const d = data([{ type: 'attack', text: 'x.attack' }]);
    expect(intentView(monster(d), d)).toEqual({
      type: 'attack',
      amount: 2,
      targetId: 'p1',
      stunned: false,
      text: 'x.attack',
    });
  });

  it('attack with its own amount uses it', () => {
    const d = data([{ type: 'attack', amount: 3, text: 'x.attack' }]);
    expect(intentView(monster(d), d).amount).toBe(3);
  });

  it('charge: the big hit it is winding up, no target yet', () => {
    const d = data([{ type: 'charge', amount: 4, text: 'x.charge' }]);
    expect(intentView(monster(d), d)).toMatchObject({ type: 'charge', amount: 4, targetId: null });
  });

  it('a queued charge shows as a heavy hit at the target', () => {
    const d = data([{ type: 'charge', amount: 4, text: 'x.charge' }]);
    expect(intentView(monster(d, { charging: 4 }), d)).toMatchObject({
      type: 'heavy',
      amount: 4,
      targetId: 'p1',
    });
  });

  it('guard: no amount, no target', () => {
    const d = data([{ type: 'guard', text: 'x.guard' }]);
    const v = intentView(monster(d), d);
    expect(v).toMatchObject({ type: 'guard', targetId: null });
    expect(v.amount).toBeUndefined();
  });

  it('heal: its amount, or the default heal', () => {
    const d = data([{ type: 'heal', text: 'x.heal' }]);
    expect(intentView(monster(d), d)).toMatchObject({
      type: 'heal',
      amount: DEFAULT_HEAL,
      targetId: null,
    });
  });

  it('special: aimed at its target, no amount', () => {
    const d = data([{ type: 'special', text: 'x.special' }]);
    const v = intentView(monster(d), d);
    expect(v).toMatchObject({ type: 'special', targetId: 'p1' });
    expect(v.amount).toBeUndefined();
  });

  it('a missing target is null', () => {
    const d = data([{ type: 'attack', text: 'x.attack' }]);
    expect(intentView(monster(d, { targetId: null }), d).targetId).toBeNull();
  });

  it('carries stunned', () => {
    const d = data([{ type: 'attack', text: 'x.attack' }]);
    expect(intentView(monster(d, { stunned: true }), d).stunned).toBe(true);
  });

  it('follows the telegraph index', () => {
    const d = data([
      { type: 'attack', text: 'a' },
      { type: 'guard', text: 'g' },
    ]);
    expect(intentView(monster(d, { intentIndex: 1 }), d).type).toBe('guard');
  });
});

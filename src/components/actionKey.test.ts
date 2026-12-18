import { expect, it, describe as suite } from 'vitest';
import type { AvailableAction } from '../engine/core/available';
import { actionKey } from './actions';

suite('actionKey (T6: no duplicate button keys)', () => {
  it('attack moves on the same target get different keys', () => {
    const moves: AvailableAction[] = ['light', 'normal', 'heavy'].map((moveId) => ({
      type: 'attack',
      enabled: true,
      targetId: 'm1',
      moveId,
    }));
    expect(new Set(moves.map(actionKey)).size).toBe(3);
  });

  it('tells apart targets, items, sources, directions and players', () => {
    const list: AvailableAction[] = [
      { type: 'useItem', enabled: true, itemId: 'a' },
      { type: 'useItem', enabled: true, itemId: 'b' },
      { type: 'useItem', enabled: true, itemId: 'a', targetId: 'p2' },
      { type: 'reroll', enabled: true, source: 'item' },
      { type: 'reroll', enabled: true, source: 'skill' },
      { type: 'breach', enabled: true, dir: 0 },
      { type: 'breach', enabled: true, dir: 2 },
      { type: 'rescue', enabled: true, playerId: 'p1' },
      { type: 'rescue', enabled: true, playerId: 'p2' },
    ];
    expect(new Set(list.map(actionKey)).size).toBe(list.length);
  });

  it('is stable for the same action', () => {
    const a: AvailableAction = { type: 'attack', enabled: true, targetId: 'm1', moveId: 'heavy' };
    expect(actionKey(a)).toBe(actionKey({ ...a, enabled: false, need: 7 }));
  });
});

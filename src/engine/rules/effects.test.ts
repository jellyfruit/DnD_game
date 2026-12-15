import { describe, expect, it } from 'vitest';
import { applyEffects, type EffectTarget } from './effects';

const base: EffectTarget = {
  health: 5,
  maxHealth: 10,
  energy: 3,
  maxEnergy: 5,
  gold: 4,
  stars: 0,
  bag: ['rope'],
  flags: [],
  tileCleared: false,
  won: false,
};

describe('applyEffects', () => {
  it('modifyHealth changes and clamps both ends', () => {
    expect(applyEffects([{ type: 'modifyHealth', amount: 2 }], base)).toEqual({
      target: { ...base, health: 7 },
      events: [{ type: 'healthChanged', from: 5, to: 7 }],
    });
    const up = applyEffects([{ type: 'modifyHealth', amount: 99 }], base);
    expect(up.target.health).toBe(10);
    expect(up.events).toEqual([{ type: 'healthChanged', from: 5, to: 10 }]);
  });
  it('healthZero fires once when dropping to 0', () => {
    const r = applyEffects(
      [
        { type: 'modifyHealth', amount: -99 },
        { type: 'modifyHealth', amount: -1 },
      ],
      base,
    );
    expect(r.target.health).toBe(0);
    expect(r.events).toEqual([{ type: 'healthChanged', from: 5, to: 0 }, { type: 'healthZero' }]);
  });
  it('no event when value does not change', () => {
    const full = { ...base, health: 10 };
    expect(applyEffects([{ type: 'modifyHealth', amount: 3 }], full).events).toEqual([]);
    expect(applyEffects([{ type: 'modifyEnergy', amount: 0 }], base).events).toEqual([]);
    expect(applyEffects([{ type: 'modifyGold', amount: 0 }], base).events).toEqual([]);
  });
  it('modifyEnergy clamps both ends', () => {
    const up = applyEffects([{ type: 'modifyEnergy', amount: 9 }], base);
    expect(up.target.energy).toBe(5);
    expect(up.events).toEqual([{ type: 'energyChanged', from: 3, to: 5 }]);
    const down = applyEffects([{ type: 'modifyEnergy', amount: -9 }], base);
    expect(down.target.energy).toBe(0);
    expect(down.events).toEqual([{ type: 'energyChanged', from: 3, to: 0 }]);
  });
  it('modifyGold floors at 0', () => {
    const r = applyEffects([{ type: 'modifyGold', amount: -10 }], base);
    expect(r.target.gold).toBe(0);
    expect(r.events).toEqual([{ type: 'goldChanged', from: 4, to: 0 }]);
    expect(applyEffects([{ type: 'modifyGold', amount: 3 }], base).target.gold).toBe(7);
  });
  it('grantStars', () => {
    const r = applyEffects([{ type: 'grantStars', amount: 2 }], base);
    expect(r.target.stars).toBe(2);
    expect(r.events).toEqual([{ type: 'starsGained', amount: 2 }]);
  });
  it('grantItem adds, and reports bagFull at 6', () => {
    const r = applyEffects([{ type: 'grantItem', item: 'key' }], base);
    expect(r.target.bag).toEqual(['rope', 'key']);
    expect(r.events).toEqual([{ type: 'itemGained', item: 'key' }]);
    const full = { ...base, bag: ['a', 'b', 'c', 'd', 'e', 'f'] };
    const f = applyEffects([{ type: 'grantItem', item: 'key' }], full);
    expect(f.target.bag).toEqual(full.bag);
    expect(f.events).toEqual([{ type: 'bagFull', item: 'key' }]);
  });
  it('removeItem removes one copy, or reports itemMissing', () => {
    const dup = { ...base, bag: ['rope', 'key', 'rope'] };
    const r = applyEffects([{ type: 'removeItem', item: 'rope' }], dup);
    expect(r.target.bag).toEqual(['key', 'rope']);
    expect(r.events).toEqual([{ type: 'itemRemoved', item: 'rope' }]);
    const m = applyEffects([{ type: 'removeItem', item: 'nope' }], base);
    expect(m.target).toEqual(base);
    expect(m.events).toEqual([{ type: 'itemMissing', item: 'nope' }]);
  });
  it('setFlag adds once, no duplicate and no event the second time', () => {
    const r = applyEffects(
      [
        { type: 'setFlag', flag: 'f' },
        { type: 'setFlag', flag: 'f' },
      ],
      base,
    );
    expect(r.target.flags).toEqual(['f']);
    expect(r.events).toEqual([{ type: 'flagSet', flag: 'f' }]);
  });
  it('clearTile and winGame', () => {
    const r = applyEffects([{ type: 'clearTile' }, { type: 'winGame' }], base);
    expect(r.target.tileCleared).toBe(true);
    expect(r.target.won).toBe(true);
    expect(r.events).toEqual([{ type: 'tileCleared' }, { type: 'gameWon' }]);
  });
  it('applies in order; later effects see earlier results', () => {
    const r = applyEffects(
      [
        { type: 'modifyGold', amount: -4 },
        { type: 'modifyGold', amount: -1 },
        { type: 'modifyGold', amount: 2 },
      ],
      base,
    );
    expect(r.target.gold).toBe(2);
    expect(r.events).toEqual([
      { type: 'goldChanged', from: 4, to: 0 },
      { type: 'goldChanged', from: 0, to: 2 },
    ]);
    const g = applyEffects(
      [
        { type: 'removeItem', item: 'key' },
        { type: 'grantItem', item: 'key' },
      ],
      base,
    );
    expect(g.events[0]).toEqual({ type: 'itemMissing', item: 'key' });
  });
  it('does not mutate the input', () => {
    const t = structuredClone(base);
    const r = applyEffects(
      [
        { type: 'grantItem', item: 'x' },
        { type: 'setFlag', flag: 'f' },
        { type: 'modifyHealth', amount: -1 },
      ],
      t,
    );
    expect(t).toEqual(base);
    expect(r.target).not.toBe(t);
  });
});

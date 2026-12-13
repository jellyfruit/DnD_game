import { describe, expect, it } from 'vitest';
import {
  addSoloCompanions, adjustBonus, baselineStats, bonusPointsLeft, canAddBonus, createHero, createHeroFromPreset,
  firstActiveHeroId, importTravelerHero, awardXp, canLevelUp, earnedLevel, levelUp, randomHero, randomName, validateBonus, validateParty,
} from '../src/engine/heroBuilder';
import { createSeededRng } from '../src/engine/rng';
import { demoCartridge } from './helpers';

const cart = demoCartridge();
const origin = (id: string) => cart.origins.find((o) => o.id === id)!;
const role = (id: string) => cart.roles.find((r) => r.id === id)!;

describe('baseline stats', () => {
  it('adds origin adjustments to role stats', () => {
    // guard 14/10/13/8/10/10 + north grit +1
    expect(baselineStats(origin('north'), role('guard'))).toEqual({ might: 14, agility: 10, grit: 14, logic: 8, sense: 10, charm: 10 });
  });
  it('clamps to 8–15', () => {
    const o = { ...origin('north'), statAdjustments: { might: 5, logic: -5 } };
    const b = baselineStats(o, role('guard'));
    expect(b.might).toBe(15);
    expect(b.logic).toBe(8);
  });
});

describe('5 bonus points', () => {
  const base = baselineStats(origin('north'), role('guard'));
  it('adjusts one point at a time and never goes below baseline', () => {
    let b = adjustBonus(base, {}, 'might', -1);
    expect(b.might).toBe(0);
    b = adjustBonus(base, b, 'might', 1);
    expect(b.might).toBe(1);
  });
  it('stops at 5 points', () => {
    let b = {};
    for (let i = 0; i < 9; i++) b = adjustBonus(base, b, i % 2 ? 'agility' : 'logic', 1);
    expect(bonusPointsLeft(b)).toBe(0);
    expect(canAddBonus(base, b, 'charm')).toBe(false);
  });
  it('stops at a stat of 18', () => {
    const high = { ...base, might: 15 };
    let b = {};
    for (let i = 0; i < 5; i++) b = adjustBonus(high, b, 'might', 1);
    expect(b).toMatchObject({ might: 3 });
    expect(validateBonus(high, { might: 4 })).toMatch(/18/);
  });
  it('rejects overspending and negatives', () => {
    expect(validateBonus(base, { might: 3, logic: 3 })).toMatch(/5/);
    expect(validateBonus(base, { might: -1 })).not.toBeNull();
    expect(validateBonus(base, { might: 2, logic: 3 })).toBeNull();
  });
});

describe('createHero', () => {
  it('builds a level 1 hero from role and origin', () => {
    const h = createHero(cart, { id: 'a', name: '  Zed ', originId: 'north', roleId: 'guard', bonusAllocated: { might: 2 } });
    expect(h).toMatchObject({
      name: 'Zed', level: 1, xp: 0, vitality: 12, maxVitality: 12, focusPool: 2, maxFocusPool: 2,
      focusStars: 0, isCompanion: false, isWinded: false, mathMode: 'math_quiz', sourceCartridgeId: 'demo-trial',
    });
    expect(h.bonusAllocated.might).toBe(2);
    expect(h.tags.sort()).toEqual(['hardy', 'protector']);
    expect(h.quickSlots).toEqual([]);
  });
  it('uses a fallback name and rejects bad input', () => {
    expect(createHero(cart, { id: 'a', name: '   ', originId: 'north', roleId: 'guard' }).name).toBe('Hero');
    expect(() => createHero(cart, { id: 'a', name: 'x', originId: 'nope', roleId: 'guard' })).toThrow();
    expect(() => createHero(cart, { id: 'a', name: 'x', originId: 'north', roleId: 'guard', bonusAllocated: { might: 6 } })).toThrow();
  });
  it('every preset builds', () => {
    for (const p of cart.presets) expect(createHeroFromPreset(cart, p, p.id).name).toBe(p.name);
  });
});

describe('randomizer', () => {
  it('is deterministic for a seed and always valid', () => {
    const a = randomHero(createSeededRng(5), cart, 'r');
    const b = randomHero(createSeededRng(5), cart, 'r');
    expect(a).toEqual(b);
    for (let s = 0; s < 50; s++) {
      const h = randomHero(createSeededRng(s), cart, 'r');
      expect(cart.namePool).toContain(h.name);
      expect(cart.quirkPool).toContain(h.quirk);
    }
  });
  it('random name avoids taken names', () => {
    const taken = cart.namePool.slice(1);
    for (let s = 0; s < 20; s++) expect(randomName(createSeededRng(s), cart, taken)).toBe(cart.namePool[0]);
  });
});

describe('party', () => {
  const solo = [createHero(cart, { id: 'p1', name: 'Solo', originId: 'north', roleId: 'guard' })];
  it('solo play adds 1 or 2 NPC companions who cannot be active', () => {
    const one = addSoloCompanions(createSeededRng(1), cart, solo, 1);
    expect(one).toHaveLength(2);
    expect(one[1].isCompanion).toBe(true);
    const two = addSoloCompanions(createSeededRng(1), cart, solo, 2);
    expect(two).toHaveLength(3);
    expect(new Set(two.map((h) => h.id)).size).toBe(3);
    expect(firstActiveHeroId(two)).toBe('p1');
    expect(validateParty(two)).toBeNull();
  });
  it('companions are not added twice or to a bigger party', () => {
    const two = addSoloCompanions(createSeededRng(1), cart, solo, 2);
    expect(addSoloCompanions(createSeededRng(2), cart, two, 2)).toHaveLength(3);
    const duo = [...solo, createHero(cart, { id: 'p2', name: 'B', originId: 'coast', roleId: 'scout' })];
    expect(addSoloCompanions(createSeededRng(1), cart, duo, 2)).toHaveLength(2);
  });
  it('prefers companions with a different role', () => {
    const c = addSoloCompanions(createSeededRng(3), cart, solo, 2).filter((h) => h.isCompanion);
    expect(c.every((h) => h.roleId !== 'guard')).toBe(true);
  });
  it('validates party size and needs a player hero', () => {
    expect(validateParty([])).not.toBeNull();
    const companion = { ...solo[0], isCompanion: true };
    expect(validateParty([companion])).not.toBeNull();
    const five = Array.from({ length: 5 }, (_, i) => ({ ...solo[0], id: `h${i}` }));
    expect(validateParty(five)).toMatch(/4/);
  });
});

describe('traveler import', () => {
  it('keeps stats, level and xp; drops equipment', () => {
    const src = { ...createHero(cart, { id: 'a', name: 'Trav', originId: 'north', roleId: 'guard', bonusAllocated: { might: 3 } }), level: 3, xp: 11, focusStars: 2, equipped: { main_hand: cart.items[0] } };
    const out = importTravelerHero(cart, src, 'coast', 'thinker', 'b');
    expect(out).toMatchObject({ id: 'b', name: 'Trav', level: 3, xp: 11, roleId: 'thinker', originId: 'coast', sourceCartridgeId: 'demo-trial', focusStars: 2 });
    expect(out.baseStats).toEqual(src.baseStats);
    expect(out.bonusAllocated).toEqual(src.bonusAllocated);
    expect(out.equipped).toEqual({});
    expect(out.maxVitality).toBe(8 + 4);
  });
});

describe('xp and level-up', () => {
  const hero = () => createHero(cart, { id: 'a', name: 'A', originId: 'north', roleId: 'guard', bonusAllocated: { might: 2 } });
  it('earns a level per 5 XP, max level 5, and the whole party shares XP', () => {
    expect([0, 4, 5, 9, 10, 20, 99].map(earnedLevel)).toEqual([1, 1, 2, 2, 3, 5, 5]);
    const party = awardXp([hero(), { ...hero(), id: 'b' }], 3);
    expect(party.map((h) => h.xp)).toEqual([3, 3]);
  });
  it('level-up adds the point to baseStats (not bonusAllocated), +2 vitality, +1 focus on even levels', () => {
    const h = { ...hero(), xp: 5 };
    expect(canLevelUp(h)).toBe(true);
    const up = levelUp(h, 'logic')!;
    expect(up.level).toBe(2);
    expect(up.baseStats.logic).toBe(h.baseStats.logic + 1);
    expect(up.bonusAllocated).toEqual(h.bonusAllocated);
    expect(up.maxVitality).toBe(h.maxVitality + 2);
    expect(up.maxFocusPool).toBe(h.maxFocusPool + 1);
    expect(canLevelUp(up)).toBe(false); // XP 5 only earns level 2
    const lvl3 = levelUp({ ...up, xp: 10 }, 'might')!;
    expect(lvl3.maxFocusPool).toBe(up.maxFocusPool); // odd level: no focus gain
  });
  it('refuses without enough XP, at max level, or when the stat is at 18', () => {
    expect(levelUp(hero(), 'logic')).toBeNull();
    expect(levelUp({ ...hero(), xp: 50, level: 5 }, 'logic')).toBeNull();
    const capped = { ...hero(), xp: 5, baseStats: { ...hero().baseStats, might: 16 } }; // 16 + 2 bonus = 18
    expect(levelUp(capped, 'might')).toBeNull();
    expect(levelUp(capped, 'logic')).not.toBeNull();
  });
});

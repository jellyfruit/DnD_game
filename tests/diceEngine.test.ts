import { describe, expect, it } from 'vitest';
import {
  abilityModifier, addAssist, advanceActionFatigue, advanceFatigue, answerQuiz, applyQuizReward, applyVitalityCost, assistBonus,
  combineRollMode, computeCheckBreakdown, itemsGrantingAdvantage, difficultyStars, freeReroll, generateMathQuiz, giveItem, passItem,
  resolveCheck, rollD20, spendFocus, swapItems, allHeroesAtFloor, clearWinded,
} from '../src/engine/diceEngine';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { createSeededRng, d20Sequence, fixedRng } from '../src/engine/rng';
import type { HeroInstance, ItemDefinition } from '../src/types/engine';
import { demoCartridge } from './helpers';

const cart = demoCartridge();
const mkHero = (i = 0, extra: Partial<HeroInstance> = {}): HeroInstance => ({
  ...createHeroFromPreset(cart, cart.presets[i], `h${i}`),
  ...extra,
});
const stick: ItemDefinition = cart.items.find((x) => x.id === 'sturdy-stick')!;
const snack: ItemDefinition = cart.items.find((x) => x.id === 'snack')!;

describe('modifiers', () => {
  it('follows the SPEC §3.3 table', () => {
    const table: [number, number][] = [[8, -1], [9, -1], [10, 0], [11, 0], [12, 1], [13, 1], [14, 2], [15, 2], [16, 3], [17, 3], [18, 4]];
    for (const [score, mod] of table) expect(abilityModifier(score)).toBe(mod);
  });
  it('shows stars: ≤9 one, 10–13 two, ≥14 three', () => {
    expect([8, 9, 10, 11, 13, 14, 20].map(difficultyStars)).toEqual([1, 1, 2, 2, 2, 3, 3]);
  });
});

describe('rollD20', () => {
  it('rolls one die for normal', () => {
    const r = rollD20(d20Sequence([14]));
    expect(r).toMatchObject({ dice: [14], kept: 14, mode: 'normal' });
  });
  it('keeps the higher die for advantage and the lower for disadvantage', () => {
    expect(rollD20(d20Sequence([5, 17]), 'advantage')).toMatchObject({ dice: [5, 17], kept: 17, keptIndex: 1 });
    expect(rollD20(d20Sequence([17, 5]), 'advantage')).toMatchObject({ kept: 17, keptIndex: 0 });
    expect(rollD20(d20Sequence([5, 17]), 'disadvantage')).toMatchObject({ kept: 5, keptIndex: 0 });
    expect(rollD20(d20Sequence([17, 5]), 'disadvantage')).toMatchObject({ kept: 5, keptIndex: 1 });
  });
  it('only produces faces 1–20', () => {
    const rng = createSeededRng(7);
    const faces = new Set<number>();
    for (let i = 0; i < 2000; i++) faces.add(rollD20(rng).kept);
    expect(Math.min(...faces)).toBe(1);
    expect(Math.max(...faces)).toBe(20);
  });
  it('advantage and disadvantage cancel', () => {
    expect(combineRollMode(true, true)).toBe('normal');
    expect(combineRollMode(true, false)).toBe('advantage');
    expect(combineRollMode(false, true)).toBe('disadvantage');
    expect(combineRollMode(false, false)).toBe('normal');
  });
});

describe('checks', () => {
  // Bruno: guard, north. Baseline might 14, +2 bonus = 16 → +3.
  it('adds the stat modifier to the die and compares with the DC', () => {
    const hero = mkHero(0);
    const win = resolveCheck(d20Sequence([8]), { hero, stat: 'might', dc: 11 });
    expect(win.statModifier).toBe(3);
    expect(win.total).toBe(11);
    expect(win.success).toBe(true);
    const lose = resolveCheck(d20Sequence([7]), { hero, stat: 'might', dc: 11 });
    expect(lose.success).toBe(false);
  });
  it('adds equipment bonuses directly to the modifier', () => {
    const hero = mkHero(0, { equipped: { main_hand: stick } });
    const r = resolveCheck(d20Sequence([7]), { hero, stat: 'might', dc: 11 });
    expect(r.equipmentBonus).toBe(1);
    expect(r.total).toBe(11);
    expect(r.success).toBe(true);
  });
  it('Winded gives −1', () => {
    const r = resolveCheck(d20Sequence([8]), { hero: mkHero(0, { isWinded: true }), stat: 'might', dc: 11 });
    expect(r.windedPenalty).toBe(-1);
    expect(r.total).toBe(10);
    expect(r.success).toBe(false);
  });
  it('natural 20 always succeeds; natural 1 follows the total', () => {
    const weak = mkHero(1); // scout, might 8 → −1
    const nat20 = resolveCheck(d20Sequence([20]), { hero: weak, stat: 'might', dc: 30 });
    expect(nat20.miracleTriumph).toBe(true);
    expect(nat20.success).toBe(true);
    const strong = mkHero(0, { equipped: { main_hand: stick } });
    const nat1 = resolveCheck(d20Sequence([1]), { hero: strong, stat: 'might', dc: 2 });
    expect(nat1.sillyMishap).toBe(true);
    expect(nat1.total).toBe(5);
    expect(nat1.success).toBe(true); // modifiers pass the DC even on a 1
    const nat1fail = resolveCheck(d20Sequence([1]), { hero: strong, stat: 'might', dc: 8 });
    expect(nat1fail.success).toBe(false);
  });
  it('success means total ≥ DC (exactly equal passes)', () => {
    const r = resolveCheck(d20Sequence([10]), { hero: mkHero(0), stat: 'might', dc: 13 });
    expect(r.total).toBe(13);
    expect(r.success).toBe(true);
  });
  it('a companion cannot roll', () => {
    expect(() => resolveCheck(d20Sequence([10]), { hero: mkHero(0, { isCompanion: true }), stat: 'might', dc: 8 })).toThrow();
  });
  it('focus boost gives advantage', () => {
    const r = resolveCheck(d20Sequence([4, 15]), { hero: mkHero(0), stat: 'might', dc: 11, focusBoost: true });
    expect(r.mode).toBe('advantage');
    expect(r.roll.kept).toBe(15);
  });
  it('world modifiers change the stat bonus and can give advantage or disadvantage', () => {
    const hero = mkHero(0);
    const b = computeCheckBreakdown({
      hero, stat: 'might', dc: 11, choiceTags: ['dark'],
      worldModifiers: [{ id: 'w', title: 'W', summary: '', atmosphereLead: '', statAdjustments: { might: 1 }, advantageStats: ['might'], disadvantageTags: ['dark'] }],
    });
    expect(b.worldBonus).toBe(1);
    expect(b.mode).toBe('normal'); // advantage + disadvantage cancel
    const mod = { id: 'w', title: 'W', summary: '', atmosphereLead: '', disadvantageTags: ['dark'] };
    const c = computeCheckBreakdown({ hero, stat: 'logic', dc: 11, choiceTags: ['dark'], worldModifiers: [mod] });
    expect(c.mode).toBe('disadvantage');
    // matches the choice's tags, never the hero's own tags
    expect(computeCheckBreakdown({ hero, stat: 'logic', dc: 11, choiceTags: ['other'], worldModifiers: [mod] }).mode).toBe('normal');
    expect(computeCheckBreakdown({ hero, stat: 'logic', dc: 11, worldModifiers: [{ ...mod, disadvantageTags: ['protector'] }] }).mode).toBe('normal');
  });
  it('an equipped item with a matching advantage tag gives advantage and says which item', () => {
    const hero = mkHero(0, { equipped: { main_hand: stick } });
    expect(itemsGrantingAdvantage(hero, ['shove', 'x']).map((i) => i.id)).toEqual(['sturdy-stick']);
    const b = computeCheckBreakdown({ hero, stat: 'might', dc: 11, choiceTags: ['shove'] });
    expect(b.mode).toBe('advantage');
    expect(b.advantageSources).toEqual(['item:sturdy-stick']);
    expect(computeCheckBreakdown({ hero, stat: 'might', dc: 11, choiceTags: ['other'] }).mode).toBe('normal');
    expect(computeCheckBreakdown({ hero, stat: 'might', dc: 11 }).mode).toBe('normal');
    // carrying it in a quick slot is not enough: it must be equipped
    expect(itemsGrantingAdvantage(mkHero(0, { quickSlots: [stick] }), ['shove'])).toEqual([]);
    const r = resolveCheck(d20Sequence([3, 14]), { hero, stat: 'might', dc: 11, choiceTags: ['shove'] });
    expect(r.roll.kept).toBe(14);
  });
  it('item advantage cancels against world disadvantage', () => {
    const hero = mkHero(0, { equipped: { main_hand: stick } });
    const mod = { id: 'w', title: 'W', summary: '', atmosphereLead: '', disadvantageTags: ['shove'] };
    expect(computeCheckBreakdown({ hero, stat: 'might', dc: 11, choiceTags: ['shove'], worldModifiers: [mod] }).mode).toBe('normal');
  });
});

describe('assists', () => {
  const a = mkHero(0), b = mkHero(1), c = mkHero(2);
  it('each non-active hero assists at most once', () => {
    let r = addAssist([], a.id, b);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const again = addAssist(r.assists, a.id, b);
    expect(again).toEqual({ ok: false, reason: 'already_assisted' });
    expect(addAssist([], a.id, a)).toEqual({ ok: false, reason: 'same_hero' });
    r = addAssist(r.assists, a.id, c) as typeof r;
    expect(r.ok && r.assists.length).toBe(2);
  });
  it('bonus assists add +1 each, capped at +2', () => {
    const three = ['x', 'y', 'z'].map((heroId) => ({ heroId, kind: 'bonus' as const }));
    expect(assistBonus(three.slice(0, 1))).toBe(1);
    expect(assistBonus(three)).toBe(2);
  });
  it('an advantage assist gives advantage instead of a bonus', () => {
    const assists = [{ heroId: b.id, kind: 'advantage' as const }];
    expect(assistBonus(assists)).toBe(0);
    const bd = computeCheckBreakdown({ hero: a, stat: 'might', dc: 11, assists });
    expect(bd.mode).toBe('advantage');
  });
  it('assist bonus is included in the total', () => {
    const r = resolveCheck(d20Sequence([5]), { hero: a, stat: 'might', dc: 11, assists: [{ heroId: 'x', kind: 'bonus' }, { heroId: 'y', kind: 'bonus' }] });
    expect(r.total).toBe(5 + 3 + 2);
  });
});

describe('focus', () => {
  it('spends 1 focus point and refuses when empty', () => {
    const h = mkHero(0);
    const spent = spendFocus(h)!;
    expect(spent.focusPool).toBe(h.focusPool - 1);
    expect(spendFocus({ ...h, focusPool: 0 })).toBeNull();
  });
  it('3 focus stars buy a free reroll with the same modifiers', () => {
    const hero = mkHero(0, { focusStars: 3 });
    const first = resolveCheck(d20Sequence([2]), { hero, stat: 'might', dc: 11 });
    expect(first.success).toBe(false);
    const re = freeReroll(d20Sequence([12]), hero, first)!;
    expect(re.hero.focusStars).toBe(0);
    expect(re.result.total).toBe(15);
    expect(re.result.success).toBe(true);
    expect(freeReroll(d20Sequence([12]), re.hero, re.result)).toBeNull();
  });
});

describe('math quiz', () => {
  it('always gives 3 distinct options, containing the answer, within ±3, never below 0', () => {
    const rng = createSeededRng(42);
    for (let base = 1; base <= 20; base++) {
      for (let mod = -2; mod <= 6; mod++) {
        const q = generateMathQuiz(rng, base, mod);
        expect(q.target).toBe(base + mod);
        expect(q.options).toHaveLength(3);
        expect(new Set(q.options).size).toBe(3);
        expect(q.options).toContain(q.target);
        for (const o of q.options) {
          if (o !== q.target) expect(o).toBeGreaterThanOrEqual(0); // distractors only; the true sum can be negative
          expect(Math.abs(o - q.target)).toBeLessThanOrEqual(3);
        }
      }
    }
  });
  it('works at the lowest targets (0, 1)', () => {
    for (const t of [0, 1]) {
      const q = generateMathQuiz(fixedRng([0.1, 0.9, 0.5]), t, 0);
      expect(new Set(q.options).size).toBe(3);
      expect(Math.min(...q.options)).toBeGreaterThanOrEqual(0);
    }
  });
  it('a wrong answer allows a retry; only a first-try correct answer earns a star', () => {
    const q = generateMathQuiz(createSeededRng(1), 10, 3);
    const wrong = q.options.find((o) => o !== q.target)!;
    let r = answerQuiz(q, { attempts: 0, solved: false }, wrong);
    expect(r.correct).toBe(false);
    r = answerQuiz(q, r.state, q.target);
    expect(r).toMatchObject({ correct: true, firstTry: false });
    const hero = mkHero(0);
    expect(applyQuizReward(hero, r.firstTry).focusStars).toBe(0);
    const first = answerQuiz(q, { attempts: 0, solved: false }, q.target);
    expect(first.firstTry).toBe(true);
    expect(applyQuizReward(hero, first.firstTry).focusStars).toBe(1);
  });
});

describe('items', () => {
  const holders = () => ({ party: [mkHero(0), mkHero(1)], sharedStash: [] as ItemDefinition[] });
  it('gives items to quick slots, overflowing to the shared stash at 2', () => {
    let s = holders();
    s = giveItem(s, 'h0', stick);
    s = giveItem(s, 'h0', snack);
    expect(s.party[0].quickSlots).toHaveLength(2);
    s = giveItem(s, 'h0', snack);
    expect(s.party[0].quickSlots).toHaveLength(2);
    expect(s.sharedStash).toHaveLength(1);
  });
  it('passes an item between heroes', () => {
    let s = giveItem(holders(), 'h0', snack);
    const r = passItem(s, 'h0', 'h1', 'snack');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.party[0].quickSlots).toHaveLength(0);
    expect(r.state.party[1].quickSlots.map((i) => i.id)).toEqual(['snack']);
    s = r.state;
    expect(passItem(s, 'h1', 'h1', 'snack')).toEqual({ ok: false, reason: 'same_hero' });
    expect(passItem(s, 'h0', 'h1', 'snack')).toEqual({ ok: false, reason: 'no_such_item' });
  });
  it('asks for a swap when the receiver is full, and swapItems trades', () => {
    let s = giveItem(giveItem(holders(), 'h1', stick), 'h1', snack);
    s = giveItem(s, 'h0', cart.items.find((x) => x.id === 'brass-key')!);
    expect(passItem(s, 'h0', 'h1', 'brass-key')).toEqual({ ok: false, reason: 'target_full' });
    const r = swapItems(s, 'h0', 'h1', 'brass-key', 'snack');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.party[0].quickSlots.map((i) => i.id)).toEqual(['snack']);
    expect(r.state.party[1].quickSlots.map((i) => i.id).sort()).toEqual(['brass-key', 'sturdy-stick']);
  });
});

describe('vitality floor and fatigue', () => {
  it('vitality never drops below 1', () => {
    const h = mkHero(0);
    expect(applyVitalityCost(h, 999).vitality).toBe(1);
    expect(applyVitalityCost(h, 2).vitality).toBe(h.vitality - 2);
  });
  it('detects when every hero is at the floor', () => {
    const party = [mkHero(0, { vitality: 1 }), mkHero(1, { vitality: 1 })];
    expect(allHeroesAtFloor(party)).toBe(true);
    expect(allHeroesAtFloor([party[0], mkHero(2)])).toBe(false);
  });
  it('leading 2 tiles in a row makes a hero Winded; benching rests them', () => {
    let party = [mkHero(0), mkHero(1)];
    party = advanceFatigue(party, 'h0');
    expect(party[0]).toMatchObject({ consecutiveLeadTiles: 1, isWinded: false });
    party = advanceFatigue(party, 'h0');
    expect(party[0]).toMatchObject({ consecutiveLeadTiles: 2, isWinded: true });
    party = advanceFatigue(party, 'h1');
    expect(party[0]).toMatchObject({ consecutiveLeadTiles: 0, isWinded: false });
    expect(party[1].consecutiveLeadTiles).toBe(1);
  });
  it('campaign: 2 primary actions in a row make the actor Winded; a teammate acting rests them; threshold is configurable', () => {
    let party = [mkHero(0), mkHero(1)];
    party = advanceActionFatigue(party, 'h0');
    expect(party[0].isWinded).toBe(false);
    party = advanceActionFatigue(party, 'h0');
    expect(party[0]).toMatchObject({ consecutiveLeadTiles: 2, isWinded: true });
    party = advanceActionFatigue(party, 'h1');
    expect(party[0]).toMatchObject({ consecutiveLeadTiles: 0, isWinded: false });
    let three = [mkHero(0), mkHero(1)];
    three = advanceActionFatigue(advanceActionFatigue(three, 'h0', 3), 'h0', 3);
    expect(three[0].isWinded).toBe(false);
    expect(advanceActionFatigue(three, 'h0', 3)[0].isWinded).toBe(true);
  });
  it('a Winded hero acting in the campaign has Disadvantage and no -1; Uncharted keeps the -1', () => {
    const h = mkHero(0, { isWinded: true });
    const camp = computeCheckBreakdown({ hero: h, stat: 'might', dc: 10, windedEffect: 'disadvantage' });
    expect(camp.mode).toBe('disadvantage');
    expect(camp.disadvantageSources).toContain('winded');
    expect(camp.windedPenalty).toBe(0);
    const run = computeCheckBreakdown({ hero: h, stat: 'might', dc: 10 });
    expect(run.mode).toBe('normal');
    expect(run.windedPenalty).toBe(-1);
  });
  it('a recovery item clears Winded', () => {
    expect(clearWinded(mkHero(0, { isWinded: true, consecutiveLeadTiles: 3 }))).toMatchObject({ isWinded: false, consecutiveLeadTiles: 0 });
  });
});

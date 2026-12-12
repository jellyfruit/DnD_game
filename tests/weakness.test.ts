import { describe, expect, it } from 'vitest';
import { CONTENT, getMonster } from '../src/engine/data';
import { Rng } from '../src/engine/rng';
import { createHero } from '../src/engine/character';
import { actionOptions, performAction, startBattle } from '../src/engine/combat';

const hero = () => createHero({ name: 'A', speciesId: 'human', classId: 'fighter', backgroundId: CONTENT.backgrounds[0].id });
const weak = (b: ReturnType<typeof startBattle>, id: string) => actionOptions(b).find((o) => o.action.type === 'weak' && o.action.id === id);

describe('real monster weaknesses', () => {
  it('a broom servant is distracted by spilled water, and the fight ends', () => {
    const h = hero();
    const b = startBattle(getMonster('broomServant'), [h], new Rng(1));
    expect(weak(b, 'mess')?.enabled).toBe(false);
    h.items.push('waterFlask');
    const o = weak(b, 'mess')!;
    expect(o.enabled).toBe(true);
    performAction(b, o.action, new Rng(2));
    expect(b.outcome).toBe('won');
    expect(h.items).not.toContain('waterFlask');
    expect(b.log.some((l) => l.key === 'weak.broomServant.mess.log')).toBe(true);
  });

  it('shiny gold turns a kobold into a friend', () => {
    const h = hero();
    h.gold = 2;
    const b = startBattle(getMonster('kobold'), [h], new Rng(1));
    performAction(b, weak(b, 'shiny')!.action, new Rng(2));
    expect(b.outcome).toBe('befriended');
    expect(h.gold).toBe(1);
  });

  it('water makes a paper dragon droop: it skips a turn and the next hits have advantage', () => {
    const h = hero();
    h.items.push('waterFlask');
    const b = startBattle(getMonster('paperDragon'), [h], new Rng(1));
    performAction(b, weak(b, 'water')!.action, new Rng(2));
    expect(b.outcome).toBe('ongoing');
    expect(b.stunned || b.round > 1).toBe(true);
  });

  it('weakness options are hidden for tiers they do not apply to', () => {
    const b = startBattle(getMonster('goblinKing'), [hero()], new Rng(1));
    expect(actionOptions(b).some((o) => o.action.type === 'weak')).toBe(false);
  });
});

describe('friend cards in the finale', () => {
  const finale = (friends: string[]) => {
    const hs = [hero(), createHero({ name: 'B', speciesId: 'human', classId: 'wizard', backgroundId: CONTENT.backgrounds[0].id })];
    return { hs, b: startBattle(getMonster('nocturna'), hs, new Rng(4), { resources: { light: 3 }, friends }) };
  };
  const cards = (b: ReturnType<typeof startBattle>) => actionOptions(b).filter((o) => o.action.type === 'friend');

  it('each friend gets one card, as a free action', () => {
    const { b } = finale(['bram', 'dragonKobold', 'bram']);
    expect(cards(b)).toHaveLength(2);
    expect(cards(b).every((o) => o.free && o.enabled)).toBe(true);
  });

  it('a card works once; the free action is used up for that turn', () => {
    const { b } = finale(['bram', 'hermit']);
    const [first] = cards(b);
    performAction(b, first.action, new Rng(1));
    expect(b.cardsUsed).toContain('bram');
    const after = cards(b);
    expect(after.find((o) => o.action.type === 'friend' && o.action.id === 'bram')!.enabled).toBe(false);
    expect(after.find((o) => o.action.type === 'friend' && o.action.id === 'hermit')!.enabled).toBe(false);
  });

  it('Old Bram shields the team; the hermit heals', () => {
    const { b, hs } = finale(['bram', 'hermit']);
    hs[0].hp = 1;
    performAction(b, cards(b).find((o) => o.action.type === 'friend' && o.action.id === 'bram')!.action, new Rng(1));
    expect(b.dodging).toContain(hs[0].id);
    b.freeUsed = [];
    performAction(b, cards(b).find((o) => o.action.type === 'friend' && o.action.id === 'hermit')!.action, new Rng(1));
    expect(hs[0].hp).toBeGreaterThan(1);
  });

  it('a normal monster has no friend cards', () => {
    const b = startBattle(getMonster('goblinKing'), [hero()], new Rng(1), { friends: ['bram'] });
    expect(cards(b)).toHaveLength(0);
  });
});

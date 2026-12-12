import { describe, expect, it } from 'vitest';
import { CONTENT, getMonster } from '../src/engine/data';
import { Rng } from '../src/engine/rng';
import { createHero, levelUp } from '../src/engine/character';
import { MONSTER_SLOT, actionOptions, buildCheck, currentHero, performAction, startBattle } from '../src/engine/combat';
import { RULE_CARDS, cardFlag, introduceRuleCard, reminderCard, rulesTier, usesInitiative } from '../src/engine/rules';
import { campLevelUps, finishChapter, newCampaign } from '../src/engine/campaign';
import { chapterOf, createDungeon } from '../src/engine/dungeon';
import { d20Count, evaluateCheck, type CheckSpec } from '../src/engine/dice';
const roll = (spec: CheckSpec, rng: Rng) => evaluateCheck(spec, Array.from({ length: d20Count(spec) }, () => rng.int(1, 20)), rng);
import { has } from '../src/i18n';

const mk = (name: string, classId = 'fighter', level = 3) => {
  const h = createHero({ name, speciesId: 'human', classId, backgroundId: CONTENT.backgrounds[0].id });
  while (h.level < level) levelUp(h, 5);
  return h;
};
const bossId = () => CONTENT.monsters.find((m) => m.kind === 'boss')!.id;
const eliteId = () => CONTENT.monsters.find((m) => m.kind === 'elite')!.id;

describe('tiers', () => {
  it('follow the lowest level in the party', () => {
    expect(rulesTier([mk('A', 'fighter', 2)])).toBe(1);
    expect(rulesTier([mk('A', 'fighter', 3), mk('B', 'fighter', 2)])).toBe(1);
    expect(rulesTier([mk('A'), mk('B')])).toBe(2);
    expect(rulesTier([mk('A', 'fighter', 5)])).toBe(3);
  });

  it('initiative is only for elite and boss fights from tier 2, and team turns turns it off', () => {
    const hs = [mk('A'), mk('B')];
    expect(usesInitiative(hs, 'elite', false)).toBe(true);
    expect(usesInitiative(hs, 'boss', false)).toBe(true);
    expect(usesInitiative(hs, 'minion', false)).toBe(false);
    expect(usesInitiative(hs, 'boss', true)).toBe(false);
    expect(usesInitiative([mk('A', 'fighter', 2)], 'boss', false)).toBe(false);
  });
});

describe('initiative order', () => {
  it('sorts by d20 + Dexterity, with physical dice, and the highest goes first', () => {
    const a = mk('A');
    const c = mk('C');
    const b = startBattle(getMonster(eliteId()), [a, c], new Rng(1), { initiative: true, initRolls: { [a.id]: 3, [c.id]: 18, [MONSTER_SLOT]: 10 } });
    expect(b.order!.map((s) => s.id)).toEqual([c.id, MONSTER_SLOT, a.id]);
    expect(currentHero(b).id).toBe(c.id);
    expect(b.order!.find((s) => s.id === a.id)!.d20).toBe(3);
  });

  it('a monster that wins initiative acts before any hero', () => {
    const a = mk('A');
    const hpBefore = a.hp;
    const b = startBattle(getMonster(eliteId()), [a], new Rng(2), { initiative: true, initRolls: { [a.id]: 1, [MONSTER_SLOT]: 20 } });
    expect(b.order![0].id).toBe(MONSTER_SLOT);
    expect(b.log.some((l) => l.key === 'log.initiative')).toBe(true);
    expect(currentHero(b).id).toBe(a.id);
    expect(a.hp).toBeLessThanOrEqual(hpBefore);
  });

  it('the monster acts in the middle of the round, and the next round keeps the order', () => {
    const a = mk('A');
    const c = mk('C');
    const b = startBattle(getMonster(eliteId()), [a, c], new Rng(3), { initiative: true, initRolls: { [a.id]: 20, [c.id]: 1, [MONSTER_SLOT]: 10 } });
    expect(b.round).toBe(1);
    expect(currentHero(b).id).toBe(a.id);
    performAction(b, { type: 'dodge' }, new Rng(4));
    // Next in line is the monster, then C: after A's turn the monster has already acted.
    expect(b.slot).toBe(b.order!.findIndex((s) => s.id === c.id));
    expect(currentHero(b).id).toBe(c.id);
    expect(b.round).toBe(1);
    performAction(b, { type: 'dodge' }, new Rng(5));
    if (b.outcome === 'ongoing') {
      expect(b.round).toBe(2);
      expect(currentHero(b).id).toBe(a.id);
    }
  });

  it('without initiative (team turns, or minions) there is no order', () => {
    const b = startBattle(getMonster(eliteId()), [mk('A'), mk('B')], new Rng(1), {});
    expect(b.order).toBeNull();
    const m = CONTENT.monsters.find((x) => x.kind === 'minion')!;
    expect(startBattle(m, [mk('A')], new Rng(1)).order).toBeNull();
  });

  it('runs a whole boss fight with initiative without getting stuck', () => {
    const hs = [mk('A'), mk('B', 'wizard'), mk('C', 'rogue')];
    const b = startBattle(getMonster(bossId()), hs, new Rng(7), { initiative: true });
    const rng = new Rng(8);
    for (let g = 0; g < 400 && b.outcome === 'ongoing'; g++) {
      const opt = actionOptions(b).find((o) => o.enabled && o.group === 'attack') ?? actionOptions(b).find((o) => o.enabled)!;
      const spec = buildCheck(b, opt.action);
      performAction(b, opt.action, rng, spec ? roll(spec, rng) : undefined);
    }
    expect(b.outcome).not.toBe('ongoing');
  });
});

describe('rule cards', () => {
  it('are introduced one per camp, in order, and remembered', () => {
    const flags: Record<string, boolean | number | string> = {};
    const hs = [mk('A', 'fighter', 5)];
    expect(introduceRuleCard(flags, hs, 6)?.id).toBe('initiative');
    expect(introduceRuleCard(flags, hs, 7)?.id).toBe('bonus');
    expect(introduceRuleCard(flags, hs, 8)?.id).toBe('bigmove');
    expect(introduceRuleCard(flags, hs, 9)).toBeNull();
  });

  it('wait for the party level', () => {
    expect(introduceRuleCard({}, [mk('A', 'fighter', 2)], 3)).toBeNull();
    expect(introduceRuleCard({}, [mk('A', 'fighter', 3), mk('B', 'fighter', 2)], 3)).toBeNull();
    expect(introduceRuleCard({}, [mk('A', 'fighter', 4)], 5)?.id).toBe('initiative');
  });

  it('are reminded when the next chapter opens, once', () => {
    const flags: Record<string, boolean | number | string> = {};
    introduceRuleCard(flags, [mk('A')], 3);
    expect(reminderCard(flags, 3)?.id).toBe('initiative');
    expect(reminderCard(flags, 4)).toBeNull();
    expect(flags[cardFlag('initiative')]).toBe(3);
  });

  it('follow the campaign: ch1 and ch2 camps have none, the camp after ch2 teaches Initiative, after ch3 Bonus Action, after ch4 Big Move', () => {
    const party = [mk('A', 'fighter', 1), mk('B', 'wizard', 1)];
    const c = newCampaign('lantern-of-dawn', party);
    const got: (string | undefined)[] = [];
    for (let ch = 1; ch <= 4; ch++) {
      const d = createDungeon(chapterOf(ch), c.party, new Rng(ch));
      d.outcome = 'won';
      finishChapter(c, d, []);
      campLevelUps(c);
      got.push(introduceRuleCard(c.flags, c.party, c.chapter)?.id);
    }
    expect(got).toEqual([undefined, 'initiative', 'bonus', 'bigmove']);
    expect(reminderCard(c.flags, 3)?.id).toBe('initiative');
    expect(reminderCard(c.flags, 5)?.id).toBe('bigmove');
  });

  it('have text for every part', () => {
    for (const card of RULE_CARDS) for (const part of ['icon', 'title', 'rule', 'example']) expect(has(`rulecard.${card.id}.${part}`)).toBe(true);
  });
});

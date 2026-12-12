import { describe, expect, it } from 'vitest';
import { CONTENT, getMonster } from '../src/engine/data';
import { Rng } from '../src/engine/rng';
import { createHero } from '../src/engine/character';
import { actionOptions, buildCheck, pageSpellsOf, performAction, startBattle, type Battle } from '../src/engine/combat';

/** Every die rolls its highest face. */
class AlwaysTwenty extends Rng {
  override int(_min: number, max: number): number {
    return max;
  }
}

const bg = CONTENT.backgrounds[0].id;
const fighter = (name: string) => createHero({ name, speciesId: 'human', classId: 'fighter', backgroundId: bg });
const tower = CONTENT.chapters[3];
const fight = (monster: string, heroes = [fighter('A')], pages = 2, oneShot = false) => {
  const resources = { light: 3, pages };
  const b = startBattle(getMonster(monster), heroes, new Rng(1), { oneShot, resources, pageSpells: pageSpellsOf(tower.resources) });
  return { b, resources };
};
const page = (b: Battle, id: string) => actionOptions(b).find((o) => o.action.type === 'spell' && o.action.spell === id)!;
const minion = getMonster(CONTENT.chapters[3].zones[Object.keys(CONTENT.chapters[3].zones)[0] as keyof typeof tower.zones].monsters[0]).id;

describe('magic pages (chapter 4)', () => {
  it('the wizard tower offers four page spells, and a fighter can read them without a roll', () => {
    const { b } = fight('paperDragon');
    const ids = actionOptions(b).filter((o) => o.action.type === 'spell' && 'page' in o.action && o.action.page).map((o) => (o.action as { spell: string }).spell);
    expect(ids).toEqual(['pageFire', 'pageFrost', 'pageBubble', 'pageFrog']);
    expect(buildCheck(b, page(b, 'pageFrost').action)).toBeNull();
  });

  it('page spells are only offered when the chapter has them', () => {
    const b = startBattle(getMonster('paperDragon'), [fighter('A')], new Rng(1), { resources: { pages: 3 } });
    expect(actionOptions(b).some((o) => o.action.type === 'spell')).toBe(false);
  });

  it('reading a page spends it; with none left the pages are greyed out', () => {
    const { b, resources } = fight('clockworkSpider', [fighter('A')], 1);
    performAction(b, page(b, 'pageFrost').action, new Rng(2));
    expect(resources.pages).toBe(0);
    expect(b.log.some((l) => l.key === 'log.pageRead')).toBe(true);
    expect(page(b, 'pageFire').enabled).toBe(false);
    expect(page(b, 'pageFire').reasonKey).toBe('reason.noPages');
  });

  it('Freeze Ray makes a big monster skip its turn', () => {
    const { b } = fight('clockworkSpider');
    const hp = b.heroes[0].hp;
    performAction(b, page(b, 'pageFrost').action, new Rng(2));
    expect(b.log.some((l) => l.key === 'log.stunnedSkip')).toBe(true);
    expect(b.heroes[0].hp).toBe(hp);
  });

  it('Bubble Shield takes the next hit for a friend', () => {
    const a = fighter('A');
    const { b } = fight('clockworkSpider', [a]);
    const o = page(b, 'pageBubble');
    performAction(b, o.action, new AlwaysTwenty(2)); // the spider's attack surely lands
    expect(b.log.some((l) => l.key === 'log.bubblePop')).toBe(true);
    expect(b.warded).toEqual([]);
    expect(a.hp).toBe(a.maxHp);
  });

  it('the Frog Spell beats a small monster, but is too weak for a big one', () => {
    const small = fight(minion, [fighter('A')], 2, true).b;
    performAction(small, page(small, 'pageFrog').action, new Rng(2));
    expect(small.outcome).toBe('won');
    expect(small.log.some((l) => l.key === 'log.frogged')).toBe(true);
    const big = fight('clockworkSpider').b;
    expect(page(big, 'pageFrog').enabled).toBe(false);
  });

  it('Fire Arrow never misses, but the paper dragon burns another page', () => {
    const { b, resources } = fight('paperDragon', [fighter('A')], 3);
    const hp = b.monsterHp;
    performAction(b, page(b, 'pageFire').action, new Rng(2));
    expect(b.monsterHp).toBeLessThan(hp);
    expect(resources.pages).toBe(1);
    expect(b.log.some((l) => l.key === 'burn.paperDragon')).toBe(true);
  });

  it('a hidden shadow blocks Fire Arrow but not the Freeze Ray', () => {
    const { b } = fight('shadeOfQuill');
    expect(page(b, 'pageFire').reasonKey).toBe('reason.shielded');
    expect(page(b, 'pageFrost').enabled).toBe(true);
  });
});

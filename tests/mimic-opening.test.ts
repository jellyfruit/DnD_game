import { describe, expect, it } from 'vitest';
import { CONTENT, getMonster } from '../src/engine/data';
import { Rng } from '../src/engine/rng';
import { createHero } from '../src/engine/character';
import { actionOptions, buildCheck, performAction, startBattle, type Action, type Battle } from '../src/engine/combat';
import { evaluateCheck } from '../src/engine/dice';

const bg = CONTENT.backgrounds[0].id;
const fighter = (name: string) => createHero({ name, speciesId: 'human', classId: 'fighter', backgroundId: bg });

/** Act with a fixed d20 so the test does not depend on luck. */
function act(b: Battle, action: Action, d20 = 10) {
  const spec = buildCheck(b, action);
  performAction(b, action, new Rng(7), spec ? evaluateCheck(spec, [d20], new Rng(7)) : undefined);
}
const attack = (b: Battle) => actionOptions(b).find((o) => o.action.type === 'attack' && o.enabled)!.action;

describe('opening: weak spot shows after a move (clockwork spider)', () => {
  it('after the spider attacks, the next round has advantage; after it guards, it does not', () => {
    const b = startBattle(getMonster('clockworkSpider'), [fighter('A')], new Rng(1));
    expect(b.intent?.type).toBe('attack');
    act(b, { type: 'dodge' });
    expect(b.round).toBe(2);
    expect(b.exposed).toBe(true);
    expect(b.log.some((l) => l.key === 'opening.clockworkSpider')).toBe(true);
    expect(b.intent?.type).toBe('guard');
    act(b, { type: 'dodge' });
    expect(b.exposed).toBe(false);
  });

  it('a stunned spider does not open up', () => {
    const b = startBattle(getMonster('clockworkSpider'), [fighter('A')], new Rng(1));
    b.stunned = true;
    act(b, { type: 'dodge' });
    expect(b.exposed).toBe(false);
  });
});

describe('mimic: the Shade of Quill copies the last hero', () => {
  it('a strike is copied back at the hero who made it', () => {
    const a = fighter('A');
    const c = fighter('C');
    const b = startBattle(getMonster('shadeOfQuill'), [a, c], new Rng(1));
    b.shield = null; // the shadow-cloak is tested elsewhere
    act(b, attack(b), 2);
    expect(b.copying).toBe(a.id);
    expect(b.intent).toMatchObject({ type: 'attack', target: a.id });
    expect(b.log.some((l) => l.key === 'log.mimic.attack')).toBe(true);
  });

  it('whoever acts last decides: ending with a dodge makes it guard instead of striking', () => {
    const a = fighter('A');
    const c = fighter('C');
    const b = startBattle(getMonster('shadeOfQuill'), [a, c], new Rng(1));
    b.shield = null;
    act(b, attack(b), 2);
    act(b, { type: 'dodge' });
    // The round is over: the Shade copied C's dodge, so nobody was hit.
    expect(b.round).toBe(2);
    expect(b.log.some((l) => l.key === 'log.monsterHits' || l.key === 'log.monsterMisses')).toBe(false);
    expect(b.log.some((l) => l.key === 'log.guarding')).toBe(true);
    // It keeps copying C into the next round until someone else acts.
    expect(b.intent?.type).toBe('guard');
    expect(b.copying).toBe(c.id);
  });

  it('copied guarding raises its armor for the heroes who act after', () => {
    const a = fighter('A');
    const c = fighter('C');
    const b = startBattle(getMonster('shadeOfQuill'), [a, c], new Rng(1));
    b.shield = null;
    const before = buildCheck(b, attack(b))!.target;
    act(b, { type: 'dodge' });
    expect(buildCheck(b, attack(b))!.target).toBe(before + 2);
  });
});

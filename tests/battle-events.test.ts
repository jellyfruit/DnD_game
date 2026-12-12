import { describe, expect, it } from 'vitest';
import { actionOptions, buildCheck, currentHero, pendingDamage, performAction, startBattle, type Action, type Battle, type BattleEvent } from '../src/engine/combat';
import { createHero } from '../src/engine/character';
import { getMonster } from '../src/engine/data';
import { evaluateCheck } from '../src/engine/dice';
import { Rng } from '../src/engine/rng';

const hero = (name: string, classId = 'fighter') => createHero({ name, speciesId: 'human', backgroundId: 'soldier', classId });
const kinds = (b: Battle, from = 0) => b.events.slice(from).map((e) => e.t);
const attack = (b: Battle): Action => actionOptions(b).find((o) => o.action.type === 'attack' && o.enabled)!.action;

function run(b: Battle, action: Action, d20: number, opts: { damage?: number[] } = {}, seed = 7) {
  const r = new Rng(seed);
  const spec = buildCheck(b, action);
  const result = spec ? evaluateCheck(spec, [d20], r) : undefined;
  performAction(b, action, r, result, opts);
  return result;
}

describe('battle events', () => {
  it('a hit on an elite: act, then the monster loses hp, then a hold', () => {
    const b = startBattle(getMonster('troll'), [hero('Quill'), hero('Cato')], new Rng(1));
    const from = b.events.length;
    const hp = b.monsterHp;
    run(b, attack(b), 19, { damage: [4] });
    const k = kinds(b, from);
    expect(k[0]).toBe('act');
    const mhp = b.events.slice(from).find((e) => e.t === 'mhp') as Extract<BattleEvent, { t: 'mhp' }>;
    expect(mhp.hp).toBe(b.monsterHp);
    expect(mhp.delta).toBeLessThan(0);
    expect(b.monsterHp).toBeLessThan(hp);
    expect(k[k.length - 1]).toBe('hold');
    // The hit shows before its caption.
    expect(k.indexOf('mhp')).toBeLessThan(k.indexOf('say', k.indexOf('mhp')));
  });

  it('the player damage dice decide the damage', () => {
    const mk = () => startBattle(getMonster('troll'), [hero('Quill'), hero('Cato')], new Rng(1));
    const a = mk();
    const b = mk();
    const need = pendingDamage(a, attack(a), evaluateCheck(buildCheck(a, attack(a))!, [15], new Rng(1)))!;
    expect(need.n).toBe(1);
    run(a, attack(a), 15, { damage: [1] });
    run(b, attack(b), 15, { damage: [need.sides] });
    expect(a.monsterMaxHp - a.monsterHp).toBe(1 + need.bonus > 0 ? Math.max(1, 1 + need.bonus) : 1);
    expect(a.monsterHp).toBeGreaterThan(b.monsterHp);
  });

  it('a natural 20 asks for two dice and flags the crit', () => {
    const b = startBattle(getMonster('troll'), [hero('Quill'), hero('Cato')], new Rng(1));
    const res = evaluateCheck(buildCheck(b, attack(b))!, [20], new Rng(1));
    expect(pendingDamage(b, attack(b), res)!.n).toBe(2);
    const from = b.events.length;
    performAction(b, attack(b), new Rng(2), res, { damage: [3, 3] });
    expect(kinds(b, from)).toContain('crit');
  });

  it('a miss has no damage roll and shows a miss beat', () => {
    const b = startBattle(getMonster('troll'), [hero('Quill'), hero('Cato')], new Rng(1));
    const res = evaluateCheck(buildCheck(b, attack(b))!, [2], new Rng(1));
    expect(pendingDamage(b, attack(b), res)).toBeNull();
    const from = b.events.length;
    performAction(b, attack(b), new Rng(2), res);
    expect(kinds(b, from)).toContain('miss');
  });

  it('small monsters never ask for a damage roll, and go down in one beat', () => {
    const b = startBattle(getMonster('rat'), [hero('Quill')], new Rng(1));
    const res = evaluateCheck(buildCheck(b, attack(b))!, [18], new Rng(1));
    expect(pendingDamage(b, attack(b), res)).toBeNull();
    const from = b.events.length;
    performAction(b, attack(b), new Rng(2), res);
    expect(b.events.slice(from).some((e) => e.t === 'count' && e.count === 0)).toBe(true);
  });

  it('the monster turn comes after a hold, apart from the hero result', () => {
    const b = startBattle(getMonster('troll'), [hero('Quill')], new Rng(1));
    const from = b.events.length;
    run(b, attack(b), 12, { damage: [2] });
    const k = kinds(b, from);
    const hold = k.indexOf('hold');
    expect(hold).toBeGreaterThan(0);
    expect(k.indexOf('monster')).toBeGreaterThan(hold);
    expect(k.filter((x) => x === 'hold').length).toBeGreaterThanOrEqual(2);
    // No two holds in a row.
    k.forEach((x, i) => x === 'hold' && expect(k[i - 1]).not.toBe('hold'));
  });

  it('hero hit points in events add up to the real ones', () => {
    const heroes = [hero('Quill'), hero('Cato')];
    const b = startBattle(getMonster('troll'), heroes, new Rng(3));
    for (let i = 0; i < 6 && b.outcome === 'ongoing'; i++) run(b, attack(b), 10, { damage: [1] }, i + 1);
    const shown = { ...b.start.hp };
    for (const e of b.events) if (e.t === 'hp') shown[e.hero] = e.hp;
    for (const h of heroes) expect(shown[h.id]).toBe(h.hp);
    expect(currentHero(b)).toBeTruthy();
  });
});

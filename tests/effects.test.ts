import { describe, expect, it } from 'vitest';
import { createHero, fireEffects, hasAction, heroEffects, rest, skillList } from '../src/engine/character';
import { conditionHolds, runEffects, type Effect } from '../src/engine/effects';
import { finishSpec } from '../src/engine/checks';
import { newSpec } from '../src/engine/dice';
import { Rng } from '../src/engine/rng';

const hero = (speciesId: string, classId = 'fighter') => createHero({ name: 'H', speciesId, classId, backgroundId: 'soldier' });

describe('effect blocks', () => {
  it('conditions: all fields must hold, "any" needs one', () => {
    expect(conditionHolds(undefined, {})).toBe(true);
    expect(conditionHolds({ damageType: 'fire' }, { damageType: 'fire' })).toBe(true);
    expect(conditionHolds({ damageType: 'fire' }, { damageType: 'cold' })).toBe(false);
    expect(conditionHolds({ minDamage: 3 }, { damage: 2 })).toBe(false);
    expect(conditionHolds({ targetTag: 'beast' }, { targetTags: ['beast'] })).toBe(true);
    expect(conditionHolds({ any: [{ advantage: true }, { ally: true }] }, { ally: true })).toBe(true);
    expect(conditionHolds({ any: [{ advantage: true }, { ally: true }] }, {})).toBe(false);
  });

  it('a block only runs on its own trigger', () => {
    const fx: Effect[] = [{ id: 'a', on: 'check', do: [{ lucky: true }] }];
    expect(runEffects(fx, 'rest').lucky).toBe(false);
    expect(runEffects(fx, 'check').lucky).toBe(true);
  });

  it('"uses" needs a charge and spends it; "once per round" runs once per shared list', () => {
    const h = hero('goliath');
    rest(h);
    expect(h.uses.stone).toBe(2);
    const rng = new Rng(1);
    const a = fireEffects(h, 'damageTaken', { damage: 5, rng });
    expect(a.reduce).toBeGreaterThan(0);
    expect(h.uses.stone).toBe(1);
    h.uses.stone = 0;
    expect(fireEffects(h, 'damageTaken', { damage: 5, rng }).reduce).toBe(0);
    const once: Effect[] = [{ id: 'x', on: 'attackHit', once: 'round', do: [{ addDamage: '1d6' }] }];
    const used: string[] = [];
    expect(runEffects(once, 'attackHit', { used }, h).addDamage).toHaveLength(1);
    expect(runEffects(once, 'attackHit', { used }, h).addDamage).toHaveLength(0);
  });

  it('every action block does what it says', () => {
    const out = runEffects(
      [{ id: 'all', on: 'passive', do: [{ adv: 'adv.x' }, { lucky: true }, { skill: 'stealth' }, { hp: 2 }, { resource: { id: 'r', amount: 'prof' } }, { inspiration: 1 }, { immune: true }, { halve: true }, { setHp: 1 }, { addDamage: '1d4' }, { extraDamage: { amount: 1, type: 'poison' } }, { grantAction: 'zap' }, { log: 'log.hurt' }] }],
      'passive',
    );
    expect(out).toMatchObject({ adv: ['adv.x'], lucky: true, skills: ['stealth'], hp: 2, resources: { r: 2 }, inspiration: 1, immune: true, halve: true, setHp: 1, addDamage: ['1d4'], extraDamage: [{ amount: 1, type: 'poison' }], actions: ['zap'] });
    expect(out.logs).toHaveLength(1);
  });
});

describe('species from data', () => {
  it('human: extra Perception, inspiration after each rest', () => {
    const h = hero('human');
    expect(skillList(h)).toContain('perception');
    h.inspiration = 0;
    rest(h);
    expect(h.inspiration).toBe(1);
  });
  it('dwarf: +1 HP and immune to poison', () => {
    const d = hero('dwarf');
    const h = hero('human');
    expect(d.maxHp - h.maxHp).toBe(1); // same class and scores, so the only difference is Dwarven Toughness
    expect(fireEffects(d, 'damageTaken', { damageType: 'poison' }).immune).toBe(true);
    expect(fireEffects(d, 'damageTaken', { damageType: 'fire' }).immune).toBe(false);
  });
  it('halfling: Lucky on every check, sneaky when sneaking', () => {
    const h = hero('halfling');
    expect(finishSpec(h, newSpec('x', 10)).lucky).toBe(true);
    expect(fireEffects(h, 'check', { action: 'sneak' }).adv).toContain('adv.stealthy');
    expect(fireEffects(h, 'check', { action: 'persuade' }).adv).toEqual([]);
  });
  it('dragonborn: breath action, 2 uses, halves fire', () => {
    const h = hero('dragonborn');
    expect(hasAction(h, 'breath')).toBe(true);
    expect(h.uses.breath).toBe(2);
    expect(fireEffects(h, 'damageTaken', { damageType: 'fire' }).halve).toBe(true);
    expect(hasAction(hero('human'), 'breath')).toBe(false);
  });
  it('gnome: advantage persuading beasts only', () => {
    const h = hero('gnome');
    expect(fireEffects(h, 'check', { action: 'persuade', targetTags: ['beast'] }).adv).toContain('adv.beasts');
    expect(fireEffects(h, 'check', { action: 'persuade', targetTags: ['goblin'] }).adv).toEqual([]);
  });
  it('orc: stands up with 1 HP once per camp', () => {
    const h = hero('orc');
    expect(fireEffects(h, 'dropToZero').setHp).toBe(1);
    expect(fireEffects(h, 'dropToZero').setHp).toBeUndefined();
    rest(h);
    expect(fireEffects(h, 'dropToZero').setHp).toBe(1);
  });
  it('rogue: sneak attack needs advantage or a friend, once per round', () => {
    const h = hero('human', 'rogue');
    expect(heroEffects(h).some((e) => e.id === 'sneakAttack')).toBe(true);
    const used: string[] = [];
    expect(fireEffects(h, 'attackHit', { used }).addDamage).toEqual([]);
    expect(fireEffects(h, 'attackHit', { advantage: true, used }).addDamage).toEqual(['1d6']);
    expect(fireEffects(h, 'attackHit', { ally: true, used }).addDamage).toEqual([]);
  });
  it('a brand new species needs no engine code', () => {
    const cyborg: Effect[] = [{ id: 'reboot', on: 'dropToZero', do: [{ setHp: 2 }, { log: 'log.relentless' }] }];
    expect(runEffects(cyborg, 'dropToZero').setHp).toBe(2);
  });
});

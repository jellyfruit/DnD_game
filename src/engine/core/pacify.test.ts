import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { getAvailableActions } from './available';
import { atk, dodge, fightState, monsterOf, patchMonster, step } from './combatTestHelpers';
import { codeOf, stat, typesOf, withTrait } from './playTestHelpers';
import { mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const pacify = (n?: number) => ({ type: 'pacify', ...(n ? { rolls: [n] } : {}) }) as const;

describe('pacify', () => {
  it('success wins with full rewards and the pacified narration', () => {
    const r = step(fightState(cart), cart, pacify(8));
    expect(r.state.encounter?.summary).toMatchObject({
      outcome: 'won',
      gold: { p1: 1 },
      items: ['tonic'],
      stars: { p1: 1 },
    });
    expect(r.events.find((e) => e.type === 'pacified')).toMatchObject({
      text: 'narration.blob.pacified',
    });
    expect(r.state.map.tiles['3,4']?.resolved).toBe(true);
  });
  it('rolls presence against the default DC 8 (stat 2: needs a 6)', () => {
    expect(getAvailableActions(fightState(cart), cart).find((a) => a.type === 'pacify')?.need).toBe(
      6,
    );
    expect(step(fightState(cart), cart, pacify(5)).state.encounter?.summary).toBeNull();
    expect(step(fightState(cart), cart, pacify(6)).state.encounter?.summary?.outcome).toBe('won');
  });
  it('uses the monster pacifyDc', () => {
    const c = patchMonster(cart, 'blob', { pacifyDc: 5 });
    expect(getAvailableActions(fightState(c), c).find((a) => a.type === 'pacify')?.need).toBe(3);
  });
  it('failure shows a pacifyFail line, uses the action and the monster acts', () => {
    const r = step(fightState(cart), cart, pacify(1));
    expect(r.events.find((e) => e.type === 'pacifyFailed')).toMatchObject({
      text: 'narration.blob.pacify-fail',
    });
    expect(monsterOf(r.state)?.pacifyTried).toBe(true);
    expect(r.state.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
    expect(r.state.players[0]?.momentum).toBe(1);
  });
  it('only once per monster', () => {
    let s = step(fightState(cart), cart, pacify(1)).state;
    s = step(s, cart, dodge(10)).state;
    expect(codeOf(s, pacify(10), cart)).toBe('alreadyTried');
    expect(getAvailableActions(s, cart).find((a) => a.type === 'pacify')).toMatchObject({
      enabled: false,
      reason: 'alreadyTried',
    });
  });
  it('is refused for an unpacifiable monster', () => {
    const s = fightState(cart, { enc: 'enc-boss' });
    expect(codeOf(s, pacify(10), cart)).toBe('unpacifiable');
    expect(getAvailableActions(s, cart).find((a) => a.type === 'pacify')).toMatchObject({
      enabled: false,
      reason: 'unpacifiable',
    });
  });
  it('the pacifier takes part in the rewards', () => {
    const s = fightState(cart, { count: 2, active: 1 });
    const r = step(s, cart, pacify(10));
    expect(r.state.encounter?.summary?.stars).toEqual({ p2: 1 });
  });
  it('inspired counts: advantage and bonus', () => {
    const s = stat(fightState(cart), 0, { inspired: { bonus: 1 } });
    const r = step(s, cart, { type: 'pacify', rolls: [1, 5] });
    expect(r.state.players[0]?.inspired).toBeNull();
    expect(r.state.encounter?.summary?.outcome).toBe('won');
  });
});

describe('race breath', () => {
  const flame = (damageType?: string) =>
    withTrait(cart, 'dragon_flame', damageType ? { damage: 2, damageType } : { damage: 2 });
  const breath = { type: 'breath' } as const;

  it('deals fixed damage ignoring evasion and immunities, with no energy and no roll', () => {
    const c = patchMonster(flame(), 'blob', { immuneTo: ['blunt'], evasion: 9, health: 5 });
    const r = step(fightState(c), c, breath);
    expect(monsterOf(r.state)?.health).toBe(3);
    expect(r.state.players[0]?.energy).toBe(2);
    expect(typesOf(r.events)).toEqual(expect.arrayContaining(['breathUsed', 'monsterDamaged']));
  });
  it('is once per player per monster', () => {
    const c = patchMonster(flame(), 'blob', { health: 9 });
    let s = step(fightState(c), c, breath).state;
    s = step(s, c, dodge(10)).state;
    expect(codeOf(s, breath, c)).toBe('breathUsed');
    expect(getAvailableActions(s, c).find((a) => a.type === 'breath')).toMatchObject({
      enabled: false,
      reason: 'breathUsed',
    });
    expect(monsterOf(s)?.breathUsedBy).toEqual(['p1']);
  });
  it('a second player may breathe at the same monster', () => {
    const c = patchMonster(withTrait(cart, 'dragon_flame', { damage: 1 }), 'blob', { health: 9 });
    let s = fightState(c, { count: 2 });
    s = step(s, c, breath).state;
    expect(monsterOf(step(s, c, breath).state)?.breathUsedBy).toEqual(['p1', 'p2']);
  });
  it('can win the fight', () => {
    const c = patchMonster(flame(), 'blob', { health: 2 });
    expect(step(fightState(c), c, breath).state.encounter?.summary?.outcome).toBe('won');
  });
  it('other races have no breath', () => {
    expect(codeOf(fightState(cart), breath, cart)).toBe('notAllowedNow');
    expect(getAvailableActions(fightState(cart), cart).some((a) => a.type === 'breath')).toBe(
      false,
    );
  });
  it('immunity to its damage type: monster damage of that type is 0', () => {
    const c = flame('blunt');
    const hit = step(step(fightState(c, { enc: 'enc-boss' }), c, atk(9)).state, c, dodge(1));
    expect(hit.state.players[0]?.health).toBe(6);
    const plain = flame('other');
    const hurt = step(
      step(fightState(plain, { enc: 'enc-boss' }), plain, atk(9)).state,
      plain,
      dodge(1),
    );
    expect(hurt.state.players[0]?.health).toBe(4);
  });
});

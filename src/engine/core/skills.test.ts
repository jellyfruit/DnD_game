import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import {
  atk,
  dodge,
  fightState,
  mapPlayer,
  monsterOf,
  patchMonster,
  setMonster,
  step,
} from './combatTestHelpers';
import { bag, codeOf, skill, stat, typesOf, withSkill } from './playTestHelpers';
import { reduce } from './reduce';
import { mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const boss = (c: Cartridge, count: 1 | 2 = 1) => fightState(c, { enc: 'enc-boss', count });

describe('stun_and_damage', () => {
  const c = () => withSkill(cart, 'stun_and_damage');
  it('hits for 3 (+1 on a natural 10) and costs 1 energy', () => {
    const s = step(boss(c()), c(), skill([9])).state;
    expect(monsterOf(s)?.health).toBe(5);
    expect(s.players[0]?.energy).toBe(2);
    expect(monsterOf(step(boss(c()), c(), skill([10])).state)?.health).toBe(4);
  });
  it('a miss deals nothing and does not stun', () => {
    const s = setMonster(boss(c()), { intentIndex: 1 });
    const r = step(s, c(), skill([1]));
    expect(monsterOf(r.state)?.health).toBe(8);
    expect(monsterOf(r.state)?.charging).toBe(3);
    expect(typesOf(r.events)).not.toContain('monsterInterrupted');
  });
  it('interrupts a charge: cancelled, advanced past, and the monster loses its next action', () => {
    const s = setMonster(boss(c()), { intentIndex: 1 });
    const r = step(s, c(), skill([9]));
    expect(typesOf(r.events)).toEqual(
      expect.arrayContaining(['skillUsed', 'monsterInterrupted', 'monsterStunned', 'combatEnded']),
    );
    expect(r.state.encounter?.pending).toBeNull();
    expect(monsterOf(r.state)).toMatchObject({ charging: null, stunned: false, intentIndex: 0 });
    expect(r.state.players[0]?.health).toBe(6);
  });
  it('interrupts a heavy hit that was queued the round before', () => {
    const s = setMonster(boss(c()), { intentIndex: 0, charging: 3 });
    const r = step(s, c(), skill([9]));
    expect(typesOf(r.events)).toContain('monsterStunned');
    expect(monsterOf(r.state)).toMatchObject({ charging: null, intentIndex: 0 });
    expect(r.state.players[0]?.health).toBe(6);
  });
  it('leaves a normal attack intent alone', () => {
    const r = step(boss(c()), c(), skill([9]));
    expect(typesOf(r.events)).not.toContain('monsterInterrupted');
    expect(r.state.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
  });
  it('adds flanking and respects params.damage', () => {
    const flank = step(boss(c(), 2), c(), skill([9])).state;
    expect(monsterOf(flank)?.health).toBe(13 - 4);
    const strong = withSkill(cart, 'stun_and_damage', { damage: 5 });
    expect(monsterOf(step(boss(strong), strong, skill([9])).state)?.health).toBe(3);
  });
  it('is rejected without energy', () => {
    const s = stat(boss(c()), 0, { energy: 0 });
    expect(codeOf(s, skill([9]), c())).toBe('noEnergy');
  });
});

describe('advantage_crit', () => {
  it('rolls with advantage and doubles damage on a 9 or 10', () => {
    const s = fightState(cart, { enc: 'enc-boss' });
    const r = step(s, cart, skill([9, 3]));
    expect(monsterOf(r.state)?.health).toBe(8 - 4);
    const attacked = r.events.find((e) => e.type === 'attackRolled');
    expect(attacked).toMatchObject({ result: { mode: 'advantage', crit: true }, damage: 4 });
    expect(monsterOf(step(s, cart, skill([3, 10])).state)?.health).toBe(4);
  });
  it('a plain hit is not doubled; a skill roll needs both dice in manual mode', () => {
    const s = fightState(cart, { enc: 'enc-boss' });
    expect(monsterOf(step(s, cart, skill([8, 2])).state)?.health).toBe(6);
    expect(codeOf(s, skill([8]), cart)).toBe('needManualRoll');
  });
  it('immunity cancels the damage', () => {
    const c = patchMonster(cart, 'big-blob', { immuneTo: ['blunt'] });
    const r = step(fightState(c, { enc: 'enc-boss' }), c, skill([10, 10]));
    expect(typesOf(r.events)).toContain('immune');
    expect(monsterOf(r.state)?.health).toBe(8);
  });
});

describe('heavy_smash', () => {
  const c = () => withSkill(cart, 'heavy_smash');
  it('hits for 4, or 5 when below half health', () => {
    expect(monsterOf(step(boss(c()), c(), skill([9])).state)?.health).toBe(4);
    const hurt = stat(boss(c()), 0, { health: 2 });
    expect(monsterOf(step(hurt, c(), skill([9])).state)?.health).toBe(3);
    const half = stat(boss(c()), 0, { health: 3 });
    expect(monsterOf(step(half, c(), skill([9])).state)?.health).toBe(4);
  });
  it('uses its params', () => {
    const p = withSkill(cart, 'heavy_smash', { damage: 2, desperateDamage: 6 });
    expect(monsterOf(step(boss(p), p, skill([9])).state)?.health).toBe(6);
    const hurt = stat(boss(p), 0, { health: 1 });
    expect(monsterOf(step(hurt, p, skill([9])).state)?.health).toBe(2);
  });
});

describe('reroll_or_hint', () => {
  it('is not an action', () => {
    const c = withSkill(cart, 'reroll_or_hint');
    expect(codeOf(fightState(c), skill([9]), c)).toBe('notAllowedNow');
  });
});

describe('heal_ally', () => {
  const c = () => withSkill(cart, 'heal_ally');
  const party = () => {
    const s = fightState(c(), { count: 2, enc: 'enc-boss' });
    return mapPlayer(s, 1, (p) => ({ ...p, health: 1 }));
  };
  it('heals an ally on the tile by 4 as an action and passes the queue', () => {
    const r = step(party(), c(), skill(undefined, 'p2'));
    expect(r.state.players[1]?.health).toBe(5);
    expect(r.state.players[0]?.energy).toBe(2);
    expect(r.state.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
  });
  it('heals self by default and is capped at max health', () => {
    const s = stat(party(), 0, { health: 5 });
    expect(step(s, c(), skill()).state.players[0]?.health).toBe(6);
  });
  it('is free in EXPLORE and can target only conscious allies on the tile', () => {
    const s = {
      ...party(),
      phase: 'EXPLORE',
      encounter: null,
    } as typeof party extends () => infer R ? R : never;
    const r = step(s, c(), skill(undefined, 'p2'));
    expect(r.state.players[1]?.health).toBe(5);
    expect(r.state.turn.current).toBe(0);
    const ko = mapPlayer(s, 1, (p) => ({ ...p, ko: { turnsRemaining: 2 } }));
    expect(codeOf(ko, skill(undefined, 'p2'), c())).toBe('targetKnockedOut');
    const away = mapPlayer(s, 1, (p) => ({ ...p, position: { row: 0, col: 0 } }));
    expect(codeOf(away, skill(undefined, 'p2'), c())).toBe('notSameCell');
    expect(codeOf(s, skill(undefined, 'zz'), c())).toBe('targetNotFound');
  });
  it('params.amount sets the amount', () => {
    const p = withSkill(cart, 'heal_ally', { amount: 2 });
    const s = mapPlayer(fightState(p), 0, (x) => ({ ...x, health: 1 }));
    expect(step(s, p, skill()).state.players[0]?.health).toBe(3);
  });
});

describe('steal_or_evade', () => {
  const c = () => withSkill(cart, 'steal_or_evade');
  it('takes gold, then loot, then nothing, and negates the monster every time', () => {
    let s = fightState(c());
    const gold0 = s.players[0]?.gold ?? 0;
    let r = step(s, c(), skill());
    expect(r.state.players[0]?.gold).toBe(gold0 + 1);
    expect(typesOf(r.events)).toEqual(expect.arrayContaining(['stolen', 'monsterEvaded']));
    expect(r.state.players[0]?.health).toBe(6);
    s = r.state;
    expect(monsterOf(s)).toMatchObject({ goldLeft: 0, lootLeft: ['tonic'], negated: false });
    r = step(s, c(), skill());
    expect(r.state.players[0]?.bag).toEqual(['tonic']);
    expect(monsterOf(r.state)?.lootLeft).toEqual([]);
    r = step(r.state, c(), skill());
    expect(r.events.find((e) => e.type === 'stolen')).toMatchObject({ gold: 0, item: null });
    expect(r.state.players[0]?.health).toBe(6);
    expect(r.state.players[0]?.energy).toBe(0);
  });
  it('sends loot to the camp stash when the bag is full', () => {
    const full = bag(fightState(c()), 0, ['x', 'x', 'x', 'x', 'x', 'x']);
    const s = setMonster(full, { goldLeft: 0 });
    const r = step(s, c(), skill());
    expect(r.state.campStash).toEqual(['tonic']);
    expect(r.state.players[0]?.bag).toHaveLength(6);
  });
  it('what was stolen is not awarded again on a win', () => {
    let s = step(fightState(c()), c(), skill()).state;
    s = step(s, c(), skill()).state;
    const r = step(s, c(), atk(10));
    expect(r.state.encounter?.summary).toMatchObject({
      outcome: 'won',
      gold: { p1: 0 },
      items: [],
    });
  });
  it('negates the monster action without a dodge roll', () => {
    const r = step(boss(c()), c(), skill());
    expect(r.state.encounter?.pending).toBeNull();
    expect(monsterOf(r.state)?.intentIndex).toBe(1);
    expect(monsterOf(r.state)?.negated).toBe(false);
    expect(r.state.encounter?.summary?.outcome).toBe('roundOver');
  });
});

describe('inspire_party', () => {
  const c = () => withSkill(cart, 'inspire_party');
  it('inspires every conscious player, keeps a higher bonus and refunds energy up to the cap', () => {
    let s = fightState(c(), { count: 2 });
    s = stat(s, 1, { inspired: { bonus: 1 }, energy: 1, maxEnergy: 1 });
    s = mapPlayer(s, 0, (p) => ({ ...p, energy: 1 }));
    const r = step(s, c(), skill());
    expect(r.state.players[0]).toMatchObject({ inspired: { bonus: 0 }, energy: 1 });
    expect(r.state.players[1]).toMatchObject({ inspired: { bonus: 1 }, energy: 1 });
  });
  it('is free in EXPLORE, reaches players anywhere and skips the knocked out', () => {
    let s = fightState(c(), { count: 2 });
    s = { ...s, phase: 'EXPLORE', encounter: null };
    s = mapPlayer(s, 1, (p) => ({ ...p, position: { row: 0, col: 0 }, ko: { turnsRemaining: 2 } }));
    const r = step(s, c(), skill());
    expect(r.state.players[1]?.inspired).toBeNull();
    expect(r.state.players[0]?.inspired).toEqual({ bonus: 0 });
    const alive = mapPlayer(s, 1, (p) => ({ ...p, ko: null, energy: 0 }));
    const r2 = step(alive, c(), skill());
    expect(r2.state.players[1]).toMatchObject({ inspired: { bonus: 0 }, energy: 1 });
  });
});

describe('skills outside their place', () => {
  it('attack skills are not usable in EXPLORE', () => {
    const s = { ...fightState(cart), phase: 'EXPLORE', encounter: null } as ReturnType<
      typeof fightState
    >;
    expect(codeOf(s, skill([9, 9]), cart)).toBe('notAllowedNow');
  });
  it('a skill waits for a pending dodge', () => {
    const s = step(fightState(cart), cart, atk(1)).state;
    expect(codeOf(s, skill([9, 9]), cart)).toBe('notAllowedNow');
    expect(reduce(step(s, cart, dodge(10)).state, { type: 'closeSummary' }, cart).rejected)
      .toBeUndefined;
  });
});

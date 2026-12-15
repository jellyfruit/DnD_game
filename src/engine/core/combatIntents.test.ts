import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import {
  addItems,
  atk,
  dodge,
  fightState,
  mapPlayer,
  monsterOf,
  patchMonster,
  setMonster,
  step,
} from './combatTestHelpers';
import { heavyVest } from './combatTestItems';
import { reduce } from './reduce';
import { deepFreeze, mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const text = (type: string, extra: object = {}) => ({
  type,
  text: `intent.blob.${type}`,
  ...extra,
});
const withTelegraph = (telegraph: object[], extra: object = {}) =>
  patchMonster(cart, 'blob', { telegraph: telegraph as never, hitValue: 8, health: 20, ...extra });
const miss = atk(1);

describe('intents', () => {
  it('attack uses intent amount, else monster damage, and knocks out at 0', () => {
    const c = withTelegraph([text('attack', { amount: 3 })]);
    let s = step(fightState(c), c, miss).state;
    s = step(s, c, dodge(1)).state;
    expect(s.players[0]?.health).toBe(3);
    const d = withTelegraph([text('attack')], { damage: 2 });
    let t = step(fightState(d), d, miss).state;
    t = step(t, d, dodge(1)).state;
    expect(t.players[0]?.health).toBe(4);
  });
  it('charge queues double damage, heavy follows, then the cycle resumes', () => {
    const c = withTelegraph([text('charge'), text('attack')], { damage: 2 });
    let r = step(fightState(c), c, miss);
    expect(r.events.at(-1)).toMatchObject({
      type: 'roundStarted',
      intent: { type: 'heavy', amount: 4 },
    });
    expect(monsterOf(r.state)).toMatchObject({ charging: 4, intentIndex: 1 });
    r = step(r.state, c, miss);
    r = step(r.state, c, dodge(1));
    expect(r.state.players[0]?.health).toBe(2);
    expect(monsterOf(r.state)).toMatchObject({ charging: null, intentIndex: 1 });
    expect(r.events.at(-1)).toMatchObject({ type: 'roundStarted', intent: { type: 'attack' } });
  });
  it('charge with an amount uses it', () => {
    const c = withTelegraph([text('charge', { amount: 3 })]);
    expect(monsterOf(step(fightState(c), c, miss).state)?.charging).toBe(3);
  });
  it('guard does not attack and advances', () => {
    const c = withTelegraph([text('guard'), text('attack')]);
    const r = step(fightState(c), c, miss);
    expect(r.state.encounter?.pending).toBeNull();
    expect(r.state.players[0]?.health).toBe(6);
    expect(monsterOf(r.state)?.intentIndex).toBe(1);
  });
  it('heal restores health, capped at max', () => {
    const c = withTelegraph([text('heal')]);
    let s = setMonster(fightState(c), { health: 10 });
    expect(monsterOf(step(s, c, miss).state)?.health).toBe(12);
    s = setMonster(s, { health: 19 });
    expect(monsterOf(step(s, c, miss).state)?.health).toBe(20);
    const amt = withTelegraph([text('heal', { amount: 5 })]);
    expect(
      monsterOf(step(setMonster(fightState(amt), { health: 1 }), amt, miss).state)?.health,
    ).toBe(6);
  });
  it('special applies its effects to the target', () => {
    const c = withTelegraph([
      text('special', {
        effects: [
          { type: 'modifyGold', amount: 1 },
          { type: 'modifyHealth', amount: -2 },
        ],
      }),
    ]);
    const r = step(fightState(c), c, miss);
    expect(r.state.players[0]).toMatchObject({ health: 4, gold: 4 });
    expect(r.events.map((e) => e.type)).toContain('effectsApplied');
  });
  it('special effects can knock a player out', () => {
    const c = withTelegraph([text('special', { effects: [{ type: 'modifyHealth', amount: -9 }] })]);
    const r = step(fightState(c), c, miss);
    expect(r.state.phase).toBe('DEFEAT');
    expect(r.state.players[0]?.ko).not.toBeNull();
  });
  it('the telegraph wraps around', () => {
    const c = withTelegraph([text('guard'), text('guard')]);
    let s = fightState(c);
    s = step(s, c, miss).state;
    s = step(s, c, miss).state;
    expect(monsterOf(s)?.intentIndex).toBe(0);
  });
});

describe('dodge', () => {
  let c: Cartridge;
  beforeAll(() => {
    c = withTelegraph([text('attack')]);
  });
  const pending = () => step(fightState(c), c, miss).state;
  it('manual mode pauses for the target dodge roll', () => {
    const s = pending();
    expect(s.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
    expect(reduce(s, atk(5), c).rejected?.code).toBe('notAllowedNow');
    expect(reduce(s, { type: 'retreat' }, c).rejected?.code).toBe('notAllowedNow');
    expect(reduce(s, { type: 'setDiceMode', mode: 'digital' }, c).rejected?.code).toBe(
      'notAllowedNow',
    );
    expect(reduce(s, { type: 'submitRoll', rolls: [] }, c).rejected?.code).toBe('needManualRoll');
    expect(reduce(s, { type: 'submitRoll', rolls: [11] }, c).rejected?.code).toBe(
      'invalidManualRoll',
    );
  });
  it('success avoids all damage, failure deals it', () => {
    // dodge = roll + agility 3 + momentum 1 (after the miss) vs 8
    const ok = step(pending(), c, dodge(4));
    expect(ok.state.players[0]?.health).toBe(6);
    expect(ok.events[0]).toMatchObject({ type: 'dodgeRolled', playerId: 'p1' });
    expect(ok.state.players[0]?.momentum).toBe(0);
    const bad = step(pending(), c, dodge(3));
    expect(bad.state.players[0]?.health).toBe(5);
    expect(bad.events).toContainEqual({ type: 'playerDamaged', playerId: 'p1', amount: 1 });
    expect(bad.state.players[0]?.momentum).toBe(2);
  });
  it('armour adds to the dodge', () => {
    const v = addItems(c, heavyVest);
    let s = step(fightState(v), v, miss).state;
    s = mapPlayer(s, 0, (p) => ({ ...p, equipment: { ...p.equipment, armor: 'heavy-vest' } }));
    expect(step(s, v, dodge(2)).state.players[0]?.health).toBe(6);
    expect(step(pending(), c, dodge(2)).state.players[0]?.health).toBe(5);
  });
  it('digital mode rolls with the state RNG and never pauses', () => {
    const s = fightState(c, { manual: false });
    const a = reduce(s, { type: 'attack' }, c);
    const b = reduce(s, { type: 'attack' }, c);
    expect(a.state).toEqual(b.state);
    expect(a.state.encounter?.pending).toBeNull();
    expect(a.state.rng.calls).toBeGreaterThan(s.rng.calls);
  });
  it('a knocked-out minion target ends the fight as lost when nobody else is on the tile', () => {
    let s = mapPlayer(fightState(c, { count: 2, onTile: 1 }), 0, (p) => ({ ...p, health: 1 }));
    s = step(s, c, miss).state;
    const r = step(s, c, dodge(1));
    expect(r.events.map((e) => e.type)).toContain('knockedOut');
    expect(r.state.phase).toBe('ENCOUNTER');
    expect(r.state.encounter?.summary?.outcome).toBe('lost');
    expect(r.state.map.tiles['3,4']?.monster?.health).toBe(20);
    const closed = step(r.state, c, { type: 'closeSummary' }).state;
    expect(closed.turn.current).toBe(1);
  });
  it('DEFEAT when the last standing player is knocked out', () => {
    let s = mapPlayer(fightState(c), 0, (p) => ({ ...p, health: 1 }));
    s = step(s, c, miss).state;
    const r = step(s, c, dodge(1));
    expect(r.state.phase).toBe('DEFEAT');
    expect(r.state.encounter).toBeNull();
  });
  it('a minion fight goes on with the survivors', () => {
    let s = mapPlayer(fightState(c, { count: 2 }), 0, (p) => ({ ...p, health: 1 }));
    s = step(step(s, c, miss).state, c, { type: 'pass' }).state;
    const r = step(s, c, dodge(1));
    expect(r.state.encounter?.queue).toEqual(['p2']);
    expect(r.state.players[0]?.ko).not.toBeNull();
  });
});

describe('purity', () => {
  it('combat actions do not mutate frozen input', () => {
    const c = withTelegraph([text('attack')]);
    const s = deepFreeze(fightState(c, { count: 2 }));
    expect(() => {
      reduce(s, atk(4), c);
      reduce(s, { type: 'retreat' }, c);
      const p = reduce(reduce(s, atk(1), c).state, { type: 'pass' }, c).state;
      reduce(deepFreeze(p), dodge(1), c);
    }).not.toThrow();
  });
});

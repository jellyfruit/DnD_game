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
import { fireStick } from './combatTestItems';
import { reduce } from './reduce';
import { mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const types = (events: { type: string }[]) => events.map((e) => e.type);

describe('solo minion fight', () => {
  it('starts a round with the telegraph and target', () => {
    const s = fightState(cart);
    expect(s.phase).toBe('ENCOUNTER');
    expect(s.encounter).toMatchObject({ queue: ['p1'], pending: null, summary: null });
    expect(monsterOf(s)).toMatchObject({ health: 3, maxHealth: 3, targetId: 'p1' });
  });
  it('hit does base damage, then the monster waits for the dodge roll', () => {
    const r = step(fightState(cart), cart, atk(4));
    expect(monsterOf(r.state)?.health).toBe(1);
    expect(monsterOf(r.state)?.participants).toEqual(['p1']);
    expect(monsterOf(r.state)?.lastAttackerId).toBe('p1');
    expect(r.state.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
    expect(types(r.events)).toEqual(['attackRolled', 'monsterDamaged', 'monsterActed']);
  });
  it('miss gives a funny line and momentum', () => {
    const r = step(fightState(cart), cart, atk(3));
    expect(monsterOf(r.state)?.health).toBe(3);
    expect(r.events).toContainEqual({
      type: 'attackMissed',
      playerId: 'p1',
      text: 'narration.blob.miss',
    });
    expect(r.state.players[0]?.momentum).toBe(1);
  });
  it('natural 10 adds 1 damage', () => {
    const s = patchMonster(cart, 'blob', { health: 9 });
    const r = step(fightState(s), s, atk(10));
    expect(monsterOf(r.state)?.health).toBe(6);
  });
  it('guard adds 2 to the evasion for the attacks of that round', () => {
    const s = setMonster(fightState(cart), { intentIndex: 1 });
    expect(step(s, cart, atk(4)).state.players[0]?.momentum).toBe(1);
    expect(monsterOf(step(s, cart, atk(6)).state)?.health).toBe(1);
  });
  it('damage comes from the equipped weapon, else 2', () => {
    const c = addItems(cart, fireStick);
    let s = fightState(patchMonster(c, 'blob', { health: 9 }));
    s = mapPlayer(s, 0, (p) => ({ ...p, equipment: { ...p.equipment, weapon: 'fire-stick' } }));
    expect(monsterOf(step(s, c, atk(4)).state)?.health).toBe(6);
    const bare = mapPlayer(s, 0, (p) => ({ ...p, equipment: { ...p.equipment, weapon: null } }));
    expect(monsterOf(step(bare, c, atk(4)).state)?.health).toBe(7);
  });
  it('immune weapon types deal 0 and emit immune', () => {
    const c = patchMonster(cart, 'blob', { immuneTo: ['blunt'] });
    const r = step(fightState(c), c, atk(10));
    expect(r.events).toContainEqual({ type: 'immune', playerId: 'p1', damageType: 'blunt' });
    expect(monsterOf(r.state)?.health).toBe(3);
    expect(monsterOf(r.state)?.lastAttackerId).toBeNull();
  });
  it('defeat pays rewards; closeSummary clears the fight and passes the turn', () => {
    const r = step(fightState(cart), cart, atk(10));
    expect(types(r.events)).toEqual([
      'attackRolled',
      'monsterDamaged',
      'monsterDefeated',
      'rewardsGiven',
      'combatEnded',
    ]);
    const s = r.state;
    expect(s.phase).toBe('ENCOUNTER');
    expect(s.encounter?.summary).toEqual({
      outcome: 'won',
      stars: { p1: 1 },
      gold: { p1: 1 },
      items: ['tonic'],
      stashed: [],
    });
    expect(s.players[0]).toMatchObject({ stars: 1, bag: ['tonic'] });
    expect(s.map.tiles['3,4']).toMatchObject({ resolved: true, monster: null });
    const closed = step(s, cart, { type: 'closeSummary' }).state;
    expect(closed.phase).toBe('EXPLORE');
    expect(closed.encounter).toBeNull();
    expect(closed.turn.round).toBe(2);
  });
});

describe('co-op minion fight', () => {
  const big = () => patchMonster(cart, 'blob', { health: 10, stars: 3, gold: 3 });
  it('queue starts with the active player and follows turn order', () => {
    expect(fightState(cart, { count: 2 }).encounter?.queue).toEqual(['p1', 'p2']);
    expect(fightState(cart, { count: 2, active: 1 }).encounter?.queue).toEqual(['p2', 'p1']);
  });
  it('only conscious players on the tile join', () => {
    expect(fightState(cart, { count: 2, onTile: 1 }).encounter?.queue).toEqual(['p1']);
  });
  it('flanking adds 1 damage and the monster acts once after the whole queue', () => {
    const c = big();
    let s = step(fightState(c, { count: 2 }), c, atk(4)).state;
    expect(monsterOf(s)?.health).toBe(7);
    expect(s.encounter?.queue).toEqual(['p2']);
    const r = step(s, c, atk(4));
    expect(monsterOf(r.state)?.health).toBe(4);
    expect(types(r.events).filter((t) => t === 'monsterActed')).toHaveLength(1);
    expect(r.state.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
    s = step(r.state, c, dodge(10)).state;
    expect(s.encounter?.queue).toEqual(['p1', 'p2']);
    expect(monsterOf(s)?.recentTargets).toEqual(['p1']);
    expect(monsterOf(s)?.targetId).toBe('p2');
  });
  it('an ally can pass, the active player cannot', () => {
    const c = big();
    const s = fightState(c, { count: 2 });
    expect(reduce(s, { type: 'pass' }, c).rejected?.code).toBe('notAllowedNow');
    const a = step(s, c, atk(1)).state;
    const r = step(a, c, { type: 'pass' });
    expect(r.events[0]).toEqual({ type: 'passed', playerId: 'p2' });
    expect(r.state.encounter?.pending).toMatchObject({ type: 'dodge' });
    expect(monsterOf(r.state)?.participants).toEqual(['p1']);
  });
  it('splits stars and gold evenly, remainder from the active player on', () => {
    const c = big();
    const win = (active: 0 | 1) => {
      const kill = patchMonster(c, 'blob', { health: 1, stars: 3, gold: 3 });
      const s = setMonster(fightState(kill, { count: 2, active }), { participants: ['p1', 'p2'] });
      return step(s, kill, atk(10)).state.encounter?.summary;
    };
    expect(win(0)).toMatchObject({ stars: { p1: 2, p2: 1 }, gold: { p1: 2, p2: 1 } });
    expect(win(1)).toMatchObject({ stars: { p2: 2, p1: 1 }, gold: { p2: 2, p1: 1 } });
  });
  it('a player who only passed gets no share', () => {
    const c = patchMonster(cart, 'blob', { health: 2, stars: 3 });
    const s = fightState(c, { count: 2, active: 0 });
    const r = step(s, c, atk(10));
    expect(r.state.encounter?.summary?.stars).toEqual({ p1: 3 });
  });
});

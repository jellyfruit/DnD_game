import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { getAvailableActions } from './available';
import {
  atk,
  dodge,
  fightState,
  mapPlayer,
  monsterOf,
  patchMonster,
  step,
  TILE,
} from './combatTestHelpers';
import { cell } from './mapTestHelpers';
import { reduce } from './reduce';
import { mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const boss = (extra: object = {}) => patchMonster(cart, 'big-blob', extra as never);
const types = (s: ReturnType<typeof fightState>, c: Cartridge) =>
  getAvailableActions(s, c).map((a) => a.type);

describe('elite and boss rounds', () => {
  it('boss health scales with the party', () => {
    expect(monsterOf(fightState(cart, { enc: 'enc-boss' }))?.maxHealth).toBe(8);
    expect(monsterOf(fightState(cart, { enc: 'enc-boss', count: 2 }))?.maxHealth).toBe(13);
  });
  it('an elite is not scaled', () => {
    const c = boss({ tier: 'elite' });
    expect(monsterOf(fightState(c, { enc: 'enc-boss', count: 2 }))?.maxHealth).toBe(8);
  });
  it('the queue holds only the active player', () => {
    const s = fightState(cart, { enc: 'enc-boss', count: 2 });
    expect(s.encounter?.queue).toEqual(['p1']);
  });
  it('one round ends in roundOver; closeSummary passes the turn; the monster keeps its damage', () => {
    let s = fightState(cart, { enc: 'enc-boss', count: 2 });
    s = step(s, cart, atk(6)).state; // hit: 2 + flanking 1
    expect(monsterOf(s)?.health).toBe(10);
    s = step(s, cart, dodge(10)).state;
    expect(s.encounter?.summary?.outcome).toBe('roundOver');
    expect(s.phase).toBe('ENCOUNTER');
    expect(types(s, cart)).toEqual(['closeSummary']);
    s = step(s, cart, { type: 'closeSummary' }).state;
    expect(s.phase).toBe('EXPLORE');
    expect(s.turn.current).toBe(1);
    expect(monsterOf(s)?.health).toBe(10);
    expect(monsterOf(s)?.intentIndex).toBe(1);
  });
  it('the next player on the tile can only engage or retreat', () => {
    let s = fightState(cart, { enc: 'enc-boss', count: 2 });
    s = step(step(s, cart, atk(1)).state, cart, dodge(10)).state;
    s = step(s, cart, { type: 'closeSummary' }).state;
    expect(types(s, cart)).toEqual(['endTurn', 'engage', 'retreat', 'setDiceMode']);
    expect(reduce(s, { type: 'move', to: cell(3, 3) }, cart).rejected?.code).toBe('notAllowedNow');
    expect(reduce(s, { type: 'revealTile', to: cell(2, 4) }, cart).rejected?.code).toBe(
      'notAllowedNow',
    );
    const e = step(s, cart, { type: 'engage' });
    expect(e.state.phase).toBe('ENCOUNTER');
    expect(e.state.encounter?.queue).toEqual(['p2']);
    expect(e.events.at(-1)).toMatchObject({ type: 'roundStarted', intent: { type: 'charge' } });
  });
  it('a charge by a boss shows as heavy to the next round', () => {
    let s = fightState(cart, { enc: 'enc-boss' });
    s = step(step(s, cart, atk(1)).state, cart, dodge(10)).state;
    s = step(s, cart, { type: 'closeSummary' }).state;
    s = step(s, cart, { type: 'engage' }).state;
    s = step(s, cart, atk(1)).state; // charge: no dodge
    expect(monsterOf(s)?.charging).toBe(3);
  });
  it('engage is rejected away from a live elite/boss tile', () => {
    const s = fightState(cart, { enc: 'enc-blob' });
    const closed = step(step(s, cart, atk(10)).state, cart, { type: 'closeSummary' }).state;
    expect(reduce(closed, { type: 'engage' }, cart).rejected?.code).toBe('notAllowedNow');
  });
  it('defeating a boss with winGame ends in VICTORY after the summary', () => {
    const c = boss({ health: 2 });
    let s = step(fightState(c, { enc: 'enc-boss' }), c, atk(10)).state;
    expect(s.encounter?.summary).toMatchObject({ outcome: 'won', stars: { p1: 3 } });
    expect(s.phase).toBe('ENCOUNTER');
    // the 3 stars earn a level-up, chosen before the summary closes (C6)
    s = step(s, c, { type: 'levelUp', playerId: 'p1', pick: 'health' }).state;
    s = step(s, c, { type: 'closeSummary' }).state;
    expect(s.phase).toBe('VICTORY');
  });
});

describe('retreat', () => {
  it('in a minion fight every conscious player on the tile moves to their own last cell', () => {
    const c = patchMonster(cart, 'blob', { health: 10 });
    let s = fightState(c, { count: 2 });
    s = mapPlayer(s, 1, (p) => ({ ...p, lastCell: cell(3, 2) }));
    s = step(s, c, atk(4)).state;
    const r = step(s, c, { type: 'retreat' });
    expect(r.state.players[0]?.position).toEqual(cell(3, 3));
    expect(r.state.players[1]?.position).toEqual(cell(3, 2));
    expect(r.state.encounter?.summary?.outcome).toBe('retreated');
    expect(r.events.map((e) => e.type)).toEqual(['retreated', 'combatEnded']);
    expect(r.state.map.tiles['3,4']?.monster?.health).toBe(7);
  });
  it('the monster keeps its damage', () => {
    let s = step(fightState(cart), cart, atk(4)).state;
    s = step(s, cart, dodge(10)).state;
    s = step(s, cart, { type: 'retreat' }).state;
    expect(monsterOf({ ...s, map: s.map })?.health).toBe(1);
    s = step(s, cart, { type: 'closeSummary' }).state;
    expect(s.map.tiles['3,4']?.resolved).toBe(false);
    expect(s.map.tiles['3,4']?.monster?.health).toBe(1);
  });
  it('without a last cell the player goes to camp', () => {
    const s = mapPlayer(fightState(cart), 0, (p) => ({ ...p, lastCell: null }));
    expect(step(s, cart, { type: 'retreat' }).state.players[0]?.position).toEqual(cell(3, 3));
  });
  it('from EXPLORE on a boss tile only the active player leaves', () => {
    let s = fightState(cart, { enc: 'enc-boss', count: 2 });
    s = step(step(s, cart, atk(1)).state, cart, dodge(10)).state;
    s = step(s, cart, { type: 'closeSummary' }).state;
    const r = step(s, cart, { type: 'retreat' });
    expect(r.state.players[1]?.position).toEqual(cell(3, 3));
    expect(r.state.players[0]?.position).toEqual(TILE);
    expect(r.state.encounter?.summary?.outcome).toBe('retreated');
    expect(step(r.state, cart, { type: 'closeSummary' }).state.phase).toBe('EXPLORE');
  });
  it('the active player retreats the whole group even when the queue head is an ally', () => {
    const s = step(fightState(cart, { count: 2, active: 1 }), cart, atk(1)).state;
    expect(s.encounter?.queue).toEqual(['p1']);
    const r = step(s, cart, { type: 'retreat' });
    expect(r.events[0]).toMatchObject({ type: 'retreated', playerIds: ['p1', 'p2'] });
  });
});

describe('loot and victory', () => {
  it('bag overflow goes to the camp stash', () => {
    const c = patchMonster(cart, 'blob', { loot: ['tonic', 'tonic'] });
    const s = mapPlayer(fightState(c), 0, (p) => ({ ...p, bag: ['x', 'x', 'x', 'x', 'x'] }));
    const r = step(s, c, atk(10)).state;
    expect(r.players[0]?.bag).toHaveLength(6);
    expect(r.campStash).toEqual(['tonic']);
    expect(r.encounter?.summary).toMatchObject({ items: ['tonic'], stashed: ['tonic'] });
  });
  it('items go to the active player even when an ally lands the blow', () => {
    const c = patchMonster(cart, 'blob', { health: 1 });
    const s = step(fightState(c, { count: 2 }), c, atk(1)).state;
    const dead = step(s, c, atk(10)).state;
    expect(dead.players[0]?.bag).toContain('tonic');
    expect(dead.players[1]?.bag).not.toContain('tonic');
  });
  it('onDefeat winGame on any monster leads to VICTORY after the summary', () => {
    const c = patchMonster(cart, 'blob', { onDefeat: [{ type: 'winGame' }] });
    let s = step(fightState(c), c, atk(10)).state;
    expect(s.phase).toBe('ENCOUNTER');
    s = step(s, c, { type: 'closeSummary' }).state;
    expect(s.phase).toBe('VICTORY');
  });
  it('onDefeat effects apply to the active player', () => {
    const c = patchMonster(cart, 'blob', { onDefeat: [{ type: 'modifyGold', amount: 2 }] });
    expect(step(fightState(c), c, atk(10)).state.players[0]?.gold).toBe(3 + 1 + 2);
  });
});

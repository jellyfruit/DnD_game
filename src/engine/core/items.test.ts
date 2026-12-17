import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { getAvailableActions } from './available';
import { atk, fightState, mapPlayer, monsterOf, patchMonster, step } from './combatTestHelpers';
import { started } from './mapTestHelpers';
import { bag, codeOf, stat, typesOf } from './playTestHelpers';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const use = (itemId: string, targetId?: string) =>
  ({ type: 'useItem', itemId, ...(targetId ? { targetId } : {}) }) as const;
const explore = (count: 1 | 2 = 1) => {
  let s = started(cart, 1, count);
  s = bag(s, 0, ['tonic', 'bomb', 'lucky-cookie', 'stick']);
  return stat(s, 0, { health: 2 });
};

describe('consumables in EXPLORE', () => {
  it('are free: heal self, remove the item, keep the turn and moves', () => {
    const s = explore();
    const r = step(s, cart, use('tonic'));
    expect(r.state.players[0]?.health).toBe(5);
    expect(r.state.players[0]?.bag).toEqual(['bomb', 'lucky-cookie', 'stick']);
    expect(r.state.turn).toEqual(s.turn);
    expect(typesOf(r.events)).toEqual(['itemUsed', 'effectsApplied']);
  });
  it('can heal a conscious ally on the same tile only', () => {
    let s = mapPlayer(explore(2), 1, (p) => ({ ...p, health: 1 }));
    expect(step(s, cart, use('tonic', 'p2')).state.players[1]?.health).toBe(4);
    expect(
      codeOf(
        mapPlayer(s, 1, (p) => ({ ...p, ko: { turnsRemaining: 2 } })),
        use('tonic', 'p2'),
        cart,
      ),
    ).toBe('targetKnockedOut');
    s = mapPlayer(s, 1, (p) => ({ ...p, position: { row: 0, col: 0 } }));
    expect(codeOf(s, use('tonic', 'p2'), cart)).toBe('notSameCell');
    expect(codeOf(s, use('tonic', 'zz'), cart)).toBe('targetNotFound');
  });
  it('rejects missing, non-consumable and reroll items', () => {
    const s = explore();
    expect(codeOf(s, use('padded-vest'), cart)).toBe('noItem');
    expect(codeOf(s, use('stick'), cart)).toBe('notUsable');
    expect(codeOf(s, use('lucky-cookie'), cart)).toBe('notUsable');
  });
  it('a damageMonster item reports noTarget and is still used up', () => {
    const r = step(explore(), cart, use('bomb'));
    expect(r.state.players[0]?.bag).not.toContain('bomb');
    const applied = r.events.find((e) => e.type === 'effectsApplied');
    expect(applied).toMatchObject({ events: [{ type: 'noTarget' }] });
  });
  it('are not usable in tile preview', () => {
    expect(codeOf({ ...explore(), phase: 'TILE_PREVIEW' }, use('tonic'), cart)).toBe(
      'notAllowedNow',
    );
  });
});

describe('consumables in a fight', () => {
  it('are the actor action: the queue advances and the monster acts', () => {
    const s = bag(fightState(cart), 0, ['tonic']);
    const r = step(stat(s, 0, { health: 3 }), cart, use('tonic'));
    expect(r.state.players[0]?.health).toBe(6);
    expect(r.state.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
  });
  it('damageMonster hits the monster with no roll, ignoring immunities', () => {
    const c = patchMonster(cart, 'big-blob', { immuneTo: ['blunt'], evasion: 9 });
    const s = bag(fightState(c, { enc: 'enc-boss' }), 0, ['bomb']);
    const r = step(s, c, use('bomb'));
    expect(monsterOf(r.state)?.health).toBe(5);
    expect(typesOf(r.events)).toContain('monsterDamaged');
    expect(r.state.players[0]?.bag).toEqual([]);
  });
  it('a killing bomb wins the fight with rewards', () => {
    const s = bag(fightState(cart), 0, ['bomb']);
    const r = step(s, cart, use('bomb'));
    expect(r.state.encounter?.summary).toMatchObject({ outcome: 'won', gold: { p1: 1 } });
    expect(r.state.players[0]?.bag).toEqual(['tonic']);
  });
  it('not in the middle of a pending dodge', () => {
    const s = step(bag(fightState(cart), 0, ['tonic']), cart, atk(1)).state;
    expect(codeOf(s, use('tonic'), cart)).toBe('notAllowedNow');
  });
  it('lists bombs without a target and potions per target', () => {
    const s = bag(fightState(cart, { count: 2 }), 0, ['bomb', 'tonic']);
    const items = getAvailableActions(s, cart).filter((a) => a.type === 'useItem');
    expect(items.map((a) => [a.itemId, a.targetId])).toEqual([
      ['bomb', undefined],
      ['tonic', 'p1'],
      ['tonic', 'p2'],
    ]);
  });
});

describe('inspired and cheer', () => {
  const cheer = (targetId: string) => ({ type: 'cheer', targetId }) as const;
  it('inspired gives advantage plus its bonus on the next check, then clears', () => {
    const s = stat({ ...fightState(cart, { enc: 'enc-boss' }) }, 0, { inspired: { bonus: 1 } });
    const r = step(s, cart, { type: 'attack', rolls: [2, 5] });
    const rolled = r.events.find((e) => e.type === 'attackRolled');
    expect(rolled).toMatchObject({ result: { mode: 'advantage', natural: 5, bonus: 2 } });
    expect(r.state.players[0]?.inspired).toBeNull();
    expect(codeOf(s, atk(5), cart)).toBe('needManualRoll');
  });
  it('with bonus 0 shows the same needed roll (advantage only)', () => {
    const s = stat(fightState(cart), 0, { inspired: { bonus: 0 } });
    expect(getAvailableActions(s, cart)[0]?.need).toBe(4);
  });
  it('cheer costs 1 energy and grants bonus 1 only with presence 3', () => {
    let s = started(cart, 1, 2);
    const r = step(s, cart, cheer('p2'));
    expect(r.state.players[0]?.energy).toBe(2);
    expect(r.state.players[1]?.inspired).toEqual({ bonus: 0 });
    s = mapPlayer(s, 0, (p) => ({ ...p, stats: [1, 3, 1, 3] }));
    expect(step(s, cart, cheer('p2')).state.players[1]?.inspired).toEqual({ bonus: 1 });
    expect(typesOf(r.events)).toEqual(['cheered']);
  });
  it('cheer needs energy, a conscious ally on the tile, and is not self', () => {
    const s = started(cart, 1, 2);
    expect(codeOf(stat(s, 0, { energy: 0 }), cheer('p2'), cart)).toBe('noEnergy');
    expect(codeOf(s, cheer('p1'), cart)).toBe('targetNotFound');
    expect(
      codeOf(
        mapPlayer(s, 1, (p) => ({ ...p, ko: { turnsRemaining: 2 } })),
        cheer('p2'),
        cart,
      ),
    ).toBe('targetKnockedOut');
    expect(
      codeOf(
        mapPlayer(s, 1, (p) => ({ ...p, position: { row: 0, col: 0 } })),
        cheer('p2'),
        cart,
      ),
    ).toBe('notSameCell');
    expect(run(s, cart, cheer('p2')).turn.current).toBe(0);
  });
  it('cheer keeps a higher existing bonus and is not an encounter action', () => {
    const s = mapPlayer(started(cart, 1, 2), 1, (p) => ({ ...p, inspired: { bonus: 1 } }));
    expect(step(s, cart, cheer('p2')).state.players[1]?.inspired).toEqual({ bonus: 1 });
    expect(codeOf(fightState(cart, { count: 2 }), cheer('p2'), cart)).toBe('notAllowedNow');
  });
});

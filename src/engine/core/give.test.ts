import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import { mapPlayer } from './combatTestHelpers';
import { started } from './mapTestHelpers';
import { bag, codeOf, typesOf } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const give = (itemId?: string): Action =>
  itemId ? { type: 'give', targetId: 'p2', itemId } : { type: 'give', targetId: 'p2' };
const offers = (s: GameState) => getAvailableActions(s, cart).filter((a) => a.type === 'give');

/** Two players on the same tile; player 1 has this bag and gold. */
function pair(items: string[], gold = 3): GameState {
  const s = bag(started(cart, 1, 2), 0, items);
  return mapPlayer(s, 0, (p) => ({ ...p, gold }));
}

describe('give: offers', () => {
  it('offers each kind of bag item once, and gold, to each conscious player on the tile', () => {
    const list = offers(pair(['tonic', 'tonic', 'bomb']));
    expect(list.map((a) => [a.targetId, a.itemId ?? 'gold'])).toEqual([
      ['p2', 'tonic'],
      ['p2', 'bomb'],
      ['p2', 'gold'],
    ]);
  });

  it('offers no gold without gold, and nothing to give with an empty bag and no gold', () => {
    expect(offers(pair([], 0))).toEqual([]);
  });

  it('is offered in the camp screen too', () => {
    const s = run(pair(['tonic']), cart, { type: 'openCamp' });
    expect(offers(s).length).toBe(2);
  });

  it('is not offered to a player on another tile or knocked out', () => {
    const away = mapPlayer(pair(['tonic']), 1, (p) => ({ ...p, position: { row: 0, col: 0 } }));
    expect(offers(away)).toEqual([]);
    expect(codeOf(away, give('tonic'), cart)).toBe('notSameCell');
    const ko = mapPlayer(pair(['tonic']), 1, (p) => ({
      ...p,
      ko: { turnsRemaining: 2 },
      health: 0,
    }));
    expect(offers(ko)).toEqual([]);
    expect(codeOf(ko, give('tonic'), cart)).toBe('targetKnockedOut');
  });

  it('is not offered or allowed in a fight', () => {
    const s = { ...pair(['tonic']), phase: 'ENCOUNTER' as const };
    expect(offers(s)).toEqual([]);
    expect(codeOf(s, give('tonic'), cart)).toBe('notAllowedNow');
  });

  it("is disabled for an item when the receiver's bag is full", () => {
    const s = bag(pair(['tonic']), 1, ['bomb', 'bomb', 'bomb', 'bomb', 'bomb', 'bomb']);
    expect(offers(s)[0]).toMatchObject({ itemId: 'tonic', enabled: false, reason: 'bagFull' });
    expect(offers(s)[1]).toMatchObject({ enabled: true });
    expect(codeOf(s, give('tonic'), cart)).toBe('bagFull');
  });
});

describe('give: moves', () => {
  it('moves one item, keeps the turn and steps', () => {
    const s = pair(['tonic', 'tonic']);
    const out = reduce(s, give('tonic'), cart);
    expect(out.state.players[0]?.bag).toEqual(['tonic']);
    expect(out.state.players[1]?.bag).toContain('tonic');
    expect(out.state.turn).toEqual(s.turn);
    expect(typesOf(out.events)).toEqual(['gave']);
  });

  it('moves exactly one gold', () => {
    const s = pair([], 3);
    const before = s.players[1]?.gold ?? 0;
    const p = run(s, cart, give()).players;
    expect(p[0]?.gold).toBe(2);
    expect(p[1]?.gold).toBe(before + 1);
  });

  it('refuses what you do not have, and giving to yourself', () => {
    expect(codeOf(pair([]), give('tonic'), cart)).toBe('notInBag');
    expect(codeOf(pair([], 0), give(), cart)).toBe('notEnoughGold');
    expect(codeOf(pair(['tonic']), { type: 'give', targetId: 'p1', itemId: 'tonic' }, cart)).toBe(
      'targetNotFound',
    );
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import { started } from './mapTestHelpers';
import { bag, codeOf, stat, typesOf } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const buy = (itemId: string): Action => ({ type: 'buy', itemId });
const shop = (s: GameState) => getAvailableActions(s, cart).filter((a) => a.type === 'buy');
const offer = (s: GameState, id: string) => shop(s).find((a) => a.itemId === id);

/** One player in the camp screen with 3 gold, an empty bag and stat slot 4 at 1. */
function inCamp(gold = 3, charm = 1): GameState {
  const s = started(cart);
  const p = s.players[0];
  if (!p) throw new Error('no player');
  const stats = [...p.stats] as typeof p.stats;
  stats[3] = charm;
  return run(stat(bag(s, 0, []), 0, { gold, stats }), cart, { type: 'openCamp' });
}

describe('shop: what is for sale', () => {
  it('offers every item marked for the shop, each with its price', () => {
    const forSale = cart.items.filter((i) => i.shop && i.price !== undefined);
    expect(shop(inCamp()).map((a) => [a.itemId, a.cost])).toEqual(
      forSale.map((i) => [i.id, i.price]),
    );
  });

  it('never offers an item that is not for sale, and refuses to sell it', () => {
    const notForSale = cart.items.find((i) => !i.shop);
    if (!notForSale) throw new Error('fixture needs an item not for sale');
    expect(offer(inCamp(), notForSale.id)).toBeUndefined();
    expect(codeOf(inCamp(), buy(notForSale.id), cart)).toBe('notForSale');
  });

  it('is only open in the camp screen', () => {
    const s = started(cart);
    expect(shop(s)).toEqual([]);
    expect(codeOf(s, buy('tonic'), cart)).toBe('notAllowedNow');
  });
});

describe('shop: buying', () => {
  it('puts the item in the bag and takes the gold; the camp screen stays open', () => {
    const out = reduce(inCamp(3), buy('padded-vest'), cart);
    const p = out.state.players[0];
    expect(p?.bag).toEqual(['padded-vest']);
    expect(p?.gold).toBe(1);
    expect(out.state.phase).toBe('CAMP');
    expect(typesOf(out.events)).toEqual(['bought']);
  });

  it('can buy the same item again: the stock never runs out', () => {
    const s = run(inCamp(3), cart, buy('tonic'), buy('tonic'));
    expect(s.players[0]?.bag).toEqual(['tonic', 'tonic']);
    expect(offer(s, 'tonic')?.enabled).toBe(true);
  });

  it('is disabled without the gold', () => {
    const s = inCamp(1);
    expect(offer(s, 'padded-vest')).toMatchObject({ enabled: false, reason: 'notEnoughGold' });
    expect(codeOf(s, buy('padded-vest'), cart)).toBe('notEnoughGold');
  });

  it('is disabled with a full bag', () => {
    const s = bag(inCamp(), 0, ['bomb', 'bomb', 'bomb', 'bomb', 'bomb', 'bomb']);
    expect(offer(s, 'tonic')).toMatchObject({ enabled: false, reason: 'bagFull' });
    expect(codeOf(s, buy('tonic'), cart)).toBe('bagFull');
  });
});

describe('shop: discount', () => {
  it('takes 1 gold off when stat slot 4 is 3 or more', () => {
    expect(offer(inCamp(3, 3), 'padded-vest')?.cost).toBe(1);
    expect(run(inCamp(3, 3), cart, buy('padded-vest')).players[0]?.gold).toBe(2);
  });

  it('never makes an item free', () => {
    expect(offer(inCamp(3, 4), 'tonic')?.cost).toBe(1);
  });

  it('gives no discount below 3', () => {
    expect(offer(inCamp(3, 2), 'padded-vest')?.cost).toBe(2);
  });
});

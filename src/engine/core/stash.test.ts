import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import { started } from './mapTestHelpers';
import { bag, codeOf, typesOf } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const put = (itemId: string): Action => ({ type: 'toStash', itemId });
const take = (itemId: string): Action => ({ type: 'fromStash', itemId });
const offers = (s: GameState, type: string) =>
  getAvailableActions(s, cart).filter((a) => a.type === type);

/** One player in the camp screen with this bag and stash. */
function inCamp(items: string[], stash: string[]): GameState {
  const s = { ...bag(started(cart), 0, items), campStash: stash };
  return run(s, cart, { type: 'openCamp' });
}

describe('stash: offers', () => {
  it('offers to put away each kind of bag item once, and to take each kind from the stash once', () => {
    const s = inCamp(['tonic', 'tonic', 'bomb'], ['stick', 'stick']);
    expect(offers(s, 'toStash').map((a) => a.itemId)).toEqual(['tonic', 'bomb']);
    expect(offers(s, 'fromStash').map((a) => a.itemId)).toEqual(['stick']);
  });

  it('is only open in the camp screen', () => {
    const s = { ...bag(started(cart), 0, ['tonic']), campStash: ['stick'] };
    expect(offers(s, 'toStash')).toEqual([]);
    expect(offers(s, 'fromStash')).toEqual([]);
    expect(codeOf(s, put('tonic'), cart)).toBe('notAllowedNow');
  });
});

describe('stash: moves', () => {
  it('puts one item away: out of the bag, into the stash; the camp screen stays open', () => {
    const out = reduce(inCamp(['tonic', 'tonic'], []), put('tonic'), cart);
    expect(out.state.players[0]?.bag).toEqual(['tonic']);
    expect(out.state.campStash).toEqual(['tonic']);
    expect(out.state.phase).toBe('CAMP');
    expect(typesOf(out.events)).toEqual(['stashed']);
  });

  it('takes one item: out of the stash, into the bag', () => {
    const s = run(inCamp([], ['stick', 'bomb']), cart, take('bomb'));
    expect(s.players[0]?.bag).toEqual(['bomb']);
    expect(s.campStash).toEqual(['stick']);
  });

  it('keeps the total number of items', () => {
    const s = run(inCamp(['tonic', 'bomb'], ['stick']), cart, put('tonic'), take('stick'));
    expect([...(s.players[0]?.bag ?? []), ...s.campStash].sort()).toEqual(
      ['bomb', 'stick', 'tonic'].sort(),
    );
  });

  it('cannot take with a full bag', () => {
    const s = inCamp(['bomb', 'bomb', 'bomb', 'bomb', 'bomb', 'bomb'], ['stick']);
    expect(offers(s, 'fromStash')[0]).toMatchObject({ enabled: false, reason: 'bagFull' });
    expect(codeOf(s, take('stick'), cart)).toBe('bagFull');
  });

  it('refuses items that are not there', () => {
    const s = inCamp(['tonic'], ['stick']);
    expect(codeOf(s, put('stick'), cart)).toBe('notInBag');
    expect(codeOf(s, take('tonic'), cart)).toBe('notInStash');
  });
});

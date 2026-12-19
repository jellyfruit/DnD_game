import { describe, expect, it } from 'vitest';
import type { AvailableAction } from '../engine/core/available';
import { riskOf } from './actions';
import { trayActions } from './tray';

const a = (
  type: AvailableAction['type'],
  extra: Partial<AvailableAction> = {},
): AvailableAction => ({
  type,
  enabled: true,
  ...extra,
});

describe('riskOf', () => {
  it('is safe up to need 3, medium up to 6, hard from 7', () => {
    expect([1, 2, 3].map(riskOf)).toEqual(['safe', 'safe', 'safe']);
    expect([4, 5, 6].map(riskOf)).toEqual(['medium', 'medium', 'medium']);
    expect([7, 8, 9, 10].map(riskOf)).toEqual(['hard', 'hard', 'hard', 'hard']);
  });

  it('treats "always" (need 1 or less) as safe and "only a 10" as hard', () => {
    expect(riskOf(0)).toBe('safe');
    expect(riskOf(11)).toBe('hard');
  });
});

describe('trayActions', () => {
  it('drops map taps, dice mode, roll submit and the cancel the UI never offers', () => {
    const { main, items } = trayActions(
      [
        a('move'),
        a('revealTile'),
        a('setDiceMode'),
        a('submitRoll'),
        a('cancelPreview', { enabled: false }),
        a('endTurn'),
      ],
      'explore',
    );
    expect(main.map((x) => x.type)).toEqual(['endTurn']);
    expect(items).toEqual([]);
  });

  it('puts every item behind the Items button (D4)', () => {
    const { main, items } = trayActions(
      [
        a('attack'),
        a('useItem', { itemId: 'p', targetId: 'a' }),
        a('useItem', { itemId: 'p', targetId: 'b' }),
        a('retreat'),
      ],
      'fight',
    );
    expect(main.map((x) => x.type)).toEqual(['attack', 'retreat']);
    expect(items.map((x) => x.targetId)).toEqual(['a', 'b']);
  });

  it('puts everything for sale behind the Shop button, in shop order', () => {
    const { main, items, shop } = trayActions(
      [
        a('rest', { restKind: 'nap' }),
        a('buy', { itemId: 'x' }),
        a('buy', { itemId: 'y' }),
        a('closeCamp'),
      ],
      'explore',
    );
    expect(main.map((x) => x.type)).toEqual(['rest', 'closeCamp']);
    expect(items).toEqual([]);
    expect(shop.map((x) => x.itemId)).toEqual(['x', 'y']);
  });

  it('puts the stash moves behind the Stash button', () => {
    const { main, stash } = trayActions(
      [a('toStash', { itemId: 'x' }), a('fromStash', { itemId: 'y' }), a('closeCamp')],
      'explore',
    );
    expect(main.map((x) => x.type)).toEqual(['closeCamp']);
    expect(stash.map((x) => `${x.type}:${x.itemId}`)).toEqual(['toStash:x', 'fromStash:y']);
  });

  it('puts wearing and taking off gear behind the Gear button', () => {
    const { main, gear } = trayActions(
      [a('equip', { itemId: 'x' }), a('unequip', { slot: 'weapon' }), a('endTurn')],
      'explore',
    );
    expect(main.map((x) => x.type)).toEqual(['endTurn']);
    expect(gear.map((x) => x.type)).toEqual(['equip', 'unequip']);
  });

  it('puts giving behind the Give button', () => {
    const { main, give } = trayActions(
      [a('give', { targetId: 'p2', itemId: 'x' }), a('give', { targetId: 'p2' }), a('endTurn')],
      'explore',
    );
    expect(main.map((x) => x.type)).toEqual(['endTurn']);
    expect(give.length).toBe(2);
  });

  it('keeps the engine order in a fight', () => {
    const { main } = trayActions(
      [a('retreat'), a('attack', { moveId: 'x' }), a('pacify')],
      'fight',
    );
    expect(main.map((x) => x.type)).toEqual(['retreat', 'attack', 'pacify']);
  });

  it('sorts explore actions: tile preview first, end turn last', () => {
    const { main } = trayActions(
      [
        a('endTurn'),
        a('useSkill'),
        a('rescue', { targetId: 'b' }),
        a('placeTile'),
        a('rotatePreview'),
      ],
      'explore',
    );
    expect(main.map((x) => x.type)).toEqual([
      'rotatePreview',
      'placeTile',
      'rescue',
      'useSkill',
      'endTurn',
    ]);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge, ItemData } from '../cartridge/types';
import { gearChange } from '../systems/gear';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import { started } from './mapTestHelpers';
import { bag, codeOf, stat, typesOf, withItem } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

let base: Cartridge;
let cart: Cartridge;
const bow = {
  id: 'bow',
  name: 'item.stick',
  icon: 'B',
  kind: 'weapon',
  weapon: { stat: 1, damage: 3 },
} as ItemData;
const charm = {
  id: 'charm',
  name: 'item.stick',
  icon: 'C',
  kind: 'trinket',
  statBonus: [0, 1, 0, 0],
} as ItemData;
beforeAll(async () => {
  base = await mini();
  cart = withItem(withItem(base, bow), charm);
});

const equip = (itemId: string): Action => ({ type: 'equip', itemId });
const unequip = (slot: 'weapon' | 'armor' | 'trinket'): Action => ({ type: 'unequip', slot });
const offers = (s: GameState, type: string) =>
  getAvailableActions(s, cart).filter((a) => a.type === type);

/** One player exploring with a stick in hand, stats 2/1/1/1, and this bag. */
function ready(items: string[]): GameState {
  const s = started(cart);
  const p = s.players[0];
  if (!p) throw new Error('no player');
  return stat(bag(s, 0, items), 0, {
    stats: [2, 1, 1, 1] as typeof p.stats,
    equipment: { weapon: 'stick', armor: null, trinket: null },
  });
}

describe('gear: offers', () => {
  it('offers to wear each kind of gear in the bag once, and to take off what is worn', () => {
    const s = ready(['bow', 'bow', 'padded-vest', 'tonic']);
    expect(offers(s, 'equip').map((a) => a.itemId)).toEqual(['bow', 'padded-vest']);
    expect(offers(s, 'unequip').map((a) => a.slot)).toEqual(['weapon']);
  });

  it('is offered in the camp screen too', () => {
    const s = run(ready(['bow']), cart, { type: 'openCamp' });
    expect(offers(s, 'equip').map((a) => a.itemId)).toEqual(['bow']);
  });

  it('is not offered or allowed in a fight', () => {
    const s = { ...ready(['bow']), phase: 'ENCOUNTER' as const };
    expect(offers(s, 'equip')).toEqual([]);
    expect(codeOf(s, equip('bow'), cart)).toBe('notAllowedNow');
  });
});

describe('gear: equip and unequip', () => {
  it('swaps: the new item goes on, the old one into the bag; no item is lost; turn and steps stay', () => {
    const s = ready(['bow', 'tonic']);
    const out = reduce(s, equip('bow'), cart);
    const p = out.state.players[0];
    expect(p?.equipment.weapon).toBe('bow');
    expect(p?.bag.sort()).toEqual(['stick', 'tonic']);
    expect(out.state.turn).toEqual(s.turn);
    expect(typesOf(out.events)).toEqual(['equipped']);
  });

  it('wears into an empty slot without adding anything to the bag', () => {
    const p = run(ready(['padded-vest']), cart, equip('padded-vest')).players[0];
    expect(p?.equipment.armor).toBe('padded-vest');
    expect(p?.bag).toEqual([]);
  });

  it('takes off into the bag', () => {
    const p = run(ready([]), cart, unequip('weapon')).players[0];
    expect(p?.equipment.weapon).toBeNull();
    expect(p?.bag).toEqual(['stick']);
  });

  it('cannot take off with a full bag', () => {
    const s = ready(['tonic', 'tonic', 'tonic', 'tonic', 'tonic', 'tonic']);
    expect(offers(s, 'unequip')[0]).toMatchObject({ enabled: false, reason: 'bagFull' });
    expect(codeOf(s, unequip('weapon'), cart)).toBe('bagFull');
  });

  it('swaps even with a full bag (one out, one in)', () => {
    const s = ready(['bow', 'tonic', 'tonic', 'tonic', 'tonic', 'tonic']);
    expect(run(s, cart, equip('bow')).players[0]?.equipment.weapon).toBe('bow');
  });

  it('refuses what is not in the bag or cannot be worn', () => {
    const s = ready(['tonic']);
    expect(codeOf(s, equip('bow'), cart)).toBe('notInBag');
    expect(codeOf(s, equip('tonic'), cart)).toBe('notWearable');
    expect(codeOf(s, unequip('armor'), cart)).toBe('nothingWorn');
  });
});

describe('gearChange: what the card says changes', () => {
  it('a weapon on another stat changes to-hit and damage', () => {
    const p = ready([]).players[0];
    if (!p) throw new Error('no player');
    // stick: stat slot 0 (2), damage 2. bow: slot 1 (1), damage 3.
    expect(gearChange(p, bow, cart)).toEqual([
      { what: 'hit', by: -1 },
      { what: 'damage', by: 1 },
    ]);
  });

  it('armor adds dodge', () => {
    const p = ready([]).players[0];
    if (!p) throw new Error('no player');
    expect(gearChange(p, cart.byId.items['padded-vest'] as ItemData, cart)).toEqual([
      { what: 'dodge', by: 1 },
    ]);
  });

  it('a stat bonus shows as that stat, and as to-hit when the weapon uses it', () => {
    const p = ready([]).players[0];
    if (!p) throw new Error('no player');
    expect(gearChange(p, charm, cart)).toEqual([{ what: 'stat', stat: 1, by: 1 }]);
    const archer = { ...p, equipment: { ...p.equipment, weapon: 'bow' } };
    expect(gearChange(archer, charm, cart)).toEqual([{ what: 'hit', by: 1 }]);
  });

  it('the same item again changes nothing', () => {
    const p = ready([]).players[0];
    if (!p) throw new Error('no player');
    expect(gearChange(p, cart.byId.items.stick as ItemData, cart)).toEqual([]);
  });
});

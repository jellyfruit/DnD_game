import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import type { Action } from './actions';
import { type AvailableAction, getAvailableActions } from './available';
import {
  addItems,
  atk,
  dodge,
  fightState,
  mapPlayer,
  patchMonster,
  setMonster,
  step,
} from './combatTestHelpers';
import { keenBlade, ring } from './combatTestItems';
import { cell } from './mapTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const SAMPLES: Action[] = [
  { type: 'attack', rolls: [5] },
  { type: 'pass' },
  { type: 'retreat' },
  { type: 'engage' },
  { type: 'submitRoll', rolls: [5] },
  { type: 'closeSummary' },
  { type: 'endTurn' },
  { type: 'move', to: cell(3, 3) },
  { type: 'revealTile', to: cell(2, 4) },
  { type: 'breach', dir: 0, rolls: [5] },
];

function agrees(s: GameState, c: Cartridge = cart): AvailableAction[] {
  const list = getAvailableActions(s, c);
  for (const a of SAMPLES) {
    const rej = reduce(s, a, c).rejected?.code;
    const entry = list.find((x) => x.type === a.type);
    if (entry?.enabled) expect(rej, a.type).not.toBe('notAllowedNow');
    else if (!entry) expect(rej, a.type).toBe('notAllowedNow');
  }
  return list;
}
const kinds = (l: AvailableAction[]) => l.map((a) => a.type);

describe('available combat actions', () => {
  it('lists attack and retreat for the active player, plus dice mode', () => {
    const l = agrees(fightState(cart));
    expect(kinds(l)).toEqual(['attack', 'useSkill', 'pacify', 'retreat', 'setDiceMode']);
    expect(l[0]).toMatchObject({ playerId: 'p1', need: 4 });
  });
  it('lists pass for an ally at the head of the queue', () => {
    const s = step(fightState(cart, { count: 2 }), cart, atk(1)).state;
    const l = agrees(s);
    expect(kinds(l)).toEqual(['attack', 'useSkill', 'pacify', 'pass', 'retreat', 'setDiceMode']);
    expect(l[0]).toMatchObject({ playerId: 'p2' });
    expect(l[4]).toMatchObject({ playerId: 'p1' });
  });
  it('lists only submitRoll while a dodge is pending', () => {
    const s = step(fightState(cart), cart, atk(1)).state;
    expect(kinds(agrees(s))).toEqual(['submitRoll']);
  });
  it('lists only closeSummary while a summary is up', () => {
    const s = step(fightState(cart), cart, atk(10)).state;
    expect(kinds(agrees(s))).toEqual(['closeSummary']);
  });
  it('on a live boss tile lists engage and retreat but no movement', () => {
    let s = fightState(cart, { enc: 'enc-boss', count: 2 });
    s = step(step(s, cart, atk(1)).state, cart, dodge(10)).state;
    s = step(s, cart, { type: 'closeSummary' }).state;
    expect(kinds(agrees(s))).toEqual(['endTurn', 'cheer', 'engage', 'retreat', 'setDiceMode']);
  });
  it('need reflects guard, momentum, weapon slot and gear', () => {
    expect(
      getAvailableActions(setMonster(fightState(cart), { intentIndex: 1 }), cart)[0]?.need,
    ).toBe(6);
    const withMomentum = mapPlayer(fightState(cart), 0, (p) => ({ ...p, momentum: 2 }));
    expect(getAvailableActions(withMomentum, cart)[0]?.need).toBe(2);
    const c = addItems(cart, ring, keenBlade);
    const worn = (weapon: string, trinket: string | null) =>
      mapPlayer(fightState(c), 0, (p) => ({ ...p, equipment: { weapon, armor: null, trinket } }));
    expect(getAvailableActions(worn('keen-blade', null), c)[0]?.need).toBe(2);
    expect(getAvailableActions(worn('stick', 'ring'), c)[0]?.need).toBe(3);
    const hard = patchMonster(c, 'blob', { evasion: 9 });
    expect(getAvailableActions(worn('stick', null), hard)[0]?.need).toBe(8);
  });
});

describe('momentum in combat', () => {
  it('applies to attacks, builds on misses (max 2) and resets on a hit', () => {
    const c = patchMonster(cart, 'blob', {
      health: 20,
      telegraph: [{ type: 'guard', text: 'intent.blob.guard' }],
    });
    let s = fightState(c);
    for (let i = 1; i <= 3; i++) {
      s = step(s, c, atk(1)).state;
      expect(s.players[0]?.momentum).toBe(Math.min(i, 2));
    }
    // guard DC 7: 3 + stat 1 + momentum 2 + 1 = hit only because of momentum
    const r = step(s, c, atk(4));
    expect(r.events.some((e) => e.type === 'monsterDamaged')).toBe(true);
    expect(r.state.players[0]?.momentum).toBe(0);
  });
});

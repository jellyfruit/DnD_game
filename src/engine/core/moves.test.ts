import { beforeAll, describe, expect, it } from 'vitest';
import type { ArchetypeData, Cartridge, MoveData } from '../cartridge/types';
import { MOVE_TIERS } from '../systems/moves';
import type { Action } from './actions';
import { type AvailableAction, getAvailableActions } from './available';
import { atk, fightState, mapPlayer, monsterOf, setMonster, step } from './combatTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini } from './testHelpers';

const MOVES: MoveData[] = [
  { id: 'tap', name: 'move.tap', icon: '1', tier: 'light' },
  { id: 'slash', name: 'move.slash', icon: '2', tier: 'normal' },
  { id: 'smash', name: 'move.smash', icon: '3', tier: 'heavy', stat: 2 },
];

function withMoves(cart: Cartridge, archetypeId: string, moves: MoveData[]): Cartridge {
  const patch = (a: ArchetypeData): ArchetypeData => (a.id === archetypeId ? { ...a, moves } : a);
  const archetypes = cart.archetypes.map(patch);
  const byId = Object.fromEntries(archetypes.map((a) => [a.id, a]));
  return { ...cart, archetypes, byId: { ...cart.byId, archetypes: byId } };
}

let base: Cartridge;
let cart: Cartridge;
beforeAll(async () => {
  base = await mini();
  const probe = fightState(base);
  cart = withMoves(base, probe.players[0]?.archetypeId as string, MOVES);
});

const move = (moveId: string, roll: number): Action => ({ type: 'attack', moveId, rolls: [roll] });
const attacks = (s: GameState, c: Cartridge = cart): AvailableAction[] =>
  getAvailableActions(s, c).filter((a) => a.type === 'attack');

describe('available attack moves', () => {
  it('lists one attack per move in cartridge order with need and damage', () => {
    const s = fightState(cart);
    const plain = attacks(fightState(base), base)[0] as AvailableAction;
    const list = attacks(s);
    expect(list.map((a) => a.moveId)).toEqual(['tap', 'slash', 'smash']);
    expect(plain.moveId).toBeUndefined();
    expect(plain.damage).toBe(2);
    // light -2, normal 0, heavy +3 (heavy also uses stat slot 2)
    expect(list[0]?.need).toBe((plain.need as number) - 2);
    expect(list[1]?.need).toBe(plain.need);
    expect(list.map((a) => a.damage)).toEqual([
      MOVE_TIERS.light.damage(2),
      MOVE_TIERS.normal.damage(2),
      MOVE_TIERS.heavy.damage(2),
    ]);
  });

  it('stacks the guard bonus on every move', () => {
    const open = attacks(fightState(cart)).map((a) => a.need as number);
    const guarded = attacks(setMonster(fightState(cart), { intentIndex: 1 })).map(
      (a) => a.need as number,
    );
    expect(guarded).toEqual(open.map((n) => n + 2));
  });

  it('keeps the basic attack when the archetype has no moves', () => {
    const list = attacks(fightState(base), base);
    expect(list).toHaveLength(1);
    expect(list[0]?.moveId).toBeUndefined();
  });
});

describe('attack with a move', () => {
  it('rejects a missing or unknown moveId when moves exist', () => {
    const s = fightState(cart);
    expect(reduce(s, atk(5), cart).rejected?.code).toBe('unknownMove');
    expect(reduce(s, move('nope', 5), cart).rejected?.code).toBe('unknownMove');
  });

  it('rejects a moveId when the archetype has no moves', () => {
    const s = fightState(base);
    expect(reduce(s, move('slash', 5), base).rejected?.code).toBe('unknownMove');
    expect(reduce(s, atk(10), base).rejected).toBeUndefined();
  });

  it('applies the tier DC: a roll that hits normal can miss heavy', () => {
    const s = fightState(cart);
    const need = (id: string) => attacks(s).find((a) => a.moveId === id)?.need as number;
    const roll = need('slash');
    const hit = step(s, cart, move('slash', roll));
    const heavy = step(s, cart, move('smash', roll));
    expect(hit.events.some((e) => e.type === 'monsterDamaged')).toBe(true);
    expect(need('smash')).toBeGreaterThan(roll - 1);
    if (need('smash') > roll) {
      expect(heavy.events.some((e) => e.type === 'monsterDamaged')).toBe(false);
    }
  });

  it('deals tier damage and reports the move on the event', () => {
    const s = setMonster(fightState(cart), { health: 20, maxHealth: 20 });
    const before = 20;
    const light = step(s, cart, move('tap', 9));
    expect(monsterOf(light.state)?.health).toBe(before - 1);
    expect(light.events).toContainEqual(
      expect.objectContaining({ type: 'attackRolled', moveId: 'tap', damage: 1 }),
    );
    const normal = step(s, cart, move('slash', 9));
    expect(monsterOf(normal.state)?.health).toBe(before - 2);
    const heavy = step(s, cart, move('smash', 9));
    expect(monsterOf(heavy.state)?.health).toBe(before - 4);
  });

  it('heavy with a natural 10 is weapon + 2 + 1', () => {
    const s = setMonster(fightState(cart), { health: 20, maxHealth: 20 });
    const before = 20;
    const out = step(s, cart, move('smash', 10));
    expect(monsterOf(out.state)?.health).toBe(before - 5);
  });

  it('puts the stat slot in the roll breakdown', () => {
    const s = fightState(cart);
    const stat = (id: string) => {
      const e = step(s, cart, move(id, 5)).events.find((x) => x.type === 'attackRolled');
      return e?.type === 'attackRolled'
        ? e.result.breakdown.find((b) => b.source === 'stat')
        : undefined;
    };
    expect(stat('tap')?.slot).toBe(0);
    expect(stat('smash')?.slot).toBe(2);
  });

  it('keeps the same move through a reroll', () => {
    const s0 = fightState(cart);
    const probe = mapPlayer(s0, 0, (p) => ({ ...p, energy: 2 }));
    const seer = {
      ...cart,
      archetypes: cart.archetypes.map((a) =>
        a.id === probe.players[0]?.archetypeId ? { ...a, skill: { id: 'reroll_or_hint' } } : a,
      ),
    } as Cartridge;
    const byId = Object.fromEntries(seer.archetypes.map((a) => [a.id, a]));
    const c2 = { ...seer, byId: { ...seer.byId, archetypes: byId } };
    const offered = step(probe, c2, move('smash', 1));
    expect(offered.state.rerollOffer?.context).toEqual({ kind: 'attack', moveId: 'smash' });
    const done = step(offered.state, c2, { type: 'reroll', source: 'skill', rolls: [9] });
    expect(done.events).toContainEqual(
      expect.objectContaining({ type: 'attackRolled', moveId: 'smash' }),
    );
  });
});

describe('stat slot in other checks', () => {
  it('names the slot on dodge checks', () => {
    const s = fightState(cart);
    const out = step(step(s, cart, move('slash', 1)).state, cart, {
      type: 'submitRoll',
      rolls: [5],
    });
    const dodge = out.events.find((e) => e.type === 'dodgeRolled');
    expect(
      dodge?.type === 'dodgeRolled' &&
        dodge.result.breakdown.find((b) => b.source === 'stat')?.slot,
    ).toBe(1);
  });
});

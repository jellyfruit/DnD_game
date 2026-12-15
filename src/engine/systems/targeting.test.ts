import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { fightOf } from '../core/combatContext';
import { fightState, setMonster } from '../core/combatTestHelpers';
import { reduce } from '../core/reduce';
import type { GameState, MonsterState, Player } from '../core/state';
import { mini } from '../core/testHelpers';
import { nextInt } from '../rules/rng';
import { pickTarget } from './targeting';

let cart: Cartridge;
let state: GameState;
let blank: MonsterState;
const tile = { row: 3, col: 4 };
beforeAll(async () => {
  cart = await mini();
  const s = fightState(cart, { count: 2 });
  const p1 = s.players[0] as Player;
  const p2 = s.players[1] as Player;
  state = { ...s, players: [p1, p2, { ...p1, id: 'p3' }] };
  blank = {
    ...(fightOf(s, cart)?.monster as MonsterState),
    recentTargets: [],
    focusId: null,
    lastAttackerId: null,
  };
});

const hurt = (health: Record<string, number>): GameState => ({
  ...state,
  players: state.players.map((p) => ({ ...p, health: health[p.id] ?? p.health })),
});
const koed = (id: string): GameState => ({
  ...state,
  players: state.players.map((p) => (p.id === id ? { ...p, ko: { turnsRemaining: 2 } } : p)),
});
const pick = (rule: string, m: Partial<MonsterState> = {}, s: GameState = state) =>
  pickTarget(s, { ...blank, ...m }, rule, tile);

describe('targeting rules', () => {
  it('rotate goes to the next player after the last target', () => {
    expect(pick('rotate').targetId).toBe('p1');
    expect(pick('rotate', { recentTargets: ['p1'] }).targetId).toBe('p2');
    expect(pick('rotate', { recentTargets: ['p3'] }).targetId).toBe('p1');
    expect(pick('rotate', { recentTargets: ['p1'] }, koed('p2')).targetId).toBe('p3');
  });
  it('focus keeps its target while valid, else picks the weakest and remembers it', () => {
    expect(pick('focus', { focusId: 'p2' }).targetId).toBe('p2');
    const r = pick(
      'focus',
      { focusId: 'p2' },
      {
        ...hurt({ p3: 2 }),
        players: hurt({ p3: 2 }).players.map((p) =>
          p.id === 'p2' ? { ...p, ko: { turnsRemaining: 2 } } : p,
        ),
      },
    );
    expect(r.targetId).toBe('p3');
    expect(r.monster.focusId).toBe('p3');
    expect(pick('focus', {}, hurt({ p2: 1 })).monster.focusId).toBe('p2');
  });
  it('weakest picks the lowest health, ties by turn order', () => {
    expect(pick('weakest', {}, hurt({ p3: 2, p2: 4 })).targetId).toBe('p3');
    expect(pick('weakest').targetId).toBe('p1');
  });
  it('revenge picks the last attacker, else rotates', () => {
    expect(pick('revenge', { lastAttackerId: 'p3' }).targetId).toBe('p3');
    expect(
      pick('revenge', { lastAttackerId: 'p3', recentTargets: ['p1'] }, koed('p3')).targetId,
    ).toBe('p2');
    expect(pick('revenge').targetId).toBe('p1');
  });
  it('random uses the state RNG', () => {
    const r = pick('random');
    const [i, rng] = nextInt(state.rng, 0, 2);
    expect(r.targetId).toBe(['p1', 'p2', 'p3'][i]);
    expect(r.rng).toEqual(rng);
  });
  it('mercy: never the same target a third time when another exists', () => {
    const m = { recentTargets: ['p2', 'p2'] };
    expect(pick('weakest', m, hurt({ p2: 1 })).targetId).toBe('p3');
    expect(pick('weakest', { recentTargets: ['p1', 'p2'] }, hurt({ p2: 1 })).targetId).toBe('p2');
    expect(pick('weakest', m, koed('p1')).targetId).toBe('p3');
  });
  it('mercy does not apply to a lone candidate', () => {
    const both = {
      ...state,
      players: state.players.map((p) => (p.id === 'p1' ? p : { ...p, ko: { turnsRemaining: 2 } })),
    };
    expect(pick('rotate', { recentTargets: ['p1', 'p1'] }, both).targetId).toBe('p1');
  });
  it('no conscious players gives no target', () => {
    expect(
      pick(
        'rotate',
        {},
        { ...state, players: state.players.map((p) => ({ ...p, ko: { turnsRemaining: 2 } })) },
      ).targetId,
    ).toBeNull();
  });
});

describe('re-pick when the target is invalid at action time', () => {
  it('picks a new target before the monster acts', () => {
    let s = setMonster(fightState(cart, { count: 2, enc: 'enc-boss' }), { targetId: 'p2' });
    s = {
      ...s,
      players: s.players.map((p) => (p.id === 'p2' ? { ...p, ko: { turnsRemaining: 2 } } : p)),
    };
    const r = reduce(s, { type: 'attack', rolls: [1] }, cart);
    expect(r.events).toContainEqual({
      type: 'monsterActed',
      intent: { type: 'attack', text: 'intent.big-blob.attack' },
      targetId: 'p1',
    });
  });
});

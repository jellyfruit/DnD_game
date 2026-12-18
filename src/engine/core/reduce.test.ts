import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import type { Action } from './actions';
import { PLAYER_COLORS } from './colors';
import { createGame, reduce } from './reduce';
import { LOG_CAP } from './state';
import { deepFreeze, mini, readyGame, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const code = (s: ReturnType<typeof createGame>, a: Action) => reduce(s, a, cart).rejected?.code;

describe('createGame', () => {
  it('starts in PARTY_SETUP with one slot (first colour picked) and the seed', () => {
    const s = createGame(cart, { seed: 42 });
    expect(s.phase).toBe('PARTY_SETUP');
    expect(s.setup).toEqual([
      { name: '', color: PLAYER_COLORS[0], raceId: null, archetypeId: null, stats: null },
    ]);
    expect(s.rng.seed).toBe(42);
    expect(s.diceMode).toBe('digital');
    expect(s.cartridgeId).toBe('test-mini');
  });
  it('is deterministic', () => {
    expect(createGame(cart, { seed: 7 })).toEqual(createGame(cart, { seed: 7 }));
  });
});

describe('rejections', () => {
  let s: ReturnType<typeof readyGame>;
  beforeAll(() => {
    s = readyGame(cart);
  });
  const cases: [string, Action][] = [
    ['badIndex', { type: 'setSlot', index: 3, name: 'x' }],
    ['unknownRace', { type: 'setSlot', index: 0, raceId: 'nope' }],
    ['unknownArchetype', { type: 'setSlot', index: 0, archetypeId: 'nope' }],
    ['unknownColor', { type: 'setSlot', index: 0, color: '#123456' }],
    ['statsOutOfRange', { type: 'setStats', index: 0, stats: [5, 1, 1, 1] }],
    ['statsOutOfRange', { type: 'setStats', index: 0, stats: [0, 4, 2, 2] }],
    ['statsSumMustBe8', { type: 'setStats', index: 0, stats: [2, 2, 2, 3] }],
    ['badIndex', { type: 'setStats', index: 2, stats: [2, 2, 2, 2] }],
  ];
  it.each(cases)('%s', (c, a) => {
    const r = reduce(s, a, cart);
    expect(r.rejected?.code).toBe(c);
    expect(r.state).toBe(s);
    expect(r.events).toEqual([]);
  });
  it('setStats without archetype', () => {
    expect(
      code(createGame(cart, { seed: 1 }), {
        type: 'setStats',
        index: 0,
        stats: [2, 2, 2, 2],
      }),
    ).toBe('noArchetype');
  });
  it('setupIncomplete with index', () => {
    const r = reduce(createGame(cart, { seed: 1 }), { type: 'startAdventure' }, cart);
    expect(r.rejected).toEqual({
      code: 'setupIncomplete',
      params: { index: 0 },
    });
  });
  it('colour taken by another slot, but not by itself', () => {
    const two = run(s, cart, { type: 'setPlayerCount', count: 2 });
    expect(code(two, { type: 'setSlot', index: 1, color: '#e6194b' })).toBe('colorTaken');
    expect(code(two, { type: 'setSlot', index: 0, color: '#e6194b' })).toBeUndefined();
  });
  it('new slots get the first free colour, all different (T5)', () => {
    const g = createGame(cart, { seed: 1 });
    const four = run(
      g,
      cart,
      { type: 'setSlot', index: 0, color: PLAYER_COLORS[2] as string },
      {
        type: 'setPlayerCount',
        count: 4,
      },
    );
    const colors = four.setup?.map((x) => x.color);
    expect(colors).toEqual([
      PLAYER_COLORS[2],
      PLAYER_COLORS[0],
      PLAYER_COLORS[1],
      PLAYER_COLORS[3],
    ]);
    expect(new Set(colors).size).toBe(4);
  });
  it('shrinking then growing keeps kept slots and refills colours (T5)', () => {
    const g = createGame(cart, { seed: 1 });
    const back = run(
      g,
      cart,
      { type: 'setPlayerCount', count: 3 },
      { type: 'setPlayerCount', count: 1 },
      {
        type: 'setPlayerCount',
        count: 2,
      },
    );
    expect(back.setup?.map((x) => x.color)).toEqual([PLAYER_COLORS[0], PLAYER_COLORS[1]]);
  });
  it('PLAYER_COLORS are 8 unique hex colours', () => {
    expect(PLAYER_COLORS).toHaveLength(8);
    expect(new Set(PLAYER_COLORS).size).toBe(8);
  });
  it('FSM: startAdventure in EXPLORE and setPlayerCount in EXPLORE', () => {
    const e = run(s, cart, { type: 'startAdventure' });
    expect(e.phase).toBe('EXPLORE');
    const r = reduce(e, { type: 'startAdventure' }, cart);
    expect(r.rejected?.code).toBe('notAllowedNow');
    expect(r.state).toBe(e);
    expect(code(e, { type: 'setPlayerCount', count: 2 })).toBe('notAllowedNow');
  });
  it('BOOT allows nothing, not even setDiceMode', () => {
    const boot = { ...createGame(cart, { seed: 1 }), phase: 'BOOT' as const };
    expect(code(boot, { type: 'setDiceMode', mode: 'manual' })).toBe('notAllowedNow');
  });
});

describe('setup', () => {
  it('grows and shrinks the party', () => {
    const s = createGame(cart, { seed: 1 });
    const four = run(
      s,
      cart,
      { type: 'setSlot', index: 0, name: 'A' },
      { type: 'setPlayerCount', count: 4 },
    );
    expect(four.setup).toHaveLength(4);
    const one = run(four, cart, { type: 'setPlayerCount', count: 1 });
    expect(one.setup).toHaveLength(1);
    expect(one.setup?.[0]?.name).toBe('A');
  });
  it('archetype choice resets stats to defaults', () => {
    let s = run(readyGame(cart), cart, {
      type: 'setStats',
      index: 0,
      stats: [2, 2, 2, 2],
    });
    expect(s.setup?.[0]?.stats).toEqual([2, 2, 2, 2]);
    s = run(s, cart, { type: 'setSlot', index: 0, archetypeId: 'guard' });
    expect(s.setup?.[0]?.stats).toEqual([3, 1, 2, 2]);
  });
  it('setDiceMode works in setup and EXPLORE', () => {
    const s = run(
      readyGame(cart),
      cart,
      { type: 'setDiceMode', mode: 'manual' },
      { type: 'startAdventure' },
    );
    expect(s.diceMode).toBe('manual');
    expect(run(s, cart, { type: 'setDiceMode', mode: 'digital' }).diceMode).toBe('digital');
  });
});

describe('startAdventure', () => {
  const started = () => {
    const s = readyGame(cart);
    return { s, r: reduce(s, { type: 'startAdventure' }, cart) };
  };
  it('builds the player', () => {
    const { r } = started();
    const p = r.state.players[0];
    expect(p).toMatchObject({
      id: 'p1',
      name: 'Ann',
      color: '#e6194b',
      raceId: 'traveler',
      archetypeId: 'scout',
      stats: [1, 3, 2, 2],
      level: 1,
      stars: 0,
      health: 6,
      maxHealth: 6,
      gold: 3,
      ko: null,
      bag: [],
      equipment: { weapon: 'stick', armor: null, trinket: null },
    });
    // extra_energy +1 on scout energy 2
    expect(p?.energy).toBe(3);
    expect(p?.maxEnergy).toBe(3);
  });
  it('moves to EXPLORE with ordered events and log', () => {
    const { s, r } = started();
    expect(r.state.phase).toBe('EXPLORE');
    expect(r.state.setup).toBeNull();
    expect(r.state.turn).toEqual({
      current: 0,
      round: 1,
      movesLeft: 3,
      koNotice: false,
    });
    expect(r.state.players[0]?.position).toEqual({ row: 3, col: 3 });
    expect(r.events).toEqual([
      { type: 'adventureStarted', playerIds: ['p1'] },
      { type: 'phaseChanged', from: 'PARTY_SETUP', to: 'EXPLORE' },
      { type: 'turnStarted', playerId: 'p1', round: 1 },
    ]);
    expect(r.state.seq).toBe(s.seq + 1);
    expect(r.state.log.slice(-3).map((l) => l.event.type)).toEqual([
      'adventureStarted',
      'phaseChanged',
      'turnStarted',
    ]);
  });
  it('puts a second weapon and extra items in the bag, drops overflow', () => {
    const c = structuredClone(cart);
    const arch = c.byId.archetypes.scout;
    if (!arch) throw new Error('scout');
    arch.startingItems = ['stick', 'stick', 'tonic', 'tonic', 'tonic', 'tonic', 'tonic', 'tonic'];
    const s = run(readyGame(c), c, { type: 'startAdventure' });
    const p = s.players[0];
    expect(p?.equipment.weapon).toBe('stick');
    expect(p?.bag).toHaveLength(6);
  });
  it('lucky_step adds its item when there is room, not when full', () => {
    const c = structuredClone(cart);
    const race = c.byId.races.traveler;
    if (!race) throw new Error('traveler');
    race.trait = { id: 'lucky_step', params: { item: 'tonic' } };
    expect(run(readyGame(c), c, { type: 'startAdventure' }).players[0]?.bag).toEqual(['tonic']);
    const arch = c.byId.archetypes.scout;
    if (!arch) throw new Error('scout');
    arch.startingItems = Array(6).fill('tonic');
    expect(run(readyGame(c), c, { type: 'startAdventure' }).players[0]?.bag).toHaveLength(6);
  });
  it('builds a four-player party with ids p1..p4', () => {
    let s = run(readyGame(cart), cart, { type: 'setPlayerCount', count: 4 });
    for (let i = 1; i < 4; i++) {
      s = run(s, cart, {
        type: 'setSlot',
        index: i,
        color: PLAYER_COLORS[i] as string,
        raceId: 'traveler',
        archetypeId: 'guard',
      });
    }
    s = run(s, cart, { type: 'startAdventure' });
    expect(s.players.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
  });
});

describe('log and purity', () => {
  it('caps the log at the newest 300 entries', () => {
    let s = createGame(cart, { seed: 1 });
    for (let i = 0; i < LOG_CAP + 20; i++) {
      s = run(s, cart, {
        type: 'setDiceMode',
        mode: i % 2 ? 'digital' : 'manual',
      });
    }
    expect(s.log).toHaveLength(LOG_CAP);
    expect(s.log[LOG_CAP - 1]?.seq).toBe(LOG_CAP + 20);
    expect(s.log[0]?.seq).toBe(21);
  });
  it('never mutates its input', () => {
    const actions: Action[] = [
      { type: 'setPlayerCount', count: 2 },
      { type: 'setSlot', index: 0, name: 'Z', color: '#3cb44b' },
      { type: 'setStats', index: 0, stats: [2, 2, 2, 2] },
      { type: 'setDiceMode', mode: 'manual' },
      { type: 'startAdventure' },
      { type: 'setSlot', index: 9 },
    ];
    for (const a of actions) {
      expect(() => reduce(deepFreeze(readyGame(cart)), a, cart)).not.toThrow();
    }
    const e = deepFreeze(run(readyGame(cart), cart, { type: 'startAdventure' }));
    expect(() => reduce(e, { type: 'setDiceMode', mode: 'manual' }, cart)).not.toThrow();
  });
});

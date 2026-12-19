import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import { createGame, reduce } from './reduce';
import { mini, readyGame, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const SAMPLES: Action[] = [
  { type: 'setPlayerCount', count: 1 },
  { type: 'setSlot', index: 0 },
  { type: 'setStats', index: 0, stats: [2, 2, 2, 2] },
  { type: 'setDiceMode', mode: 'manual' },
  { type: 'startAdventure' },
];

describe('getAvailableActions', () => {
  it('PARTY_SETUP: incomplete setup disables startAdventure', () => {
    const list = getAvailableActions(createGame(cart, { seed: 1 }), cart);
    expect(list.map((a) => a.type)).toEqual(SAMPLES.map((a) => a.type));
    expect(list.find((a) => a.type === 'startAdventure')).toEqual({
      type: 'startAdventure',
      enabled: false,
      reason: 'setupIncomplete',
    });
  });
  it('PARTY_SETUP: complete setup enables startAdventure', () => {
    const list = getAvailableActions(readyGame(cart), cart);
    expect(list.every((a) => a.enabled)).toBe(true);
  });
  it('EXPLORE: endTurn and setDiceMode', () => {
    const s = run(readyGame(cart), cart, { type: 'startAdventure' });
    const types = getAvailableActions(s, cart).map((a) => a.type);
    expect(types).toEqual([
      'endTurn',
      'openCamp',
      'unequip',
      'revealTile',
      'revealTile',
      'revealTile',
      'revealTile',
      'setDiceMode',
    ]);
  });
  it('agrees with reduce: listed types are never notAllowedNow, unlisted always are', () => {
    const states = [
      createGame(cart, { seed: 1 }),
      readyGame(cart),
      run(readyGame(cart), cart, { type: 'startAdventure' }),
    ];
    for (const s of states) {
      const listed = new Set(getAvailableActions(s, cart).map((a) => a.type));
      for (const a of SAMPLES) {
        if (s.phase === 'EXPLORE') continue; // EXPLORE is covered by turns.test.ts
        const rejected = reduce(s, a, cart).rejected?.code === 'notAllowedNow';
        expect(rejected).toBe(!listed.has(a.type));
      }
      if (s.phase === 'EXPLORE') continue;
      for (const av of getAvailableActions(s, cart)) {
        const a = SAMPLES.find((x) => x.type === av.type) as Action;
        const rej = reduce(s, a, cart).rejected;
        if (av.enabled) expect(rej?.code).not.toBe('notAllowedNow');
        if (!av.enabled) expect(rej?.code).toBe(av.reason);
      }
    }
  });
});

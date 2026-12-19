import { describe, expect, it } from 'vitest';
import { puzzleStat } from '../systems/puzzle/check';
import { getAvailableActions } from './available';
import { code, started } from './mapTestHelpers';
import type { GameState } from './state';
import { mini, miniRoom } from './testHelpers';

const place = (s: GameState, a: [number, number], b: [number, number]): GameState => ({
  ...s,
  players: s.players.map((p, i) => {
    const [row, col] = i === 0 ? a : b;
    return { ...p, position: { row, col } };
  }),
});

const knockedOut = (s: GameState): GameState => ({
  ...s,
  players: s.players.map((p, i) => (i === 1 ? { ...p, ko: { turnsRemaining: 2 }, health: 0 } : p)),
});

const gives = (s: GameState, cart: Awaited<ReturnType<typeof mini>>) =>
  getAvailableActions(s, cart).filter((a) => a.type === 'give').length;

describe('room map: being together (W6, M7)', () => {
  it('give needs the other player next to you (8 directions)', async () => {
    const cart = await miniRoom();
    const s = started(cart, 1, 2);
    expect(gives(place(s, [2, 2], [3, 3]), cart)).toBeGreaterThan(0);
    expect(gives(place(s, [2, 2], [2, 2]), cart)).toBeGreaterThan(0);
    expect(gives(place(s, [2, 2], [5, 2]), cart)).toBe(0);
  });

  it('rescue works from the next cell, not from farther', async () => {
    const cart = await miniRoom();
    const s = knockedOut(started(cart, 1, 2));
    const id = s.players[1]?.id as string;
    expect(code(place(s, [2, 2], [1, 3]), { type: 'rescue', targetId: id }, cart)).toBeUndefined();
    expect(code(place(s, [2, 2], [5, 2]), { type: 'rescue', targetId: id }, cart)).toBe(
      'notSameCell',
    );
  });

  it('a joint puzzle check uses the best stat of players next to each other', async () => {
    const cart = await miniRoom();
    const s = started(cart, 1, 2);
    const strong = {
      ...s,
      players: s.players.map((p, i) =>
        i === 1 ? { ...p, stats: [4, 4, 4, 4] as typeof p.stats } : p,
      ),
    };
    const p0 = (st: GameState) => st.players[0] as GameState['players'][number];
    const near = place(strong, [2, 2], [3, 3]);
    expect(puzzleStat(near, p0(near), 2)).toBe(4);
    const far = place(strong, [2, 2], [5, 2]);
    expect(puzzleStat(far, p0(far), 2)).toBe(p0(far).stats[2]);
  });

  it('the tile map still needs the same cell', async () => {
    const cart = await mini();
    const s = started(cart, 1, 2);
    expect(gives(place(s, [3, 3], [3, 4]), cart)).toBe(0);
  });
});

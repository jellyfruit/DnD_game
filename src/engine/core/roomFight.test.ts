import { describe, expect, it } from 'vitest';
import { candidatesOn } from '../systems/targeting';
import { getAvailableActions } from './available';
import { liveBossTile } from './combatContext';
import { started } from './mapTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { miniRoom } from './testHelpers';

/** Put players on cells (in order) with 4 steps for the first. */
const place = (s: GameState, ...cells: [number, number][]): GameState => ({
  ...s,
  players: s.players.map((p, i) => {
    const c = cells[i] ?? cells[0] ?? [0, 0];
    return { ...p, position: { row: c[0], col: c[1] }, lastCell: null };
  }),
  turn: { ...s.turn, movesLeft: 4 },
});

/** Mark the things on these cells as used. */
const used = (s: GameState, ...keys: string[]): GameState => {
  const tiles = { ...s.map.tiles };
  for (const k of keys) tiles[k] = { ...(tiles[k] as (typeof tiles)[string]), resolved: true };
  return { ...s, map: { ...s.map, tiles } };
};

describe('room map: monsters and fights (W5, M5, M6)', () => {
  it('walking next to a monster starts its fight on the monster cell', async () => {
    const cart = await miniRoom();
    const s = place(started(cart), [3, 5]);
    const r = reduce(s, { type: 'move', to: { row: 2, col: 5 } }, cart);
    expect(r.rejected).toBeUndefined();
    expect(r.state.phase).toBe('ENCOUNTER');
    expect(r.state.encounter?.cell).toEqual({ row: 1, col: 6 });
    expect(r.state.players[0]?.position).toEqual({ row: 2, col: 5 });
    expect(r.events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['moved', 'encounterStarted']),
    );
  });

  it('allies within 2 steps of the monster are in the fight, farther ones are not', async () => {
    const cart = await miniRoom();
    const s = started(cart, 1, 2);
    const monster = { row: 1, col: 6 };
    const near = place(s, [2, 5], [3, 5]);
    expect(candidatesOn(near, monster).map((p) => p.id)).toHaveLength(2);
    const far = place(s, [2, 5], [3, 3]);
    expect(candidatesOn(far, monster)).toHaveLength(1);
  });

  it('next to a live boss only engage and retreat are offered', async () => {
    const cart = await miniRoom();
    const s = used(place(started(cart), [5, 6]), '5,3', '5,5');
    expect(liveBossTile(s, cart)?.cell).toEqual({ row: 5, col: 7 });
    const types = getAvailableActions(s, cart).map((a) => a.type);
    expect(types).toContain('engage');
    expect(types).toContain('retreat');
    expect(types).not.toContain('move');
  });

  it('retreating steps away from the monster', async () => {
    const cart = await miniRoom();
    const s = used(place(started(cart), [5, 6]), '5,3', '5,5');
    const r = reduce(s, { type: 'retreat' }, cart);
    expect(r.rejected).toBeUndefined();
    const pos = r.state.players[0]?.position;
    expect(pos && Math.max(Math.abs(pos.row - 5), Math.abs(pos.col - 7))).toBeGreaterThan(1);
  });
});

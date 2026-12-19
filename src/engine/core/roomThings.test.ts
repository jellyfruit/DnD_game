import { describe, expect, it } from 'vitest';
import { cellKey } from '../systems/grid';
import { getAvailableActions } from './available';
import { code, started } from './mapTestHelpers';
import { reduce } from './reduce';
import type { Cell, GameState } from './state';
import { miniRoom } from './testHelpers';

const at = (s: GameState, row: number, col: number): GameState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, position: { row, col } })),
});

const uses = (s: GameState, cart: Awaited<ReturnType<typeof miniRoom>>) =>
  getAvailableActions(s, cart)
    .filter((a) => a.type === 'useThing')
    .map((a) => `${cellKey(a.targetCell as Cell)}:${a.thing}:${a.enabled}`);

describe('room map: things (W4, M4)', () => {
  it('offers the things next to the player (8 directions)', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    expect(uses(s, cart)).toEqual(['1,1:note:true']);
    expect(uses(at(s, 5, 2), cart)).toEqual(['5,1:puzzle:true', '5,3:event:true']);
  });

  it('reading a note applies its effects, marks it used and passes the turn', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    const r = reduce(s, { type: 'useThing', at: { row: 1, col: 1 } }, cart);
    expect(r.rejected).toBeUndefined();
    expect(r.state.flags).toContain('read-note');
    expect(r.state.map.tiles['1,1']?.resolved).toBe(true);
    expect(r.events.map((e) => e.type)).toContain('noteRead');
    expect(r.events.map((e) => e.type)).toContain('turnEnded');
    expect(r.state.turn.round).toBe(2);
  });

  it('opening a chest starts its encounter without moving the player', async () => {
    const cart = await miniRoom();
    const s = at(started(cart), 3, 6);
    const r = reduce(s, { type: 'useThing', at: { row: 3, col: 7 } }, cart);
    expect(r.state.phase).toBe('ENCOUNTER');
    expect(r.state.encounter?.cell).toEqual({ row: 3, col: 7 });
    expect(r.state.players[0]?.position).toEqual({ row: 3, col: 6 });
  });

  it('a puzzle opens its puzzle', async () => {
    const cart = await miniRoom();
    const r = reduce(at(started(cart), 5, 2), { type: 'useThing', at: { row: 5, col: 1 } }, cart);
    expect(r.state.encounter?.puzzle).toBeDefined();
  });

  it('refuses things far away, used things, camps and doors', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    expect(code(s, { type: 'useThing', at: { row: 3, col: 7 } }, cart)).toBe('notNextTo');
    expect(code(s, { type: 'useThing', at: { row: 2, col: 2 } }, cart)).toBe('nothingToUse');
    expect(code(at(s, 2, 3), { type: 'useThing', at: { row: 2, col: 4 } }, cart)).toBe(
      'nothingToUse',
    );
    const read = reduce(s, { type: 'useThing', at: { row: 1, col: 1 } }, cart).state;
    expect(code(read, { type: 'useThing', at: { row: 1, col: 1 } }, cart)).toBe('alreadyUsed');
  });

  it('is only for the room map', async () => {
    const { mini } = await import('./testHelpers');
    const cart = await mini();
    expect(code(started(cart), { type: 'useThing', at: { row: 1, col: 1 } }, cart)).toBe(
      'notAllowedNow',
    );
  });
});

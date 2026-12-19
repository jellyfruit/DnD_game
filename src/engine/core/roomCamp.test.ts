import { describe, expect, it } from 'vitest';
import { getAvailableActions } from './available';
import { started } from './mapTestHelpers';
import { reduce } from './reduce';
import type { GameState, PlacedTile } from './state';
import { miniRoom } from './testHelpers';

const at = (s: GameState, row: number, col: number): GameState => ({
  ...s,
  players: s.players.map((p) => ({ ...p, position: { row, col } })),
});

const hasCamp = (s: GameState, cart: Awaited<ReturnType<typeof miniRoom>>) =>
  getAvailableActions(s, cart).some((a) => a.type === 'openCamp' && a.enabled);

describe('room map: camps (W7, M8)', () => {
  it('opens the camp on or next to a camp thing', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    expect(hasCamp(s, cart)).toBe(true);
    expect(hasCamp(at(s, 3, 3), cart)).toBe(true);
    expect(hasCamp(at(s, 5, 2), cart)).toBe(false);
    expect(reduce(at(s, 1, 2), { type: 'openCamp' }, cart).state.phase).toBe('CAMP');
  });

  it('a knocked-out player wakes at the camp nearest to where they fell', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    const second: PlacedTile = {
      ...(s.map.tiles['2,2'] as PlacedTile),
      cell: { row: 5, col: 6 },
      thingId: 'camp-2',
    };
    const fell: GameState = {
      ...at(s, 5, 4),
      map: { ...s.map, tiles: { ...s.map.tiles, '5,6': second } },
      players: at(s, 5, 4).players.map((p) => ({ ...p, ko: { turnsRemaining: 1 }, health: 0 })),
    };
    const r = reduce(fell, { type: 'endTurn' }, cart);
    expect(r.state.players[0]?.position).toEqual({ row: 5, col: 6 });
    expect(r.state.players[0]?.ko).toBeNull();
  });
});

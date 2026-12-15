import type { Cartridge } from '../cartridge/types';
import { cellKey, type Exits } from '../systems/grid';
import type { Action } from './actions';
import { createGame, reduce } from './reduce';
import type { Cell, GameState, PlacedTile } from './state';
import { run } from './testHelpers';

const NAMES = ['Ann', 'Bo'];
const COLORS = ['#e6194b', '#3cb44b'];

export function started(cart: Cartridge, seed = 1, count: 1 | 2 = 1, race = 'traveler'): GameState {
  const acts: Action[] = [{ type: 'setPlayerCount', count }];
  for (let i = 0; i < count; i++) {
    acts.push(
      {
        type: 'setSlot',
        index: i,
        name: NAMES[i] as string,
        color: COLORS[i] as string,
        raceId: race,
      },
      { type: 'setSlot', index: i, archetypeId: 'scout' },
    );
  }
  acts.push({ type: 'startAdventure' });
  return run(createGame(cart, { seed }), cart, ...acts);
}

export const cell = (row: number, col: number): Cell => ({ row, col });
export const code = (s: GameState, a: Action, cart: Cartridge) => reduce(s, a, cart).rejected?.code;

export function tile(row: number, col: number, exits: Exits, over: Partial<PlacedTile> = {}) {
  return {
    cell: cell(row, col),
    kind: 'corridor',
    exits,
    shapeId: 'straight',
    encounterId: null,
    storyIndex: null,
    resolved: true,
    narration: null,
    monster: null,
    ...over,
  } as PlacedTile;
}

/** Add tiles to the map. */
export function withTiles(s: GameState, ...tiles: PlacedTile[]): GameState {
  const map = { ...s.map.tiles };
  for (const t of tiles) map[cellKey(t.cell)] = t;
  return { ...s, map: { ...s.map, tiles: map } };
}

export const withDeck = (s: GameState, deck: string[]): GameState => ({
  ...s,
  map: { ...s.map, deck },
});

export const withPos = (s: GameState, pos: Cell): GameState => ({
  ...s,
  players: s.players.map((p, i) => (i === s.turn.current ? { ...p, position: pos } : p)),
});

export const withMoves = (s: GameState, movesLeft: number): GameState => ({
  ...s,
  turn: { ...s.turn, movesLeft },
});

export const T = true;
export const F = false;

import type { Cartridge, ItemData, MonsterData } from '../cartridge/types';
import type { Action } from './actions';
import { F, started, T, tile, withTiles } from './mapTestHelpers';
import { reduce } from './reduce';
import { openFight } from './round';
import type { GameState, MonsterState, PlacedTile, Player } from './state';
import { run } from './testHelpers';

export const TILE = { row: 3, col: 4 };

export function patchMonster(cart: Cartridge, id: string, patch: Partial<MonsterData>): Cartridge {
  const monster = { ...(cart.byId.monsters[id] as MonsterData), ...patch };
  return {
    ...cart,
    monsters: cart.monsters.map((m) => (m.id === id ? monster : m)),
    byId: { ...cart.byId, monsters: { ...cart.byId.monsters, [id]: monster } },
  };
}

export function addItems(cart: Cartridge, ...items: ItemData[]): Cartridge {
  const byId = { ...cart.byId.items };
  for (const i of items) byId[i.id] = i;
  return { ...cart, items: [...cart.items, ...items], byId: { ...cart.byId, items: byId } };
}

export const mapPlayer = (s: GameState, i: number, f: (p: Player) => Player): GameState => ({
  ...s,
  players: s.players.map((p, j) => (i === j ? f(p) : p)),
});

/** Hand-built fight: the first `onTile` players stand on the monster tile; a round has started. */
export function fightState(
  cart: Cartridge,
  opts: {
    count?: 1 | 2;
    onTile?: number;
    enc?: string;
    manual?: boolean;
    seed?: number;
    active?: number;
  } = {},
): GameState {
  const count = opts.count ?? 1;
  const enc = opts.enc ?? 'enc-blob';
  const placed = tile(TILE.row, TILE.col, [F, T, F, T], { encounterId: enc, resolved: false });
  let s = withTiles(started(cart, opts.seed ?? 1, count), placed);
  s = {
    ...s,
    diceMode: opts.manual === false ? 'digital' : 'manual',
    turn: { ...s.turn, current: opts.active ?? 0 },
  };
  for (let i = 0; i < (opts.onTile ?? count); i++) {
    s = mapPlayer(s, i, (p) => ({ ...p, position: TILE, lastCell: { row: 3, col: 3 } }));
  }
  return openFight(s, cart, placed, 'EXPLORE', enc).state;
}

/** Apply one action, throwing when rejected; returns state and events. */
export function step(s: GameState, cart: Cartridge, a: Action) {
  const r = reduce(s, a, cart);
  if (r.rejected) throw new Error(`rejected ${a.type}: ${r.rejected.code}`);
  return r;
}

export const atk = (roll: number): Action => ({ type: 'attack', rolls: [roll] });
export const dodge = (roll: number): Action => ({ type: 'submitRoll', rolls: [roll] });
export const monsterOf = (s: GameState) => s.map.tiles[`${TILE.row},${TILE.col}`]?.monster ?? null;
export { run };

/** Patch the monster on the fight tile. */
export function setMonster(s: GameState, patch: Partial<MonsterState>): GameState {
  const key = `${TILE.row},${TILE.col}`;
  const t = s.map.tiles[key] as PlacedTile;
  const monster = { ...(t.monster as MonsterState), ...patch };
  return { ...s, map: { ...s.map, tiles: { ...s.map.tiles, [key]: { ...t, monster } } } };
}

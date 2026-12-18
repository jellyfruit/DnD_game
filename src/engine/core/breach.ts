import type { Cartridge } from '../cartridge/types';
import type { CheckResult } from '../rules/check';
import { buildCheck, rollPlayerCheck } from '../systems/checkPipeline';
import { cellKey, type Dir, inBounds, opposite, step } from '../systems/grid';
import { isStuck } from '../systems/map';
import { afterCheck } from '../systems/momentum';
import { settleCheck } from './checkFlow';
import type { GameEvent } from './events';
import { openPreview } from './previewActions';
import type { Rejection } from './setup';
import type { CheckContext, GameState, PlacedTile } from './state';
import { passTurn, type TurnOutcome } from './turnActions';

export const BREACH_DC = 7;
const BREACH_STAT = 0 as const;

const reject = (code: string): { rejected: Rejection } => ({ rejected: { code } });

const withExit = (t: PlacedTile, dir: Dir): PlacedTile => {
  const exits = [...t.exits] as PlacedTile['exits'];
  exits[dir] = true;
  return { ...t, exits };
};

export function breach(
  state: GameState,
  cartridge: Cartridge,
  dir: Dir,
  rolls: number[] | undefined,
): TurnOutcome {
  const player = state.players[state.turn.current];
  const tile = player && state.map.tiles[cellKey(player.position)];
  if (!player || !tile) return reject('notAllowedNow');
  if (!isStuck(state, cartridge)) return reject('notStuck');
  const target = step(player.position, dir);
  if (!inBounds(target, cartridge)) return reject('outOfBounds');
  if (tile.exits[dir]) return reject('alreadyOpen');

  const input = buildCheck(
    player,
    {
      dc: BREACH_DC,
      stat: player.stats[BREACH_STAT],
      statSlot: BREACH_STAT,
      gear: { slot: BREACH_STAT },
      trait: 'breach',
    },
    cartridge,
  );
  const rolled = rollPlayerCheck(state, player.id, input, rolls);
  if ('error' in rolled) return reject(rolled.error);
  return settleCheck(
    rolled.state,
    cartridge,
    player.id,
    { kind: 'breach', dir },
    input,
    rolled.result,
    [],
    continueBreach,
  );
}

/** A breach roll has its final result: a failure ends the turn, a success opens the wall. */
export function continueBreach(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  context: CheckContext,
  result: CheckResult,
  prior: GameEvent[],
): TurnOutcome {
  const player = state.players.find((p) => p.id === playerId);
  const tile = player && state.map.tiles[cellKey(player.position)];
  if (!player || !tile || context.kind !== 'breach') return reject('notAllowedNow');
  const dir = context.dir;
  const rolled: GameEvent = { type: 'checkRolled', result };
  const after: GameState = {
    ...state,
    players: state.players.map((p) => (p.id === player.id ? afterCheck(p, result.success) : p)),
  };
  if (!result.success) {
    const next = passTurn(after, cartridge);
    return 'rejected' in next ? next : { ...next, events: [...prior, rolled, ...next.events] };
  }
  const target = step(player.position, dir);
  const targetKey = cellKey(target);
  const neighbour = state.map.tiles[targetKey];
  const tiles = {
    ...state.map.tiles,
    [cellKey(player.position)]: withExit(tile, dir),
    ...(neighbour ? { [targetKey]: withExit(neighbour, opposite(dir)) } : {}),
  };
  const opened = { ...after, map: { ...state.map, tiles } };
  const passage: GameEvent = { type: 'passageOpened', cell: player.position, dir };
  if (neighbour) return { state: opened, events: [...prior, rolled, passage] };
  const preview = openPreview(opened, cartridge, player.position, target);
  return { state: preview.state, events: [...prior, rolled, passage, ...preview.events] };
}

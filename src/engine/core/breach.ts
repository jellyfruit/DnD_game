import type { Cartridge } from '../cartridge/types';
import { type CheckInput, resolveCheck } from '../rules/check';
import type { DiceSource } from '../rules/dice';
import { cellKey, type Dir, inBounds, opposite, step } from '../systems/grid';
import { isStuck } from '../systems/map';
import { afterCheck, momentumModifier } from '../systems/momentum';
import { traitCheckModifiers } from '../systems/traits';
import { openPreview } from './previewActions';
import type { Rejection } from './setup';
import type { GameState, PlacedTile } from './state';
import { passTurn, type TurnOutcome } from './turnActions';

export const BREACH_DC = 7;
const BREACH_STAT = 0;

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

  const source: DiceSource =
    state.diceMode === 'digital'
      ? { kind: 'digital', rng: state.rng }
      : { kind: 'manual', values: rolls ?? [] };
  const input: CheckInput = {
    dc: BREACH_DC,
    stat: player.stats[BREACH_STAT],
    modifiers: [...traitCheckModifiers(player, 'breach', cartridge), momentumModifier(player)],
  };
  const out = resolveCheck(input, source);
  if ('error' in out) return reject(out.error);
  const rng = out.dice.kind === 'digital' ? out.dice.rng : state.rng;
  const rolled = { type: 'checkRolled', result: out.result } as const;
  const after: GameState = {
    ...state,
    rng,
    players: state.players.map((p) => (p.id === player.id ? afterCheck(p, out.result.success) : p)),
  };

  if (!out.result.success) {
    const next = passTurn(after, cartridge);
    return 'rejected' in next ? next : { ...next, events: [rolled, ...next.events] };
  }
  const targetKey = cellKey(target);
  const neighbour = state.map.tiles[targetKey];
  const tiles = {
    ...state.map.tiles,
    [cellKey(player.position)]: withExit(tile, dir),
    ...(neighbour ? { [targetKey]: withExit(neighbour, opposite(dir)) } : {}),
  };
  const opened = { ...after, map: { ...state.map, tiles } };
  const passage = { type: 'passageOpened', cell: player.position, dir } as const;
  if (neighbour) return { state: opened, events: [rolled, passage] };
  const preview = openPreview(opened, cartridge, player.position, target);
  return { state: preview.state, events: [rolled, passage, ...preview.events] };
}

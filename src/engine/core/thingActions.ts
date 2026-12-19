import type { Cartridge } from '../cartridge/types';
import { cellKey } from '../systems/grid';
import { applyPlayerEffects } from '../systems/playerEffects';
import { chebyshev, isRoomMode } from '../systems/room/cells';
import type { AvailableAction } from './available';
import { withTile } from './combatContext';
import { openAt } from './entry';
import type { GameEvent } from './events';
import type { Rejection } from './setup';
import type { Cell, GameState, PlacedTile } from './state';
import { passTurn, type TurnOutcome } from './turnActions';

const reject = (code: string): { rejected: Rejection } => ({ rejected: { code } });

/** Things a player can use by hand (M4). Camps open the camp screen, doors open by themselves. */
const USABLE = ['monster', 'chest', 'event', 'puzzle', 'note'];

const usable = (t: PlacedTile | undefined): t is PlacedTile =>
  t !== undefined && USABLE.includes(t.kind);

/** The `useThing` entries: one per unused thing next to the active player. */
export function thingActions(state: GameState): AvailableAction[] {
  const p = state.players[state.turn.current];
  if (!p || p.ko) return [];
  return Object.values(state.map.tiles)
    .filter((t) => usable(t) && !t.resolved && chebyshev(t.cell, p.position) <= 1)
    .sort((a, b) => a.cell.row - b.cell.row || a.cell.col - b.cell.col)
    .map((t) => ({
      type: 'useThing',
      enabled: true,
      targetCell: t.cell,
      thing: t.kind as AvailableAction['thing'] & string,
    }));
}

/** Read a note: its effects go to the reader, it is used, and the turn passes (M4). */
function readNote(state: GameState, cartridge: Cartridge, tile: PlacedTile): TurnOutcome {
  const p = state.players[state.turn.current];
  const note = cartridge.map?.things.find((t) => t.id === tile.thingId);
  if (!p || !note || note.kind !== 'note') return reject('nothingToUse');
  const read: GameEvent = { type: 'noteRead', playerId: p.id, thingId: note.id, text: note.text };
  const applied = applyPlayerEffects(
    withTile(state, { ...tile, resolved: true }),
    p.id,
    note.effects ?? [],
  );
  const events = [read, ...applied.events];
  if (applied.state.phase === 'DEFEAT') return { state: applied.state, events };
  const passed = passTurn(applied.state, cartridge);
  return 'rejected' in passed
    ? passed
    : { state: passed.state, events: [...events, ...passed.events] };
}

/** Use the thing on `at`, standing next to it. */
export function useThing(state: GameState, cartridge: Cartridge, at: Cell): TurnOutcome {
  if (!isRoomMode(cartridge)) return reject('notAllowedNow');
  if (state.turn.koNotice) return reject('acknowledgeFirst');
  const p = state.players[state.turn.current];
  const tile = state.map.tiles[cellKey(at)];
  if (!p || p.ko) return reject('notAllowedNow');
  if (!usable(tile)) return reject('nothingToUse');
  if (tile.resolved) return reject('alreadyUsed');
  if (chebyshev(tile.cell, p.position) > 1) return reject('notNextTo');
  if (tile.kind === 'note') return readNote(state, cartridge, tile);
  return openAt(state, 'EXPLORE', tile, cartridge);
}

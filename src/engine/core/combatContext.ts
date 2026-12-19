import type { Cartridge, MonsterData } from '../cartridge/types';
import { cellKey } from '../systems/grid';
import { isRoomState } from '../systems/room/near';
import { monstersNear } from '../systems/room/walk';
import type { EncounterState, GameState, MonsterState, PlacedTile } from './state';

export type Fight = {
  enc: EncounterState;
  tile: PlacedTile;
  monster: MonsterState;
  data: MonsterData;
};

export type Rejected = { rejected: { code: string } };
export const reject = (code: string): Rejected => ({ rejected: { code } });
export type Outcome = { state: GameState; events: import('./events').GameEvent[] } | Rejected;

const MONSTER_KINDS = ['minion', 'elite', 'boss'];

export const monsterKind = (encounterId: string | null, cartridge: Cartridge): string | null => {
  const kind = encounterId ? cartridge.byId.encounters[encounterId]?.kind : undefined;
  return kind && MONSTER_KINDS.includes(kind) ? kind : null;
};

export function monsterDataOf(encounterId: string, cartridge: Cartridge): MonsterData | undefined {
  const ref = cartridge.byId.encounters[encounterId]?.ref;
  return ref ? cartridge.byId.monsters[ref] : undefined;
}

/** The running monster fight, or null (no encounter, or a non-monster encounter). */
export function fightOf(state: GameState, cartridge: Cartridge): Fight | null {
  const enc = state.encounter;
  const tile = enc && state.map.tiles[cellKey(enc.cell)];
  const data = enc && monsterDataOf(enc.encounterId, cartridge);
  if (!enc || !tile?.monster || !data) return null;
  return { enc, tile, monster: tile.monster, data };
}

/** A monster fight waiting for the front player's action: no pending roll, summary or reroll offer. */
export function readyFight(state: GameState, cartridge: Cartridge): Fight | null {
  const fight = fightOf(state, cartridge);
  return fight && !fight.enc.pending && !fight.enc.summary && !state.rerollOffer ? fight : null;
}

/** Mark a player as having taken part (for rewards). */
export const participate = (monster: MonsterState, playerId: string): MonsterState =>
  monster.participants.includes(playerId)
    ? monster
    : { ...monster, participants: [...monster.participants, playerId] };

export function withTile(state: GameState, tile: PlacedTile): GameState {
  return {
    ...state,
    map: { ...state.map, tiles: { ...state.map.tiles, [cellKey(tile.cell)]: tile } },
  };
}

export const withMonster = (state: GameState, fight: Fight, monster: MonsterState): GameState =>
  withTile(state, { ...fight.tile, monster });

export const withEncounter = (state: GameState, enc: EncounterState): GameState => ({
  ...state,
  encounter: enc,
});

/** A live elite or boss tile the active player stands on (outside a fight). */
export function liveBossTile(state: GameState, cartridge: Cartridge): PlacedTile | null {
  const player = state.players[state.turn.current];
  if (player && isRoomState(state)) {
    // Room map: a live elite or boss next to the player (M5).
    const near = monstersNear(state, player.position).filter((t) => {
      const kind = t.encounterId ? monsterKind(t.encounterId, cartridge) : null;
      return kind === 'elite' || kind === 'boss';
    });
    return near[0] ?? null;
  }
  const tile = player && state.map.tiles[cellKey(player.position)];
  if (!tile || tile.resolved || !tile.encounterId) return null;
  const kind = monsterKind(tile.encounterId, cartridge);
  return kind === 'elite' || kind === 'boss' ? tile : null;
}

/** While a roll is pending or a summary is up, nothing else is allowed (not even a dice-mode change). */
export const fightBlocksDice = (state: GameState): boolean =>
  state.phase === 'ENCOUNTER' &&
  !!(state.encounter?.pending || state.encounter?.summary || state.rerollOffer);

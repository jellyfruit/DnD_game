import type { Cartridge } from '../cartridge/types';
import { createMonster, currentIntent } from '../systems/monster';
import { candidatesOn, pickTarget } from '../systems/targeting';
import { type Fight, fightOf, withEncounter, withMonster, withTile } from './combatContext';
import type { GameEvent, IntentView } from './events';
import type { GameState, Phase, PlacedTile } from './state';

export const intentView = (i: {
  type: string;
  amount?: number | undefined;
  text?: string | undefined;
}): IntentView => ({
  type: i.type,
  ...(i.amount !== undefined ? { amount: i.amount } : {}),
  ...(i.text !== undefined ? { text: i.text } : {}),
});

/** Player ids to act this round: minion = conscious players on the tile starting with the active one. */
function roundQueue(state: GameState, fight: Fight): string[] {
  const active = state.players[state.turn.current];
  if (!active) return [];
  if (fight.data.tier !== 'minion') return [active.id];
  const here = candidatesOn(state, fight.enc.cell).map((p) => p.id);
  const n = state.players.length;
  const ordered: string[] = [];
  for (let i = 0; i < n; i++) {
    const p = state.players[(state.turn.current + i) % n];
    if (p && here.includes(p.id)) ordered.push(p.id);
  }
  return ordered;
}

/** Start a round: build the queue, pick the target and announce the intent. */
export function startRound(
  state: GameState,
  cartridge: Cartridge,
): { state: GameState; events: GameEvent[] } {
  const fight = fightOf(state, cartridge);
  if (!fight) return { state, events: [] };
  const pick = pickTarget(state, fight.monster, fight.data.targeting, fight.enc.cell);
  const monster = { ...pick.monster, targetId: pick.targetId };
  const queue = roundQueue({ ...state, rng: pick.rng }, fight);
  const next = withEncounter(withMonster({ ...state, rng: pick.rng }, fight, monster), {
    ...fight.enc,
    queue,
    pending: null,
    summary: null,
  });
  return {
    state: next,
    events: [
      {
        type: 'roundStarted',
        intent: intentView(currentIntent(monster, fight.data)),
        targetId: pick.targetId,
      },
    ],
  };
}

/** Open a monster fight on `tile` (creating its monster on first engagement) and start a round. */
export function openFight(
  state: GameState,
  cartridge: Cartridge,
  tile: PlacedTile,
  from: Phase,
  encounterId: string,
): { state: GameState; events: GameEvent[] } {
  const data = cartridge.byId.encounters[encounterId]?.ref;
  const monsterData = data ? cartridge.byId.monsters[data] : undefined;
  const placed =
    tile.monster || !monsterData
      ? tile
      : { ...tile, monster: createMonster(monsterData, state.players.length) };
  const base: GameState = {
    ...withTile(state, placed),
    phase: 'ENCOUNTER',
    turn: { ...state.turn, movesLeft: 0 },
    encounter: {
      cell: tile.cell,
      encounterId,
      queue: [],
      pending: null,
      summary: null,
      event: null,
    },
  };
  const round = startRound(base, cartridge);
  return {
    state: round.state,
    events: [
      { type: 'encounterStarted', cell: tile.cell, encounterId },
      { type: 'phaseChanged', from, to: 'ENCOUNTER' },
      ...round.events,
    ],
  };
}

import type { Cartridge } from '../cartridge/types';
import { candidatesOn } from '../systems/targeting';
import type { Action } from './actions';
import { advanceQueue, attack } from './attack';
import { fightOf, liveBossTile, monsterDataOf, type Outcome, reject } from './combatContext';
import { retreat } from './combatOutcome';
import { resolveIntent } from './monsterTurn';
import { openFight } from './round';
import type { GameState } from './state';
import { passTurn } from './turnActions';

const NOT_NOW = 'notAllowedNow';

/** ENCOUNTER actions that need a running monster fight and no pending roll or summary. */
function ready(state: GameState, cartridge: Cartridge) {
  const fight = fightOf(state, cartridge);
  return fight && !fight.enc.pending && !fight.enc.summary ? fight : null;
}

function pass(state: GameState, cartridge: Cartridge): Outcome {
  const fight = ready(state, cartridge);
  const id = fight?.enc.queue[0];
  if (!fight || !id || id === state.players[state.turn.current]?.id) return reject(NOT_NOW);
  return advanceQueue(state, cartridge, [{ type: 'passed', playerId: id }]);
}

function retreatAction(state: GameState, cartridge: Cartridge): Outcome {
  const active = state.players[state.turn.current];
  if (!active) return reject(NOT_NOW);
  const fight = ready(state, cartridge);
  if (fight) {
    const ids =
      fight.data.tier === 'minion'
        ? candidatesOn(state, fight.enc.cell).map((p) => p.id)
        : [active.id];
    return retreat(state, cartridge, fight.enc, ids);
  }
  const tile =
    state.phase === 'EXPLORE' && !state.turn.koNotice ? liveBossTile(state, cartridge) : null;
  if (!tile?.encounterId) return reject(NOT_NOW);
  const enc = {
    cell: tile.cell,
    encounterId: tile.encounterId,
    queue: [],
    pending: null,
    summary: null,
  };
  const out = retreat({ ...state, phase: 'ENCOUNTER' }, cartridge, enc, [active.id]);
  return {
    state: out.state,
    events: [{ type: 'phaseChanged', from: 'EXPLORE', to: 'ENCOUNTER' }, ...out.events],
  };
}

function engage(state: GameState, cartridge: Cartridge): Outcome {
  const tile =
    state.phase === 'EXPLORE' && !state.turn.koNotice ? liveBossTile(state, cartridge) : null;
  if (!tile?.encounterId) return reject(NOT_NOW);
  return openFight(state, cartridge, tile, 'EXPLORE', tile.encounterId);
}

function closeSummary(state: GameState, cartridge: Cartridge): Outcome {
  const enc = state.encounter;
  if (!enc?.summary) return reject(NOT_NOW);
  const data = monsterDataOf(enc.encounterId, cartridge);
  const victory =
    enc.summary.outcome === 'won' && (data?.onDefeat ?? []).some((e) => e.type === 'winGame');
  if (victory) {
    return {
      state: { ...state, encounter: null, phase: 'VICTORY' },
      events: [{ type: 'phaseChanged', from: 'ENCOUNTER', to: 'VICTORY' }],
    };
  }
  const cleared: GameState = { ...state, encounter: null, phase: 'EXPLORE' };
  const turn = passTurn(cleared, cartridge);
  if ('rejected' in turn) return turn;
  return {
    state: turn.state,
    events: [{ type: 'phaseChanged', from: 'ENCOUNTER', to: 'EXPLORE' }, ...turn.events],
  };
}

function submitRoll(state: GameState, cartridge: Cartridge, rolls: number[]): Outcome {
  const fight = fightOf(state, cartridge);
  if (!fight?.enc.pending) return reject(NOT_NOW);
  return resolveIntent(state, cartridge, rolls);
}

/** Combat actions. Null when `action` is not one. */
export function applyCombatAction(
  state: GameState,
  action: Action,
  cartridge: Cartridge,
): Outcome | null {
  switch (action.type) {
    case 'attack':
      return ready(state, cartridge) ? attack(state, cartridge, action.rolls) : reject(NOT_NOW);
    case 'pass':
      return pass(state, cartridge);
    case 'retreat':
      return retreatAction(state, cartridge);
    case 'engage':
      return engage(state, cartridge);
    case 'submitRoll':
      return submitRoll(state, cartridge, action.rolls);
    case 'closeSummary':
      return closeSummary(state, cartridge);
    default:
      return null;
  }
}

import type { Cartridge } from '../cartridge/types';
import { createRng } from '../rules/rng';
import { levelUpWaits } from '../systems/level';
import { ENGINE_VERSION } from '../version';
import type { Action } from './actions';
import { applyBagAction } from './bagActions';
import { applyCampAction } from './campActions';
import { applyCombatAction } from './combatActions';
import { fightBlocksDice } from './combatContext';
import type { GameEvent } from './events';
import { isLegal } from './fsm';
import { applyLevelAction } from './levelActions';
import { applyMapAction } from './mapActions';
import { applyPlayAction } from './playActions';
import { withRoom } from './roomRefresh';
import { applySetupAction, newSlot, type Rejection } from './setup';
import { type DiceMode, type GameState, LOG_CAP } from './state';
import { applyTurnAction } from './turnActions';
import { withVictory } from './victory';

export type { Rejection } from './setup';
export type ReduceResult = {
  state: GameState;
  events: GameEvent[];
  rejected?: Rejection;
};

export function createGame(
  cartridge: Cartridge,
  opts: { seed: number; diceMode?: DiceMode },
): GameState {
  return {
    format: 1,
    engineVersion: ENGINE_VERSION,
    cartridgeId: cartridge.manifest.id,
    cartridgeVersion: cartridge.manifest.version,
    phase: 'PARTY_SETUP',
    rng: createRng(opts.seed),
    diceMode: opts.diceMode ?? 'digital',
    setup: [newSlot()],
    players: [],
    turn: { current: 0, round: 1, movesLeft: 0, koNotice: false },
    map: { tiles: {}, deck: [], reveals: 0, nextStory: 0 },
    preview: null,
    encounter: null,
    rerollOffer: null,
    campStash: [],
    flags: [],
    log: [],
    seq: 0,
  };
}

const rejectWith = (state: GameState, rejected: Rejection): ReduceResult => ({
  state,
  events: [],
  rejected,
});

/** Pure. An illegal action returns the same state object, no events, and `rejected`. */
export function reduce(state: GameState, action: Action, cartridge: Cartridge): ReduceResult {
  if (!isLegal(state.phase, action.type)) return rejectWith(state, { code: 'notAllowedNow' });
  if (state.rerollOffer && action.type !== 'reroll' && action.type !== 'declineReroll') {
    return rejectWith(state, { code: 'notAllowedNow' });
  }
  if (levelUpWaits(state) && action.type !== 'levelUp' && action.type !== 'setDiceMode') {
    return rejectWith(state, { code: 'levelUpFirst' });
  }
  let out: ReturnType<typeof applySetupAction>;
  if (action.type === 'setDiceMode' && fightBlocksDice(state)) {
    return rejectWith(state, { code: 'notAllowedNow' });
  }
  if (action.type === 'setDiceMode') {
    out = {
      state: { ...state, diceMode: action.mode },
      events: [{ type: 'diceModeChanged', mode: action.mode }],
    };
  } else {
    out =
      applyLevelAction(state, action) ??
      applyCampAction(state, action, cartridge) ??
      applyBagAction(state, action, cartridge) ??
      applyPlayAction(state, action, cartridge) ??
      applyCombatAction(state, action, cartridge) ??
      applyTurnAction(state, action, cartridge) ??
      applyMapAction(state, action, cartridge) ??
      applySetupAction(state, action, cartridge);
  }
  if (!out) return rejectWith(state, { code: 'notAllowedNow' });
  if ('rejected' in out) return rejectWith(state, out.rejected);
  out = withVictory(withRoom(out, cartridge), cartridge);

  const seq = state.seq + 1;
  const playerId = out.state.players[out.state.turn.current]?.id ?? null;
  const round = out.state.turn.round;
  const added = out.events.map((event) => ({ seq, round, playerId, event }));
  const log = [...state.log, ...added].slice(-LOG_CAP);
  return { state: { ...out.state, seq, log }, events: out.events };
}

import type { Cartridge } from '../cartridge/types';
import { initMap } from '../systems/deck';
import { buildPlayers, firstIncompleteSlot } from '../systems/party';
import { isRoomMode } from '../systems/room/cells';
import { initRoomMap } from '../systems/room/init';
import { startTurn } from '../systems/turns';
import type { Action } from './actions';
import { PLAYER_COLORS } from './colors';
import type { GameEvent } from './events';
import type { GameState, SetupSlot } from './state';

export type Rejection = {
  code: string;
  params?: Record<string, string | number>;
};
export type Outcome = { state: GameState; events: GameEvent[] } | { rejected: Rejection };

const reject = (code: string, params?: Rejection['params']): Outcome => ({
  rejected: params ? { code, params } : { code },
});

/** A new slot. It gets the first colour no other slot has, so Start is never blocked by colour alone. */
export const newSlot = (taken: readonly (string | null)[] = []): SetupSlot => ({
  name: '',
  color: PLAYER_COLORS.find((c) => !taken.includes(c)) ?? null,
  raceId: null,
  archetypeId: null,
  stats: null,
});

const changed = (state: GameState, setup: SetupSlot[]): Outcome => ({
  state: { ...state, setup },
  events: [{ type: 'setupChanged' }],
});

export function applySetupAction(
  state: GameState,
  action: Action,
  cartridge: Cartridge,
): Outcome | null {
  const setup = state.setup ?? [];
  switch (action.type) {
    case 'setPlayerCount': {
      const next = setup.slice(0, action.count);
      while (next.length < action.count) next.push(newSlot(next.map((x) => x.color)));
      return changed(state, next);
    }
    case 'setSlot': {
      const slot = setup[action.index];
      if (!slot) return reject('badIndex');
      let next: SetupSlot = { ...slot };
      if (action.name !== undefined) next.name = action.name;
      if (action.color !== undefined) {
        const c = action.color;
        if (!PLAYER_COLORS.includes(c)) return reject('unknownColor');
        if (setup.some((s, i) => i !== action.index && s.color === c)) return reject('colorTaken');
        next.color = c;
      }
      if (action.raceId !== undefined) {
        if (!cartridge.byId.races[action.raceId]) return reject('unknownRace');
        next.raceId = action.raceId;
      }
      if (action.archetypeId !== undefined) {
        const arch = cartridge.byId.archetypes[action.archetypeId];
        if (!arch) return reject('unknownArchetype');
        next = { ...next, archetypeId: arch.id, stats: [...arch.stats] };
      }
      return changed(
        state,
        setup.map((s, i) => (i === action.index ? next : s)),
      );
    }
    case 'setStats': {
      const slot = setup[action.index];
      if (!slot) return reject('badIndex');
      if (!slot.archetypeId) return reject('noArchetype');
      const st = action.stats;
      if (st.length !== 4 || st.some((n) => !Number.isInteger(n) || n < 1 || n > 4))
        return reject('statsOutOfRange');
      if (st.reduce((a, b) => a + b, 0) !== 8) return reject('statsSumMustBe8');
      return changed(
        state,
        setup.map((s, i) => (i === action.index ? { ...s, stats: [...st] } : s)),
      );
    }
    case 'startAdventure': {
      const bad = firstIncompleteSlot(setup);
      if (bad >= 0) return reject('setupIncomplete', { index: bad });
      const players = buildPlayers(setup, cartridge);
      if (players.length === 0) return reject('setupIncomplete', { index: 0 });
      const { map, rng } = isRoomMode(cartridge)
        ? initRoomMap(cartridge, state.rng)
        : initMap(cartridge, state.rng);
      const begun: GameState = {
        ...state,
        setup: null,
        players,
        phase: 'EXPLORE',
        turn: { current: 0, round: 1, movesLeft: 0, koNotice: false },
        map,
        rng,
        preview: null,
        encounter: null,
        campStash: [],
      };
      const first = startTurn(begun, 0, cartridge);
      return {
        state: first.state,
        events: [
          { type: 'adventureStarted', playerIds: players.map((p) => p.id) },
          { type: 'phaseChanged', from: 'PARTY_SETUP', to: 'EXPLORE' },
          ...first.events,
        ],
      };
    }
    default:
      return null;
  }
}

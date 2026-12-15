import type { Cartridge } from '../cartridge/types';
import { writeAutosave } from '../persistence/autosave';
import type { KeyValueStore } from '../persistence/storage';
import type { Action } from './actions';
import { type AvailableAction, getAvailableActions } from './available';
import type { GameEvent } from './events';
import { type ReduceResult, reduce } from './reduce';
import type { GameState } from './state';

type Listener = (state: GameState, events: GameEvent[]) => void;

export type Engine = {
  getState(): GameState;
  dispatch(action: Action): ReduceResult;
  subscribe(fn: Listener): () => void;
  available(): AvailableAction[];
};

export function createEngine(
  cartridge: Cartridge,
  initial: GameState,
  opts: { store?: KeyValueStore; now?: () => number } = {},
): Engine {
  let state = initial;
  const listeners = new Set<Listener>();
  const now = opts.now ?? (() => 0);
  return {
    getState: () => state,
    dispatch(action) {
      const res = reduce(state, action, cartridge);
      if (res.rejected) return res;
      state = res.state;
      if (opts.store) writeAutosave(opts.store, state, now());
      for (const fn of [...listeners]) fn(state, res.events);
      return res;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    available: () => getAvailableActions(state, cartridge),
  };
}

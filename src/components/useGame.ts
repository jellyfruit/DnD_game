import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type Cartridge, type CartridgeError, loadCartridge } from '../engine/cartridge';
import {
  type Action,
  createEngine,
  createGame,
  type Engine,
  type GameEvent,
  type GameState,
  getAvailableActions,
  type ReduceResult,
} from '../engine/core';
import { clearAutosave, fitsCartridge, readAutosave } from '../engine/persistence';
import { isRoomMode } from '../engine/systems/room/cells';
import { hasQueryParam, localStore, newSeed, queryParam } from './store';
import { rejectText } from './text';

/** Cartridges declare which engine major they need; this build is major 1. */
const ENGINE_MAJOR = 1;
const DEFAULT_CARTRIDGE = 'ember-trail';
const SILENT = ['needManualRoll'];

async function fetchJson(path: string): Promise<unknown> {
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export type Boot =
  | { status: 'loading' }
  | { status: 'error'; errors: CartridgeError[] }
  | { status: 'ready'; cart: Cartridge };

export type Game = {
  boot: Boot;
  state: GameState | null;
  avail: ReturnType<typeof getAvailableActions>;
  /** Events of the last accepted action. */
  feed: GameEvent[];
  notice: string | null;
  debug: boolean;
  act: (action: Action) => ReduceResult | null;
  newGame: () => void;
};

export function useGame(): Game {
  const [boot, setBoot] = useState<Boot>({ status: 'loading' });
  const [state, setState] = useState<GameState | null>(null);
  const [feed, setFeed] = useState<GameEvent[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const engine = useRef<Engine | null>(null);
  const store = useMemo(localStore, []);
  const debug = useMemo(() => hasQueryParam('debug'), []);

  useEffect(() => {
    const id = queryParam('cartridge') ?? DEFAULT_CARTRIDGE;
    loadCartridge(id, fetchJson, ENGINE_MAJOR).then((res) => {
      if (!res.ok) {
        setBoot({ status: 'error', errors: res.errors });
        return;
      }
      const cart = res.value;
      const read = readAutosave(store, id);
      const saved = read && fitsCartridge(read, isRoomMode(cart)) ? read : null;
      const initial = saved ?? createGame(cart, { seed: newSeed() });
      engine.current = createEngine(cart, initial, { store, now: () => Date.now() });
      setState(initial);
      setBoot({ status: 'ready', cart });
    });
  }, [store]);

  const act = useCallback((action: Action): ReduceResult | null => {
    const eng = engine.current;
    if (!eng) return null;
    const res = eng.dispatch(action);
    if (res.rejected) {
      if (!SILENT.includes(res.rejected.code)) setNotice(rejectText(res.rejected.code));
      return res;
    }
    setNotice(null);
    setFeed(res.events);
    setState(res.state);
    return res;
  }, []);

  const newGame = useCallback(() => {
    if (boot.status !== 'ready') return;
    clearAutosave(store, boot.cart.manifest.id);
    const fresh = createGame(boot.cart, { seed: newSeed() });
    engine.current = createEngine(boot.cart, fresh, { store, now: () => Date.now() });
    setFeed([]);
    setNotice(null);
    setState(fresh);
  }, [boot, store]);

  const cart = boot.status === 'ready' ? boot.cart : null;
  const avail = useMemo(
    () => (cart && state ? getAvailableActions(state, cart) : []),
    [cart, state],
  );
  return { boot, state, avail, feed, notice, debug, act, newGame };
}

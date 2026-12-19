import type { GameState } from '../core/state';
import type { KeyValueStore, SaveEnvelope } from './storage';

const keyOf = (cartridgeId: string, slot: 'a' | 'b') =>
  `dnd_engine_autosave:${cartridgeId}:${slot}`;

function parse(store: KeyValueStore, key: string, cartridgeId: string): SaveEnvelope | null {
  try {
    const raw = store.get(key);
    if (raw === null) return null;
    const env = JSON.parse(raw) as Partial<SaveEnvelope> | null;
    if (!env || typeof env !== 'object') return null;
    if (env.format !== 1 || env.cartridgeId !== cartridgeId) return null;
    if (typeof env.seq !== 'number' || typeof env.savedAt !== 'number') return null;
    const st = env.state;
    if (!st || typeof st !== 'object' || st.format !== 1 || st.cartridgeId !== cartridgeId) {
      return null;
    }
    return env as SaveEnvelope;
  } catch {
    return null;
  }
}

/** Writes to the slot holding the older seq (or an empty/corrupt one). */
export function writeAutosave(store: KeyValueStore, state: GameState, now: number): void {
  const id = state.cartridgeId;
  const a = parse(store, keyOf(id, 'a'), id);
  const b = parse(store, keyOf(id, 'b'), id);
  const slot: 'a' | 'b' = !a ? 'a' : !b ? 'b' : a.seq <= b.seq ? 'a' : 'b';
  const names = state.setup ? state.setup.map((s) => s.name) : state.players.map((p) => p.name);
  const env: SaveEnvelope = {
    format: 1,
    engineVersion: state.engineVersion,
    cartridgeId: id,
    cartridgeVersion: state.cartridgeVersion,
    savedAt: now,
    seq: state.seq,
    summary: { names, round: state.turn.round },
    state,
  };
  store.set(keyOf(id, slot), JSON.stringify(env));
}

/**
 * A save from the other map kind (tile map vs room map) does not fit the cartridge:
 * it is not loaded and stays untouched (ENGINE.md section on migration).
 */
export function fitsCartridge(state: GameState, roomMap: boolean): boolean {
  return (state.map.seen !== undefined) === roomMap;
}

/** Newest valid autosave, or null. Never throws. */
export function readAutosave(store: KeyValueStore, cartridgeId: string): GameState | null {
  const a = parse(store, keyOf(cartridgeId, 'a'), cartridgeId);
  const b = parse(store, keyOf(cartridgeId, 'b'), cartridgeId);
  const best = a && b ? (b.seq > a.seq ? b : a) : (a ?? b);
  return best ? best.state : null;
}

/** Remove both autosave copies for a cartridge ("new game"). */
export function clearAutosave(store: KeyValueStore, cartridgeId: string): void {
  store.remove(keyOf(cartridgeId, 'a'));
  store.remove(keyOf(cartridgeId, 'b'));
}

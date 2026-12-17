import type { KeyValueStore } from '../engine/persistence';

/** localStorage-backed store (UI layer only). Falls back to memory when storage is blocked. */
export function localStore(): KeyValueStore {
  const memory = new Map<string, string>();
  const ls = (): Storage | null => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };
  return {
    get: (key) => {
      try {
        return ls()?.getItem(key) ?? memory.get(key) ?? null;
      } catch {
        return memory.get(key) ?? null;
      }
    },
    set: (key, value) => {
      try {
        ls()?.setItem(key, value);
      } catch {
        memory.set(key, value);
      }
    },
    remove: (key) => {
      memory.delete(key);
      try {
        ls()?.removeItem(key);
      } catch {
        // storage blocked: nothing to remove
      }
    },
  };
}

export function newSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] || 1;
}

export const queryParam = (name: string): string | null =>
  new URLSearchParams(window.location.search).get(name);

export const hasQueryParam = (name: string): boolean =>
  new URLSearchParams(window.location.search).has(name);

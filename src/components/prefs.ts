import { useCallback, useMemo, useState } from 'preact/hooks';
import { localStore } from './store';

export const AUTOPLAY_KEY = 'dnd_engine_ui:autoplay';
export const SOUND_KEY = 'dnd_engine_ui:sound';
export const MUSIC_KEY = 'dnd_engine_ui:music';

/** A saved on/off setting (UI only, not game state). */
export function useFlag(key: string, fallback: boolean): [boolean, () => void] {
  const store = useMemo(localStore, []);
  const [on, setOn] = useState(() => {
    const saved = store.get(key);
    return saved === null ? fallback : saved === '1';
  });
  const toggle = useCallback(() => {
    setOn((v) => {
      store.set(key, v ? '0' : '1');
      return !v;
    });
  }, [key, store]);
  return [on, toggle];
}

/** True when the player asked their device for less motion. */
export function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export type DicePref = 'spin' | 'real';
export const DICE_KEY = 'dnd_engine_ui:dice';

/** How the child rolls: tap a spinning die, or type a real die. Both run the engine in manual mode. */
export function useDicePref(): [DicePref, (p: DicePref) => void] {
  const store = useMemo(localStore, []);
  const [pref, setPref] = useState<DicePref>(() =>
    store.get(DICE_KEY) === 'real' ? 'real' : 'spin',
  );
  const set = useCallback(
    (p: DicePref) => {
      store.set(DICE_KEY, p);
      setPref(p);
    },
    [store],
  );
  return [pref, set];
}

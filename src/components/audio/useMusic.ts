import { useEffect } from 'preact/hooks';
import type { Cartridge } from '../../engine/cartridge';
import type { GameState } from '../../engine/core';
import { setMusicOn, setTune } from './music';
import { play } from './sfx';
import { tuneFor } from './tuneFor';

/** How long the sad jingle plays before the calm loop comes back. */
const DEFEAT_MS = 1400;

/**
 * Keeps the background loop in step with the game. `settled` is false while the beats of the
 * last action are still on screen, so the end of a game is never announced early.
 */
export function useMusic(
  state: GameState | null,
  cart: Cartridge | null,
  settled: boolean,
  musicOn: boolean,
): void {
  useEffect(() => setMusicOn(musicOn), [musicOn]);
  const phase = state?.phase;
  const tune = state && cart ? tuneFor(state, cart) : 'explore';
  useEffect(() => {
    if (!phase) return;
    const ending = phase === 'VICTORY' || phase === 'DEFEAT';
    if (ending && !settled) return;
    if (phase === 'VICTORY') {
      setTune(null);
      play('victory');
      return;
    }
    if (phase === 'DEFEAT') {
      setTune(null);
      play('defeat');
      const id = setTimeout(() => setTune('explore'), DEFEAT_MS);
      return () => clearTimeout(id);
    }
    setTune(tune);
  }, [phase, tune, settled]);
}

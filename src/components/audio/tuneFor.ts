import type { Cartridge } from '../../engine/cartridge';
import type { GameState } from '../../engine/core';
import type { TuneName } from './tunes';

/** The loop that fits the moment. Null means silence (victory plays its fanfare alone). */
export function tuneFor(state: GameState, cart: Cartridge): TuneName | null {
  if (state.phase === 'VICTORY') return null;
  if (state.phase !== 'ENCOUNTER' || !state.encounter) return 'explore';
  const kind = cart.byId.encounters[state.encounter.encounterId]?.kind;
  if (kind === 'boss') return 'boss';
  return kind === 'minion' || kind === 'elite' ? 'battle' : 'explore';
}

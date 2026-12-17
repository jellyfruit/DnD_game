import type { Cartridge } from '../cartridge/types';
import { checkAll } from '../rules/conditions';
import type { GameEvent } from './events';
import type { GameState } from './state';

type Step = { state: GameState; events: GameEvent[] };

/**
 * Manifest victory: when the manifest lists conditions and every one holds for at least
 * one player (flags are global), the game is won. Checked back on the map, so an open
 * summary is closed first.
 */
export function withVictory(step: Step, cartridge: Cartridge): Step {
  const { state } = step;
  const conditions = cartridge.manifest.victory;
  if (conditions.length === 0 || state.phase !== 'EXPLORE') return step;
  const winner = state.players.find((p) =>
    checkAll(conditions, {
      flags: state.flags,
      items: [...p.bag, ...Object.values(p.equipment).filter((id) => id !== null)] as string[],
      stats: p.stats,
      race: p.raceId,
    }),
  );
  if (!winner) return step;
  return {
    state: { ...state, phase: 'VICTORY' },
    events: [
      ...step.events,
      { type: 'victory', playerId: winner.id },
      { type: 'phaseChanged', from: 'EXPLORE', to: 'VICTORY' },
    ],
  };
}

import type { Cartridge } from '../cartridge/types';
import type { Cell } from '../core/state';
import { nextInt, type RngState } from '../rules/rng';
import { distanceFromCamp } from './grid';

export type Drawn = {
  encounterId: string | null;
  narration: string | null;
  resolved: boolean;
  rng: RngState;
};

/** Pick one entry of `list` with the state RNG. */
export function pickOne<T>(list: readonly T[], rng: RngState): [T | null, RngState] {
  if (list.length === 0) return [null, rng];
  const [i, next] = nextInt(rng, 0, list.length - 1);
  return [list[i] as T, next];
}

/** Draw a random-tile encounter for `cell`: weighted, distance-scaled, story/boss excluded. */
export function drawEncounter(cartridge: Cartridge, cell: Cell, rng: RngState): Drawn {
  const distance = distanceFromCamp(cell, cartridge);
  const storyRefs = new Set(cartridge.tiles.story.map((s) => s.encounter));
  const pool = cartridge.encounters
    .filter((e) => !storyRefs.has(e.id) && e.kind !== 'boss' && distance >= (e.minDistance ?? 0))
    .map((e) => ({
      e,
      weight: e.kind === 'elite' ? e.weight * (1 + Math.floor(distance / 2)) : e.weight,
    }));
  const total = pool.reduce((sum, p) => sum + p.weight, 0);
  if (total === 0) return { encounterId: null, narration: null, resolved: true, rng };
  const [roll, afterPick] = nextInt(rng, 1, total);
  let acc = 0;
  let chosen = (pool[0] as (typeof pool)[number]).e;
  for (const p of pool) {
    acc += p.weight;
    if (acc >= roll) {
      chosen = p.e;
      break;
    }
  }
  const [narration, next] = pickOne(chosen.narration, afterPick);
  return {
    encounterId: chosen.id,
    narration,
    resolved: chosen.kind === 'empty',
    rng: next,
  };
}

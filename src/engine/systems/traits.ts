import type * as v from 'valibot';
import type { TRAIT_IDS } from '../cartridge/knownIds';
import type { Params as ParamsSchema } from '../cartridge/schema/common';
import type { Cartridge } from '../cartridge/types';
import type { Player } from '../core/state';

export type Params = v.InferOutput<typeof ParamsSchema>;
export type TraitId = (typeof TRAIT_IDS)[number];
export type TraitHooks = {
  onCreate?: (player: Player, params: Params, cartridge: Cartridge) => Player;
};

export const BAG_MAX = 6;

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

export const TRAITS: Record<TraitId, TraitHooks> = {
  extra_energy: {
    onCreate: (p, params) => {
      const amount = num(params.amount, 1);
      return {
        ...p,
        maxEnergy: p.maxEnergy + amount,
        energy: p.energy + amount,
      };
    },
  },
  puzzle_instinct: {},
  stone_craft: {},
  lucky_step: {
    onCreate: (p, params) => {
      const item = params.item;
      if (typeof item !== 'string' || p.bag.length >= BAG_MAX) return p;
      return { ...p, bag: [...p.bag, item] };
    },
  },
  dragon_flame: {},
};

import type * as v from 'valibot';
import type { TRAIT_IDS } from '../cartridge/knownIds';
import type { Params as ParamsSchema } from '../cartridge/schema/common';
import type { Cartridge } from '../cartridge/types';
import type { Player } from '../core/state';
import type { Modifier } from '../rules/check';

export type Params = v.InferOutput<typeof ParamsSchema>;
export type TraitId = (typeof TRAIT_IDS)[number];
export type CheckContext = 'breach' | 'puzzle' | 'trap';
export type TraitHooks = {
  onCreate?: (player: Player, params: Params, cartridge: Cartridge) => Player;
  checkModifiers?: (context: CheckContext, params: Params) => Modifier[];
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
  stone_craft: {
    checkModifiers: (context) =>
      context === 'breach' ? [{ source: 'stone_craft', advantage: true }] : [],
  },
  lucky_step: {
    onCreate: (p, params) => {
      const item = params.item;
      if (typeof item !== 'string' || p.bag.length >= BAG_MAX) return p;
      return { ...p, bag: [...p.bag, item] };
    },
  },
  dragon_flame: {},
};

/** Check modifiers the player's race trait adds for `context`. */
export function traitCheckModifiers(
  player: Player,
  context: CheckContext,
  cartridge: Cartridge,
): Modifier[] {
  const trait = cartridge.byId.races[player.raceId]?.trait;
  const hook = trait ? TRAITS[trait.id as TraitId]?.checkModifiers : undefined;
  return hook && trait ? hook(context, trait.params ?? {}) : [];
}

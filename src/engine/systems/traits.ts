import type * as v from 'valibot';
import type { TRAIT_IDS } from '../cartridge/knownIds';
import type { Params as ParamsSchema } from '../cartridge/schema/common';
import type { Cartridge, EffectData } from '../cartridge/types';
import type { Player } from '../core/state';
import type { Modifier } from '../rules/check';
import { numParam, strParam } from './params';

export type Params = v.InferOutput<typeof ParamsSchema>;
export type TraitId = (typeof TRAIT_IDS)[number];
export type TraitContext = 'breach' | 'puzzle' | 'trap';
export type TraitHooks = {
  onCreate?: (player: Player, params: Params, cartridge: Cartridge) => Player;
  checkModifiers?: (context: TraitContext, params: Params) => Modifier[];
};

export const BAG_MAX = 6;

const advantageOn =
  (source: string, ...contexts: TraitContext[]) =>
  (context: TraitContext): Modifier[] =>
    contexts.includes(context) ? [{ source, advantage: true }] : [];

export const TRAITS: Record<TraitId, TraitHooks> = {
  extra_energy: {
    onCreate: (p, params) => {
      const amount = numParam(params, 'amount', 1);
      return {
        ...p,
        maxEnergy: p.maxEnergy + amount,
        energy: p.energy + amount,
      };
    },
  },
  puzzle_instinct: { checkModifiers: advantageOn('puzzle_instinct', 'puzzle') },
  stone_craft: { checkModifiers: advantageOn('stone_craft', 'breach') },
  lucky_step: {
    onCreate: (p, params) => {
      const item = params.item;
      if (typeof item !== 'string' || p.bag.length >= BAG_MAX) return p;
      return { ...p, bag: [...p.bag, item] };
    },
    checkModifiers: advantageOn('lucky_step', 'trap'),
  },
  dragon_flame: {},
};

const traitOf = (player: Player, cartridge: Cartridge) =>
  cartridge.byId.races[player.raceId]?.trait;

/** Check modifiers the player's race trait adds for `context`. */
export function traitCheckModifiers(
  player: Player,
  context: TraitContext,
  cartridge: Cartridge,
): Modifier[] {
  const trait = traitOf(player, cartridge);
  const hook = trait ? TRAITS[trait.id as TraitId]?.checkModifiers : undefined;
  return hook && trait ? hook(context, trait.params ?? {}) : [];
}

/** `puzzle_instinct`: one free clue on entering a puzzle (P7). */
export const freeClues = (player: Player, cartridge: Cartridge): number =>
  traitOf(player, cartridge)?.id === 'puzzle_instinct' ? 1 : 0;

/** `stone_craft` on a trap: every negative health change is 1 smaller. */
export function trapEffects(
  player: Player,
  effects: EffectData[],
  cartridge: Cartridge,
): EffectData[] {
  if (traitOf(player, cartridge)?.id !== 'stone_craft') return effects;
  return effects.map((e) =>
    e.type === 'modifyHealth' && e.amount < 0 ? { ...e, amount: Math.min(0, e.amount + 1) } : e,
  );
}

/** `stone_craft` on a treasure encounter: +1 gold. */
export const treasureBonus = (player: Player, cartridge: Cartridge): EffectData[] =>
  traitOf(player, cartridge)?.id === 'stone_craft' ? [{ type: 'modifyGold', amount: 1 }] : [];

export type Breath = { damage: number; damageType: string | undefined };

/** The breath a `dragon_flame` race can use, or null. */
export function breathOf(player: Player, cartridge: Cartridge): Breath | null {
  const trait = traitOf(player, cartridge);
  if (trait?.id !== 'dragon_flame') return null;
  return {
    damage: numParam(trait.params, 'damage', 2),
    damageType: strParam(trait.params, 'damageType'),
  };
}

/** Damage type this player takes no damage from (`dragon_flame` params.damageType). */
export const immunityOf = (player: Player, cartridge: Cartridge): string | undefined =>
  breathOf(player, cartridge)?.damageType;

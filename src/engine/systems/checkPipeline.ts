import type { Cartridge } from '../cartridge/types';
import type { GameState, Player } from '../core/state';
import type { CheckInput, CheckResult, Modifier } from '../rules/check';
import { resolveCheck } from '../rules/check';
import type { DiceSource } from '../rules/dice';
import { gearDodgeBonus, gearStatBonus } from './gear';
import { momentumModifier } from './momentum';
import { type TraitContext, traitCheckModifiers } from './traits';

export type CheckSpec = {
  dc: number;
  stat: number;
  statSlot?: 0 | 1 | 2 | 3;
  /** Which gear bonus applies: a stat slot, the dodge bonus, or none. */
  gear: { slot: number } | 'dodge' | 'none';
  trait?: TraitContext;
  extra?: Modifier[];
  critOn?: number[];
};

/** The inspired modifier: advantage plus its bonus. */
export const inspiredModifier = (player: Player): Modifier[] =>
  player.inspired ? [{ source: 'inspired', bonus: player.inspired.bonus, advantage: true }] : [];

/**
 * The one place a player check is assembled: gear, trait (by context), momentum,
 * inspired and any extra modifiers. Every consumer builds its input here.
 */
export function buildCheck(player: Player, spec: CheckSpec, cartridge: Cartridge): CheckInput {
  const gear =
    spec.gear === 'none'
      ? 0
      : spec.gear === 'dodge'
        ? gearDodgeBonus(player, cartridge)
        : gearStatBonus(player, spec.gear.slot, cartridge);
  return {
    dc: spec.dc,
    stat: spec.stat,
    ...(spec.statSlot === undefined ? {} : { statSlot: spec.statSlot }),
    modifiers: [
      { source: 'gear', bonus: gear },
      ...(spec.trait ? traitCheckModifiers(player, spec.trait, cartridge) : []),
      momentumModifier(player),
      ...inspiredModifier(player),
      ...(spec.extra ?? []),
    ],
    ...(spec.critOn ? { critOn: spec.critOn } : {}),
    canReroll: true,
  };
}

export const diceFor = (state: GameState, rolls: number[] | undefined): DiceSource =>
  state.diceMode === 'digital'
    ? { kind: 'digital', rng: state.rng }
    : { kind: 'manual', values: rolls ?? [] };

export const rngAfter = (state: GameState, dice: DiceSource) =>
  dice.kind === 'digital' ? dice.rng : state.rng;

/** Roll `input` for a player: advances the RNG and spends their inspiration. */
export function rollPlayerCheck(
  state: GameState,
  playerId: string,
  input: CheckInput,
  rolls: number[] | undefined,
): { state: GameState; result: CheckResult } | { error: string } {
  const out = resolveCheck(input, diceFor(state, rolls));
  if ('error' in out) return { error: out.error };
  return {
    result: out.result,
    state: {
      ...state,
      rng: rngAfter(state, out.dice),
      players: state.players.map((p) => (p.id === playerId ? { ...p, inspired: null } : p)),
    },
  };
}

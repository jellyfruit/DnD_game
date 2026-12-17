import type { EffectData } from '../cartridge/types';
import type { GameEvent } from '../core/events';
import type { GameState } from '../core/state';
import { applyEffects, type EffectEvent } from '../rules/effects';
import { knockOut } from './turns';

export type EffectsStep = { state: GameState; events: GameEvent[]; won: boolean };

/** Apply cartridge effects to one player; a drop to zero knocks them out. */
export function applyPlayerEffects(
  state: GameState,
  playerId: string,
  effects: EffectData[],
  inFight = false,
): EffectsStep {
  const index = state.players.findIndex((p) => p.id === playerId);
  const player = state.players[index];
  if (!player || effects.length === 0) return { state, events: [], won: false };
  const out = applyEffects(
    effects,
    {
      health: player.health,
      maxHealth: player.maxHealth,
      energy: player.energy,
      maxEnergy: player.maxEnergy,
      gold: player.gold,
      stars: player.stars,
      bag: player.bag,
      flags: state.flags,
      tileCleared: false,
      won: false,
    },
    inFight,
  );
  const t = out.target;
  const updated = {
    ...player,
    health: t.health,
    energy: t.energy,
    gold: t.gold,
    stars: t.stars,
    bag: t.bag,
  };
  let next: GameState = {
    ...state,
    flags: t.flags,
    players: state.players.map((p, i) => (i === index ? updated : p)),
  };
  const events: GameEvent[] = [{ type: 'effectsApplied', playerId, events: out.events }];
  if (out.events.some((e: EffectEvent) => e.type === 'healthZero')) {
    const ko = knockOut(next, playerId);
    next = ko.state;
    events.push(...ko.events);
  }
  return { state: next, events, won: t.won };
}

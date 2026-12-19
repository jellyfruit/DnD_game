import type { GameState, Player } from '../core/state';

export const STARS_PER_LEVEL = 3;
export const MAX_LEVEL = 5;
export const STAT_CAP = 4;
export const LEVEL_HEALTH = 2;

/** What a level-up gives: +2 max health, or +1 to one stat slot. */
export type LevelPick = 'health' | 0 | 1 | 2 | 3;

/** The level `stars` earn: one per 3 stars, from level 1, up to level 5 (C6). */
export const levelFor = (stars: number): number =>
  Math.min(MAX_LEVEL, 1 + Math.floor(stars / STARS_PER_LEVEL));

const owed = (p: Player): boolean => !p.ko && p.level < levelFor(p.stars);

/**
 * The player who must choose a level-up now, or null: the first conscious player, in turn order
 * from the current one, whose stars earn a higher level. A knocked-out player waits until awake.
 */
export function nextLevelUp(state: GameState): Player | null {
  const n = state.players.length;
  for (let i = 0; i < n; i++) {
    const p = state.players[(state.turn.current + i) % n];
    if (p && owed(p)) return p;
  }
  return null;
}

/** Play waits for the level-up choice outside fights and on the fight or event summary. */
export const levelUpWaits = (state: GameState): boolean =>
  (state.phase === 'EXPLORE' ||
    state.phase === 'CAMP' ||
    (state.phase === 'ENCOUNTER' && !!state.encounter?.summary)) &&
  nextLevelUp(state) !== null;

export const statBlocked = (p: Player, pick: LevelPick): boolean =>
  pick !== 'health' && p.stats[pick] >= STAT_CAP;

/** One level up with the pick, then full health and energy. */
export function levelUp(p: Player, pick: LevelPick): Player {
  const maxHealth = p.maxHealth + (pick === 'health' ? LEVEL_HEALTH : 0);
  const stats =
    pick === 'health'
      ? p.stats
      : (p.stats.map((v, i) => (i === pick ? v + 1 : v)) as Player['stats']);
  return { ...p, level: p.level + 1, maxHealth, stats, health: maxHealth, energy: p.maxEnergy };
}

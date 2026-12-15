import type { MonsterData } from '../cartridge/types';
import type { GameState } from '../core/state';
import { BAG_SIZE } from '../rules/effects';

const DEFAULT_STARS = { minion: 1, elite: 2, boss: 3 } as const;

export const starsFor = (data: MonsterData): number => data.stars ?? DEFAULT_STARS[data.tier];

/** Participants ordered: active player first, then turn order after them. */
export function rewardOrder(state: GameState, participants: string[]): string[] {
  const n = state.players.length;
  const ordered: string[] = [];
  for (let i = 0; i < n; i++) {
    const p = state.players[(state.turn.current + i) % n];
    if (p && participants.includes(p.id)) ordered.push(p.id);
  }
  return ordered;
}

/** Split `total` evenly; the remainder goes one by one in `order`. */
export function splitEvenly(total: number, order: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (order.length === 0) return out;
  const share = Math.floor(total / order.length);
  const rest = total - share * order.length;
  order.forEach((id, i) => {
    out[id] = share + (i < rest ? 1 : 0);
  });
  return out;
}

/** Loot goes to the active player's bag until it is full; overflow goes to the stash. */
export function splitLoot(loot: string[], bagSize: number): { items: string[]; stashed: string[] } {
  const room = Math.max(0, BAG_SIZE - bagSize);
  return { items: loot.slice(0, room), stashed: loot.slice(room) };
}

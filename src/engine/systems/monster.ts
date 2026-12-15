import type { IntentData, MonsterData } from '../cartridge/types';
import type { MonsterState } from '../core/state';

export const BOSS_HEALTH_PER_EXTRA_PLAYER = 5;

export type CurrentIntent = {
  type: string;
  amount?: number | undefined;
  effects?: IntentData['effects'];
  text?: string | undefined;
};

export function createMonster(data: MonsterData, playerCount: number): MonsterState {
  const health =
    data.tier === 'boss'
      ? data.health + BOSS_HEALTH_PER_EXTRA_PLAYER * (playerCount - 1)
      : data.health;
  return {
    monsterId: data.id,
    health,
    maxHealth: health,
    intentIndex: 0,
    charging: null,
    targetId: null,
    recentTargets: [],
    lastAttackerId: null,
    focusId: null,
    participants: [],
  };
}

/** A queued charge shows as a heavy hit; otherwise the telegraph entry. */
export function currentIntent(monster: MonsterState, data: MonsterData): CurrentIntent {
  if (monster.charging !== null) return { type: 'heavy', amount: monster.charging };
  const index = monster.intentIndex % data.telegraph.length;
  return data.telegraph[index] as IntentData;
}

export const advanceIntent = (monster: MonsterState, data: MonsterData): number =>
  (monster.intentIndex + 1) % data.telegraph.length;

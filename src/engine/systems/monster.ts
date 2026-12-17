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
    stunned: false,
    negated: false,
    goldLeft: data.gold ?? 0,
    lootLeft: data.loot ?? [],
    pacifyTried: false,
    breathUsedBy: [],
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

/** Interrupt a charge (queued or about to be queued) and stun the monster; null when it is not charging. */
export function interruptCharge(monster: MonsterState, data: MonsterData): MonsterState | null {
  const type = currentIntent(monster, data).type;
  if (type === 'heavy') return { ...monster, charging: null, stunned: true };
  if (type === 'charge') {
    return { ...monster, charging: null, intentIndex: advanceIntent(monster, data), stunned: true };
  }
  return null;
}

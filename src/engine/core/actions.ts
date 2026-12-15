import type { DiceMode, Stats } from './state';

export type Action =
  | { type: 'setPlayerCount'; count: 1 | 2 | 3 | 4 }
  | {
      type: 'setSlot';
      index: number;
      name?: string;
      color?: string;
      raceId?: string;
      archetypeId?: string;
    }
  | { type: 'setStats'; index: number; stats: Stats }
  | { type: 'setDiceMode'; mode: DiceMode }
  | { type: 'startAdventure' }
  | { type: 'endTurn' }
  | { type: 'acknowledgeKo' }
  | { type: 'rescue'; targetId: string };

export type ActionType = Action['type'];

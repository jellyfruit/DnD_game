import type { Dir } from '../systems/grid';
import type { Cell, DiceMode, Stats } from './state';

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
  | { type: 'rescue'; targetId: string }
  | { type: 'move'; to: Cell }
  | { type: 'revealTile'; to: Cell }
  | { type: 'rotatePreview' }
  | { type: 'redrawPreview' }
  | { type: 'placeTile' }
  | { type: 'cancelPreview' }
  | { type: 'breach'; dir: Dir; rolls?: number[] }
  | { type: 'attack'; rolls?: number[] }
  | { type: 'pass' }
  | { type: 'retreat' }
  | { type: 'engage' }
  | { type: 'submitRoll'; rolls: number[] }
  | { type: 'closeSummary' };

export type ActionType = Action['type'];

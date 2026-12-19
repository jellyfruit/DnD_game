import type { RestKind } from '../systems/camp';
import type { GearSlot } from '../systems/gear';
import type { LevelPick } from '../systems/level';

export type { LevelPick };

import type { Dir } from '../systems/grid';
import type { Cell, DiceMode, RerollSource, Stats } from './state';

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
  /** Room map: use the thing on `at`, standing next to it (M4). */
  | { type: 'useThing'; at: Cell }
  | { type: 'revealTile'; to: Cell }
  | { type: 'rotatePreview' }
  | { type: 'redrawPreview' }
  | { type: 'placeTile' }
  | { type: 'cancelPreview' }
  | { type: 'breach'; dir: Dir; rolls?: number[] }
  | { type: 'attack'; moveId?: string; rolls?: number[] }
  | { type: 'pass' }
  | { type: 'retreat' }
  | { type: 'engage' }
  | { type: 'submitRoll'; rolls: number[] }
  | { type: 'closeSummary' }
  | { type: 'useSkill'; targetId?: string; rolls?: number[] }
  | { type: 'breath' }
  | { type: 'pacify'; rolls?: number[] }
  | { type: 'useItem'; itemId: string; targetId?: string }
  | { type: 'resolveEvent'; rolls?: number[] }
  | { type: 'rollClue'; rolls?: number[] }
  | { type: 'submitAnswer'; answer: number[] }
  | { type: 'replayPuzzle' }
  | { type: 'usePuzzleHint' }
  | { type: 'reroll'; source: RerollSource; rolls?: number[] }
  | { type: 'declineReroll' }
  | { type: 'openCamp' }
  | { type: 'closeCamp' }
  | { type: 'rest'; kind: RestKind }
  | { type: 'buy'; itemId: string }
  | { type: 'toStash'; itemId: string }
  | { type: 'fromStash'; itemId: string }
  | { type: 'equip'; itemId: string }
  | { type: 'unequip'; slot: GearSlot }
  /** One item from the bag, or one gold when `itemId` is left out. */
  | { type: 'give'; targetId: string; itemId?: string }
  | { type: 'levelUp'; playerId: string; pick: LevelPick };

export type ActionType = Action['type'];

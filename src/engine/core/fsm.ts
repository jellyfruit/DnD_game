import type { ActionType } from './actions';
import type { Phase } from './state';

/** Legal action types per phase. Anything else is rejected with `notAllowedNow`. */
export const LEGAL_ACTIONS: Record<Phase, readonly ActionType[]> = {
  BOOT: [],
  PARTY_SETUP: ['setPlayerCount', 'setSlot', 'setStats', 'setDiceMode', 'startAdventure'],
  EXPLORE: ['setDiceMode', 'endTurn', 'acknowledgeKo', 'rescue', 'move', 'revealTile', 'breach'],
  TILE_PREVIEW: ['rotatePreview', 'redrawPreview', 'placeTile', 'cancelPreview', 'setDiceMode'],
  ENCOUNTER: ['setDiceMode'],
  CAMP: ['setDiceMode'],
  VICTORY: ['setDiceMode'],
  DEFEAT: ['setDiceMode'],
};

export const isLegal = (phase: Phase, type: ActionType): boolean =>
  LEGAL_ACTIONS[phase].includes(type);

import type { ActionType } from './actions';
import type { Phase } from './state';

/** Legal action types per phase. Anything else is rejected with `notAllowedNow`. */
export const LEGAL_ACTIONS: Record<Phase, readonly ActionType[]> = {
  BOOT: [],
  PARTY_SETUP: ['setPlayerCount', 'setSlot', 'setStats', 'setDiceMode', 'startAdventure'],
  EXPLORE: [
    'setDiceMode',
    'endTurn',
    'acknowledgeKo',
    'rescue',
    'move',
    'revealTile',
    'breach',
    'engage',
    'retreat',
    'useSkill',
    'useItem',
    'reroll',
    'declineReroll',
    'openCamp',
    'equip',
    'unequip',
    'give',
    'levelUp',
  ],
  TILE_PREVIEW: ['rotatePreview', 'redrawPreview', 'placeTile', 'cancelPreview', 'setDiceMode'],
  ENCOUNTER: [
    'setDiceMode',
    'attack',
    'pass',
    'retreat',
    'submitRoll',
    'closeSummary',
    'useSkill',
    'breath',
    'pacify',
    'useItem',
    'resolveEvent',
    'rollClue',
    'submitAnswer',
    'replayPuzzle',
    'reroll',
    'declineReroll',
    'levelUp',
  ],
  CAMP: [
    'setDiceMode',
    'closeCamp',
    'rest',
    'buy',
    'toStash',
    'fromStash',
    'equip',
    'unequip',
    'give',
  ],
  VICTORY: ['setDiceMode'],
  DEFEAT: ['setDiceMode'],
};

export const isLegal = (phase: Phase, type: ActionType): boolean =>
  LEGAL_ACTIONS[phase].includes(type);

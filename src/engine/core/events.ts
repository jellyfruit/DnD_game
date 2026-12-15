import type { DiceMode, Phase } from './state';

export type GameEvent =
  | { type: 'phaseChanged'; from: Phase; to: Phase }
  | { type: 'setupChanged' }
  | { type: 'diceModeChanged'; mode: DiceMode }
  | { type: 'adventureStarted'; playerIds: string[] }
  | { type: 'turnStarted'; playerId: string; round: number }
  | { type: 'turnEnded'; playerId: string }
  | { type: 'koTurnSkipped'; playerId: string; turnsRemaining: number }
  | { type: 'returnedToCamp'; playerId: string }
  | { type: 'knockedOut'; playerId: string }
  | { type: 'rescued'; playerId: string; targetId: string };

import type { DiceMode, Phase } from './state';

export type GameEvent =
  | { type: 'phaseChanged'; from: Phase; to: Phase }
  | { type: 'setupChanged' }
  | { type: 'diceModeChanged'; mode: DiceMode }
  | { type: 'adventureStarted'; playerIds: string[] }
  | { type: 'turnStarted'; playerId: string; round: number };

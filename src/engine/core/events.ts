import type { CheckResult } from '../rules/check';
import type { Dir } from '../systems/grid';
import type { Cell, DiceMode, Phase } from './state';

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
  | { type: 'rescued'; playerId: string; targetId: string }
  | { type: 'tileRevealed'; cell: Cell }
  | { type: 'tileRotated'; rotation: Dir }
  | { type: 'tileRedrawn' }
  | { type: 'tilePlaced'; cell: Cell }
  | { type: 'moved'; playerId: string; path: Cell[] }
  | { type: 'encounterStarted'; cell: Cell; encounterId: string }
  | { type: 'checkRolled'; result: CheckResult }
  | { type: 'passageOpened'; cell: Cell; dir: Dir };

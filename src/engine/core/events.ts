import type { CheckResult } from '../rules/check';
import type { EffectEvent } from '../rules/effects';
import type { RestKind } from '../systems/camp';
import type { Dir } from '../systems/grid';
import type { LevelPick } from '../systems/level';
import type { Cell, CombatOutcome, DiceMode, Phase, RerollSource, ThingKind } from './state';

export type IntentView = { type: string; amount?: number; text?: string };

export type GameEvent =
  | { type: 'phaseChanged'; from: Phase; to: Phase }
  | { type: 'setupChanged' }
  /** Room map: the party saw `count` new cells. */
  | { type: 'cellsSeen'; count: number }
  /** Room map: a locked door opened (M10). */
  | { type: 'doorOpened'; cell: Cell }
  /** Room map: a random mark was drawn; `kind` is null when it was empty (M9). */
  | { type: 'randomRevealed'; cell: Cell; kind: ThingKind | null }
  | { type: 'diceModeChanged'; mode: DiceMode }
  | { type: 'adventureStarted'; playerIds: string[] }
  | { type: 'turnStarted'; playerId: string; round: number }
  | { type: 'turnEnded'; playerId: string }
  | { type: 'koTurnSkipped'; playerId: string; turnsRemaining: number }
  | { type: 'returnedToCamp'; playerId: string }
  | { type: 'knockedOut'; playerId: string }
  | { type: 'rescued'; playerId: string; targetId: string }
  | {
      type: 'rested';
      playerId: string;
      kind: RestKind;
      health: number;
      energy: number;
      gold: number;
    }
  | { type: 'bought'; playerId: string; itemId: string; gold: number }
  | { type: 'stashed'; playerId: string; itemId: string; into: 'stash' | 'bag' }
  | { type: 'equipped'; playerId: string; itemId: string }
  | { type: 'unequipped'; playerId: string; itemId: string }
  /** `itemId` is left out for one gold. */
  | { type: 'gave'; playerId: string; targetId: string; itemId?: string }
  | { type: 'leveledUp'; playerId: string; level: number; pick: LevelPick }
  | { type: 'puzzleClue'; playerId: string; success: boolean }
  | { type: 'puzzleMissed'; playerId: string; triesLeft: number }
  | { type: 'puzzleReplayed'; playerId: string }
  | { type: 'puzzleHinted'; playerId: string }
  | { type: 'puzzleSolved'; playerId: string; puzzleId: string }
  | { type: 'puzzleFailed'; playerId: string; puzzleId: string }
  | { type: 'tileRevealed'; cell: Cell }
  | { type: 'tileRotated'; rotation: Dir }
  | { type: 'tileRedrawn' }
  | { type: 'tilePlaced'; cell: Cell }
  | { type: 'moved'; playerId: string; path: Cell[] }
  | { type: 'noteRead'; playerId: string; thingId: string; text: string }
  | { type: 'encounterStarted'; cell: Cell; encounterId: string }
  | { type: 'checkRolled'; result: CheckResult }
  | { type: 'passageOpened'; cell: Cell; dir: Dir }
  | { type: 'roundStarted'; intent: IntentView; targetId: string | null }
  | {
      type: 'attackRolled';
      playerId: string;
      result: CheckResult;
      damage: number;
      moveId?: string;
    }
  | { type: 'attackMissed'; playerId: string; text: string }
  | { type: 'immune'; playerId: string; damageType: string }
  | { type: 'passed'; playerId: string }
  | { type: 'monsterDamaged'; amount: number; health: number }
  | { type: 'monsterHealed'; amount: number; health: number }
  | { type: 'monsterActed'; intent: IntentView; targetId: string | null }
  | { type: 'dodgeRolled'; playerId: string; result: CheckResult }
  | { type: 'playerDamaged'; playerId: string; amount: number }
  | { type: 'effectsApplied'; playerId: string; events: EffectEvent[] }
  | { type: 'monsterDefeated'; monsterId: string }
  | {
      type: 'rewardsGiven';
      stars: Record<string, number>;
      gold: Record<string, number>;
      items: string[];
      stashed: string[];
    }
  | { type: 'retreated'; playerIds: string[] }
  | { type: 'skillUsed'; playerId: string; skill: string }
  | { type: 'monsterInterrupted' }
  | { type: 'monsterStunned' }
  | { type: 'monsterEvaded' }
  | { type: 'inspired'; playerIds: string[] }
  | { type: 'stolen'; playerId: string; gold: number; item: string | null; stashed: boolean }
  | { type: 'breathUsed'; playerId: string; damage: number; health: number }
  | { type: 'pacified'; playerId: string; text?: string }
  | { type: 'pacifyFailed'; playerId: string; text: string }
  | { type: 'itemUsed'; playerId: string; targetId: string; itemId: string }
  | { type: 'rerollOffered'; playerId: string; sources: RerollSource[] }
  | { type: 'rerolled'; playerId: string; source: RerollSource; result: CheckResult }
  | { type: 'rerollDeclined'; playerId: string }
  | { type: 'eventResolved'; eventId: string; outcome: 'success' | 'crit' | 'fail' | 'none' }
  | { type: 'eventFailed'; text: string }
  | { type: 'victory'; playerId: string }
  | { type: 'combatEnded'; outcome: CombatOutcome };

import type { ArchetypeData } from '../cartridge/types';
import type { CheckInput, CheckResult } from '../rules/check';
import type { RngState } from '../rules/rng';
import type { Dir, Exits } from '../systems/grid';
import type { PuzzleBoard } from '../systems/puzzle';
import type { GameEvent } from './events';

export type Phase =
  'BOOT' | 'PARTY_SETUP' | 'EXPLORE' | 'TILE_PREVIEW' | 'ENCOUNTER' | 'CAMP' | 'VICTORY' | 'DEFEAT';
export type Stats = ArchetypeData['stats'];
export type DiceMode = 'digital' | 'manual';

export type SetupSlot = {
  name: string;
  color: string | null;
  raceId: string | null;
  archetypeId: string | null;
  stats: Stats | null;
};

export type Cell = { row: number; col: number };

export type Player = {
  id: string;
  name: string;
  color: string;
  raceId: string;
  archetypeId: string;
  stats: Stats;
  level: number;
  stars: number;
  health: number;
  maxHealth: number;
  energy: number;
  maxEnergy: number;
  gold: number;
  bag: string[];
  equipment: {
    weapon: string | null;
    armor: string | null;
    trinket: string | null;
  };
  ko: null | { turnsRemaining: number };
  position: Cell;
  momentum: number;
  lastCell: Cell | null;
  /** Advantage (+bonus) on the next check this player rolls, then cleared. */
  inspired: null | { bonus: number };
};

export type MonsterState = {
  monsterId: string;
  health: number;
  maxHealth: number;
  intentIndex: number;
  charging: null | number;
  targetId: string | null;
  recentTargets: string[];
  lastAttackerId: string | null;
  focusId: string | null;
  participants: string[];
  /** Skips its next action. */
  stunned: boolean;
  /** This round's action misses (cleared at round end). */
  negated: boolean;
  /** What can still be stolen or awarded. */
  goldLeft: number;
  lootLeft: string[];
  pacifyTried: boolean;
  /** Race breath: once per player per monster. */
  breathUsedBy: string[];
};

export type PlacedTile = {
  cell: Cell;
  kind: 'camp' | 'corridor' | 'room' | 'story';
  exits: Exits;
  shapeId: string | null;
  encounterId: string | null;
  storyIndex: number | null;
  resolved: boolean;
  narration: string | null;
  monster: null | MonsterState;
};

export type MapState = {
  tiles: Record<string, PlacedTile>;
  deck: string[];
  reveals: number;
  nextStory: number;
};

export type PreviewState = {
  from: Cell;
  tile: PlacedTile;
  rotation: Dir;
  redrawUsed: boolean;
  deckEntry: string;
};

export type CombatOutcome =
  'won' | 'lost' | 'retreated' | 'roundOver' | 'event' | 'solved' | 'unsolved';

export type CombatSummary = {
  outcome: CombatOutcome;
  stars: Record<string, number>;
  gold: Record<string, number>;
  items: string[];
  stashed: string[];
};

export type EncounterState = {
  cell: Cell;
  encounterId: string;
  queue: string[];
  pending: null | { type: 'dodge'; playerId: string };
  /** Set on event and treasure tiles (non-monster encounters). */
  event: null | { eventId: string };
  /** Set on puzzle tiles. */
  puzzle?: PuzzleRun;
  summary: null | CombatSummary;
};

/** A puzzle in progress (ENGINE section 4, puzzles). */
export type PuzzleRun = {
  puzzleId: string;
  board: PuzzleBoard;
  triesLeft: number;
  clues: number;
  /** The clue check comes first, once. */
  clueRolled: boolean;
  /** The answer so far (taps that were right so far). */
  input: number[];
  /** Times the board can still be shown again. */
  replaysLeft: number;
  /** `reroll_or_hint` bought its one clue for this puzzle (P7). */
  hintUsed: boolean;
};

export type LogEntry = {
  seq: number;
  round: number;
  playerId: string | null;
  event: GameEvent;
};

/** Which consumer rolled a check, with the data its continuation needs. */
export type CheckContext =
  | { kind: 'attack'; moveId?: string }
  | { kind: 'skill'; skill: string }
  | { kind: 'dodge'; playerId: string }
  | { kind: 'pacify' }
  | { kind: 'event' }
  | { kind: 'puzzleClue' }
  | { kind: 'breach'; dir: Dir };

export type RerollSource = 'skill' | 'item';

export type RerollOffer = {
  playerId: string;
  context: CheckContext;
  input: CheckInput;
  result: CheckResult;
  sources: RerollSource[];
};

export type GameState = {
  format: 1;
  engineVersion: string;
  cartridgeId: string;
  cartridgeVersion: string;
  phase: Phase;
  rng: RngState;
  diceMode: DiceMode;
  setup: SetupSlot[] | null;
  players: Player[];
  turn: {
    current: number;
    round: number;
    movesLeft: number;
    koNotice: boolean;
  };
  map: MapState;
  preview: PreviewState | null;
  encounter: EncounterState | null;
  rerollOffer: RerollOffer | null;
  campStash: string[];
  flags: string[];
  log: LogEntry[];
  seq: number;
};

export const LOG_CAP = 300;

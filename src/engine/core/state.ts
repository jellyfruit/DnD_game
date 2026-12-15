import type { ArchetypeData } from '../cartridge/types';
import type { RngState } from '../rules/rng';
import type { Dir, Exits } from '../systems/grid';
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

export type CombatOutcome = 'won' | 'lost' | 'retreated' | 'roundOver';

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
  summary: null | CombatSummary;
};

export type LogEntry = {
  seq: number;
  round: number;
  playerId: string | null;
  event: GameEvent;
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
  campStash: string[];
  flags: string[];
  log: LogEntry[];
  seq: number;
};

export const LOG_CAP = 300;

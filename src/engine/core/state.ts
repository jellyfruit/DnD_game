import type { ArchetypeData } from '../cartridge/types';
import type { RngState } from '../rules/rng';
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
  flags: string[];
  log: LogEntry[];
  seq: number;
};

export const LOG_CAP = 300;

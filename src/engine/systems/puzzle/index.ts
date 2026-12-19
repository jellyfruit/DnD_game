import type { RngState } from '../../rules/rng';
import { balanceScale } from './balanceScale';
import { sequenceMatch } from './sequenceMatch';

/** Puzzle params from the cartridge. */
export type PuzzleParams = Record<string, number | string | boolean>;

/** A puzzle's own data (which symbols light up, which weight sits on the left). JSON only. */
export type PuzzleBoard = Record<string, number | number[]>;

/** An answer so far: solved, wrong (uses a try), or right so far and waiting for more. */
export type PuzzleCheck = 'solved' | 'wrong' | 'more';

/**
 * One puzzle type (ENGINE section 1, primitive registry): builds a board from the seeded RNG and
 * the cartridge params, and checks an answer. The answer is a list of numbers (symbol taps,
 * chosen weights); each type gives it its own meaning.
 */
export type PuzzleModule = {
  create: (rng: RngState, params: PuzzleParams) => [PuzzleBoard, RngState];
  check: (board: PuzzleBoard, answer: number[]) => PuzzleCheck;
  /** The most clues this board can take: clues never give the whole answer (P7). */
  maxClues: (board: PuzzleBoard) => number;
  /** How many times the board can be shown again (P5). */
  replays?: number;
};

/** The registered types, by puzzle type id. Each type is one file. */
export const PUZZLE_TYPES: Record<string, PuzzleModule> = {
  sequence_match: sequenceMatch,
  balance_scale: balanceScale,
};

export const PUZZLE_TRIES = 3;
export const DEFAULT_PUZZLE_DC = 7;

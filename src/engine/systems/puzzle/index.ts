/** Puzzle params from the cartridge. */
export type PuzzleParams = Record<string, number | string | boolean>;

import type { RngState } from '../../rules/rng';

/** A puzzle's own data (which symbols light up, which weight sits on the left). JSON only. */
export type PuzzleBoard = Record<string, number | number[]>;

/**
 * One puzzle type (ENGINE section 1, primitive registry): builds a board from the seeded RNG and
 * the cartridge params, and says whether an answer solves it. The answer is a list of numbers
 * (symbol taps, chosen weights); each type gives it its own meaning.
 */
export type PuzzleModule = {
  create: (rng: RngState, params: PuzzleParams) => [PuzzleBoard, RngState];
  solves: (board: PuzzleBoard, answer: number[]) => boolean;
};

/** The registered types, by puzzle type id. Each type is one file. */
export const PUZZLE_TYPES: Record<string, PuzzleModule> = {};

export const PUZZLE_TRIES = 3;
export const DEFAULT_PUZZLE_DC = 7;

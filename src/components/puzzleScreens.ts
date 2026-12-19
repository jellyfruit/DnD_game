import type { ComponentType } from 'preact';
import type { PuzzleRun } from '../engine/core/state';
import type { Ctx } from './actions';
import { ScalePuzzle } from './ScalePuzzle';
import { SequencePuzzle } from './SequencePuzzle';

export type PuzzleScreenProps = {
  run: PuzzleRun;
  c: Ctx;
  onAnswer: (answer: number[]) => void;
  /** A beat card covers the stage: hold any showing until it is gone. */
  waiting: boolean;
};

/** One screen per puzzle type: shows the board and sends answers. By puzzle type id. */
export const PUZZLE_SCREENS: Record<string, ComponentType<PuzzleScreenProps>> = {
  sequence_match: SequencePuzzle,
  balance_scale: ScalePuzzle,
};

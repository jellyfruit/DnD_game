import { nextInt } from '../../rules/rng';
import type { PuzzleModule } from '.';

export const SYMBOLS = 4;
export const MIN_LENGTH = 3;
export const MAX_LENGTH = 6;
export const DEFAULT_LENGTH = 4;

/**
 * `sequence_match` (P2): `length` of the 4 symbols light up in order; the player taps them back.
 * Board `seq`: the symbol indexes in order. Answer: the taps so far.
 */
export const sequenceMatch: PuzzleModule = {
  create: (rng, params) => {
    const asked = typeof params.length === 'number' ? params.length : DEFAULT_LENGTH;
    const length = Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, Math.round(asked)));
    const seq: number[] = [];
    let next = rng;
    for (let i = 0; i < length; i++) {
      const [n, after] = nextInt(next, 0, SYMBOLS - 1);
      seq.push(n);
      next = after;
    }
    return [{ seq }, next];
  },
  check: (board, answer) => {
    const seq = Array.isArray(board.seq) ? board.seq : [];
    if (answer.some((n, i) => n !== seq[i]) || answer.length > seq.length) return 'wrong';
    return answer.length === seq.length ? 'solved' : 'more';
  },
  replays: 1,
  maxClues: (board) => Math.max(0, (Array.isArray(board.seq) ? board.seq.length : 0) - 1),
};

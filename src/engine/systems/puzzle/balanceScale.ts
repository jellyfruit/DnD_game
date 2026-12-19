import { nextInt } from '../../rules/rng';
import type { PuzzleBoard, PuzzleModule } from '.';

/** The weights a scale can have, smallest first; a puzzle uses the first `weights` of them. */
export const WEIGHT_SET = [1, 2, 3, 5, 8] as const;
export const MIN_WEIGHTS = 3;
export const MAX_WEIGHTS = 5;
export const DEFAULT_WEIGHTS = 4;

type Scale = { weights: number[]; target: number; solution: number[] };

const scaleOf = (board: PuzzleBoard): Scale => ({
  weights: Array.isArray(board.weights) ? board.weights : [],
  target: typeof board.target === 'number' ? board.target : 0,
  solution: Array.isArray(board.solution) ? board.solution : [],
});

/** Total of the chosen weights, or null when the choice repeats or names a missing weight. */
function total(s: Scale, answer: number[]): number | null {
  if (new Set(answer).size !== answer.length) return null;
  if (answer.some((i) => !Number.isInteger(i) || i < 0 || i >= s.weights.length)) return null;
  return answer.reduce((t, i) => t + (s.weights[i] ?? 0), 0);
}

const bits = (mask: number, n: number): number[] =>
  Array.from({ length: n }, (_, i) => i).filter((i) => (mask >> i) & 1);

/**
 * `balance_scale` (P3): a thing of known weight on the left; the player picks weights for the
 * right pan and weighs. Board: `weights`, `target` (the sum of 2 or more of them, so it can
 * always be matched) and `solution` (that set; the clue places its first weight).
 * Answer: the chosen weight indexes.
 */
export const balanceScale: PuzzleModule = {
  create: (rng, params) => {
    const asked = typeof params.weights === 'number' ? params.weights : DEFAULT_WEIGHTS;
    const n = Math.min(MAX_WEIGHTS, Math.max(MIN_WEIGHTS, Math.round(asked)));
    const weights = WEIGHT_SET.slice(0, n);
    const masks = Array.from({ length: 2 ** n }, (_, m) => m).filter((m) => bits(m, n).length >= 2);
    const [pick, next] = nextInt(rng, 0, masks.length - 1);
    const solution = bits(masks[pick] ?? 3, n);
    const target = solution.reduce((t, i) => t + (weights[i] ?? 0), 0);
    return [{ weights, target, solution }, next];
  },
  check: (board, answer) => {
    const s = scaleOf(board);
    return total(s, answer) === s.target ? 'solved' : 'wrong';
  },
  maxClues: (board) => Math.max(0, scaleOf(board).solution.length - 1),
};

/** Which pan goes down with these weights on the right (shown after a weigh). */
export function balanceTip(board: PuzzleBoard, answer: number[]): 'left' | 'level' | 'right' {
  const s = scaleOf(board);
  const right = total(s, answer) ?? 0;
  return right === s.target ? 'level' : right < s.target ? 'left' : 'right';
}

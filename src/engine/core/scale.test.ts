import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { createRng } from '../rules/rng';
import { balanceScale, balanceTip } from '../systems/puzzle/balanceScale';
import type { Action } from './actions';
import { enterEvent, eventTileState, typesOf } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini(); // test-mini's `scales` is a balance_scale with 3 weights
});

const weigh = (...n: number[]): Action => ({ type: 'submitAnswer', answer: n });
const boardOf = (s: GameState) =>
  s.encounter?.puzzle?.board as { weights: number[]; target: number; solution: number[] };
const ready = (): GameState =>
  run(enterEvent(eventTileState(cart, 'enc-puzzle'), cart), cart, { type: 'rollClue', rolls: [1] });
const sum = (w: number[], idx: number[]) => idx.reduce((t, i) => t + (w[i] ?? 0), 0);

describe('balanceScale: the board', () => {
  it('has `weights` weights (3-5, default 4) and a target made of 2 or more of them', () => {
    for (const [weights, want] of [
      [3, 3],
      [5, 5],
      [1, 3],
      [9, 5],
    ] as const) {
      const [board] = balanceScale.create(createRng(3), { weights });
      expect((board.weights as number[]).length).toBe(want);
    }
    for (let seed = 1; seed <= 30; seed++) {
      const [board] = balanceScale.create(createRng(seed), {});
      const b = board as { weights: number[]; target: number; solution: number[] };
      expect(b.weights.length).toBe(4);
      expect(b.solution.length).toBeGreaterThanOrEqual(2);
      expect(sum(b.weights, b.solution)).toBe(b.target);
    }
  });

  it('any set of weights that matches solves it; others are wrong (never "more")', () => {
    const board = { weights: [1, 2, 3, 5], target: 5, solution: [1, 2] };
    expect(balanceScale.check(board, [1, 2])).toBe('solved');
    expect(balanceScale.check(board, [3])).toBe('solved');
    expect(balanceScale.check(board, [0, 1])).toBe('wrong');
    expect(balanceScale.check(board, [])).toBe('wrong');
    expect(balanceScale.check(board, [1, 1, 2])).toBe('wrong');
    expect(balanceScale.check(board, [7])).toBe('wrong');
  });

  it('balanceTip: which side goes down', () => {
    const board = { weights: [1, 2, 3, 5], target: 5, solution: [1, 2] };
    expect(balanceTip(board, [0])).toBe('left');
    expect(balanceTip(board, [3])).toBe('level');
    expect(balanceTip(board, [2, 3])).toBe('right');
  });
});

describe('balance_scale in play', () => {
  it('a matching weigh solves it', () => {
    const s = ready();
    const out = reduce(s, weigh(...boardOf(s).solution), cart);
    expect(typesOf(out.events)).toContain('puzzleSolved');
  });

  it('a wrong weigh uses a try; there is no "Show again"', () => {
    const s = ready();
    const b = boardOf(s);
    const bad = b.weights.findIndex((w) => w !== b.target);
    const out = reduce(s, weigh(bad), cart);
    expect(out.state.encounter?.puzzle).toMatchObject({ triesLeft: 2, replaysLeft: 0 });
  });
});

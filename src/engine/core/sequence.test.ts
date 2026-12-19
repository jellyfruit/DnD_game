import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge, PuzzleData } from '../cartridge/types';
import { createRng } from '../rules/rng';
import { sequenceMatch } from '../systems/puzzle/sequenceMatch';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import { enterEvent, eventTileState, typesOf } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  const base = await mini();
  const p = {
    ...(base.byId.puzzles.scales as PuzzleData),
    type: 'sequence_match',
    params: { length: 4 },
  };
  cart = {
    ...base,
    puzzles: base.puzzles.map((x) => (x.id === p.id ? p : x)),
    byId: { ...base.byId, puzzles: { ...base.byId.puzzles, [p.id]: p } },
  };
});

const tap = (...n: number[]): Action => ({ type: 'submitAnswer', answer: n });
const seqOf = (s: GameState) => s.encounter?.puzzle?.board.seq as number[];
const ready = (): GameState =>
  run(enterEvent(eventTileState(cart, 'enc-puzzle'), cart), cart, { type: 'rollClue', rolls: [1] });

describe('sequenceMatch: the board', () => {
  it('lights `length` symbols (3-6, default 4), each one of 4', () => {
    for (const [length, want] of [
      [3, 3],
      [6, 6],
      [2, 3],
      [9, 6],
    ] as const) {
      const [board] = sequenceMatch.create(createRng(5), { length });
      expect((board.seq as number[]).length).toBe(want);
    }
    const [board] = sequenceMatch.create(createRng(5), {});
    const seq = board.seq as number[];
    expect(seq.length).toBe(4);
    expect(seq.every((n) => n >= 0 && n <= 3)).toBe(true);
  });

  it('right so far -> more; all right -> solved; any wrong tap -> wrong', () => {
    const board = { seq: [2, 0, 3] };
    expect(sequenceMatch.check(board, [2])).toBe('more');
    expect(sequenceMatch.check(board, [2, 0])).toBe('more');
    expect(sequenceMatch.check(board, [2, 0, 3])).toBe('solved');
    expect(sequenceMatch.check(board, [1])).toBe('wrong');
    expect(sequenceMatch.check(board, [2, 0, 1])).toBe('wrong');
  });
});

describe('sequence_match in play', () => {
  it('taps build up the answer one by one; the last right one solves it', () => {
    let s = ready();
    const seq = seqOf(s);
    for (let i = 1; i < seq.length; i++) {
      const out = reduce(s, tap(...seq.slice(0, i)), cart);
      expect(out.rejected).toBeUndefined();
      expect(out.state.encounter?.puzzle?.input).toEqual(seq.slice(0, i));
      s = out.state;
    }
    const done = reduce(s, tap(...seq), cart);
    expect(typesOf(done.events)).toContain('puzzleSolved');
  });

  it('a wrong tap uses a try and clears the taps', () => {
    const s = ready();
    const seq = seqOf(s);
    const bad = ((seq[0] ?? 0) + 1) % 4;
    const out = reduce(
      run(s, cart, tap(seq[0] ?? 0)),
      tap(seq[0] ?? 0, bad === seq[1] ? (bad + 1) % 4 : bad),
      cart,
    );
    expect(out.state.encounter?.puzzle).toMatchObject({ triesLeft: 2, input: [] });
  });

  it('"Show again" once', () => {
    const s = ready();
    const types = (x: GameState) => getAvailableActions(x, cart).map((a) => a.type);
    expect(types(s)).toEqual(['submitAnswer', 'replayPuzzle', 'setDiceMode']);
    const again = reduce(s, { type: 'replayPuzzle' }, cart);
    expect(again.state.encounter?.puzzle?.replaysLeft).toBe(0);
    expect(typesOf(again.events)).toEqual(['puzzleReplayed']);
    expect(types(again.state)).toEqual(['submitAnswer', 'setDiceMode']);
    expect(reduce(again.state, { type: 'replayPuzzle' }, cart).rejected?.code).toBe(
      'noReplaysLeft',
    );
  });
});

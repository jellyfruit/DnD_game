import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { nextInt } from '../rules/rng';
import { PUZZLE_TYPES } from '../systems/puzzle';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import { mapPlayer, TILE } from './combatTestHelpers';
import { enterEvent, eventTileState, typesOf } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

// A tiny puzzle type to drive the flow: guess a number from 0 to 3.
const TEST_TYPE = 'test_guess';
let cart: Cartridge;
beforeAll(async () => {
  PUZZLE_TYPES[TEST_TYPE] = {
    create: (rng) => {
      const [target, next] = nextInt(rng, 0, 3);
      return [{ target }, next];
    },
    check: (board, answer) => (answer[0] === board.target ? 'solved' : 'wrong'),
    maxClues: () => 1,
  };
  const base = await mini();
  const scales = base.byId.puzzles.scales;
  if (!scales) throw new Error('no scales puzzle');
  const p = { ...scales, type: TEST_TYPE };
  cart = {
    ...base,
    puzzles: base.puzzles.map((x) => (x.id === p.id ? p : x)),
    byId: { ...base.byId, puzzles: { ...base.byId.puzzles, [p.id]: p } },
  };
});
afterAll(() => {
  delete PUZZLE_TYPES[TEST_TYPE];
});

const clue = (...rolls: number[]): Action => ({ type: 'rollClue', rolls });
const answer = (...n: number[]): Action => ({ type: 'submitAnswer', answer: n });
const types = (s: GameState) => getAvailableActions(s, cart).map((a) => a.type);
const target = (s: GameState) => Number(s.encounter?.puzzle?.board.target);
const wrong = (s: GameState) => answer((target(s) + 1) % 4);

/** The active player walks onto the puzzle tile (manual dice). */
const entered = (count: 1 | 2 = 1, seed = 1): GameState => {
  const s = eventTileState(cart, 'enc-puzzle', count);
  return enterEvent({ ...s, rng: { seed, calls: 0 } }, cart);
};

describe('entering a puzzle tile', () => {
  it('starts a puzzle: 3 tries, no clue yet, the clue roll comes first', () => {
    const s = entered();
    expect(s.phase).toBe('ENCOUNTER');
    expect(s.encounter?.puzzle).toMatchObject({ puzzleId: 'scales', triesLeft: 3, clues: 0 });
    expect(s.encounter?.puzzle?.clueRolled).toBe(false);
    expect(types(s)).toEqual(['rollClue', 'setDiceMode']);
    expect(reduce(s, answer(0), cart).rejected?.code).toBe('rollClueFirst');
  });

  it('the same seed makes the same puzzle', () => {
    expect(entered(1, 7).encounter?.puzzle?.board).toEqual(entered(1, 7).encounter?.puzzle?.board);
  });
});

describe('the clue roll', () => {
  it('uses the highest stat among conscious players on the tile', () => {
    const solo = entered(2);
    const need = (s: GameState) =>
      getAvailableActions(s, cart).find((a) => a.type === 'rollClue')?.need;
    const smart = (s: GameState) =>
      mapPlayer(s, 1, (p) => ({ ...p, stats: [1, 1, 4, 1] as typeof p.stats }));
    const together = smart(mapPlayer(solo, 1, (p) => ({ ...p, position: TILE })));
    expect(need(together)).toBeLessThan(need(solo) ?? 0);
    expect(need(smart(solo))).toBe(need(solo));
    const down = mapPlayer(together, 1, (p) => ({ ...p, ko: { turnsRemaining: 2 }, health: 0 }));
    expect(need(down)).toBe(need(solo));
  });

  it('success gives a clue; failure gives none; then answers are open', () => {
    const won = reduce(entered(), clue(10), cart);
    expect(won.state.encounter?.puzzle).toMatchObject({ clues: 1, clueRolled: true });
    expect(typesOf(won.events)).toContain('puzzleClue');
    const lost = run(entered(), cart, clue(1));
    expect(lost.encounter?.puzzle).toMatchObject({ clues: 0, clueRolled: true });
    expect(types(lost)).toEqual(['submitAnswer', 'setDiceMode']);
    expect(reduce(lost, clue(10), cart).rejected?.code).toBe('notAllowedNow');
  });
});

describe('answers', () => {
  it('a right answer solves it: onSolve, tile resolved, summary, turn passes on close', () => {
    const s = run(entered(2), cart, clue(1));
    const stars = s.players[0]?.stars ?? 0;
    const out = reduce(s, answer(target(s)), cart);
    expect(typesOf(out.events)).toContain('puzzleSolved');
    expect(out.state.players[0]?.stars).toBe(stars + 1);
    expect(out.state.map.tiles['3,4']?.resolved).toBe(true);
    expect(out.state.encounter?.summary?.outcome).toBe('solved');
    const closed = run(out.state, cart, { type: 'closeSummary' });
    expect(closed.phase).toBe('EXPLORE');
    expect(closed.turn.current).toBe(1);
  });

  it('a wrong answer uses a try; the third one fails: onFail, tile stays open', () => {
    let s = run(entered(), cart, clue(1));
    const health = s.players[0]?.health ?? 0;
    const miss = reduce(s, wrong(s), cart);
    expect(miss.state.encounter?.puzzle?.triesLeft).toBe(2);
    expect(typesOf(miss.events)).toEqual(['puzzleMissed']);
    s = run(miss.state, cart, wrong(miss.state));
    const out = reduce(s, wrong(s), cart);
    expect(typesOf(out.events)).toContain('puzzleFailed');
    expect(out.state.players[0]?.health).toBe(health - 1);
    expect(out.state.encounter?.summary?.outcome).toBe('unsolved');
    expect(out.state.map.tiles['3,4']?.resolved).toBe(false);
  });

  it('coming back makes a new puzzle with 3 tries', () => {
    let s = run(entered(), cart, clue(1));
    for (let i = 0; i < 3; i++) s = run(s, cart, wrong(s));
    s = run(s, cart, { type: 'closeSummary' });
    // walk off and back on (single player keeps the turn)
    s = { ...s, turn: { ...s.turn, movesLeft: 3 } };
    s = run(s, cart, { type: 'move', to: { row: 3, col: 3 } });
    s = run(s, cart, { type: 'move', to: TILE });
    expect(s.encounter?.puzzle).toMatchObject({ triesLeft: 3, clues: 0, clueRolled: false });
  });
});

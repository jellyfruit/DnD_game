import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { clueInput } from '../systems/puzzle/check';
import { getAvailableActions } from './available';
import { enterEvent, eventTileState, typesOf, withSkill, withTrait } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini(); // test-mini's `scales` puzzle is a balance_scale
});

const SCALE = { weights: [1, 2, 3, 5], target: 11, solution: [1, 2, 3] }; // up to 2 clues
const entered = (c: Cartridge): GameState => enterEvent(eventTileState(c, 'enc-puzzle'), c);
const withBoard = (s: GameState): GameState => {
  const enc = s.encounter;
  if (!enc?.puzzle) throw new Error('no puzzle');
  return { ...s, encounter: { ...enc, puzzle: { ...enc.puzzle, board: SCALE } } };
};
const clueRolled = (c: Cartridge, roll: number): GameState =>
  run(withBoard(entered(c)), c, { type: 'rollClue', rolls: [roll] });
const puzzle = (s: GameState) => s.encounter?.puzzle;
const offers = (s: GameState, c: Cartridge) => getAvailableActions(s, c).map((a) => a.type);

describe('puzzle_instinct (P7)', () => {
  it('gives a free clue on entering', () => {
    expect(puzzle(entered(withTrait(cart, 'puzzle_instinct')))?.clues).toBe(1);
    expect(puzzle(entered(cart))?.clues).toBe(0);
  });

  it('gives advantage on the clue check', () => {
    const c = withTrait(cart, 'puzzle_instinct');
    const s = entered(c);
    const player = s.players[0];
    const data = c.byId.puzzles.scales;
    if (!player || !data) throw new Error('setup');
    const adv = (cc: Cartridge) =>
      clueInput(s, player, data, cc).modifiers.some((m) => m.advantage);
    expect(adv(c)).toBe(true);
    expect(adv(cart)).toBe(false);
  });

  it('the clue check adds to the free clue', () => {
    const c = withTrait(cart, 'puzzle_instinct');
    expect(
      puzzle(run(withBoard(entered(c)), c, { type: 'rollClue', rolls: [10, 10] }))?.clues,
    ).toBe(2);
  });
});

describe('reroll_or_hint: the hint (P7)', () => {
  it('after the clue roll, 1 energy buys one clue, once per puzzle', () => {
    const c = withSkill(cart, 'reroll_or_hint');
    const s = clueRolled(c, 10);
    expect(offers(s, c)).toContain('usePuzzleHint');
    const energy = s.players[0]?.energy ?? 0;
    const out = reduce(s, { type: 'usePuzzleHint' }, c);
    expect(typesOf(out.events)).toContain('puzzleHinted');
    expect(puzzle(out.state)).toMatchObject({ clues: 2, hintUsed: true });
    expect(out.state.players[0]?.energy).toBe(energy - 1);
    expect(offers(out.state, c)).not.toContain('usePuzzleHint');
    expect(reduce(out.state, { type: 'usePuzzleHint' }, c).rejected?.code).toBe('hintUsed');
  });

  it('not offered without energy, without the skill, or before the clue roll', () => {
    const c = withSkill(cart, 'reroll_or_hint');
    const s = clueRolled(c, 10);
    const tired = { ...s, players: s.players.map((p) => ({ ...p, energy: 0 })) };
    expect(offers(tired, c)).not.toContain('usePuzzleHint');
    expect(reduce(tired, { type: 'usePuzzleHint' }, c).rejected?.code).toBe('noEnergy');
    expect(offers(clueRolled(cart, 10), cart)).not.toContain('usePuzzleHint');
    expect(offers(withBoard(entered(c)), c)).not.toContain('usePuzzleHint');
  });

  it("clues never give the whole answer: the hint stops at the type's limit", () => {
    const c = withSkill(withTrait(cart, 'puzzle_instinct'), 'reroll_or_hint');
    const s = run(withBoard(entered(c)), c, { type: 'rollClue', rolls: [10, 10] });
    expect(puzzle(s)?.clues).toBe(2); // the most for a 3-weight solution
    expect(offers(s, c)).not.toContain('usePuzzleHint');
    expect(reduce(s, { type: 'usePuzzleHint' }, c).rejected?.code).toBe('noMoreClues');
  });
});

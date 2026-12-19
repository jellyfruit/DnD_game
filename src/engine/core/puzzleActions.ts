import type { Cartridge, PuzzleData } from '../cartridge/types';
import type { CheckResult } from '../rules/check';
import { rollPlayerCheck } from '../systems/checkPipeline';
import { cellKey } from '../systems/grid';
import { afterCheck } from '../systems/momentum';
import { applyPlayerEffects } from '../systems/playerEffects';
import { PUZZLE_TRIES, PUZZLE_TYPES } from '../systems/puzzle';
import { clueInput } from '../systems/puzzle/check';
import { skillOf } from '../systems/skills';
import { freeClues } from '../systems/traits';
import { settleCheck } from './checkFlow';
import { type Outcome, reject, withEncounter, withTile } from './combatContext';
import { endWith } from './combatOutcome';
import type { GameEvent } from './events';
import type { CheckContext, GameState, PuzzleRun } from './state';

/** The puzzle of a `puzzle` encounter, or null for any other kind. */
export function puzzleOf(encounterId: string | null, cartridge: Cartridge): PuzzleData | null {
  const enc = encounterId ? cartridge.byId.encounters[encounterId] : undefined;
  if (!enc?.ref || enc.kind !== 'puzzle') return null;
  return cartridge.byId.puzzles[enc.ref] ?? null;
}

/** A fresh puzzle from the seeded RNG (a new one on every visit, P4). Null for an unknown type. */
export function newPuzzle(
  state: GameState,
  puzzle: PuzzleData,
  cartridge: Cartridge,
): [PuzzleRun, GameState] | null {
  const type = PUZZLE_TYPES[puzzle.type];
  if (!type) return null;
  const [board, rng] = type.create(state.rng, puzzle.params);
  const player = state.players[state.turn.current];
  const free = player ? freeClues(player, cartridge) : 0;
  const run: PuzzleRun = {
    puzzleId: puzzle.id,
    board,
    triesLeft: PUZZLE_TRIES,
    clues: Math.min(free, type.maxClues(board)),
    clueRolled: false,
    input: [],
    replaysLeft: type.replays ?? 0,
    hintUsed: false,
  };
  return [run, { ...state, rng }];
}

/** The puzzle waiting on the active player, when nothing else is pending. */
function openPuzzle(state: GameState, cartridge: Cartridge) {
  const enc = state.encounter;
  const run = enc?.puzzle;
  const player = state.players[state.turn.current];
  const puzzle = run ? cartridge.byId.puzzles[run.puzzleId] : undefined;
  if (!enc || !run || !player || !puzzle || enc.summary || state.rerollOffer) return null;
  return { enc, run, player, puzzle };
}

/** The clue check on entering (P1). */
export function rollClue(
  state: GameState,
  cartridge: Cartridge,
  rolls: number[] | undefined,
): Outcome {
  const open = openPuzzle(state, cartridge);
  if (!open || open.run.clueRolled) return reject('notAllowedNow');
  const input = clueInput(state, open.player, open.puzzle, cartridge);
  const rolled = rollPlayerCheck(state, open.player.id, input, rolls);
  if ('error' in rolled) return reject(rolled.error);
  return settleCheck(
    rolled.state,
    cartridge,
    open.player.id,
    { kind: 'puzzleClue' },
    input,
    rolled.result,
    [],
    continueClue,
  );
}

export function continueClue(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  _context: CheckContext,
  result: CheckResult,
  prior: GameEvent[],
): Outcome {
  const open = openPuzzle(state, cartridge);
  if (!open || open.run.clueRolled) return reject('notAllowedNow');
  const clues = result.success ? withClue(open.run, open.puzzle) : open.run.clues;
  const run = { ...open.run, clueRolled: true, clues };
  const next: GameState = {
    ...state,
    players: state.players.map((p) => (p.id === playerId ? afterCheck(p, result.success) : p)),
  };
  return {
    state: withEncounter(next, { ...open.enc, puzzle: run }),
    events: [
      ...prior,
      { type: 'checkRolled', result },
      { type: 'puzzleClue', playerId, success: result.success },
    ],
  };
}

/** An answer: right solves it (P8), wrong uses a try, the last wrong one fails it (P4). */
export function submitAnswer(state: GameState, cartridge: Cartridge, answer: number[]): Outcome {
  const open = openPuzzle(state, cartridge);
  if (!open) return reject('notAllowedNow');
  if (!open.run.clueRolled) return reject('rollClueFirst');
  const type = PUZZLE_TYPES[open.puzzle.type];
  if (!type) return reject('notAllowedNow');
  const { enc, run, player, puzzle } = open;
  const result = type.check(run.board, answer);
  if (result === 'solved') {
    return finish(state, puzzle, true, [
      { type: 'puzzleSolved', playerId: player.id, puzzleId: puzzle.id },
    ]);
  }
  if (result === 'more') {
    return {
      state: withEncounter(state, { ...enc, puzzle: { ...run, input: answer } }),
      events: [],
    };
  }
  const triesLeft = run.triesLeft - 1;
  if (triesLeft > 0) {
    return {
      state: withEncounter(state, { ...enc, puzzle: { ...run, triesLeft, input: [] } }),
      events: [{ type: 'puzzleMissed', playerId: player.id, triesLeft }],
    };
  }
  return finish(state, puzzle, false, [
    { type: 'puzzleMissed', playerId: player.id, triesLeft: 0 },
    { type: 'puzzleFailed', playerId: player.id, puzzleId: puzzle.id },
  ]);
}

/** Apply onSolve or onFail to the active player and show the summary; solving resolves the tile. */
function finish(
  state: GameState,
  puzzle: PuzzleData,
  solved: boolean,
  prior: GameEvent[],
): Outcome {
  const enc = state.encounter;
  const player = state.players[state.turn.current];
  if (!enc || !player) return reject('notAllowedNow');
  const applied = applyPlayerEffects(state, player.id, solved ? puzzle.onSolve : puzzle.onFail);
  const events = [...prior, ...applied.events];
  if (applied.state.phase === 'DEFEAT') {
    return { state: { ...applied.state, encounter: null }, events };
  }
  const tile = applied.state.map.tiles[cellKey(enc.cell)];
  const marked =
    tile && solved ? withTile(applied.state, { ...tile, resolved: true }) : applied.state;
  const outcome = solved ? ('solved' as const) : ('unsolved' as const);
  const summary = { outcome, stars: {}, gold: {}, items: [], stashed: [] };
  const { puzzle: _done, ...rest } = enc;
  const ended = endWith(marked, rest, summary);
  return { state: ended.state, events: [...events, ...ended.events] };
}

/** Show the board again (P5): only for types that allow it, and only as often as they allow. */
export function replayPuzzle(state: GameState, cartridge: Cartridge): Outcome {
  const open = openPuzzle(state, cartridge);
  if (!open?.run.clueRolled) return reject('notAllowedNow');
  if (open.run.replaysLeft < 1) return reject('noReplaysLeft');
  const run = { ...open.run, replaysLeft: open.run.replaysLeft - 1 };
  return {
    state: withEncounter(state, { ...open.enc, puzzle: run }),
    events: [{ type: 'puzzleReplayed', playerId: open.player.id }],
  };
}

export const HINT_COST = 1;

/** One more clue, up to the type's limit (P7). */
function withClue(run: PuzzleRun, puzzle: PuzzleData): number {
  const type = PUZZLE_TYPES[puzzle.type];
  return Math.min(run.clues + 1, type ? type.maxClues(run.board) : run.clues);
}

/** Why the active player cannot buy a hint now, or null when they can (P7). */
export function hintBlocked(state: GameState, cartridge: Cartridge): string | null {
  const open = openPuzzle(state, cartridge);
  if (!open?.run.clueRolled) return 'notAllowedNow';
  if (skillOf(open.player, cartridge)?.id !== 'reroll_or_hint') return 'notAllowedNow';
  if (open.run.hintUsed) return 'hintUsed';
  if (withClue(open.run, open.puzzle) === open.run.clues) return 'noMoreClues';
  if (open.player.energy < HINT_COST) return 'noEnergy';
  return null;
}

/** `reroll_or_hint` in a puzzle: 1 energy for one more clue, once per puzzle (P7). */
export function usePuzzleHint(state: GameState, cartridge: Cartridge): Outcome {
  const blocked = hintBlocked(state, cartridge);
  const open = openPuzzle(state, cartridge);
  if (blocked || !open) return reject(blocked ?? 'notAllowedNow');
  const { enc, run, player, puzzle } = open;
  const paid: GameState = {
    ...state,
    players: state.players.map((p) =>
      p.id === player.id ? { ...p, energy: p.energy - HINT_COST } : p,
    ),
  };
  const next = { ...run, clues: withClue(run, puzzle), hintUsed: true };
  return {
    state: withEncounter(paid, { ...enc, puzzle: next }),
    events: [{ type: 'puzzleHinted', playerId: player.id }],
  };
}

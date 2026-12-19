import type { ComponentType } from 'preact';
import type { GameState } from '../engine/core';
import type { PuzzleRun } from '../engine/core/state';
import { PUZZLE_TRIES } from '../engine/systems/puzzle';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { ct } from './text';

/** One screen per puzzle type: shows the board and sends `submitAnswer`. */
export type PuzzleScreen = ComponentType<{ run: PuzzleRun; c: Ctx }>;

/** The registered puzzle screens, by puzzle type id (one file each). */
export const PUZZLE_SCREENS: Record<string, PuzzleScreen> = {};

/** The puzzle's text, the tries left and the clue roll's result, then the type's own screen. */
export function PuzzleCard({ state, c }: { state: GameState; c: Ctx }) {
  const run = state.encounter?.puzzle;
  const puzzle = run ? c.cart.byId.puzzles[run.puzzleId] : undefined;
  if (!run || !puzzle) return null;
  const Screen = PUZZLE_SCREENS[puzzle.type];
  return (
    <div class="ncard pcard">
      <p class="narration">{ct(c.cart, puzzle.narration[0] ?? '')}</p>
      <div class="pcard-row">
        <span class="pcard-tries" role="img" aria-label={t('puzzle.tries', { n: run.triesLeft })}>
          {Array.from({ length: PUZZLE_TRIES }, (_, i) => (
            <span key={i} class={`step-dot ${i < run.triesLeft ? 'step-dot-on' : ''}`} />
          ))}
        </span>
        {run.clueRolled && (
          <span class="pcard-clue">
            {t(run.clues > 0 ? 'puzzle.clues' : 'puzzle.noClue', { n: run.clues })}
          </span>
        )}
      </div>
      {run.clueRolled && Screen && <Screen run={run} c={c} />}
    </div>
  );
}

import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { PUZZLE_TRIES } from '../engine/systems/puzzle';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { PUZZLE_SCREENS } from './puzzleScreens';
import { ct } from './text';

/** The puzzle's text, the tries left and the clue roll's result, then the type's own screen. */
export function PuzzleCard({
  state,
  c,
  onRun,
  waiting,
}: {
  state: GameState;
  c: Ctx;
  onRun: (a: AvailableAction) => void;
  waiting: boolean;
}) {
  const run = state.encounter?.puzzle;
  const puzzle = run ? c.cart.byId.puzzles[run.puzzleId] : undefined;
  if (!run || !puzzle) return null;
  const Screen = PUZZLE_SCREENS[puzzle.type];
  const answer = (a: number[]) => onRun({ type: 'submitAnswer', enabled: true, answer: a });
  return (
    <section class="stage pstage">
      <div class="panel puz-card">
        <p class="narration">{ct(c.cart, puzzle.narration[0] ?? '')}</p>
        <div class="puz-row">
          <span class="puz-tries" role="img" aria-label={t('puzzle.tries', { n: run.triesLeft })}>
            {Array.from({ length: PUZZLE_TRIES }, (_, i) => (
              <span key={i} class={`try-dot ${i < run.triesLeft ? 'try-dot-on' : ''}`} />
            ))}
          </span>
          {run.clueRolled && (
            <span class="puz-clue">
              {t(run.clues > 0 ? 'puzzle.clues' : 'puzzle.noClue', { n: run.clues })}
            </span>
          )}
        </div>
        {run.clueRolled && Screen && (
          <Screen key={run.puzzleId} run={run} c={c} onAnswer={answer} waiting={waiting} />
        )}
      </div>
    </section>
  );
}

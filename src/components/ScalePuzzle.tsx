import { useEffect, useState } from 'preact/hooks';
import { balanceTip } from '../engine/systems/puzzle/balanceScale';
import { t } from '../i18n/t';
import type { PuzzleScreenProps } from './puzzleScreens';

type Tip = 'left' | 'level' | 'right';

/**
 * `balance_scale` (P3): the thing on the left shows its weight; the player taps weights onto the
 * right pan and weighs. After a wrong weigh the weights stay on and the beam shows which side
 * went down, so the player can change them and weigh again. Each clue places
 * one more weight of the solution for you (it stays on).
 */
export function ScalePuzzle({ run, onAnswer }: PuzzleScreenProps) {
  const weights = Array.isArray(run.board.weights) ? run.board.weights : [];
  const target = typeof run.board.target === 'number' ? run.board.target : 0;
  const solution = Array.isArray(run.board.solution) ? run.board.solution : [];
  const fixed = solution.slice(0, run.clues);
  const [chosen, setChosen] = useState<number[]>(fixed);
  // A hint adds a weight while the screen is open: put it on the pan too.
  useEffect(() => {
    setChosen((now) => [...now, ...fixed.filter((i) => !now.includes(i))]);
  }, [run.clues]);
  const [tip, setTip] = useState<Tip | null>(null);
  const toggle = (i: number) => {
    if (fixed.includes(i)) return;
    setTip(null);
    setChosen((now) => (now.includes(i) ? now.filter((x) => x !== i) : [...now, i]));
  };
  const weigh = () => {
    setTip(balanceTip(run.board, chosen));
    onAnswer(chosen);
  };
  return (
    <div class="scale">
      <div
        class={`scale-beam scale-${tip ?? 'level'}`}
        role="img"
        aria-label={t('puzzle.scale.aria', { n: target })}
      >
        <div class="scale-pan">
          <span class="scale-thing" aria-hidden="true">
            {t('puzzle.scale.thing')}
          </span>
          <span class="scale-weight">{target}</span>
        </div>
        <div class="scale-pivot" aria-hidden="true">
          ▲
        </div>
        <div class="scale-pan scale-pan-right">
          {chosen.map((i) => (
            <span key={i} class="scale-chip">
              {weights[i]}
            </span>
          ))}
        </div>
      </div>
      <p class="scale-hint" aria-live="polite">
        {t(
          tip === 'left'
            ? 'puzzle.scale.light'
            : tip === 'right'
              ? 'puzzle.scale.heavy'
              : 'puzzle.scale.pick',
        )}
      </p>
      <div class="scale-weights">
        {weights.map((w, i) => (
          <button
            type="button"
            key={i}
            class={`scale-btn ${chosen.includes(i) ? 'scale-on' : ''} ${fixed.includes(i) ? 'scale-fixed' : ''}`}
            aria-pressed={chosen.includes(i)}
            aria-label={t('puzzle.scale.weight', { n: w })}
            onClick={() => toggle(i)}
          >
            {w}
          </button>
        ))}
        <button
          type="button"
          class="scale-btn scale-go"
          disabled={chosen.length === 0}
          onClick={weigh}
        >
          {t('puzzle.scale.weigh')}
        </button>
      </div>
    </div>
  );
}

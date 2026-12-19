import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n/t';
import type { PuzzleScreenProps } from './puzzleScreens';
import { ct } from './text';

const ON_MS = 650;
const GAP_MS = 250;

/**
 * `sequence_match` (P2): the 4 symbols light up in order, then the player taps them back.
 * It plays once no beat card covers the stage, and after "Show again"; taps wait until it is done.
 * Clues guide the first steps: while the player is on one of the first `clues` steps, the
 * symbol for that step glows.
 */
export function SequencePuzzle({ run, c, onAnswer, waiting }: PuzzleScreenProps) {
  const seq = Array.isArray(run.board.seq) ? run.board.seq : [];
  const [lit, setLit] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    setPlaying(true);
    if (waiting) return;
    const timers: number[] = [];
    seq.forEach((n, i) => {
      timers.push(window.setTimeout(() => setLit(n), i * (ON_MS + GAP_MS) + GAP_MS));
      timers.push(window.setTimeout(() => setLit(null), (i + 1) * (ON_MS + GAP_MS)));
    });
    timers.push(window.setTimeout(() => setPlaying(false), seq.length * (ON_MS + GAP_MS) + GAP_MS));
    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [run.replaysLeft, seq.join(','), waiting]);
  const clue = run.input.length < run.clues ? seq[run.input.length] : undefined;
  return (
    <div class="seq">
      <p class="seq-hint" aria-live="polite">
        {t(playing ? 'puzzle.seq.watch' : 'puzzle.seq.tap')}
      </p>
      <div class="seq-symbols">
        {[0, 1, 2, 3].map((k) => {
          const sym = symbolOf(c, k);
          return (
            <button
              type="button"
              key={k}
              class={`seq-sym ${lit === k ? 'seq-lit' : ''} ${!playing && clue === k ? 'seq-clue' : ''}`}
              aria-label={sym.name}
              disabled={playing}
              onClick={() => onAnswer([...run.input, k])}
            >
              <span aria-hidden="true">{sym.icon}</span>
            </button>
          );
        })}
      </div>
      <span
        class="seq-progress"
        role="img"
        aria-label={t('puzzle.seq.progress', { n: run.input.length, of: seq.length })}
      >
        {seq.map((_, i) => (
          <span key={i} class={`step-dot ${i < run.input.length ? 'step-dot-on' : ''}`} />
        ))}
      </span>
    </div>
  );
}

/** A symbol's icon and name: from the cartridge when it has puzzle symbols, else the default set. */
function symbolOf(c: PuzzleScreenProps['c'], k: number): { icon: string; name: string } {
  const own = c.cart.labels.puzzleSymbols?.[k];
  if (own) return { icon: own.icon, name: ct(c.cart, own.name) };
  return { icon: t(`puzzle.symbol.${k}.icon`), name: t(`puzzle.symbol.${k}`) };
}

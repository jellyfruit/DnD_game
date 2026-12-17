import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n/t';
import { needText } from './actions';
import { play } from './audio/sfx';
import { contrastOn } from './colour';
import { reducedMotion } from './prefs';
import type { Pad } from './useRoller';

type Props = {
  pad: Pad;
  who: string;
  color: string;
  onPick: (n: number) => void;
  onCancel: () => void;
};

const FAST_MS = 70;
const SLOW_MS = 250;
const RATTLE_MS = 900;

/** A different face than `last`, in no particular order. UI only: Math.random is fine here. */
const nextFace = (last: number): number => {
  const n = 1 + Math.floor(Math.random() * 9);
  return n >= last ? n + 1 : n;
};

/** A die that keeps spinning until the child taps it. The face shown at the tap is the roll. */
export function DiceSpinner({ pad, who, color, onPick, onCancel }: Props) {
  const [face, setFace] = useState(() => nextFace(0));
  const shown = useRef(face);
  useEffect(() => {
    const id = setInterval(
      () => {
        shown.current = nextFace(shown.current);
        setFace(shown.current);
      },
      reducedMotion() ? SLOW_MS : FAST_MS,
    );
    play('rattle');
    const rattle = setInterval(() => play('rattle'), RATTLE_MS);
    return () => {
      clearInterval(id);
      clearInterval(rattle);
    };
  }, []);
  const second = pad.rolls.length > 0;
  return (
    <div class="pad-backdrop spin-backdrop">
      <div class="spin" role="dialog" aria-label={t('spin.title', { name: who })}>
        <h2>{t('spin.title', { name: who })}</h2>
        {pad.forced === true && <p class="need">{t('spin.dodge')}</p>}
        {pad.need !== undefined && <p class="need">{needText(pad.need)}</p>}
        {second && <p>{t('spin.second', { first: pad.rolls.join(', ') })}</p>}
        <button
          type="button"
          class="spin-die"
          style={{ '--pc': color, color: contrastOn(color) }}
          aria-label={t('spin.die', { n: face })}
          onClick={() => {
            play('stop');
            onPick(shown.current);
          }}
        >
          {face}
        </button>
        <p class="spin-hint">{t('spin.hint')}</p>
        {pad.forced !== true && (
          <button type="button" class="btn" onClick={onCancel}>
            {t('pad.cancel')}
          </button>
        )}
      </div>
    </div>
  );
}

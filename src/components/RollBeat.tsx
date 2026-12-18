import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n/t';
import { needOfResult, needText } from './actions';
import { play } from './audio/sfx';
import type { Beat } from './beats';
import { partLabel } from './text';

type Roll = Extract<Beat, { kind: 'roll' }>;

/** Random faces while the die tumbles, then the real ones. */
function Dice({ beat, tumbling }: { beat: Roll; tumbling: boolean }) {
  const { rolls, natural } = beat.result;
  const [faces, setFaces] = useState(rolls);
  useEffect(() => {
    if (!tumbling) return setFaces(rolls);
    const id = setInterval(() => setFaces(rolls.map(() => 1 + Math.floor(Math.random() * 10))), 80);
    return () => clearInterval(id);
  }, [tumbling, rolls]);
  return (
    <div class={`beat-dice ${tumbling ? 'tumbling' : ''}`}>
      {faces.map((r, i) => (
        <span
          key={`${i}-${rolls[i]}`}
          class={`bigdie ${!tumbling && rolls.length > 1 && r === natural ? 'die-kept' : ''} ${
            !tumbling && rolls.length > 1 && r !== natural ? 'die-dim' : ''
          }`}
        >
          {r}
        </span>
      ))}
    </div>
  );
}

/** step 0 tumble, 1..n each part of the sum (small), n+1 the die face needed (same as the button), n+2 verdict. */
export function RollBeat({ beat, step }: { beat: Roll; step: number }) {
  const { result } = beat;
  const parts = sumParts(result.breakdown);
  const last = parts.length + 2;
  const ok = result.success;
  useEffect(() => {
    if (step === 0 && beat.tumble) play('rattle');
  }, [step, beat.tumble]);
  useEffect(() => {
    if (step !== last) return;
    const sounds = {
      attack: ['hit', 'miss'],
      check: ['chime', 'miss'],
      dodge: ['chime', 'hurt'],
    } as const;
    play(result.natural === 10 ? 'crit' : sounds[beat.rollKind][ok ? 0 : 1]);
  }, [step, last, ok, beat.rollKind, result.natural]);
  const shown = parts.slice(0, Math.max(0, step));
  return (
    <div class="beat-body" style={{ '--pc': beat.color }}>
      <p class="beat-who">
        {beat.moveName
          ? t('roll.uses', { name: beat.name, move: beat.moveName })
          : t('roll.who', { name: beat.name })}
      </p>
      <Dice beat={beat} tumbling={step === 0 && beat.tumble} />
      <p class="beat-sum" aria-live="polite">
        {shown.map((b, i) => (
          <span key={b.source} class="beat-part">
            {i > 0 ? ' + ' : ''}
            {b.source === 'die' ? b.value : `${partLabel(b, beat.stats)} ${b.value}`}
          </span>
        ))}
        {step > parts.length && <span class="beat-total"> = {result.total}</span>}
      </p>
      {step > parts.length && <p class="beat-need">{needText(needOfResult(result))}</p>}
      {step >= last && (
        <p class={`beat-verdict ${ok ? 'verdict-ok' : 'verdict-bad'}`}>
          {t(`beat.${beat.rollKind}.${ok ? 'ok' : 'bad'}`)}
        </p>
      )}
      {step >= last && result.natural === 10 && <p class="beat-crit">{t('beat.crit')}</p>}
    </div>
  );
}

/** Steps a roll beat has before its verdict. */
export const rollSteps = (beat: Roll): number => sumParts(beat.result.breakdown).length + 2;

/** Parts of the sum worth showing a child: the die, the stat, and bonuses that are not 0. */
export function sumParts<T extends { source: string; value: number }>(parts: T[]): T[] {
  return parts.filter((b) => b.source === 'die' || b.source === 'stat' || b.value !== 0);
}

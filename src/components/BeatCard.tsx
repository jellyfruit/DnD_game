import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n/t';
import { play } from './audio/sfx';
import type { Beat } from './beats';
import { Meter } from './Meter';
import { reducedMotion } from './prefs';
import { RollBeat, rollSteps } from './RollBeat';

const AUTO_MS = 1800;

const lastStep = (beat: Beat): number =>
  beat.kind === 'roll' ? rollSteps(beat) : beat.kind === 'damage' ? 1 : 0;

const firstStep = (beat: Beat, reduced: boolean): number => {
  if (reduced) return lastStep(beat);
  return beat.kind === 'roll' && !beat.tumble ? 1 : 0;
};

type Props = { beat: Beat; autoplay: boolean; onNext: () => void };

/** One step on the stage. Tap Next (or wait, in auto-play) to see the following one. */
export function BeatCard({ beat, autoplay, onNext }: Props) {
  const reduced = reducedMotion();
  const last = lastStep(beat);
  const [step, setStep] = useState(firstStep(beat, reduced));
  const finished = step >= last;
  const nextRef = useRef<HTMLButtonElement>(null);
  // Small screens: keep the Next button (and the verdict above it) in view.
  useEffect(() => {
    if (finished) nextRef.current?.scrollIntoView({ block: 'nearest' });
  }, [finished]);
  useEffect(() => {
    if (finished) return;
    const wait = step === 0 && beat.kind === 'roll' ? 1000 : 450;
    const id = setTimeout(() => setStep(step + 1), wait);
    return () => clearTimeout(id);
  }, [step, finished, beat.kind]);
  useEffect(() => {
    if (finished && autoplay) {
      const id = setTimeout(onNext, AUTO_MS);
      return () => clearTimeout(id);
    }
  }, [finished, autoplay, onNext]);
  useEffect(() => {
    if (beat.kind === 'damage') {
      if (!beat.onMonster) play('hurt');
      if (beat.amount >= 4) play('heavyHit');
    }
    // The long fanfare belongs to the end screen (see useMusic); a won fight gets a chime.
    if (beat.kind === 'text' && beat.win) play('chime');
  }, [beat]);
  const press = () => (finished ? onNext() : setStep(last));
  return (
    <section class={`beat beat-${beat.kind}`} aria-live="polite">
      {beat.kind === 'roll' && <RollBeat beat={beat} step={step} />}
      {beat.kind === 'damage' && (
        <div class="beat-body" style={{ '--pc': beat.color }}>
          <p class="beat-who">
            {beat.onMonster ? <span class="beat-icon">{beat.icon}</span> : <i class="dot" />}{' '}
            {beat.name}
          </p>
          <Meter
            icon={beat.heart}
            label={beat.name}
            value={step >= 1 ? beat.after : beat.before}
            max={beat.max}
            kind={beat.onMonster ? 'monster' : 'health'}
          />
          <p class="beat-damage">{t('beat.damage', { n: beat.amount, icon: beat.heart })}</p>
        </div>
      )}
      {beat.kind === 'acts' && (
        <div class="beat-body" style={{ '--pc': beat.color }}>
          <span class="beat-icon beat-icon-big">{beat.icon}</span>
          <p class="beat-line">{beat.text || beat.monster}</p>
          {beat.targetName && (
            <p class="beat-target">{t('beat.acts', { name: beat.targetName })}</p>
          )}
        </div>
      )}
      {beat.kind === 'text' && (
        <div class="beat-body">
          {beat.lines.map((l, i) => (
            <p key={`${i}-${l}`} class="beat-line">
              {l}
            </p>
          ))}
        </div>
      )}
      <button type="button" class="beat-next" onClick={press} ref={nextRef}>
        {t('beat.next')}
      </button>
    </section>
  );
}

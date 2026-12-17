import { t } from '../i18n/t';
import { needText } from './actions';
import type { Pad } from './useRoller';

type Props = {
  pad: Pad;
  who: string;
  onPick: (n: number) => void;
  onCancel: () => void;
};

const FACES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Number pad for real dice. Shows which die is asked for (first or second). */
export function DicePad({ pad, who, onPick, onCancel }: Props) {
  const second = pad.rolls.length > 0;
  const forced = pad.forced === true;
  return (
    <div class="pad-backdrop">
      <div class="pad" role="dialog" aria-label={t('pad.title', { name: who })}>
        <h2>{t('pad.title', { name: who })}</h2>
        {pad.need !== undefined && <p class="need">{needText(pad.need)}</p>}
        <p>
          {second
            ? t('pad.second', { first: pad.rolls.join(', ') })
            : t(forced ? 'pad.dodge' : 'pad.first')}
        </p>
        <div class="pad-grid">
          {FACES.map((n) => (
            <button type="button" class="pad-key" key={n} onClick={() => onPick(n)}>
              {n}
            </button>
          ))}
        </div>
        {!forced && (
          <button type="button" class="btn" onClick={onCancel}>
            {t('pad.cancel')}
          </button>
        )}
      </div>
    </div>
  );
}

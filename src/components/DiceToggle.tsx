import { t } from '../i18n/t';
import type { DicePref } from './prefs';

/** Switch between the spinning die and real dice. Only a UI preference. */
export function DiceToggle({ pref, onPref }: { pref: DicePref; onPref: (p: DicePref) => void }) {
  const next: DicePref = pref === 'spin' ? 'real' : 'spin';
  return (
    <button type="button" class="btn" onClick={() => onPref(next)}>
      {t(`dice.${pref}`)}
    </button>
  );
}

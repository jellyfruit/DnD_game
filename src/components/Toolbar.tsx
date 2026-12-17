import { t } from '../i18n/t';
import { DiceToggle } from './DiceToggle';
import { NewGameButton } from './NewGameButton';
import type { DicePref } from './prefs';

type Props = {
  dice: DicePref;
  onDice: (p: DicePref) => void;
  onNew: () => void;
  autoplay: boolean;
  onAutoplay: () => void;
  sound: boolean;
  onSound: () => void;
  extra?: preact.ComponentChildren;
};

/** Dice style, new game, auto-play and sound switches. */
export function Toolbar({
  dice,
  onDice,
  onNew,
  autoplay,
  onAutoplay,
  sound,
  onSound,
  extra,
}: Props) {
  return (
    <div class="toolbar">
      <DiceToggle pref={dice} onPref={onDice} />
      <button type="button" class="btn" aria-pressed={autoplay} onClick={onAutoplay}>
        {t(autoplay ? 'toolbar.autoplay.on' : 'toolbar.autoplay.off')}
      </button>
      <button
        type="button"
        class="btn"
        aria-pressed={sound}
        aria-label={t(sound ? 'toolbar.sound.on' : 'toolbar.sound.off')}
        onClick={onSound}
      >
        {t(sound ? 'icon.soundOn' : 'icon.soundOff')}
      </button>
      <NewGameButton onConfirm={onNew} />
      {extra}
    </div>
  );
}

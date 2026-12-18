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
  music: boolean;
  onMusic: () => void;
  extra?: preact.ComponentChildren;
};

/** Dice style, new game, auto-play, sound and music switches. */
export function Toolbar({
  dice,
  onDice,
  onNew,
  autoplay,
  onAutoplay,
  sound,
  onSound,
  music,
  onMusic,
  extra,
}: Props) {
  return (
    <div class="toolbar">
      <DiceToggle pref={dice} onPref={onDice} />
      <button
        type="button"
        class="btn tb"
        aria-pressed={autoplay}
        aria-label={t(autoplay ? 'toolbar.autoplay.on' : 'toolbar.autoplay.off')}
        onClick={onAutoplay}
      >
        <span class="tb-icon" aria-hidden="true">
          {t('icon.autoplay')}
        </span>
        <span class="tb-label">{t(autoplay ? 'toolbar.autoplay.on' : 'toolbar.autoplay.off')}</span>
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
      <button
        type="button"
        class="btn"
        aria-pressed={music}
        aria-label={t(music ? 'toolbar.music.on' : 'toolbar.music.off')}
        onClick={onMusic}
      >
        {t(music ? 'icon.musicOn' : 'icon.musicOff')}
      </button>
      <NewGameButton onConfirm={onNew} />
      {extra}
    </div>
  );
}

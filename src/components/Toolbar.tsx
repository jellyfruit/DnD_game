import type { Action, DiceMode } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import { DiceToggle } from './DiceToggle';
import { NewGameButton } from './NewGameButton';

type Props = {
  mode: DiceMode;
  avail: AvailableAction[];
  act: (a: Action) => unknown;
  onNew: () => void;
  autoplay: boolean;
  onAutoplay: () => void;
  sound: boolean;
  onSound: () => void;
  extra?: preact.ComponentChildren;
};

/** Dice mode, new game, auto-play and sound switches. */
export function Toolbar({
  mode,
  avail,
  act,
  onNew,
  autoplay,
  onAutoplay,
  sound,
  onSound,
  extra,
}: Props) {
  return (
    <div class="toolbar">
      <DiceToggle mode={mode} avail={avail} act={act} />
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

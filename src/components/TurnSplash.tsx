import { useEffect } from 'preact/hooks';
import type { Player } from '../engine/core';
import { t } from '../i18n/t';
import { play } from './audio/sfx';
import { contrastOn } from './colour';

/** Full-screen "whose turn" card in the player's colour. Tap anywhere to go on. */
export function TurnSplash({
  player,
  round,
  onDismiss,
}: {
  player: Player;
  round: number;
  onDismiss: () => void;
}) {
  useEffect(() => play('chime'), []);
  const ink = contrastOn(player.color);
  return (
    <button
      type="button"
      class="splash"
      style={{ background: player.color, color: ink }}
      onClick={onDismiss}
    >
      <span class="splash-token" style={{ borderColor: ink }}>
        {player.name.slice(0, 1).toUpperCase()}
      </span>
      <span class="splash-title">{t('splash.title', { name: player.name })}</span>
      <span class="splash-round">{t('splash.round', { n: round })}</span>
      <span class="splash-go" style={{ borderColor: ink }}>
        {t('splash.go')}
      </span>
    </button>
  );
}

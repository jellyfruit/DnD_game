import { useState } from 'preact/hooks';
import type { Player } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { MOVES_PER_TURN } from '../engine/systems/turns';
import { t } from '../i18n/t';
import { ActionButton } from './ActionButton';
import { actionKey, type Ctx } from './actions';

type Props = {
  player: Player | undefined;
  hint?: string | undefined;
  /** Steps left this turn; exploring only. */
  steps?: number | undefined;
  main: AvailableAction[];
  items: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
};

/** The one action tray for exploring and fights: framed in the player's colour, item uses behind one Items button (D4). */
export function ActionTray({ player, hint, steps, main, items, c, onRun }: Props) {
  const [picking, setPicking] = useState(false);
  const showItems = picking && items.length > 0;
  const run = (a: AvailableAction) => {
    setPicking(false);
    onRun(a);
  };
  return (
    <section class="tray" style={{ '--pc': player?.color }}>
      <div class="tray-head">
        <h2 class="tray-title">{t('tray.title', { name: player?.name ?? '' })}</h2>
        {hint && <p class="tray-hint">{hint}</p>}
        {steps !== undefined && (
          <span class="tray-steps" role="img" aria-label={t('tray.steps', { n: steps })}>
            {Array.from({ length: MOVES_PER_TURN }, (_, i) => (
              <span key={i} class={`step-dot ${i < steps ? 'step-dot-on' : ''}`} />
            ))}
          </span>
        )}
      </div>
      <div class="buttons">
        {(showItems ? items : main).map((a) => (
          <ActionButton key={actionKey(a)} a={a} c={c} onRun={run} />
        ))}
        {items.length > 0 && (
          <button
            type="button"
            key={showItems ? 'items-back' : 'items'}
            class="abtn abtn-items"
            aria-expanded={showItems}
            onClick={() => setPicking(!showItems)}
          >
            <span class="abtn-main">
              <span class="abtn-icon">{t(showItems ? 'icon.itemsBack' : 'icon.items')}</span>
              <span class="abtn-label">{t(showItems ? 'act.itemsBack' : 'act.items')}</span>
            </span>
            {!showItems && <span class="items-count">{items.length}</span>}
          </button>
        )}
      </div>
    </section>
  );
}

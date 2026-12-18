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
  /** What the camp shop sells; behind its own button like the items. */
  shop?: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
};

type Picker = 'items' | 'shop';

const LEAVE: string[] = ['endTurn', 'closeCamp'];

/**
 * The one action tray for exploring, fights and the camp: framed in the player's colour, item uses
 * behind one Items button (D4), the shop behind one Shop button.
 */
export function ActionTray({ player, hint, steps, main, items, shop = [], c, onRun }: Props) {
  const [picking, setPicking] = useState<Picker | null>(null);
  const lists: Record<Picker, AvailableAction[]> = { items, shop };
  const open = picking && lists[picking].length > 0 ? picking : null;
  // buying keeps the shop open (to buy more); anything else closes the picker
  const run = (a: AvailableAction) => {
    if (a.type !== 'buy') setPicking(null);
    onRun(a);
  };
  const toggles = (Object.keys(lists) as Picker[]).filter(
    (id) => lists[id].length > 0 && (open === null || open === id),
  );
  // leaving (End turn, Back to the map) stays the last button, after Items and Shop
  const shown = open ? lists[open] : main;
  const leave = open ? [] : shown.filter((a) => LEAVE.includes(a.type));
  const first = shown.filter((a) => !leave.includes(a));
  const button = (a: AvailableAction) => (
    <ActionButton key={actionKey(a)} a={a} c={c} onRun={run} />
  );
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
        {first.map(button)}
        {toggles.map((id) => (
          <button
            type="button"
            key={open ? `${id}-back` : id}
            class={`abtn abtn-items abtn-${id}`}
            aria-expanded={open === id}
            onClick={() => setPicking(open ? null : id)}
          >
            <span class="abtn-main">
              <span class="abtn-icon">{t(open ? 'icon.itemsBack' : `icon.${id}`)}</span>
              <span class="abtn-label">{t(open ? 'act.itemsBack' : `act.${id}`)}</span>
            </span>
            {!open && id === 'items' && <span class="items-count">{items.length}</span>}
          </button>
        ))}
        {leave.map(button)}
      </div>
    </section>
  );
}

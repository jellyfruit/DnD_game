import { useState } from 'preact/hooks';
import type { Player } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { movesPerTurn } from '../engine/systems/turns';
import { t } from '../i18n/t';
import { ActionButton } from './ActionButton';
import { actionKey, type Ctx } from './actions';
import { BagView } from './BagView';

type Props = {
  player: Player | undefined;
  hint?: string | undefined;
  /** Steps left this turn; exploring only. */
  steps?: number | undefined;
  main: AvailableAction[];
  items: AvailableAction[];
  /** What the camp shop sells; behind its own button like the items. */
  shop?: AvailableAction[];
  /** Camp stash moves (put away, take); behind their own button. */
  stash?: AvailableAction[];
  /** Wearing and taking off gear; behind the Gear button, with the bag shown above. */
  gear?: AvailableAction[];
  /** Giving an item or gold to a player on the tile; behind the Give button, who first. */
  give?: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
};

type Picker = 'items' | 'gear' | 'give' | 'shop' | 'stash';

/** Actions that keep their picker open, so the player can do more of them. */
const STAY_OPEN: string[] = ['buy', 'toStash', 'fromStash', 'equip', 'unequip', 'give'];

const LEAVE: string[] = ['endTurn', 'closeCamp'];

/**
 * The one action tray for exploring, fights and the camp: framed in the player's colour, item uses
 * behind one Items button (D4), the camp shop and stash each behind one button.
 */
export function ActionTray({
  player,
  hint,
  steps,
  main,
  items,
  shop = [],
  stash = [],
  gear = [],
  give = [],
  c,
  onRun,
}: Props) {
  const [picking, setPicking] = useState<Picker | null>(null);
  const [giveTo, setGiveTo] = useState<string | null>(null);
  const lists: Record<Picker, AvailableAction[]> = { items, gear, give, shop, stash };
  const open = picking && lists[picking].length > 0 ? picking : null;
  // buying and stash moves keep their picker open (to do more); anything else closes it
  const run = (a: AvailableAction) => {
    if (!STAY_OPEN.includes(a.type)) setPicking(null);
    onRun(a);
  };
  const toggles = (Object.keys(lists) as Picker[]).filter(
    (id) => lists[id].length > 0 && (open === null || open === id),
  );
  // leaving (End turn, Back to the map) stays the last button, after Items and Shop
  // Give asks who first when more than one player is on the tile
  const receivers = [...new Set(give.map((a) => a.targetId ?? ''))];
  const to =
    giveTo && receivers.includes(giveTo) ? giveTo : receivers.length === 1 ? receivers[0] : null;
  const choosing = open === 'give' && !to;
  const shown = open === 'give' ? give.filter((a) => a.targetId === to) : open ? lists[open] : main;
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
            {Array.from({ length: movesPerTurn(c.cart) }, (_, i) => (
              <span key={i} class={`step-dot ${i < steps ? 'step-dot-on' : ''}`} />
            ))}
          </span>
        )}
      </div>
      {open === 'gear' && player && <BagView player={player} c={c} />}
      <div class="buttons">
        {choosing &&
          receivers.map((id) => <ReceiverButton key={id} id={id} c={c} onPick={setGiveTo} />)}
        {first.map(button)}
        {toggles.map((id) => (
          <button
            type="button"
            key={open ? `${id}-back` : id}
            class={`abtn abtn-items abtn-${id}`}
            aria-expanded={open === id}
            onClick={() => {
              setPicking(open ? null : id);
              setGiveTo(null);
            }}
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

function ReceiverButton({ id, c, onPick }: { id: string; c: Ctx; onPick: (id: string) => void }) {
  const p = c.state.players.find((x) => x.id === id);
  return (
    <button
      type="button"
      class="abtn abtn-to"
      style={{ '--to': p?.color }}
      onClick={() => onPick(id)}
    >
      <span class="abtn-main">
        <span class="abtn-icon">{t('icon.give')}</span>
        <span class="abtn-label">{t('act.giveTo', { name: c.name(id) })}</span>
      </span>
    </button>
  );
}

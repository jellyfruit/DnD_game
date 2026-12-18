import type { Player } from '../engine/core';
import { GEAR_SLOTS } from '../engine/systems/gear';
import { BAG_MAX } from '../engine/systems/traits';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { ct } from './text';

function Slot({ id, c, label }: { id: string | null | undefined; c: Ctx; label: string }) {
  const item = id ? c.cart.byId.items[id] : undefined;
  const name = item ? ct(c.cart, item.name) : t('bag.empty');
  return (
    <span class={`bslot ${item ? '' : 'bslot-empty'}`} role="img" aria-label={`${label}: ${name}`}>
      <span aria-hidden="true">{item?.icon ?? ''}</span>
    </span>
  );
}

/** What the player wears (3 gear slots) and carries (6 bag slots), above the Gear cards (C4). */
export function BagView({ player, c }: { player: Player; c: Ctx }) {
  return (
    <div class="bagview">
      <div class="bag-row">
        {GEAR_SLOTS.map((slot) => (
          <Slot key={slot} id={player.equipment[slot]} c={c} label={t(`bag.slot.${slot}`)} />
        ))}
      </div>
      <div class="bag-row">
        {Array.from({ length: BAG_MAX }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: bag slots are positions
          <Slot key={i} id={player.bag[i]} c={c} label={t('bag.slot.bag', { n: i + 1 })} />
        ))}
      </div>
    </div>
  );
}

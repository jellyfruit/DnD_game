import type { Cartridge } from '../engine/cartridge';
import type { CombatSummary } from '../engine/core';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { ct } from './text';

/** How the encounter ended and what everyone got. */
export function SummaryCard({
  summary,
  cart,
  c,
}: {
  summary: CombatSummary;
  cart: Cartridge;
  c: Ctx;
}) {
  const { stars, gold } = cart.labels;
  const ids = [...new Set([...Object.keys(summary.stars), ...Object.keys(summary.gold)])];
  const itemNames = (list: string[]) =>
    list.map((id) => ct(cart, cart.byId.items[id]?.name ?? id)).join(', ');
  return (
    <div class="summary">
      <h2>{t(`summary.${summary.outcome}`)}</h2>
      {ids.map((id) => (
        <p key={id} class="reward">
          <strong>{c.name(id)}</strong> {stars.icon} {summary.stars[id] ?? 0} {gold.icon}{' '}
          {summary.gold[id] ?? 0}
        </p>
      ))}
      {summary.items.length > 0 && <p>{t('summary.items', { items: itemNames(summary.items) })}</p>}
      {summary.stashed.length > 0 && (
        <p class="hint">{t('summary.stash', { items: itemNames(summary.stashed) })}</p>
      )}
    </div>
  );
}

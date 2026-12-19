import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import { type Ctx, gearText, labelOf, needText, riskOf } from './actions';
import { play } from './audio/sfx';
import { reasonText } from './text';

type Props = { a: AvailableAction; c: Ctx; onRun: (a: AvailableAction) => void };

/** One big action card: icon, name, need and a note; the border shows the risk. Disabled ones show why. */
export function ActionButton({ a, c, onRun }: Props) {
  const { icon, label } = labelOf(a, c);
  const risk = a.enabled && a.need !== undefined ? ` abtn-risk abtn-risk-${riskOf(a.need)}` : '';
  return (
    <button
      type="button"
      class={`abtn abtn-${a.type}${risk}`}
      disabled={!a.enabled}
      onClick={() => {
        play('select');
        onRun(a);
      }}
    >
      <span class="abtn-main">
        <span class="abtn-icon">{icon}</span>
        <span class="abtn-label">{label}</span>
      </span>
      {a.enabled && a.need !== undefined && <span class="need">{needText(a.need)}</span>}
      {a.enabled && a.damage !== undefined && (
        <span class="dmg">
          {t('icon.damage')} {a.damage}
        </span>
      )}
      {a.enabled && a.gear && <span class="gear-change">{gearText(a.gear, c)}</span>}
      {a.enabled && a.cost !== undefined && (
        <span class="cost">
          {c.cart.labels.gold.icon} {a.cost}
        </span>
      )}
      {!a.enabled && <span class="reason">{reasonText(a.reason)}</span>}
    </button>
  );
}

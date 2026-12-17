import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import { type Ctx, labelOf, needText } from './actions';
import { play } from './audio/sfx';
import { reasonText } from './text';

type Props = { a: AvailableAction; c: Ctx; onRun: (a: AvailableAction) => void };

/** One big button for an available action; disabled ones show why. */
export function ActionButton({ a, c, onRun }: Props) {
  const { icon, label, tier } = labelOf(a, c);
  return (
    <button
      type="button"
      class={`abtn abtn-${a.type}${tier ? ` abtn-tier abtn-tier-${tier}` : ''}`}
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
      {!a.enabled && <span class="reason">{reasonText(a.reason)}</span>}
    </button>
  );
}

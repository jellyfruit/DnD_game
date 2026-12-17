import type { Action, DiceMode } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';

/** Switch between digital and real dice (when the engine allows it right now). */
export function DiceToggle({
  mode,
  avail,
  act,
}: {
  mode: DiceMode;
  avail: AvailableAction[];
  act: (a: Action) => unknown;
}) {
  const allowed = avail.some((a) => a.type === 'setDiceMode' && a.enabled);
  const next: DiceMode = mode === 'digital' ? 'manual' : 'digital';
  return (
    <button
      type="button"
      class="btn"
      disabled={!allowed}
      onClick={() => act({ type: 'setDiceMode', mode: next })}
    >
      {t(`dice.now.${mode}`)}
    </button>
  );
}

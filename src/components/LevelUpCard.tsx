import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { nextLevelUp } from '../engine/systems/level';
import { t } from '../i18n/t';
import { ActionButton } from './ActionButton';
import { actionKey, type Ctx } from './actions';
import { ct } from './text';

/** "Player 1 reaches level 2!": +2 max health or +1 to one stat, then full health and energy (C6). */
export function LevelUpCard({
  state,
  avail,
  c,
  onRun,
}: {
  state: GameState;
  avail: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
}) {
  const p = nextLevelUp(state);
  if (!p) return null;
  const { stars } = c.cart.labels;
  return (
    <section class="panel levelup" style={{ '--pc': p.color }}>
      <h2>{t('level.title', { name: p.name, level: p.level + 1 })}</h2>
      <p class="levelup-hint">
        {t('level.hint', { stars: `${stars.icon} ${p.stars}`, label: ct(c.cart, stars.name) })}
      </p>
      <div class="buttons">
        {avail.map((a) => (
          <ActionButton key={actionKey(a)} a={a} c={c} onRun={onRun} />
        ))}
      </div>
    </section>
  );
}

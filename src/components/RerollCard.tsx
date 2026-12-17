import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import { ActionButton } from './ActionButton';
import type { Ctx } from './actions';
import { RollCard } from './FeedView';
import { statLabels } from './text';

/** "Try again?": the failed roll plus the reroll sources and "No thanks". */
export function RerollCard({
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
  const offer = state.rerollOffer;
  if (!offer) return null;
  return (
    <section class="panel reroll">
      <h2>{t('reroll.title')}</h2>
      <RollCard result={offer.result} who={c.name(offer.playerId)} stats={statLabels(c.cart)} />
      <div class="buttons">
        {avail.map((a) => (
          <ActionButton key={`${a.type}-${a.source ?? ''}`} a={a} c={c} onRun={onRun} />
        ))}
      </div>
    </section>
  );
}

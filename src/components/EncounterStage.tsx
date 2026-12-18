import type { Cartridge } from '../engine/cartridge';
import type { GameEvent, GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { cellKey } from '../engine/systems';
import { t } from '../i18n/t';
import { ActionButton } from './ActionButton';
import type { Ctx } from './actions';
import { FeedView } from './FeedView';
import { MonsterCard } from './MonsterCard';
import { SummaryCard } from './SummaryCard';

type Props = {
  cart: Cartridge;
  state: GameState;
  avail: AvailableAction[];
  feed: GameEvent[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
};

/** Monster on top, then the acting player and their buttons, then the feed: the feed grows, so it goes last to keep the buttons in view. */
export function EncounterStage({ cart, state, avail, feed, c, onRun }: Props) {
  const enc = state.encounter;
  if (!enc) return null;
  const buttons = avail.filter((a) => a.type !== 'setDiceMode' && a.type !== 'submitRoll');
  const list = (
    <div class="buttons">
      {buttons.map((a) => (
        <ActionButton
          key={`${a.type}-${a.targetId ?? ''}-${a.itemId ?? ''}`}
          a={a}
          c={c}
          onRun={onRun}
        />
      ))}
    </div>
  );
  if (enc.summary) {
    return (
      <section class="stage">
        <SummaryCard summary={enc.summary} cart={cart} c={c} />
        {list}
        <FeedView feed={feed} c={c} />
      </section>
    );
  }
  const tile = state.map.tiles[cellKey(enc.cell)];
  const actor = state.players.find(
    (p) => p.id === (enc.queue[0] ?? state.players[state.turn.current]?.id),
  );
  if (enc.event) {
    return (
      <section class="stage">
        <p class="narration big">{tile?.narration ? (cart.text.en?.[tile.narration] ?? '') : ''}</p>
        {list}
        <FeedView feed={feed} c={c} />
      </section>
    );
  }
  return (
    <section class="stage">
      <MonsterCard cart={cart} state={state} c={c} />
      <div class="actor" style={{ borderColor: actor?.color }}>
        <strong>{t('stage.yourMove', { name: actor?.name ?? '' })}</strong>
      </div>
      {list}
      <FeedView feed={feed} c={c} />
    </section>
  );
}

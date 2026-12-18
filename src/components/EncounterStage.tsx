import type { Cartridge } from '../engine/cartridge';
import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { cellKey } from '../engine/systems';
import { t } from '../i18n/t';
import { ActionTray } from './ActionTray';
import type { Ctx } from './actions';
import { MonsterCard } from './MonsterCard';
import { SummaryCard } from './SummaryCard';
import { trayActions } from './tray';

type Props = {
  cart: Cartridge;
  state: GameState;
  c: Ctx;
};

/** What the fight is about: summary, event narration, or the monster and whose move it is. The buttons live in the tray (FightTray). */
export function EncounterStage({ cart, state, c }: Props) {
  const enc = state.encounter;
  if (!enc) return null;
  if (enc.summary) {
    return (
      <section class="stage">
        <SummaryCard summary={enc.summary} cart={cart} c={c} />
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
      </section>
    );
  }
  return (
    <section class="stage">
      <MonsterCard cart={cart} state={state} c={c} />
      <div class="actor" style={{ borderColor: actor?.color }}>
        <strong>{t('stage.yourMove', { name: actor?.name ?? '' })}</strong>
      </div>
    </section>
  );
}

/** The fight tray: the acting player's buttons, items behind one Items button. */
export function FightTray({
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
  const enc = state.encounter;
  const actor = state.players.find(
    (p) => p.id === (enc?.queue[0] ?? state.players[state.turn.current]?.id),
  );
  const { main, items } = trayActions(avail, 'fight');
  return (
    <ActionTray
      player={actor}
      hint={enc?.summary ? undefined : t('tray.hint.fight')}
      main={main}
      items={items}
      c={c}
      onRun={onRun}
    />
  );
}

import type { Cartridge } from '../engine/cartridge';
import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { cellKey } from '../engine/systems';
import { t } from '../i18n/t';
import { ActionButton } from './ActionButton';
import { actionKey, type Ctx } from './actions';
import { MonsterCard } from './MonsterCard';
import { SummaryCard } from './SummaryCard';

type Props = {
  cart: Cartridge;
  state: GameState;
  c: Ctx;
};

/** What the fight is about: summary, event narration, or the monster and whose move it is. The buttons live in the tray (FightButtons). */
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

/** The encounter's action buttons, shown in the tray. */
export function FightButtons({
  avail,
  c,
  onRun,
}: {
  avail: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
}) {
  const buttons = avail.filter((a) => a.type !== 'setDiceMode' && a.type !== 'submitRoll');
  return (
    <div class="buttons">
      {buttons.map((a) => (
        <ActionButton key={actionKey(a)} a={a} c={c} onRun={onRun} />
      ))}
    </div>
  );
}

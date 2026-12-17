import type { Cartridge } from '../engine/cartridge';
import type { GameState } from '../engine/core';
import { t } from '../i18n/t';

export function EndScreen({
  cart,
  state,
  onNew,
}: {
  cart: Cartridge;
  state: GameState;
  onNew: () => void;
}) {
  const won = state.phase === 'VICTORY';
  return (
    <section class={`panel end ${won ? 'end-win' : 'end-lose'}`}>
      <h1>{t(won ? 'end.victory' : 'end.defeat')}</h1>
      <p>{t(won ? 'end.victoryText' : 'end.defeatText')}</p>
      {state.players.map((p) => (
        <p key={p.id}>
          <strong>{p.name}</strong> {cart.labels.stars.icon} {p.stars} {cart.labels.gold.icon}{' '}
          {p.gold}
        </p>
      ))}
      <button type="button" class="btn btn-primary" onClick={onNew}>
        {t('end.again')}
      </button>
    </section>
  );
}

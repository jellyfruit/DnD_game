import type { Cartridge } from '../engine/cartridge';
import type { GameState, Player } from '../engine/core';
import { t } from '../i18n/t';
import { contrastOn } from './colour';
import { Hearts } from './Hearts';
import { ct } from './text';

const MOMENTUM_MAX = 2;

const initialOf = (name: string): string => [...name.trim()][0]?.toUpperCase() ?? '?';

/** Energy, momentum, stars and gold: on the active card only (D5). */
function Extras({ p, cart }: { p: Player; cart: Cartridge }) {
  const { energy, stars, gold } = cart.labels;
  const energyLabel = ct(cart, energy.name);
  return (
    <div class="pcard-extras">
      <span
        class="pcard-energy"
        role="img"
        aria-label={t('hearts.aria', { n: p.energy, max: p.maxEnergy, label: energyLabel })}
      >
        <span aria-hidden="true">{energy.icon}</span>
        {Array.from({ length: p.maxEnergy }, (_, i) => (
          <span key={i} class={`edot ${i < p.energy ? 'edot-on' : ''}`} />
        ))}
      </span>
      <span class="momentum" title={t('bar.momentum')}>
        {Array.from({ length: MOMENTUM_MAX }, (_, i) => (
          <span key={i} class={`mdot ${i < p.momentum ? 'mdot-on' : ''}`} />
        ))}
      </span>
      <small class="pcard-loot">
        {stars.icon} {p.stars} {gold.icon} {p.gold}
      </small>
    </div>
  );
}

/** A portrait card: colour circle with the initial, name and hearts. The active one is big, glows and says "Your turn!". */
function Card({ p, cart, active }: { p: Player; cart: Cartridge; active: boolean }) {
  const { health } = cart.labels;
  return (
    <div
      class={`pcard ${active ? 'pcard-active' : ''} ${p.ko ? 'pcard-ko' : ''}`}
      style={{ '--pc': p.color }}
    >
      <div class="pcard-head">
        <span
          class="pcard-avatar"
          style={{ background: p.color, color: contrastOn(p.color) }}
          aria-hidden="true"
        >
          {initialOf(p.name)}
        </span>
        <strong class="pcard-name">{p.name}</strong>
        <span class="pcard-life" aria-hidden="true">
          {health.icon} {p.health}
        </span>
      </div>
      {active && <span class="pcard-turn">{t('bar.yourTurn')}</span>}
      {p.ko && (
        <span class="ko" role="img" aria-label={t('bar.ko', { n: p.ko.turnsRemaining })}>
          {t('bar.koShort', { n: p.ko.turnsRemaining })}
        </span>
      )}
      <Hearts icon={health.icon} label={ct(cart, health.name)} value={p.health} max={p.maxHealth} />
      {active && <Extras p={p} cart={cart} />}
    </div>
  );
}

export function PartyBar({ state, cart }: { state: GameState; cart: Cartridge }) {
  const active = state.players[state.turn.current];
  return (
    <header class="party">
      {active && (
        <div
          class="turn-band"
          style={{ background: active.color, color: contrastOn(active.color) }}
          aria-live="polite"
        >
          <strong class="turn-band-name">{t('band.turn', { name: active.name })}</strong>
          <span class="turn-band-round">{t('band.round', { n: state.turn.round })}</span>
        </div>
      )}
      <div class="party-cards">
        {state.players.map((p, i) => (
          <Card key={p.id} p={p} cart={cart} active={i === state.turn.current} />
        ))}
      </div>
    </header>
  );
}

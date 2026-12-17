import type { Cartridge } from '../engine/cartridge';
import type { GameState, Player } from '../engine/core';
import { t } from '../i18n/t';
import { Meter } from './Meter';
import { ct } from './text';

const MOMENTUM_MAX = 2;

function Pill({ p, cart, active }: { p: Player; cart: Cartridge; active: boolean }) {
  const { health, energy, stars, gold } = cart.labels;
  return (
    <div
      class={`pill ${active ? 'pill-active' : ''} ${p.ko ? 'pill-ko' : ''}`}
      style={{ borderColor: p.color }}
    >
      <div class="pill-head">
        <span class="dot" style={{ background: p.color }} />
        <strong class="pill-name">{p.name}</strong>
        {p.ko && <span class="ko">{t('bar.ko', { n: p.ko.turnsRemaining })}</span>}
        <span class="momentum" title={t('bar.momentum')}>
          {Array.from({ length: MOMENTUM_MAX }, (_, i) => (
            <span key={i} class={`mdot ${i < p.momentum ? 'mdot-on' : ''}`} />
          ))}
        </span>
      </div>
      <Meter
        icon={health.icon}
        label={ct(cart, health.name)}
        value={p.health}
        max={p.maxHealth}
        kind="health"
      />
      <Meter
        icon={energy.icon}
        label={ct(cart, energy.name)}
        value={p.energy}
        max={p.maxEnergy}
        kind="energy"
      />
      <small class="pill-loot">
        {stars.icon} {p.stars} {gold.icon} {p.gold}
      </small>
    </div>
  );
}

export function PartyBar({ state, cart }: { state: GameState; cart: Cartridge }) {
  return (
    <header class="party">
      <div class="party-pills">
        {state.players.map((p, i) => (
          <Pill key={p.id} p={p} cart={cart} active={i === state.turn.current} />
        ))}
      </div>
      <div class="party-turn">
        {t('bar.turn', {
          name: state.players[state.turn.current]?.name ?? '',
          round: state.turn.round,
        })}
      </div>
    </header>
  );
}

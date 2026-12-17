import type { Cartridge } from '../engine/cartridge';
import { type Action, PLAYER_COLORS, type SetupSlot, type Stats } from '../engine/core';
import { t } from '../i18n/t';
import { ct } from './text';

type Props = {
  cart: Cartridge;
  index: number;
  slot: SetupSlot;
  others: SetupSlot[];
  draft: Stats | null;
  act: (a: Action) => unknown;
  onStats: (index: number, stats: Stats) => void;
};

const MIN = 1;
const MAX = 4;
const TOTAL = 8;

export function SlotEditor({ cart, index, slot, others, draft, act, onStats }: Props) {
  const stats = draft ?? slot.stats;
  const sum = stats ? stats.reduce((a, b) => a + b, 0) : 0;
  const taken = others.map((s) => s.color);
  const bump = (i: number, d: number) => {
    if (!stats) return;
    const next = [...stats] as Stats;
    next[i] = Math.min(MAX, Math.max(MIN, (next[i] ?? MIN) + d));
    onStats(index, next);
  };
  return (
    <section class="slot" style={{ borderColor: slot.color ?? 'transparent' }}>
      <h3>{t('setup.player', { n: index + 1 })}</h3>
      <input
        class="name-input"
        type="text"
        maxLength={16}
        value={slot.name}
        placeholder={t('setup.namePlaceholder', { n: index + 1 })}
        aria-label={t('setup.name')}
        onInput={(e) => act({ type: 'setSlot', index, name: e.currentTarget.value })}
      />
      <div class="row">
        {PLAYER_COLORS.map((color) => (
          <button
            type="button"
            key={color}
            class={`swatch ${slot.color === color ? 'on' : ''}`}
            style={{ background: color }}
            disabled={taken.includes(color)}
            aria-label={color}
            aria-pressed={slot.color === color}
            onClick={() => act({ type: 'setSlot', index, color })}
          />
        ))}
      </div>
      <p class="hint">{t('setup.race')}</p>
      <div class="row">
        {cart.races.map((r) => (
          <button
            type="button"
            key={r.id}
            class={`choice ${slot.raceId === r.id ? 'on' : ''}`}
            onClick={() => act({ type: 'setSlot', index, raceId: r.id })}
          >
            <span class="choice-icon">{r.icon}</span>
            {ct(cart, r.name)}
          </button>
        ))}
      </div>
      <p class="hint">{t('setup.archetype')}</p>
      <div class="row">
        {cart.archetypes.map((a) => (
          <button
            type="button"
            key={a.id}
            class={`choice ${slot.archetypeId === a.id ? 'on' : ''}`}
            onClick={() => {
              act({ type: 'setSlot', index, archetypeId: a.id });
              onStats(index, [...a.stats] as Stats);
            }}
          >
            <span class="choice-icon">{a.icon}</span>
            {ct(cart, a.name)}
          </button>
        ))}
      </div>
      {stats && (
        <div class="stats">
          {cart.labels.stats.map((s, i) => (
            <div class="stat" key={s.name}>
              <span class="stat-name">
                {s.icon} {ct(cart, s.name)}
              </span>
              <button type="button" class="step" aria-label="-" onClick={() => bump(i, -1)}>
                −
              </button>
              <strong class="stat-val">{stats[i]}</strong>
              <button type="button" class="step" aria-label="+" onClick={() => bump(i, 1)}>
                +
              </button>
            </div>
          ))}
          <p class={sum === TOTAL ? 'hint' : 'hint warn'}>
            {t('setup.sum', { sum, total: TOTAL })}
          </p>
        </div>
      )}
    </section>
  );
}

import { useState } from 'preact/hooks';
import type { Cartridge } from '../engine/cartridge';
import type { Action, GameState, Stats } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import type { DicePref } from './prefs';
import { SlotEditor } from './SlotEditor';
import { ct, reasonText } from './text';

type Props = {
  cart: Cartridge;
  state: GameState;
  avail: AvailableAction[];
  act: (a: Action) => unknown;
  dice: DicePref;
  onDice: (p: DicePref) => void;
};

const COUNTS = [1, 2, 3, 4] as const;
const TOTAL = 8;
const sum = (s: Stats) => s.reduce((a, b) => a + b, 0);

export function SetupScreen({ cart, state, avail, act, dice, onDice }: Props) {
  const slots = state.setup ?? [];
  // Stats being edited that do not add up yet; the engine only ever sees valid sets.
  const [drafts, setDrafts] = useState<Record<number, Stats>>({});
  const onStats = (index: number, stats: Stats) => {
    if (sum(stats) === TOTAL) {
      act({ type: 'setStats', index, stats });
      setDrafts(({ [index]: _gone, ...rest }) => rest);
    } else {
      setDrafts((d) => ({ ...d, [index]: stats }));
    }
  };
  const start = avail.find((a) => a.type === 'startAdventure');
  const badStats = Object.keys(drafts).length > 0;
  const reason = badStats ? t('setup.statsBad', { total: TOTAL }) : reasonText(start?.reason);
  const canStart = !!start?.enabled && !badStats;
  const begin = () => {
    slots.forEach((s, index) => {
      if (!s.name.trim())
        act({ type: 'setSlot', index, name: t('setup.namePlaceholder', { n: index + 1 }) });
    });
    act({ type: 'startAdventure' });
  };
  return (
    <main class="setup">
      <h1>{ct(cart, cart.manifest.title)}</h1>
      <div class="row">
        <span class="hint">{t('setup.count')}</span>
        {COUNTS.map((count) => (
          <button
            type="button"
            key={count}
            class={`choice ${slots.length === count ? 'on' : ''}`}
            onClick={() => {
              setDrafts({});
              act({ type: 'setPlayerCount', count });
            }}
          >
            {count}
          </button>
        ))}
      </div>
      <div class="slots">
        {slots.map((slot, i) => (
          <SlotEditor
            key={i}
            cart={cart}
            index={i}
            slot={slot}
            others={slots.filter((_, j) => j !== i)}
            draft={drafts[i] ?? null}
            act={act}
            onStats={onStats}
          />
        ))}
      </div>
      <div class="row">
        <span class="hint">{t('setup.dice')}</span>
        {(['spin', 'real'] as const).map((p) => (
          <button
            type="button"
            key={p}
            class={`choice ${dice === p ? 'on' : ''}`}
            onClick={() => onDice(p)}
          >
            {t(`dice.${p}`)}
          </button>
        ))}
      </div>
      <button type="button" class="btn btn-primary start" disabled={!canStart} onClick={begin}>
        {t('setup.start')}
      </button>
      {!canStart && <p class="reason">{reason}</p>}
    </main>
  );
}

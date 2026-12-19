import type { Cartridge } from '../engine/cartridge';
import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import { ActionTray } from './ActionTray';
import type { Ctx } from './actions';
import { HeroCard } from './FightStage';
import { HeroFigure } from './HeroFigure';
import { ct } from './text';
import { trayActions } from './tray';

type StageProps = { cart: Cartridge; state: GameState };

/** The camp screen in the stage area (C9): the camp, the resting player and their card with gold. */
export function CampStage({ cart, state }: StageProps) {
  const p = state.players[state.turn.current];
  if (!p) return null;
  const { gold } = cart.labels;
  return (
    <section class="fstage cstage" aria-label={t('camp.title')}>
      <div class="ncard cstage-card">
        <strong class="ncard-name">{t('camp.title')}</strong>
        <span
          class="cstage-gold"
          role="img"
          aria-label={t('camp.goldAria', { n: p.gold, label: ct(cart, gold.name) })}
        >
          <span aria-hidden="true">
            {gold.icon} {p.gold}
          </span>
        </span>
      </div>
      <div class="fstage-foe">
        <span class="fstage-foe-icon" aria-hidden="true">
          {t('icon.camp')}
        </span>
        <span class="fstage-platform" />
      </div>
      <div class="fstage-hero">
        <HeroFigure name={p.name} color={p.color} />
      </div>
      <HeroCard p={p} cart={cart} />
    </section>
  );
}

type TrayProps = {
  state: GameState;
  avail: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
};

/** The tray in the camp: the two rests, the Shop (with their gold cost), the Stash and Back to the map. */
export function CampTray({ state, avail, c, onRun }: TrayProps) {
  const { main, items, shop, stash, gear, give } = trayActions(avail, 'explore');
  return (
    <ActionTray
      player={state.players[state.turn.current]}
      hint={t('tray.hint.camp')}
      main={main}
      items={items}
      shop={shop}
      stash={stash}
      gear={gear}
      give={give}
      c={c}
      onRun={onRun}
    />
  );
}

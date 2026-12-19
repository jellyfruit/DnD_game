import type { Cartridge } from '../engine/cartridge';
import type { GameState, Player } from '../engine/core';
import { cellKey } from '../engine/systems';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { Hearts } from './Hearts';
import { HeroFigure } from './HeroFigure';
import { fightOf, MonsterCard } from './MonsterCard';
import { PuzzleCard } from './PuzzleCard';
import { ct } from './text';
import type { Zoom } from './zoom';

type Props = {
  cart: Cartridge;
  state: GameState;
  c: Ctx;
  zoom: Zoom;
  onZoomEnd: () => void;
};

/** The active player's card on the stage: name, "Your turn!", hearts and energy. */
export function HeroCard({ p, cart }: { p: Player; cart: Cartridge }) {
  const { health, energy } = cart.labels;
  return (
    <div class="hcard" style={{ '--pc': p.color }}>
      <div class="hcard-head">
        <strong class="hcard-name">{p.name}</strong>
        <span class="pcard-turn">{t('bar.yourTurn')}</span>
      </div>
      <Hearts icon={health.icon} label={ct(cart, health.name)} value={p.health} max={p.maxHealth} />
      <span
        class="pcard-energy"
        role="img"
        aria-label={t('hearts.aria', {
          n: p.energy,
          max: p.maxEnergy,
          label: ct(cart, energy.name),
        })}
      >
        <span aria-hidden="true">{energy.icon}</span>
        {Array.from({ length: p.maxEnergy }, (_, i) => (
          <span key={i} class={`edot ${i < p.energy ? 'edot-on' : ''}`} />
        ))}
      </span>
    </div>
  );
}

/** The SPEC 9.2 Action Stage: name card top left, the monster (or event) big top right, the player from behind bottom left, their card bottom right. */
export function FightStage({ cart, state, c, zoom, onZoomEnd }: Props) {
  const enc = state.encounter;
  if (!enc) return null;
  const fight = fightOf(cart, state);
  const actor = state.players.find(
    (p) => p.id === (enc.queue[0] ?? state.players[state.turn.current]?.id),
  );
  const kind = cart.byId.encounters[enc.encounterId]?.kind ?? 'event';
  const tile = state.map.tiles[cellKey(enc.cell)];
  const { width, height } = cart.manifest.map;
  const zooming = zoom?.dir === 'in';
  return (
    <section
      class={`fstage ${zooming ? 'zoom-in' : ''}`}
      style={{
        '--zc': enc.cell.col,
        '--zr': enc.cell.row,
        '--cols': width,
        '--rows': height,
      }}
      onAnimationEnd={(e) => {
        if (e.animationName === 'zoom-in') onZoomEnd();
      }}
    >
      {fight ? (
        <MonsterCard cart={cart} state={state} c={c} />
      ) : enc.puzzle ? (
        <PuzzleCard state={state} c={c} />
      ) : (
        <div class="ncard">
          <p class="narration">{tile?.narration ? (cart.text.en?.[tile.narration] ?? '') : ''}</p>
        </div>
      )}
      <div class="fstage-foe">
        <span class="fstage-foe-icon" aria-hidden="true">
          {fight ? fight.data.icon : t(`icon.${kind}`)}
        </span>
        <span class="fstage-platform" />
      </div>
      {actor && (
        <>
          <div class="fstage-hero">
            <HeroFigure name={actor.name} color={actor.color} />
          </div>
          <HeroCard p={actor} cart={cart} />
        </>
      )}
    </section>
  );
}

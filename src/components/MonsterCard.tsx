import type { Cartridge } from '../engine/cartridge';
import type { GameState } from '../engine/core';
import { cellKey } from '../engine/systems';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { Hearts } from './Hearts';
import { intentView } from './intent';
import { ct } from './text';

/** The fight's monster data, its live state and the tile, or null when there is no monster fight. */
export function fightOf(cart: Cartridge, state: GameState) {
  const enc = state.encounter;
  const tile = enc && state.map.tiles[cellKey(enc.cell)];
  const data = enc && cart.byId.monsters[cart.byId.encounters[enc.encounterId]?.ref ?? ''];
  if (!enc || !tile || !data) return null;
  return { enc, tile, data, monster: tile.monster };
}

/** The monster's intro line for the story (one per tile, picked by position). */
export function fightIntro(cart: Cartridge, state: GameState): string | null {
  const fight = fightOf(cart, state);
  if (!fight || fight.enc.summary) return null;
  const intro = fight.data.narration.intro;
  const key = intro[(fight.enc.cell.row * 7 + fight.enc.cell.col) % intro.length];
  return key ? ct(cart, key) : null;
}

/** The monster's name card: name, hearts and the next move (icon, amount, target player's colour and name). */
export function MonsterCard({ cart, state, c }: { cart: Cartridge; state: GameState; c: Ctx }) {
  const fight = fightOf(cart, state);
  if (!fight) return null;
  const { data, monster } = fight;
  const name = <strong class="ncard-name">{ct(cart, data.name)}</strong>;
  if (!monster) return <div class="ncard">{name}</div>;
  const next = intentView(monster, data);
  const target = state.players.find((p) => p.id === next.targetId);
  const sign = next.type === 'heal' ? '+' : '−';
  return (
    <div class="ncard">
      <div class="ncard-head">
        {name}
        <Hearts
          icon={cart.labels.health.icon}
          label={ct(cart, cart.labels.health.name)}
          value={monster.health}
          max={monster.maxHealth}
        />
      </div>
      <p class="ncard-next">
        <span class="ncard-label">{t('stage.next')}</span>
        <span class="intent-icon" aria-hidden="true">
          {t(`icon.intent.${next.type}`)}
        </span>
        <span class="intent-type">{t(`intent.${next.type}`)}</span>
        {next.amount !== undefined && (
          <span class="intent-amount">
            {sign}
            {next.amount}
          </span>
        )}
        {target && (
          <span class="intent-target">
            <span class="dot" style={{ background: target.color }} aria-hidden="true" />
            {c.name(target.id)}
          </span>
        )}
        {next.stunned && (
          <span class="intent-stunned">
            {t('icon.stunned')} {t('stage.stunned')}
          </span>
        )}
      </p>
      {next.text && <p class="ncard-text">{ct(cart, next.text)}</p>}
    </div>
  );
}

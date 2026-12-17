import type { Cartridge } from '../engine/cartridge';
import type { GameState } from '../engine/core';
import { cellKey } from '../engine/systems';
import { currentIntent } from '../engine/systems/monster';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { Meter } from './Meter';
import { ct } from './text';

/** The monster of the running fight: health, telegraphed intent and who it aims at. */
export function MonsterCard({ cart, state, c }: { cart: Cartridge; state: GameState; c: Ctx }) {
  const enc = state.encounter;
  const tile = enc && state.map.tiles[cellKey(enc.cell)];
  const data = enc && cart.byId.monsters[cart.byId.encounters[enc.encounterId]?.ref ?? ''];
  const monster = tile?.monster;
  if (!enc || !tile || !data) return null;
  const intro = data.narration.intro;
  const introKey = intro[(enc.cell.row * 7 + enc.cell.col) % intro.length] ?? '';
  if (!monster) {
    return (
      <div class="monster">
        <span class="monster-icon">{data.icon}</span>
        <strong>{ct(cart, data.name)}</strong>
        <p class="narration">{ct(cart, introKey)}</p>
      </div>
    );
  }
  const intent = currentIntent(monster, data);
  const target = c.name(monster.targetId);
  return (
    <div class="monster">
      <div class="monster-head">
        <span class="monster-icon">{data.icon}</span>
        <strong class="monster-name">{ct(cart, data.name)}</strong>
        <Meter
          icon={cart.labels.health.icon}
          label={ct(cart, cart.labels.health.name)}
          value={monster.health}
          max={monster.maxHealth}
          kind="monster"
        />
      </div>
      <p class="narration">{ct(cart, introKey)}</p>
      <p class="intent">
        <span class="intent-type">{t(`intent.${intent.type}`)}</span>{' '}
        {intent.text ? ct(cart, intent.text) : t('stage.heavy', { n: intent.amount ?? 0 })}
        {target && <span class="intent-target"> {t('stage.aims', { name: target })}</span>}
        {monster.stunned && <span class="intent-target"> {t('stage.stunned')}</span>}
      </p>
    </div>
  );
}

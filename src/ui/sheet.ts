import {
  armorClass,
  attackBonus,
  mod,
  passivePerception,
  prof,
  saveBonus,
  hasSave,
  skillBonus,
  skillList,
  spellAbility,
  spellSaveDc,
  MAX_ITEMS,
  MAX_RELICS,
  STARS_PER_INSPIRATION,
  weaponDice,
} from '../engine/character';
import { ABILITY_ICON } from '../engine/checks';
import { CONTENT, getArmor, getBackground, getClass, getItem, getSpecies, getSpell, getWeapon } from '../engine/data';
import { ABILITIES, type Hero } from '../engine/types';
import { t } from '../i18n';
import { esc, hearts } from './html';

const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

function abilityBox(hero: Hero, a: (typeof ABILITIES)[number]): string {
  const m = mod(hero, a);
  return `
  <div class="ab" title="${t(`stat.${a}`)}: ${hero.abilities[a]}${hasSave(hero, a) ? ' ' + t('sheet.saves') : ''}">
    <div class="ab-name">${ABILITY_ICON[a]} ${t(`stat.${a}`).slice(0, 3).toUpperCase()}</div>
    <div class="ab-mod">${sign(m)}</div>
    <small>${hasSave(hero, a) ? '🛡️ ' + sign(saveBonus(hero, a)) : ''}</small>
  </div>`;
}

/** Optional editable parts, used by the party builder. */
export interface SheetSlots {
  /** Replaces the hint under the portrait (e.g. species, class and background pickers). */
  portrait?: string;
  /** Replaces the name text in the banner (e.g. a name input). */
  name?: string;
  /** Extra content under the weapon table (e.g. a weapon picker). */
  weapons?: string;
}

export function characterSheet(hero: Hero, editable: boolean): string {
  return `
  <div class="overlay"><div class="dialog sheet" role="dialog" aria-label="${t('sheet.title', { hero: esc(hero.name) })}">
    <button class="btn small ghost sheet-close" data-act="close-sheet" aria-label="${t('sheet.close')}">✕</button>
    ${sheetBody(hero)}
    ${editable ? '' : `<p class="sheet-foot">${t('sheet.readOnly')}</p>`}
  </div></div>`;
}

/** The sheet itself (portrait, banner, abilities, cards), without the pop-up around it. */
export function sheetBody(hero: Hero, slots: SheetSlots = {}): string {
  const species = getSpecies(hero.speciesId);
  const cls = getClass(hero.classId);
  const bg = getBackground(hero.backgroundId);
  const feature = cls.feature;

  const weaponRows = hero.weapons
    .map((id) => {
      const w = getWeapon(id);
      return `<tr><td>${w.emoji} ${w.name}</td><td>${sign(attackBonus(hero, w))}</td><td>${weaponDice(hero, w)}</td><td>${t(`dmg.${w.damageType}`)}</td></tr>`;
    })
    .join('');
  const gearRows = [
    hero.armorId ? `<tr><td>${getArmor(hero.armorId).emoji} ${getArmor(hero.armorId).name}</td><td colspan="3">AC ${getArmor(hero.armorId).ac}</td></tr>` : `<tr class="empty"><td colspan="4">${t('sheet.noArmor')}</td></tr>`,
    hero.shield ? `<tr><td>🛡️ ${t('sheet.shield')}</td><td colspan="3">AC +2</td></tr>` : '',
  ].join('');
  const itemSlots = Array.from({ length: MAX_ITEMS }, (_, i) => {
    const id = hero.items[i];
    if (!id) return `<div class="slot empty">${t('sheet.emptySlot')}</div>`;
    const item = getItem(id);
    return `<div class="slot" title="${esc(item.desc)}"><span>${item.emoji}</span>${item.name}</div>`;
  }).join('');
  const spells = [...(cls.cantrip ? [cls.cantrip] : []), ...cls.spells]
    .map((id) => {
      const s = getSpell(id);
      return `<li title="${esc(s.desc)}">${s.emoji} <b>${t(`spell.${id}`)}</b>${s.cantrip ? ` <small>(${t('sheet.cantrip')})</small>` : ''}<br><small>${esc(s.desc)}</small></li>`;
    })
    .join('');
  const featureUses = feature && !feature.passive ? `${'●'.repeat(hero.uses.feature ?? 0)}${'○'.repeat(Math.max(0, feature.uses - (hero.uses.feature ?? 0)))}` : t('sheet.passive');
  const traitsText = `<p class="good-line">👍 <b>${species.name}</b>: ${esc(species.desc)}</p>`;

  return `
    <div class="sheet-top">
      <div class="frame portrait">
        <div class="portrait-art">${species.emoji}${cls.emoji}</div>
        ${slots.portrait ?? `<div class="portrait-note">${t('sheet.portraitSoon')}</div>`}
      </div>
      <div class="sheet-right">
        <div class="frame banner">
          <div class="diamond big"><span>${hero.level}</span></div>
          <div class="banner-text">
            ${slots.name ?? `<div class="sheet-name">${esc(hero.name)}</div>`}
            <div class="sheet-sub">${species.name} · ${cls.name} · ${bg.emoji} ${bg.name} · ${t('sheet.level', { n: hero.level })}</div>
          </div>
        </div>
        <div class="frame vitals">
          <div><div class="frame-label">${t('sheet.hearts')}</div>${hearts(hero)}</div>
          <div class="vitals-right">
            <span title="${t('sheet.ac')}">🛡️ AC ${armorClass(hero)}</span>
            <span title="${t('sheet.inspiration')}">${hero.inspiration ? '✨' : '▫️'} ${t('sheet.inspiration')}</span>
            <span title="${t('sheet.starsHelp', { n: STARS_PER_INSPIRATION })}">⭐ ${hero.stars}/${STARS_PER_INSPIRATION}</span>
            <span>🪙 ${hero.gold}</span>
            ${cls.slots ? `<span title="${t('sheet.slots')}">🔮 ${'●'.repeat(hero.slots)}${'○'.repeat(Math.max(0, cls.slots - hero.slots))}</span>` : ''}
          </div>
        </div>
        <div class="ability-row">${ABILITIES.map((a) => abilityBox(hero, a)).join('')}</div>
        <p class="tiny muted">${t('sheet.prof')} ${sign(prof(hero))} · ${t('sheet.passivePerception')} ${passivePerception(hero)}${cls.spellAbility ? ` · ${t('sheet.spells')} DC ${spellSaveDc(hero)} (${t(`stat.${spellAbility(hero)}`)})` : ''}</p>
      </div>
    </div>
    <div class="sheet-bottom">
      <div class="frame">
        <div class="frame-label center">${t('sheet.skills')}</div>
        <p>${skillList(hero).map((s) => `<span class="badge" title="${t(`stat.${'str'}`)}">${t(`skill.${s}`)} ${sign(skillBonus(hero, s))}</span>`).join('')}</p>
        ${traitsText}
      </div>
      <div class="frame">
        <div class="frame-label center">${t('sheet.features')}</div>
        ${feature ? `<p><b>${feature.name}</b> <span class="uses-dots">${featureUses}</span><br><small>${esc(feature.desc)}</small></p>` : ''}
        ${spells ? `<ul class="spell-list">${spells}</ul>` : ''}
        ${!feature && !spells ? `<p class="muted-line"><small>${esc(cls.desc)}</small></p>` : ''}
        <p class="muted-line"><small>${t('sheet.moreSkills')}</small></p>
      </div>
      <div class="frame">
        <div class="frame-label center">${t('sheet.backpack')}</div>
        <table class="weapons">
          <tr><th>${t('sheet.weapon')}</th><th>${t('sheet.attack')}</th><th>${t('sheet.dmg')}</th><th>${t('sheet.type')}</th></tr>
          ${weaponRows}
          ${gearRows}
        </table>
        ${slots.weapons ?? ''}
        <div class="slots">${itemSlots}</div>
        <div class="frame-label center">${t('sheet.relics')}</div>
        <div class="slots">${Array.from({ length: MAX_RELICS }, (_, i) => {
          const id = hero.relics?.[i];
          const r = id ? CONTENT.relics.find((x) => x.id === id) : undefined;
          return r ? `<div class="slot" title="${esc(r.desc)}"><span>${r.emoji}</span>${esc(r.name)}</div>` : `<div class="slot empty">${t('sheet.emptySlot')}</div>`;
        }).join('')}</div>
        <button class="secret" type="button">
          <span class="secret-cover">🔒 ${t('sheet.secretHold')}</span>
          <span class="secret-text">${t('sheet.secretNone')}</span>
        </button>
      </div>
    </div>`;
}

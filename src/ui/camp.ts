import { badgesOf, chapterMonsters, friendList, foundRelics, mastery, metMonsters } from '../engine/collection';
import { isFinished, shopItems, canBuy, spareRelics, type Campaign } from '../engine/campaign';
import { MAX_RELICS, armorClass, isUp } from '../engine/character';
import type { LevelUpResult } from '../engine/character';
import { CONTENT, getClass, getItem, getMonster, getRelic, getSpecies } from '../engine/data';
import { chapterOf } from '../engine/dungeon';
import type { Library } from '../engine/library';
import type { Hero } from '../engine/types';
import { has, t } from '../i18n';
import { esc, heroColor, hearts } from './html';
import { sheetBody } from './sheet';

export type CampView = 'camp' | 'shop' | 'book';
export type HeroTab = 'pack' | 'sheet' | 'badges';
export type BookPage = 'monsters' | 'relics' | 'friends' | 'badges';

/** Everything the camp screens need to draw. The game state in app.ts fills this in. */
export interface CampUi {
  campaign: Campaign;
  view: CampView;
  selected: string | null;
  tab: HeroTab;
  bookPage: BookPage;
  ups: { hero: Hero; result: LevelUpResult }[];
  /** A new-rule card (already drawn), shown under the fire. */
  cardHtml: string;
  flash: string | null;
  library: Library;
  /** Gift box already opened (the first relic of campaign.relicsNew is showing). */
  unboxOpen: boolean;
  /** Training grounds: chapter tab and chosen monster. */
  trainChapter: number;
  trainMonster: string | null;
}

const seatColor = (c: Campaign, h: Hero) => heroColor(c.party.findIndex((x) => x.id === h.id));
const avatar = (h: Hero) => `${getSpecies(h.speciesId).emoji}${getClass(h.classId).emoji}`;

function relicChip(id: string): string {
  const r = getRelic(id);
  return `<span class="relic-chip" title="${esc(`${r.name}: ${r.desc}`)}">${r.emoji}</span>`;
}

// ---------------------------------------------------------------- the camp itself

function seat(c: Campaign, h: Hero, ui: CampUi): string {
  const color = seatColor(c, h);
  const up = ui.ups.some((u) => u.hero.id === h.id);
  const worn = h.relics ?? [];
  const slots = Array.from({ length: MAX_RELICS }, (_, i) => (worn[i] ? relicChip(worn[i]) : `<span class="relic-chip empty">·</span>`)).join('');
  return `
  <button class="seat ${ui.selected === h.id ? 'on' : ''} ${isUp(h) ? '' : 'down'}" style="--hero:${color}" data-act="camp-hero" data-v="${h.id}" aria-label="${esc(h.name)}">
    ${up ? `<span class="levelup-tag">⬆️ ${t('camp.levelUpTag')}</span>` : ''}
    <span class="seat-avatar">${avatar(h)}</span>
    <span class="seat-name">${esc(h.name)}</span>
    <span class="seat-sub">${t('sheet.level', { n: h.level })} · ${getClass(h.classId).name}</span>
    ${hearts(h)}
    <span class="seat-relics">${slots}</span>
  </button>`;
}

function fireScene(ui: CampUi): string {
  const c = ui.campaign;
  const seats = c.party.map((h) => seat(c, h, ui));
  // Heroes sit in an arc: the outer two a little closer to us, the inner ones further back, with the fire in the middle.
  const mid = Math.ceil(seats.length / 2);
  const left = seats.slice(0, mid).join('');
  const right = seats.slice(mid).join('');
  return `
  <section class="fire-scene" aria-label="${t('camp.title')}">
    <div class="fire-side left">${left}</div>
    <div class="fire"><span class="flame">🔥</span><span class="logs">🪵</span></div>
    <div class="fire-side right">${right}</div>
  </section>`;
}

function badgeRow(ui: CampUi, compact: boolean): string {
  return `<div class="badge-row">${badgesOf(ui.campaign, ui.library)
    .map((b) => `<div class="badge-card ${b.earned ? 'got' : 'locked'} ${compact ? 'compact' : ''}"><span class="b-emoji">${b.earned ? b.emoji : '❔'}</span><b>${b.earned ? t(`badge.${b.id}`) : '? ? ?'}</b><small>${t(`badge.${b.id}.desc`)}</small></div>`)
    .join('')}</div>`;
}

function relicTab(ui: CampUi, hero: Hero): string {
  const c = ui.campaign;
  const worn = hero.relics ?? [];
  const full = worn.length >= MAX_RELICS;
  const wornHtml = Array.from({ length: MAX_RELICS }, (_, i) => {
    const id = worn[i];
    if (!id) return `<div class="relic-slot empty"><span>🫳</span><small>${t('camp.relicSlot')}</small></div>`;
    const r = getRelic(id);
    return `<div class="relic-slot"><span>${r.emoji}</span><b>${esc(r.name)}</b><small>${esc(r.desc)}</small><button class="btn small ghost" data-act="relic-off" data-v="${id}">${t('camp.takeOff')}</button></div>`;
  }).join('');
  const spare = spareRelics(c);
  const spareHtml = spare.length
    ? spare
        .map((id) => {
          const r = getRelic(id);
          return `<div class="relic-slot"><span>${r.emoji}</span><b>${esc(r.name)}</b><small>${esc(r.desc)}</small><button class="btn small" data-act="relic-on" data-v="${id}" ${full ? 'disabled' : ''} title="${full ? t('camp.relicFull') : ''}">${t('camp.wear')}</button></div>`;
        })
        .join('')
    : `<p class="muted tiny">${t('camp.noSpare')}</p>`;
  return `<h4>${t('camp.wornRelics')}</h4><div class="relic-row">${wornHtml}</div><h4>${t('camp.spareRelics')}</h4><div class="relic-row">${spareHtml}</div>`;
}

function packTab(ui: CampUi, hero: Hero): string {
  const items = hero.items.map((id) => `<span class="chip" title="${esc(getItem(id).desc)}">${getItem(id).emoji} ${getItem(id).name}</span>`).join('') || `<span class="muted tiny">—</span>`;
  return `<p class="gold-line">🪙 <b>${hero.gold}</b> · 🛡️ AC <b>${armorClass(hero)}</b> · ⭐ ${hero.stars}</p>
    <h4>${t('camp.items')}</h4><div class="chips">${items}</div>
    ${relicTab(ui, hero)}`;
}

function levelUpBox(ui: CampUi, hero: Hero): string {
  const up = ui.ups.filter((u) => u.hero.id === hero.id);
  return up
    .map(({ result: r }) => {
      const bits = [`❤️ +${r.hpGain} HP`, r.profUp ? `⭐ ${t('camp.profUp')}` : '', r.abilityUp ? `💪 ${r.abilityUp.ability.toUpperCase()} +${r.abilityUp.amount}` : '', r.newSlots ? `✨ +${r.newSlots} ${t('camp.slot')}` : '', ...r.newFeatures.map((f) => `🆕 ${t(`feature.${f.id}`, { n: f.uses })}`)].filter(Boolean);
      return `<div class="levelup"><b>⬆️ ${t('camp.levelUpDetail', { n: r.level })}</b><br>${bits.join(' · ')}</div>`;
    })
    .join('');
}

function heroPanel(ui: CampUi): string {
  const hero = ui.campaign.party.find((h) => h.id === ui.selected);
  if (!hero) return `<section class="panel hero-panel empty"><p class="muted">👆 ${t('camp.pickHero')}</p></section>`;
  const tabs = (['pack', 'sheet', 'badges'] as const).map((k) => `<button class="tab ${ui.tab === k ? 'on' : ''}" data-act="camp-tab" data-v="${k}">${t(`camp.tab.${k}`)}</button>`).join('');
  const body = ui.tab === 'sheet' ? `<div class="sheet-embed">${sheetBody(hero)}</div>` : ui.tab === 'badges' ? badgeRow(ui, true) : packTab(ui, hero);
  return `<section class="panel hero-panel" style="--hero:${seatColor(ui.campaign, hero)}">
    <div class="hero-panel-head"><span class="avatar">${avatar(hero)}</span><div><h3>${esc(hero.name)}</h3><small class="muted">${getSpecies(hero.speciesId).name} ${getClass(hero.classId).name}</small></div></div>
    ${levelUpBox(ui, hero)}
    <div class="tabs">${tabs}</div>
    <div class="tab-body">${body}</div>
  </section>`;
}

function storyPanel(ui: CampUi): string {
  const c = ui.campaign;
  const steps = CONTENT.chapters
    .map((ch, i) => {
      const state = i + 1 < c.chapter ? 'done' : i + 1 === c.chapter ? 'next' : 'locked';
      const label = state === 'locked' ? t('train.unknown') : ch.name;
      return `<li class="step ${state}"><span class="step-icon">${state === 'done' ? '✅' : state === 'next' ? ch.emoji : '❔'}</span><span>${esc(label)}</span></li>`;
    })
    .join('');
  const earned = badgesOf(c, ui.library).filter((b) => b.earned);
  const friends = friendList(c, ui.library).filter((f) => f.met).length;
  return `<section class="panel story">
    <h3>📜 ${t('camp.story')}</h3>
    <ol class="steps-list">${steps}</ol>
    ${c.recap.length ? `<ul class="recap-list">${c.recap.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
    <p class="badge-line">${earned.map((b) => `<span title="${t(`badge.${b.id}`)}">${b.emoji}</span>`).join(' ') || '<span class="muted tiny">—</span>'}</p>
    <p class="muted tiny">${t('camp.counts', { monsters: metMonsters(c, ui.library).size, relics: foundRelics(c, ui.library).size, friends })}</p>
    <button class="btn small" data-act="camp-view" data-v="book">${t('camp.book')}</button>
  </section>`;
}

function carried(c: Campaign): string {
  return Object.entries(c.flags)
    .filter(([k, v]) => k.startsWith('carry:') && Number(v) > 0 && has(`camp.carried.${k.slice(6)}`))
    .map(([k, v]) => `<p class="carried">${t(`camp.carried.${k.slice(6)}`, { n: Number(v) })}</p>`)
    .join('');
}

function challengePanel(ui: CampUi): string {
  const c = ui.campaign;
  if (isFinished(c))
    return `<section class="panel challenge"><h3>🏮 ${t('camp.finishedTitle')}</h3><p>${t('camp.finished')}</p><button class="btn big primary" data-act="to-title">${t('camp.toTitle')}</button></section>`;
  const ch = chapterOf(c.chapter);
  const fork = chapterOf(c.chapter - 1)?.fork;
  const forkHtml = fork
    ? `<h4>${t('camp.fork')}</h4><div class="chips">${fork.options.map((o) => `<button class="chip ${c.flags[fork.id] === o ? 'on' : ''}" data-act="camp-fork" data-v="${o}">${t(`fork.${fork.id}.${o}`)}</button>`).join('')}</div>`
    : '';
  return `<section class="panel challenge">
    <h3>${ch.emoji} ${t('camp.nextTitle')}</h3>
    <h2>${t('arena.chapter', { n: c.chapter, name: ch.name })}</h2>
    <p>${t(`chapter.${ch.id}.short`)}</p>
    ${carried(c)}${forkHtml}
    <button class="btn big primary set-out" data-act="enter-cave">🔥 ${t('camp.setOut')}</button>
  </section>`;
}

/** The camp: heroes around the fire, their story, and the next challenge. */
export function campMain(ui: CampUi): string {
  return `
  <div class="camp-top">
    <button class="btn small ghost" data-act="to-title-keep">🔀</button>
    <h1>🔥 ${t('camp.title')}</h1>
    <div class="camp-menu">
      <button class="btn" data-act="camp-view" data-v="shop">${t('camp.wagon')}</button>
      <button class="btn" data-act="camp-view" data-v="book">${t('camp.book')}</button>
      <button class="btn" data-act="to-training">${t('camp.training')}</button>
    </div>
  </div>
  ${ui.flash ? `<p class="flash">${esc(ui.flash)}</p>` : `<p class="muted center">${t('camp.tagline')}</p>`}
  ${ui.cardHtml}
  ${fireScene(ui)}
  ${heroPanel(ui)}
  <div class="camp-bottom">${storyPanel(ui)}${challengePanel(ui)}</div>
  <p class="center"><button class="btn small ghost" data-act="camp-backup">💾 ${t('camp.backup')}</button></p>`;
}

// ---------------------------------------------------------------- trader's wagon

export function shopView(ui: CampUi): string {
  const shop = ui.campaign.party
    .map((h, i) => {
      const buys = shopItems()
        .map((s) => `<button class="chip" data-act="camp-buy" data-i="${i}" data-v="${s.id}" ${canBuy(h, s) ? '' : 'disabled'}>${getItem(s.id).emoji} ${getItem(s.id).name} · ${s.price}💰</button>`)
        .join('');
      const sells = h.items.map((id) => `<button class="chip ghost" data-act="camp-sell" data-i="${i}" data-v="${id}">${getItem(id).emoji} ${t('camp.sell')}</button>`).join('');
      return `<div class="panel" style="--hero:${heroColor(i)}"><h3 style="color:var(--hero)">${avatar(h)} ${esc(h.name)} · 💰 ${h.gold} · 🎒 ${h.items.length}/4</h3><div class="chips">${buys}</div><div class="chips">${sells}</div></div>`;
    })
    .join('');
  return `<div class="camp-top"><button class="btn small ghost" data-act="camp-view" data-v="camp">${t('camp.toCamp')}</button><h1>${t('camp.wagon')}</h1><span></span></div>${shop}`;
}

// ---------------------------------------------------------------- collection book

const silhouette = (emoji: string) => `<span class="sil">${emoji}</span>`;

function bookCards(ui: CampUi): { cards: string; got: number; total: number } {
  const c = ui.campaign;
  switch (ui.bookPage) {
    case 'monsters': {
      const met = metMonsters(c, ui.library);
      const list = CONTENT.monsters;
      const cards = list
        .map((m) => {
          const seen = met.has(m.id);
          const lv = mastery(c, m.id);
          return `<div class="book-card ${seen ? '' : 'unseen'}">${seen ? `<span class="b-emoji">${m.emoji}</span><b>${esc(m.name)}</b><small>${esc(m.desc)}</small><span class="mastery">${[t('book.met'), t('book.known'), t('book.master')][lv]} ${'⭐'.repeat(lv + 1)}</span>` : `${silhouette(m.emoji)}<b>? ? ?</b>`}</div>`;
        })
        .join('');
      return { cards, got: list.filter((m) => met.has(m.id)).length, total: list.length };
    }
    case 'relics': {
      const found = foundRelics(c, ui.library);
      const list = CONTENT.relics;
      const wearer = (id: string) => c.party.find((h) => h.relics?.includes(id));
      const cards = list
        .map((r) => {
          const got = found.has(r.id);
          const n = CONTENT.chapters.findIndex((ch) => ch.id === r.chapter) + 1;
          const w = wearer(r.id);
          return `<div class="book-card ${got ? '' : 'unseen'}">${got ? `<span class="b-emoji">${r.emoji}</span><b>${esc(r.name)}</b><small>${esc(r.desc)}</small><span class="mastery">${t(`book.relicFrom.${r.from}`)}${w ? ` · ${t('book.wearer', { hero: esc(w.name) })}` : ''}</span>` : `${silhouette(r.emoji)}<b>${t('book.hiddenRelic')}</b><small>${t('book.hiddenRelicDesc', { n })}</small>`}</div>`;
        })
        .join('');
      return { cards, got: list.filter((r) => found.has(r.id)).length, total: list.length };
    }
    case 'friends': {
      const list = friendList(c, ui.library);
      const cards = list.length
        ? list.map((f) => `<div class="book-card ${f.met ? '' : 'unseen'}">${f.met ? `<span class="b-emoji">${f.emoji}</span><b>${esc(f.name)}</b>` : `${silhouette(f.emoji)}<b>? ? ?</b>`}</div>`).join('')
        : `<p class="muted">${t('book.noFriends')}</p>`;
      return { cards, got: list.filter((f) => f.met).length, total: list.length };
    }
    case 'badges': {
      const list = badgesOf(c, ui.library);
      return { cards: '', got: list.filter((b) => b.earned).length, total: list.length };
    }
  }
}

export function bookView(ui: CampUi): string {
  const pages: BookPage[] = ['monsters', 'relics', 'friends', 'badges'];
  const tabs = pages.map((p) => `<button class="tab ${ui.bookPage === p ? 'on' : ''}" data-act="book-page" data-v="${p}">${t(`book.page.${p}`)}</button>`).join('');
  const { cards, got, total } = bookCards(ui);
  const done = total > 0 && got === total;
  return `
  <div class="camp-top"><button class="btn small ghost" data-act="camp-view" data-v="camp">${t('camp.toCamp')}</button><h1>${t('book.title')}</h1><span class="muted">${t('book.progress', { n: got, total })}</span></div>
  <div class="tabs">${tabs}</div>
  ${done ? `<div class="read-aloud">🌟 ${t('book.complete')}<br><em>${t(`book.reward.${ui.bookPage}`)}</em></div>` : ''}
  ${ui.bookPage === 'badges' ? badgeRow(ui, false) : `<div class="book-grid">${cards}</div>`}`;
}

// ---------------------------------------------------------------- training grounds

export function trainingView(ui: CampUi): string {
  const c = ui.campaign;
  const seen = new Set(c.collection);
  const chapters = CONTENT.chapters;
  const tabs = chapters.map((ch, i) => `<button class="tab ${ui.trainChapter === i ? 'on' : ''}" data-act="train-chapter" data-v="${i}">${ch.emoji} ${t('train.ch', { n: i + 1 })}</button>`).join('');
  const ids = chapterMonsters(ui.trainChapter);
  const grid = ids
    .map((id) => {
      const m = getMonster(id);
      const known = seen.has(id);
      return `<button class="monster-card ${known ? '' : 'unseen'} ${ui.trainMonster === id ? 'on' : ''}" data-act="train-pick" data-v="${id}">
        ${known ? `<span class="m-emoji">${m.emoji}</span><span class="m-name">${esc(m.name)}</span><span class="m-stat">${t(`train.kind.${m.kind}`)}</span>` : `<span class="m-emoji sil">${m.emoji}</span><span class="m-name">${t('train.unknown')}</span>`}
      </button>`;
    })
    .join('');
  const sel = ui.trainMonster && ids.includes(ui.trainMonster) ? getMonster(ui.trainMonster) : null;
  let detail = `<p class="muted">${t('train.pick')}</p>`;
  if (sel) {
    if (!seen.has(sel.id)) detail = `<div class="detail-emoji sil">${sel.emoji}</div><h3>${t('train.unknown')}</h3><p class="muted">${t('train.unknownDesc')}</p>`;
    else {
      const wins = c.wins?.[sel.id] ?? 0;
      detail = `<div class="detail-emoji">${sel.emoji}</div><h3>${esc(sel.name)}</h3><p>${esc(sel.desc)}</p>
        <p class="muted">${t('train.wins', { n: wins })}</p>
        <h4>${t('train.weakness')}</h4>
        <p class="${wins ? 'weak-found' : 'muted'}">${wins ? esc(sel.hint) : t('train.weaknessLocked')}</p>
        <button class="btn big primary" data-act="fight" data-v="${sel.id}">${t('train.practice')}</button>
        <p class="muted tiny">${t('train.note')}</p>`;
    }
  }
  return `
  <div class="camp-top"><button class="btn small ghost" data-act="to-camp">${t('camp.toCamp')}</button><h1>🏹 ${t('train.title')}</h1><span></span></div>
  ${ui.flash ? `<p class="flash">${esc(ui.flash)}</p>` : ''}
  <div class="tabs">${tabs}</div>
  <div class="train-layout"><div class="monster-grid">${grid}</div><aside class="panel train-detail">${detail}</aside></div>`;
}

// ---------------------------------------------------------------- unwrapping a new relic

export function unboxOverlay(ui: CampUi): string {
  const id = ui.campaign.relicsNew[0];
  if (!id) return '';
  const left = ui.campaign.relicsNew.length;
  if (!ui.unboxOpen)
    return `<div class="overlay"><div class="dialog event unbox"><div class="gift bob">🎁</div><h1>${t('camp.unbox.title')}</h1><p>${t('camp.unbox.closed', { n: left })}</p><button class="btn big primary" data-act="unbox-open">${t('camp.unbox.open')}</button></div></div>`;
  const r = getRelic(id);
  return `<div class="overlay"><div class="dialog event unbox open"><div class="relic-big pop">${r.emoji}</div><p>${t('camp.unbox.found')}</p><h1>${esc(r.name)}</h1><div class="read-aloud">${esc(r.desc)}</div><p class="muted tiny">${t('camp.unbox.hint')}</p><button class="btn big primary" data-act="unbox-next">${t('camp.unbox.ok')}</button></div></div>`;
}

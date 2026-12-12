import { getArmor, getClass, getItem, getMonster, getSpecies, getWeapon } from '../engine/data';
import {
  DIRS,
  canSearch,
  currentHero,
  dizzyHere,
  eventCard,
  heroesAt,
  lootChoices,
  moveTargets,
  previewKind,
  potionTargets,
  puzzleForceInfo,
  senseFrom,
  storyCheck,
  storyOptionUsable,
  storyRoom,
  tileAt,
  turnsUntilWake,
  type Dungeon,
  type Loot,
  type Tile,
} from '../engine/dungeon';
import { isUp } from '../engine/character';
import { wickOf } from '../engine/plugins';
import { ECHO_NOTES, GEM_INGREDIENTS, MAX_HINTS, POT_MAX, SOUP_INGREDIENTS, hintFor, notesOpen, type DoorData, type EchoData, type ShadowData, type SoupData } from '../engine/puzzle';
import { has, t } from '../i18n';
import { colorNames, esc, heroColor, hearts, turnStrip } from './html';

/** Vague hints for a face-down room: the kind of thing, never the thing itself. Traps and mysteries look alike. */
const PREVIEW: Partial<Record<string, string>> = { corridor: '👣', monster: '🔊', treasure: '✨', campfire: '🔥', story: '📜', trap: '❔', mystery: '❔' };

const ARROW: Record<string, string> = { N: '⬆️', E: '➡️', S: '⬇️', W: '⬅️' };

function tileIcon(tile: Tile): string {
  if (tile.monster) return `<span class="t-monster">${getMonster(tile.monster).emoji}</span>`;
  switch (tile.kind) {
    case 'start': return '🚪';
    case 'treasure': return tile.done ? '<span class="t-done">🧰</span>' : '🧰';
    case 'trap': return tile.done ? '<span class="t-done">🕳️</span>' : '❓';
    case 'campfire': return '🔥';
    case 'mystery': return tile.done ? `<span class="t-done">${tile.mystery === 'owl' ? '🦉' : '⛲'}</span>` : '✨';
    case 'boss': return '👑';
    case 'story': {
      const emoji = tile.story ? storyRoomEmoji(tile.story) : '📜';
      return tile.done ? `<span class="t-done">${emoji}</span>` : emoji;
    }
    case 'monster': return '<span class="t-done">🦴</span>';
    case 'corridor':
      if (tile.sparkle && !tile.done) return `<span class="sparkle" title="${t('dungeon.search')}">${tile.sparkle}</span>`;
      if (tile.event) return `<span class="t-done">${eventCard(tile.event).emoji}</span>`;
      return '';
    default: return '';
  }
}

let storyEmojis: Record<string, string> = {};
function storyRoomEmoji(id: string): string {
  return storyEmojis[id] ?? '📜';
}

/** The narrator describes the room: what you see, hear and smell, then what's special here. */
function roomText(tile: Tile): string {
  const zone = tile.zone ?? 'mouth';
  const f = tile.flavor ?? 0;
  const parts: string[] = [];
  if (tile.kind === 'boss') parts.push(t('room.kind.boss', {}, f));
  else {
    parts.push(t(`room.${zone}.sight`, {}, f));
    parts.push(t(`room.${zone}.sound`, {}, f >> 3));
    parts.push(t(`room.${zone}.smell`, {}, f >> 6));
  }
  let special = '';
  switch (tile.kind) {
    case 'start': special = 'room.kind.start'; break;
    case 'campfire': special = 'room.kind.campfire'; break;
    case 'treasure': special = tile.done ? 'room.kind.treasureDone' : 'room.kind.treasure'; break;
    case 'trap': special = tile.done ? 'room.kind.trapDone' : 'room.kind.trap'; break;
    case 'monster': special = tile.monster ? '' : 'room.kind.monsterDone'; break;
    case 'mystery': special = `room.kind.${tile.mystery}`; break;
  }
  if (special && has(special)) parts.push(t(special, {}, f));
  if (tile.kind === 'story' && tile.story) parts.unshift(`<b>${t(`story.${tile.story}.title`)}.</b>`);
  return parts.map(esc).join(' ').replace(/&lt;(\/?)b&gt;/g, '<$1b>');
}

function mapHtml(d: Dungeon): string {
  const targets = moveTargets(d);
  const cells = Object.values(d.tiles);
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const minX = Math.min(...xs) - 1;
  const maxX = Math.max(...xs) + 1;
  const minY = Math.min(...ys) - 1;
  const maxY = Math.max(...ys) + 1;
  const hero = currentHero(d);
  let html = '';
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const p = { x, y };
      const tile = tileAt(d, p);
      const target = targets.find((m) => m.x === x && m.y === y);
      const style = `grid-column:${x - minX + 1};grid-row:${y - minY + 1}`;
      if (!tile) {
        if (target) {
          html += `<button class="cell unknown" style="${style}" data-act="move" data-v="${target.dir}" aria-label="${t('dungeon.explore')} ${target.dir}"><span>${PREVIEW[previewKind(d, p) ?? ''] ?? '?'}</span></button>`;
        }
        continue;
      }
      const walls = DIRS.filter((dir) => !tile.exits.includes(dir)).map((dir) => `wall-${dir}`).join(' ');
      const here = heroesAt(d, p);
      const tokens = here
        .map((h) => `<span class="token ${h.id === hero.id ? 'me' : ''} ${isUp(h) ? '' : 'dizzy'}" style="--hero:${heroColor(d.heroes.indexOf(h))}" title="${esc(h.name)}">${getSpecies(h.speciesId).emoji}</span>`)
        .join('');
      const tag = target ? 'button' : 'div';
      const attrs = target ? `data-act="move" data-v="${target.dir}" aria-label="${t('dungeon.moveTo')} ${target.dir}"` : '';
      html += `<${tag} class="cell tile kind-${tile.kind} ${walls} ${target ? 'reachable' : ''}" style="${style}" ${attrs}>
        <span class="t-icon">${tileIcon(tile)}</span>
        <span class="tokens">${tokens}</span>
      </${tag}>`;
    }
  }
  return `<div class="map" style="grid-template-columns:repeat(${maxX - minX + 1}, var(--cell));grid-template-rows:repeat(${maxY - minY + 1}, var(--cell))">${html}</div>`;
}

function stepsHtml(d: Dungeon): string {
  return Array.from({ length: 4 }, (_, i) => `<span class="${i < d.steps ? '' : 'used'}">👣</span>`).join('');
}

function sidePanel(d: Dungeon): string {
  const hero = currentHero(d);
  const race = getSpecies(hero.speciesId);
  const cls = getClass(hero.classId);
  const tile = tileAt(d, d.pos[hero.id])!;
  const moves = moveTargets(d);
  const sense = senseFrom(d, d.pos[hero.id]);
  const buttons: string[] = [];
  for (const m of moves) {
    buttons.push(`<button class="btn small" data-act="move" data-v="${m.dir}">${ARROW[m.dir]} ${m.reveal ? `${PREVIEW[previewKind(d, m) ?? ''] ?? ''} ${t('dungeon.explore')}` : t('dungeon.walk')}</button>`);
  }
  if (canSearch(d)) buttons.push(`<button class="btn small search" data-act="d-search">🔍 ${t('dungeon.search')} ${tile.sparkle}</button>`);
  for (const h of dizzyHere(d)) buttons.push(`<button class="btn small" data-act="d-helpup" data-v="${h.id}">🤝 ${t('dungeon.helpUp', { hero: esc(h.name) })}</button>`);
  for (const h of potionTargets(d)) buttons.push(`<button class="btn small" data-act="d-potion" data-v="${h.id}">🧪 ${t('dungeon.potion', { hero: esc(h.name) })}</button>`);
  return `
  <aside class="d-side">
    <section class="panel turn-panel">
      <div class="turn-head">
        <button class="avatar" data-act="open-sheet" data-v="${hero.id}" title="${t('sheet.open')}">${race.emoji}${cls.emoji}</button>
        <div>
          <div class="hero-name">${t('battle.turn', { hero: esc(hero.name) })}</div>
          ${hearts(hero)}
        </div>
      </div>
      <div class="steps">${stepsHtml(d)} <small>${t('dungeon.stepsLeft', { n: d.steps })}</small></div>
      <p class="tile-name">${tile.kind === 'story' && tile.story ? `${storyRoomEmoji(tile.story)} ${t(`story.${tile.story}.title`)}` : t(`tile.${tile.kind}`)} ${tile.kind === 'start' ? '' : `<small class="muted">· ${t(`zone.${tile.zone ?? 'mouth'}`)}</small>`}</p>
      <div class="read-aloud">${roomText(tile)}</div>
      <div class="d-buttons">${buttons.join('')}</div>
      <button class="btn primary end-turn" data-act="end-turn">${t('dungeon.endTurn')}</button>
      <p class="tiny muted">${t('dungeon.keysHint')}</p>
    </section>
    <section class="panel clue">
      ${sense ? `<p class="sense">${t(`sense.${sense.level}`, { dirKey: sense.dirKey })}</p>` : ''}
      ${d.clue ? `<p>🧭 ${t('dungeon.clue', { dir: t(d.clue.dirKey), n: d.clue.distance })}</p>` : `<p class="muted tiny">🧭 ${t('dungeon.noClue')}</p>`}
    </section>
    <section class="panel d-party">
      ${d.heroes.map((h) => `
        <button class="d-hero ${h.id === hero.id ? 'on' : ''} ${isUp(h) ? '' : 'down'}" data-act="open-sheet" data-v="${h.id}">
          <span>${getSpecies(h.speciesId).emoji}${getClass(h.classId).emoji}</span>
          <span class="d-hero-name">${esc(h.name)}</span>
          ${isUp(h) ? '' : `<span class="wake">💫 ${turnsUntilWake(d, h) === 0 ? t('dungeon.wakesNext') : t('dungeon.wakesIn', { n: turnsUntilWake(d, h) + 1 })}</span>`}
          ${hearts(h)}
        </button>`).join('')}
    </section>
  </aside>`;
}

function lootName(loot: Loot): string {
  if (loot.type === 'weapon') return `${getWeapon(loot.id).emoji} ${getWeapon(loot.id).name}`;
  if (loot.type === 'armor') return `${getArmor(loot.id).emoji} ${getArmor(loot.id).name}`;
  if (loot.type === 'item') return `${getItem(loot.id).emoji} ${getItem(loot.id).name}`;
  return `🪙 ${loot.amount}`;
}

function lootDesc(loot: Loot): string {
  if (loot.type === 'weapon') {
    const w = getWeapon(loot.id);
    return t('dungeon.weaponDesc', { dmg: w.dice, type: t(`dmg.${w.damageType}`) });
  }
  if (loot.type === 'armor') return t('dungeon.armorDesc', { ac: getArmor(loot.id).ac });
  if (loot.type === 'item') return getItem(loot.id).desc;
  return '';
}

function pendingOverlay(d: Dungeon): string {
  const p = d.pending;
  if (!p) return '';
  if (p.type === 'fight') {
    const m = getMonster(p.monster);
    const names = p.heroIds.map((id) => d.heroes.find((h) => h.id === id)!.name);
    return `
    <div class="overlay"><div class="dialog event">
      <div class="result-icon bob">${m.emoji}</div>
      <h1>${esc(m.name)}</h1>
      <div class="read-aloud">${esc(has(`appear.${m.id}`) ? t(`appear.${m.id}`, {}, d.salt + p.pos.x * 3 + p.pos.y) : m.desc)}</div>
      ${m.kind === 'minion' ? `<p class="info">${t('dungeon.oneRoll')}</p>` : `<p class="info">${t('dungeon.fighters', { names: esc(names.join(', ')) })}</p>`}
      <button class="btn big primary" data-act="d-fight">⚔️ ${t('dungeon.fight')}</button>
    </div></div>`;
  }
  if (p.type === 'trap') {
    const hero = d.heroes.find((h) => h.id === p.heroId)!;
    return `
    <div class="overlay"><div class="dialog event">
      <div class="result-icon">🪤</div>
      <h1>${t('dungeon.trapTitle')}</h1>
      <p>${t('dungeon.trapText', { hero: esc(hero.name) })}</p>
      <button class="btn big primary" data-act="d-trap">🎲 ${t('dungeon.trapRoll')}</button>
    </div></div>`;
  }
  if (p.type === 'chest') {
    const hero = d.heroes.find((h) => h.id === p.heroId)!;
    return `
    <div class="overlay"><div class="dialog event">
      <div class="result-icon bob">🧰</div>
      <h1>${t('dungeon.chestTitle')}</h1>
      <p>${t('dungeon.chestText', { hero: esc(hero.name) })}</p>
      <button class="btn big primary" data-act="d-chest">🎲 ${t('dungeon.chestRoll')}</button>
    </div></div>`;
  }
  if (p.type === 'event') {
    const card = eventCard(p.event);
    const buttons = card.options
      .map((o) => `<button class="btn big ${card.options.length === 1 ? 'primary' : ''} event-opt" data-act="d-event" data-v="${o.id}">${o.ability ? '🎲 ' : ''}${esc(t(`event.${card.id}.opt.${o.id}`))}</button>`)
      .join('');
    return `
    <div class="overlay"><div class="dialog event">
      <div class="result-icon bob">${card.emoji}</div>
      <div class="read-aloud">${esc(t(`event.${card.id}.text`))}</div>
      <div class="choices">${buttons}</div>
    </div></div>`;
  }
  if (p.type === 'story') return storyOverlay(d);
  if (p.type === 'puzzle') return puzzleOverlay(d);
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  const choices = lootChoices(hero, p.loot);
  const full = choices.length > 0 && choices[0].replace !== null && p.loot.type !== 'armor';
  if (full) {
    // Backpack full: show everything in it plus the new find, and tap the one to leave behind.
    const card = (act: string, idx: string, emoji: string, name: string, desc: string, isNew: boolean) => `
      <button class="drop-card ${isNew ? 'new' : ''}" data-act="${act}" ${idx}>
        ${isNew ? `<span class="drop-tag">✨ ${t('dungeon.newFind')}</span>` : ''}
        <span class="drop-emoji">${emoji}</span>
        <b>${esc(name)}</b>
        <small>${esc(desc)}</small>
        <span class="drop-btn">🗑️ ${t('dungeon.dropThis')}</span>
      </button>`;
    const gear = (id: string) => (p.loot.type === 'weapon' ? (() => { const w = getWeapon(id); return { emoji: w.emoji, name: w.name, desc: t('dungeon.weaponDesc', { dmg: w.dice, type: t(`dmg.${w.damageType}`) }) }; })() : (() => { const it = getItem(id as never); return { emoji: it.emoji, name: it.name, desc: it.desc }; })());
    const have = choices.map((c, i) => { const g = gear(c.drops!); return card('d-take', `data-i="${i}"`, g.emoji, g.name, g.desc, false); }).join('');
    const found = gear((p.loot as { id: string }).id);
    return `
  <div class="overlay"><div class="dialog event loot-full">
    <div class="result-icon">🎒</div>
    <h1>${t('dungeon.found', { hero: esc(hero.name), item: lootName(p.loot) })}</h1>
    <p class="info">${t('dungeon.pickDrop')}</p>
    <p class="drop-label">${t('dungeon.inBackpack')}</p>
    <div class="drop-list">${have}</div>
    <p class="drop-label">${t('dungeon.newFind')}</p>
    <div class="drop-list">${card('d-leave-loot', '', found.emoji, found.name, found.desc, true)}</div>
  </div></div>`;
  }
  const buttons = choices.length
    ? `<button class="btn big primary" data-act="d-take" data-i="0">${t('dungeon.take')}</button>`
    : `<p class="bad">${t('dungeon.cantUse', { cls: getClass(hero.classId).name })}</p>`;
  return `
  <div class="overlay"><div class="dialog event">
    <div class="result-icon">🎁</div>
    <h1>${t('dungeon.found', { hero: esc(hero.name), item: lootName(p.loot) })}</h1>
    <p>${lootDesc(p.loot)}</p>
    <div class="choices">${buttons}<button class="btn ghost" data-act="d-leave-loot">${t('dungeon.leaveIt')}</button></div>
  </div></div>`;
}

function puzzleOverlay(d: Dungeon): string {
  const p = d.pending;
  if (p?.type !== 'puzzle') return '';
  const pz = p.puzzle;
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  const room = p.room === 'codeDoor' ? { emoji: '🚪' } : storyRoom(d, p.room);
  const btn = (act: string, v: string, label: string, extra = '', disabled = false) =>
    `<button class="btn big pz-btn ${extra}" data-act="${act}" data-v="${esc(v)}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  let board = '';
  if (pz.kind === 'pattern' || pz.kind === 'tracks' || pz.kind === 'mirrors' || pz.kind === 'alchemy' || pz.kind === 'stars' || pz.kind === 'riddle' || pz.kind === 'clocks' || pz.kind === 'prints') {
    const s = pz.data as ShadowData;
    const top = pz.kind === 'clocks'
      ? `<p class="track-clue ${pz.lastWrong ? 'wiggle' : ''}">🕰️ ${esc(t('puzzle.clocks.clue', { hour: s.clue ?? '' }))}</p>`
      : pz.kind === 'prints'
      ? `<div class="pattern-row ${pz.lastWrong ? 'wiggle' : ''}">🔍 ${(s.prompt ?? []).join(' ')}</div>`
      : pz.kind === 'pattern' || pz.kind === 'mirrors' || pz.kind === 'stars'
      ? `<div class="pattern-row ${pz.lastWrong ? 'wiggle' : ''}">${(s.prompt ?? []).join(' ')} <span class="q">${pz.kind === 'mirrors' ? '→ ❓' : '❓'}</span></div>`
      : `<p class="track-clue ${pz.lastWrong ? 'wiggle' : ''}">${pz.kind === 'alchemy' ? '🧪' : pz.kind === 'riddle' ? '🐉' : '🐾'} ${esc(t(`puzzle.${pz.kind}.clue.${s.clue}`))}</p>`;
    board = `${top}<div class="pz-row">${s.options.map((e, i) => btn('pz-pick', String(i), e, '', s.out.includes(i))).join('')}</div>`;
  } else if (pz.kind === 'shadow') {
    const s = pz.data as ShadowData;
    board = `<div class="shadow-wall ${pz.lastWrong ? 'wiggle' : ''}"><span class="shadow">${s.options[s.answer]}</span></div>
      <div class="pz-row">${s.options.map((e, i) => btn('pz-pick', String(i), e, '', s.out.includes(i))).join('')}</div>`;
  } else if (pz.kind === 'echo') {
    const s = pz.data as EchoData;
    const slots = s.seq.map((_, i) => `<span class="slot">${s.entered[i] ?? '▫️'}</span>`).join('');
    board = `<div class="pattern-row ${pz.lastWrong ? 'wiggle' : ''}">${s.show ? s.seq.join(' ') : '❓ '.repeat(s.seq.length)}</div>
      <div class="door-slots">${slots}</div>
      <div class="pz-row">${ECHO_NOTES.map((g) => btn('pz-symbol', g, g)).join('')}</div>
      <div class="pz-row">${btn('pz-clear', '', `🔁 ${t('puzzle.echo.replay')}`, 'ghost')}</div>`;
  } else if (pz.kind === 'soup' || pz.kind === 'scale') {
    const s = pz.data as SoupData;
    const list = pz.kind === 'scale' ? GEM_INGREDIENTS : SOUP_INGREDIENTS;
    // A full pot takes nothing more: say so, so a press never seems to do nothing.
    const full = s.pot.length >= POT_MAX;
    board = `<p class="pz-goal">${t(`puzzle.${pz.kind}.goal`, { n: s.target })}</p>
      <div class="pot ${pz.lastWrong ? 'smoke' : ''}">${pz.kind === 'scale' ? '⚖️' : '🍲'} ${s.pot.join(' ') || '…'}</div>
      ${full ? `<p class="pz-full">👉 ${t(`puzzle.${pz.kind}.full`)}</p>` : ''}
      <div class="pz-row">${list.map((i) => btn('pz-add', i.emoji, `${i.emoji}<small>${i.pts}</small>`, '', full)).join('')}</div>
      <div class="pz-row">${btn('pz-serve', '', `${pz.kind === 'scale' ? '⚖️' : '🥄'} ${t(`puzzle.${pz.kind}.serve`)}`, 'primary')}${btn('pz-clear', '', `🗑️ ${t('puzzle.clear')}`, 'ghost')}</div>`;
  } else {
    const s = pz.data as DoorData;
    const slots = [0, 1, 2].map((i) => `<span class="slot">${s.entered[i] ?? '▫️'}</span>`).join('');
    const notes = notesOpen(pz)
      ? `<div class="notes"><b>📓 ${t('puzzle.door.notes')}</b> ${s.found.map((f, i) => (f ? s.code[i] : '❓')).join(' ')}</div>`
      : `<div class="notes covered">📓 ${t('puzzle.door.covered')}</div>`;
    board = `<div class="door-slots ${pz.lastWrong ? 'wiggle' : ''}">${slots}</div>${notes}
      <div class="pz-row">${s.symbols.map((g) => btn('pz-symbol', g, g)).join('')}</div>
      <div class="pz-row">${btn('pz-clear', '', `🗑️ ${t('puzzle.clear')}`, 'ghost')}</div>`;
  }
  const hints = Array.from({ length: pz.hints }, (_, i) => {
    const h = hintFor(pz, i + 1);
    return `<p class="hint">💡 ${esc(t(h.key, h.params))}</p>`;
  }).join('');
  const f = puzzleForceInfo(pz.kind);
  const wrong = pz.lastWrong ? `<div class="read-aloud wrong">${esc(t(`story.${p.room}.wrong`, { hero: hero.name }))}</div>` : '';
  return `
  <div class="overlay"><div class="dialog event story puzzle">
    <div class="result-icon">${room.emoji}</div>
    <h1>${t(`story.${p.room}.title`)}</h1>
    <div class="read-aloud">${esc(t(`story.${p.room}.text`))}</div>
    ${wrong}
    ${board}
    ${hints ? `<div class="hints">${hints}</div>` : ''}
    <div class="pz-row">
      <button class="btn" data-act="pz-hint" ${pz.hints >= MAX_HINTS ? 'disabled' : ''}>💡 ${t('puzzle.hint', { n: pz.hints, max: MAX_HINTS })}</button>
      <button class="btn" data-act="pz-force">🎲 ${t('puzzle.force', { stat: t(`stat.${f.ability}`), dc: f.dc })}</button>
      <button class="btn ghost" data-act="pz-skip">${t('dungeon.notNow')}</button>
    </div>
    <p class="info">${t('battle.turn', { hero: esc(hero.name) })}</p>
  </div></div>`;
}

function storyOverlay(d: Dungeon): string {
  const p = d.pending;
  if (p?.type !== 'story') return '';
  const room = storyRoom(d, p.story);
  const hero = d.heroes.find((h) => h.id === p.heroId)!;
  const options = room.options
    .map((o) => {
      const label = t(`story.${room.id}.opt.${o.id}`);
      if (o.item) {
        const item = getItem(o.item);
        const ok = storyOptionUsable(hero, o);
        return `<button class="btn story-opt ${ok ? '' : 'disabled'}" data-act="d-story" data-v="${o.id}" ${ok ? '' : 'disabled'}>
          <b>${item.emoji} ${label}</b><small>${t(ok ? 'dungeon.storyItem' : 'dungeon.storyNoItem', { item: item.name })}</small></button>`;
      }
      const spec = storyCheck(d, o.id)!;
      const total = spec.mods.reduce((n, m) => n + m.value, 0);
      return `<button class="btn story-opt" data-act="d-story" data-v="${o.id}">
        <b>🎲 ${label}</b><small>${t('dungeon.storyRoll', { stat: o.skill ? t(`skill.${o.skill}`) : t(`stat.${o.ability}`), target: spec.target })} · ${total >= 0 ? '+' : ''}${total}${spec.adv.length ? ' · ' + t('roll.advantage') : ''}</small></button>`;
    })
    .join('');
  return `
  <div class="overlay"><div class="dialog event story">
    <div class="result-icon">${room.emoji}</div>
    <h1>${t(`story.${room.id}.title`)}</h1>
    <div class="read-aloud">${esc(t(`story.${room.id}.text`))}</div>
    <p class="info">${t('battle.turn', { hero: esc(hero.name) })}. ${t('dungeon.storyRetry')}</p>
    <div class="story-options">${options}</div>
    <button class="btn ghost" data-act="d-story-skip">${t('dungeon.notNow')}</button>
  </div></div>`;
}

/** The DM reads the opening when the party first enters. */
export function introOverlay(d: Dungeon, extra = ''): string {
  return `
  <div class="overlay"><div class="dialog event intro-box">
    <div class="result-icon">${d.chapter.emoji}</div>
    <h1>${esc(d.chapter.name)}</h1>
    <div class="read-aloud">${esc(t(d.chapter.intro)).replace(/\n\n/g, '<br><br>')}</div>
    ${extra}
    <button class="btn big primary" data-act="d-intro">🔥 ${t('dungeon.into')}</button>
  </div></div>`;
}

function endOverlay(d: Dungeon): string {
  if (d.outcome === 'exploring') return '';
  const won = d.outcome === 'won';
  const base = `chapter.${d.chapter.id}`;
  return `
  <div class="overlay"><div class="dialog result">
    <div class="result-icon">${won ? '🏮' : '💫'}</div>
    <h1>${t(`${base}.${won ? 'wonTitle' : 'failTitle'}`)}</h1>
    <div class="read-aloud">${esc(t(`${base}.${won ? 'won' : 'fail'}`, {}, d.salt)).replace(/\n\n/g, '<br><br>')}</div>
    <button class="btn big primary" data-act="d-exit">${t('dungeon.backToCamp')}</button>
  </div></div>`;
}

/** While dice are rolling, the event box behind them is hidden. */
function turnBanner(d: Dungeon): string {
  const hero = currentHero(d);
  const color = heroColor(d.turn);
  return `<section class="turn-banner" style="--hero:${color}"><span class="avatar">${getSpecies(hero.speciesId).emoji}${getClass(hero.classId).emoji}</span><b>${t('turn.banner', { hero: esc(hero.name) })}</b><span class="tb-steps">${t('turn.steps', { n: d.steps })}</span></section>
    ${turnStrip(d.heroes, d.turn, (h) => getSpecies(h.speciesId).emoji + getClass(h.classId).emoji, t)}`;
}

export function dungeonScreen(d: Dungeon, overlays: string, rolling = false): string {
  storyEmojis = Object.fromEntries(d.chapter.story.map((r) => [r.id, r.emoji]));
  const names = d.heroes.map((h, i) => ({ name: h.name, color: heroColor(i) }));
  return `
  <main class="dungeon hero-frame" style="--hero:${heroColor(d.turn)}">
    <div class="topbar">
      <button class="btn small ghost" data-act="d-quit">${t('dungeon.quit')}</button>
      <h1>${d.chapter.emoji} ${d.chapter.name} <small class="muted">${t('dungeon.round', { n: d.round })}</small></h1>
      ${wickBar(d)}${resourceBar(d)}
    </div>
    <section class="log log-top" aria-live="polite">${d.log.slice(-5).reverse().map((e, i) => `<p class="${e.tone ?? ''} ${i === 0 ? 'latest' : ''}">${colorNames(t(e.key, e.params, e.v), names)}</p>`).join('')}</section>
    ${turnBanner(d)}
    <div class="d-layout">
      <section class="map-wrap">${mapHtml(d)}</section>
      ${sidePanel(d)}
    </div>
    ${rolling ? '' : pendingOverlay(d)}
    ${endOverlay(d)}
    ${overlays}
  </main>`;
}


function resourceBar(d: Dungeon): string {
  const defs = d.chapter.resources;
  if (!defs) return '';
  return Object.entries(defs).map(([id, def]) => `<span class="res" title="${t(`resource.${id}.label`)}">${t(`resource.${id}.icon`)}${def.max > 6 ? `<b>${d.resources[id] ?? 0}</b>` : Array.from({ length: def.max }, (_, i) => `<i class="${i < (d.resources[id] ?? 0) ? 'lit' : ''}"></i>`).join('')}</span>`).join('');
}

function wickBar(d: Dungeon): string {
  const w = wickOf(d);
  if (!w) return '<span></span>';
  const segs = Array.from({ length: w.max }, (_, i) => `<i class="${i < w.left ? 'lit' : ''}"></i>`).join('');
  return `<span class="wick ${w.surged ? 'out' : w.left <= 3 ? 'low' : ''}" title="${t('wick.label')}">🕯️<span class="wick-segs">${segs}</span></span>`;
}

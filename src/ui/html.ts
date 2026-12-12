import type { Hero } from '../engine/types';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** A d20: a little rotated diamond with the number in it. */
export function dieHtml(n: number | string, extraClass = ''): string {
  return `<div class="die d20 ${extraClass}" aria-label="${n}"><span>${n}</span></div>`;
}

/** A smaller die for bonus dice (d4, d6). */
export function bonusDieHtml(sides: number, n: number | string): string {
  return `<div class="die bonus d${sides}" aria-label="d${sides}: ${n}"><span>${n}</span><small>d${sides}</small></div>`;
}

export function hearts(hero: Hero): string {
  const pct = Math.round((100 * hero.hp) / hero.maxHp);
  return `<span class="hp" aria-label="${hero.hp} of ${hero.maxHp} HP"><span class="hp-bar"><span style="width:${pct}%"></span></span><span class="hp-num">❤️ ${hero.hp}/${hero.maxHp}</span></span>`;
}

/** One color per seat at the table (blue and orange first, so they are easy to tell apart). */
export const HERO_COLORS = ['#4c8dff', '#ff8a3d', '#3fbf7f', '#e05fa8'];
export const heroColor = (seat: number): string => HERO_COLORS[Math.max(0, seat) % HERO_COLORS.length];

/** Wrap each hero's name in their own color (the text is already escaped HTML). */
export function colorNames(html: string, names: { name: string; color: string }[]): string {
  let out = html;
  for (const { name, color } of [...names].sort((a, b) => b.name.length - a.name.length)) {
    const safe = esc(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!safe) continue;
    out = out.replace(new RegExp(`(?<!\\w)${safe}(?![\\w])`, 'g'), `<b class="hname" style="color:${color}">${esc(name)}</b>`);
  }
  return out;
}

/** "Now / Next / Then": who plays now and who comes after (heroes that are down are skipped). */
export function turnStrip(heroes: Hero[], current: number, emoji: (h: Hero) => string, tr: (key: string) => string): string {
  const order: Hero[] = [heroes[current]];
  for (let i = 1; i < heroes.length && order.length < 3; i++) {
    const h = heroes[(current + i) % heroes.length];
    if (h.hp > 0) order.push(h);
  }
  const labels = ['turn.now', 'turn.next', 'turn.then'];
  return `<div class="turn-strip" aria-label="${tr('turn.now')}">${order
    .map((h, i) => `<div class="turn-cell ${i === 0 ? 'now' : ''}" style="--hero:${heroColor(heroes.indexOf(h))}"><small>${tr(labels[i])}</small><span class="tc-emoji">${emoji(h)}</span><span class="tc-name">${esc(h.name)}</span></div>`)
    .join('<span class="turn-arrow">›</span>')}</div>`;
}

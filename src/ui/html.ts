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

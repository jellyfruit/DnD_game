import type { Rng } from './rng';

/** Friendly names for heroes nobody named: short, easy to read, easy to tell apart (different first letters). */
export const HERO_NAMES = [
  'Mira', 'Bronn', 'Tilly', 'Oskar', 'Juniper', 'Finn', 'Willa', 'Rex', 'Hazel', 'Pip',
  'Daisy', 'Boris', 'Luna', 'Gus', 'Nora', 'Kip', 'Ember', 'Toby', 'Sage', 'Zara',
  'Ivy', 'Milo', 'Clover', 'Vik', 'Poppy', 'Ash', 'Elsie', 'Jax', 'Maple', 'Yuri',
  'Quill', 'Rosie', 'Seb', 'Thea', 'Uma', 'Wren', 'Abby', 'Cato', 'Dara', 'Hugo',
];

/** A name not used yet, and starting with a letter not used yet when possible. */
export function pickName(taken: string[], rng: Rng): string {
  const lower = new Set(taken.map((n) => n.trim().toLowerCase()));
  const letters = new Set(taken.map((n) => n.trim().charAt(0).toLowerCase()).filter(Boolean));
  const free = HERO_NAMES.filter((n) => !lower.has(n.toLowerCase()));
  const apart = free.filter((n) => !letters.has(n.charAt(0).toLowerCase()));
  return rng.pick(apart.length ? apart : free.length ? free : HERO_NAMES);
}

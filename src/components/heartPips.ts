/** Most hearts drawn one by one (D2); above this, one heart and the number. */
export const MAX_PIPS = 10;

export type HeartView =
  { kind: 'pips'; full: number; empty: number } | { kind: 'count'; value: number; max: number };

/** How to draw health: 1 heart = 1 point, lost points as empty hearts; over 10, one heart and "value/max" (D2). */
export function heartPips(value: number, max: number): HeartView {
  const top = Math.max(0, max);
  const v = Math.max(0, Math.min(value, top));
  if (top > MAX_PIPS) return { kind: 'count', value: v, max: top };
  return { kind: 'pips', full: v, empty: top - v };
}

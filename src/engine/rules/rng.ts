/** Plain JSON RNG state: mulberry32 keyed by `seed`, advanced `calls` times. */
export type RngState = { seed: number; calls: number };

export function createRng(seed: number): RngState {
  return { seed, calls: 0 };
}

/** mulberry32 output number `calls` (0-based) for `seed`; the step is additive so this is O(1). */
function mulberry32At(seed: number, calls: number): number {
  const a = (seed + Math.imul(calls + 1, 0x6d2b79f5)) | 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Inclusive integer in [min, max]. Pure: returns the next state, never mutates. */
export function nextInt(rng: RngState, min: number, max: number): [value: number, next: RngState] {
  const f = mulberry32At(rng.seed, rng.calls);
  const value = min + Math.floor(f * (max - min + 1));
  return [value, { seed: rng.seed, calls: rng.calls + 1 }];
}

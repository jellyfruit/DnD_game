/** Injected randomness. An Rng returns a float in [0, 1), like Math.random. */
export type Rng = () => number;

/** Deterministic seeded generator (mulberry32) for tests and replays. */
export function createSeededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] inclusive. */
export function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  if (items.length === 0) throw new Error('pick() from an empty list');
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

/** Fisher–Yates; returns a new array. */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Test helper: an Rng that returns the given values in order (cycling). */
export function fixedRng(values: number[]): Rng {
  let i = 0;
  return () => values[i++ % values.length];
}

/** Test helper: an Rng that makes randInt(1,20) produce the given faces in order. */
export function d20Sequence(faces: number[]): Rng {
  return fixedRng(faces.map((f) => (f - 1) / 20 + 0.001));
}

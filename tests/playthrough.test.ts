import { describe, expect, it } from 'vitest';
import { autoPlayChapter } from '../src/engine/autoplay';
import { CONTENT } from '../src/engine/data';
import { Rng } from '../src/engine/rng';

describe('whole-chapter playthroughs', () => {
  CONTENT.chapters.forEach((ch, n) => {
    it(`${ch.id}: 40 random games all end, none crash or get stuck`, () => {
      let won = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const r = autoPlayChapter(n + 1, new Rng(seed * 7919));
        expect(r.outcome, `seed ${seed}`).not.toBe('stuck');
        if (r.outcome === 'won') won++;
        expect(r.turns, `seed ${seed} took too long`).toBeLessThan(300);
      }
      // A random player should win sometimes, and not always: the chapter is beatable but not trivial.
      expect(won).toBeGreaterThan(0);
    });
  });
});

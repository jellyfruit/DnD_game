import type { Rng } from './rng';

/** Three answer choices for the dice math: the right total and two close, non-negative wrong ones, shuffled. */
export function quizChoices(total: number, rng: Rng): number[] {
  const wrong = new Set<number>();
  const offsets = [-3, -2, -1, 1, 2, 3];
  while (wrong.size < 2) {
    const candidate = total + rng.pick(offsets);
    if (candidate >= 0 && candidate !== total) wrong.add(candidate);
  }
  const choices = [total, ...wrong];
  for (let i = choices.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

export const STARS_PER_REROLL = 5;

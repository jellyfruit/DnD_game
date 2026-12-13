import type { ChoiceSpec, SceneSpec } from '../types/engine';

/** Adds a clue to the party's clue board. Duplicates are ignored. */
export function discoverClue(discovered: readonly string[], clueId: string): string[] {
  return discovered.includes(clueId) ? [...discovered] : [...discovered, clueId];
}

/** How many more clues the mystery in `scene` still needs (0 when none needed or already enough). */
export function cluesStillNeeded(scene: Pick<SceneSpec, 'clueMystery'>, discovered: readonly string[]): number {
  if (!scene.clueMystery) return 0;
  return Math.max(0, scene.clueMystery.cluesNeeded - discovered.length);
}

export type ChoiceAvailability = { available: true } | { available: false; cluesMissing: number };

/** A `requiresClues` choice (the "reveal") is locked until enough clues are found; the button shows how many are missing. */
export function choiceAvailability(
  choice: Pick<ChoiceSpec, 'requiresClues'>,
  scene: Pick<SceneSpec, 'clueMystery'>,
  discovered: readonly string[],
): ChoiceAvailability {
  if (!choice.requiresClues) return { available: true };
  const missing = cluesStillNeeded(scene, discovered);
  return missing === 0 ? { available: true } : { available: false, cluesMissing: missing };
}

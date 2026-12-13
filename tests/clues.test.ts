import { describe, expect, it } from 'vitest';
import { choiceAvailability, cluesStillNeeded, discoverClue } from '../src/engine/clues';

const scene = { clueMystery: { targetName: 'Who?', cluesNeeded: 3, discoveredClueIds: [] } };

describe('clue board', () => {
  it('ignores duplicate clues', () => {
    expect(discoverClue(['a'], 'a')).toEqual(['a']);
    expect(discoverClue(['a'], 'b')).toEqual(['a', 'b']);
  });
  it('counts what is still missing', () => {
    expect(cluesStillNeeded(scene, [])).toBe(3);
    expect(cluesStillNeeded(scene, ['a', 'b', 'c', 'd'])).toBe(0);
    expect(cluesStillNeeded({}, [])).toBe(0);
  });
  it('locks the reveal choice until enough clues are found', () => {
    expect(choiceAvailability({ requiresClues: true }, scene, ['a'])).toEqual({ available: false, cluesMissing: 2 });
    expect(choiceAvailability({ requiresClues: true }, scene, ['a', 'b', 'c'])).toEqual({ available: true });
    expect(choiceAvailability({}, scene, [])).toEqual({ available: true });
  });
});

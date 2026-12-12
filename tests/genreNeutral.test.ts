import { describe, expect, it } from 'vitest';

// SPEC §6.1: engine, stage, map and store never hardcode genre nouns.
const FORBIDDEN = /\b(wizard|mana|torch(light)?|dungeon|goblin|dragon|sword|spell|fantasy|sci-?fi|detective|zombie|elf|dwarf|strength|dexterity|constitution|intelligence|wisdom|charisma)\b/i;

const sources = import.meta.glob('../src/{engine,store,components/stage,components/map}/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('genre neutrality', () => {
  it('finds the engine files to check', () => {
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(5);
  });
  for (const [file, text] of Object.entries(sources)) {
    it(`${file} has no genre nouns`, () => {
      expect(text.split('\n').filter((l) => FORBIDDEN.test(l))).toEqual([]);
    });
  }
});

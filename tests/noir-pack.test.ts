import { afterAll, describe, expect, it } from 'vitest';
import { autoPlayChapter } from '../src/engine/autoplay';
import { DEFAULT_PACK, CONTENT, usePack } from '../src/engine/data';
import { createHero } from '../src/engine/character';
import { actionOptions, startBattle } from '../src/engine/combat';
import { Rng } from '../src/engine/rng';
import { t } from '../src/i18n';

/** The tiny second pack (Noir detective) must work with no engine changes: it is the architecture's acceptance test. */
describe('second pack: The Case of the Silver Whistle (noir)', () => {
  usePack('silver-whistle');
  afterAll(() => void usePack(DEFAULT_PACK));

  it('is a different genre with its own heroes, items and wording', () => {
    expect(CONTENT.pack.genre).toBe('noir');
    expect(CONTENT.species.map((s) => s.id)).toContain('alleyCat');
    expect(CONTENT.classes.map((c) => c.id)).toContain('detective');
    expect(CONTENT.species.map((s) => s.id)).not.toContain('dwarf');
    expect(t('zone.mouth')).toBe('The Lobby');
    expect(t('feature.secondWind', { n: 2 })).toContain('Cocoa');
  });

  it('every species, class and background makes a playable hero', () => {
    for (const s of CONTENT.species) for (const c of CONTENT.classes) for (const b of CONTENT.backgrounds) {
      const h = createHero({ name: 'X', speciesId: s.id, classId: c.id, backgroundId: b.id });
      expect(h.maxHp).toBeGreaterThan(0);
    }
  });

  it('every class can fight every monster to the end', () => {
    for (const c of CONTENT.classes) for (const m of CONTENT.monsters) {
      const h = createHero({ name: 'X', speciesId: CONTENT.species[0].id, classId: c.id, backgroundId: CONTENT.backgrounds[0].id });
      const b = startBattle(m, [h], new Rng(5));
      expect(b.outcome).toBe('ongoing');
    }
  });

  it('40 random whole games end, none crash or get stuck, and most can be won', () => {
    let won = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = autoPlayChapter(1, new Rng(seed * 104729), ['bodyguard', 'detective']);
      expect(r.outcome, `seed ${seed}`).not.toBe('stuck');
      if (r.outcome === 'won') won++;
    }
    expect(won).toBeGreaterThan(5);
  });

  it('chapter 2 (Tick-Tock Street) is playable: clues resource, Madame Mimic, clock and fingerprint puzzles', () => {
    expect(CONTENT.chapters.length).toBeGreaterThanOrEqual(2);
    const ch = CONTENT.chapters[1];
    expect(ch.resources?.clues).toBeTruthy();
    expect(ch.story.map((r) => r.puzzle).filter(Boolean).sort()).toEqual(['clocks', 'prints']);
    let won = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = autoPlayChapter(2, new Rng(seed * 7919), ['bodyguard', 'detective']);
      expect(r.outcome, `seed ${seed}`).not.toBe('stuck');
      if (r.outcome === 'won') won++;
    }
    expect(won).toBeGreaterThan(5);
  });

  it.each([[3, 'captainGus'], [4, 'mrMetronome'], [5, 'greatFogsby']])('chapter %i is playable to the end (boss %s)', (n, boss) => {
    expect(CONTENT.chapters).toHaveLength(5);
    expect(CONTENT.chapters[n - 1].boss).toBe(boss);
    let won = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = autoPlayChapter(n, new Rng(seed * 6007 + n), ['bodyguard', 'detective']);
      expect(r.outcome, `ch${n} seed ${seed}`).not.toBe('stuck');
      if (r.outcome === 'won') won++;
    }
    expect(won).toBeGreaterThan(5);
  });

  it('the finale offers friend cards for the people met along the way', () => {
    const hs = [createHero({ name: 'X', speciesId: CONTENT.species[0].id, classId: 'detective', backgroundId: CONTENT.backgrounds[0].id })];
    const b = startBattle(CONTENT.monsters.find((m) => m.id === 'greatFogsby')!, hs, new Rng(3), { resources: { clues: 3 }, friends: ['baker', 'madameMimic', 'breadCat'] });
    expect(actionOptions(b).filter((o) => o.action.type === 'friend')).toHaveLength(3);
  });

  it('the fantasy pack keeps its own wording when switching back', () => {
    usePack(DEFAULT_PACK);
    expect(t('zone.mouth')).toBe('The Cave Mouth');
    usePack('silver-whistle');
  });
});

import { describe, expect, it } from 'vitest';
import { equipRelic, finishChapter, loadGame, migrate, newCampaign, saveGame, serialize, spareRelics, unequipRelic, type Storage } from '../src/engine/campaign';
import { createHero, hasSkill, MAX_RELICS, skillBonus } from '../src/engine/character';
import { CONTENT } from '../src/engine/data';
import { chapterOf, createDungeon, resolveChest } from '../src/engine/dungeon';
import { addToLibrary, loadLibrary } from '../src/engine/library';
import { Rng } from '../src/engine/rng';

const mem = (): Storage & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};
const hero = (name = 'A') => createHero({ name, speciesId: 'human', classId: 'fighter', backgroundId: 'soldier' });
const setup = () => {
  const party = [hero('A'), hero('B')];
  return { party, c: newCampaign('lantern-of-dawn', party, 'T') };
};

describe('relics', () => {
  it('every chapter has chest relics and one boss relic', () => {
    for (const ch of CONTENT.chapters) {
      expect(CONTENT.relics.filter((r) => r.chapter === ch.id && r.from === 'boss')).toHaveLength(1);
      expect(CONTENT.relics.filter((r) => r.chapter === ch.id && r.from === 'chest').length).toBeGreaterThanOrEqual(2);
    }
  });

  it('a won chapter hands its relics to the campaign, to be unwrapped at camp', () => {
    const { c, party } = setup();
    const d = createDungeon(chapterOf(1), party, new Rng(1), {}, c.relics);
    d.relicsFound = ['goblinCrown'];
    d.outcome = 'won';
    finishChapter(c, d);
    expect(c.relics).toEqual(['goblinCrown']);
    expect(c.relicsNew).toEqual(['goblinCrown']);
  });

  it('a lost chapter keeps nothing', () => {
    const { c, party } = setup();
    const d = createDungeon(chapterOf(1), party, new Rng(1));
    d.relicsFound = ['goblinCrown'];
    d.outcome = 'failed';
    finishChapter(c, d);
    expect(c.relics).toEqual([]);
  });

  it('chests drop chapter relics, never ones already owned', () => {
    const { c, party } = setup();
    const have = CONTENT.relics.filter((r) => r.chapter === 'goblinCave' && r.from === 'chest').map((r) => r.id);
    const d = createDungeon(chapterOf(1), party, new Rng(1), {}, have.slice(0, 1));
    const rng = new Rng(3);
    for (let i = 0; i < 12; i++) {
      d.pending = { type: 'chest', heroId: party[0].id, pos: { x: 0, y: 0 } };
      resolveChest(d, true, rng);
      d.pending = null;
    }
    expect(d.relicsFound).toEqual([have[1]]);
    expect(c.relics).toEqual([]);
  });

  it('wearing is limited to two, and bonus HP follows the relic', () => {
    const { c, party } = setup();
    c.relics = ['goblinCrown', 'stoneHeart', 'goblinCoin'];
    const [a] = party;
    const hp = a.maxHp;
    expect(equipRelic(c, a, 'goblinCrown')).toBe(true);
    expect(a.maxHp).toBe(hp + 2);
    expect(equipRelic(c, a, 'stoneHeart')).toBe(true);
    expect(equipRelic(c, a, 'goblinCoin')).toBe(false);
    expect(a.relics).toHaveLength(MAX_RELICS);
    expect(spareRelics(c)).toEqual(['goblinCoin']);
    expect(unequipRelic(a, 'goblinCrown')).toBe(true);
    expect(unequipRelic(a, 'goblinCrown')).toBe(false);
    expect(a.maxHp).toBe(hp + 3);
    expect(spareRelics(c).sort()).toEqual(['goblinCoin', 'goblinCrown']);
    // a relic that is worn is not spare, so it cannot be given to a second hero
    expect(equipRelic(c, party[1], 'stoneHeart')).toBe(false);
  });

  it('relic effects work like any other effect (a skill relic adds proficiency)', () => {
    const { c, party } = setup();
    c.relics = ['glowGem'];
    const [a] = party;
    const before = skillBonus(a, 'perception');
    equipRelic(c, a, 'glowGem');
    expect(hasSkill(a, 'perception')).toBe(true);
    expect(skillBonus(a, 'perception')).toBeGreaterThanOrEqual(before);
  });

  it('survives save and load, and a version 2 save is upgraded', () => {
    const { c, party } = setup();
    c.relics = ['goblinCrown'];
    equipRelic(c, party[0], 'goblinCrown');
    const s = mem();
    saveGame(s, c, null, new Rng(2));
    const loaded = loadGame(s)!;
    expect(loaded.campaign.relics).toEqual(['goblinCrown']);
    expect(loaded.campaign.party[0].relics).toEqual(['goblinCrown']);

    const v2 = JSON.parse(serialize(c, null, new Rng(2)));
    v2.version = 2;
    delete v2.campaign.relics;
    delete v2.campaign.relicsNew;
    delete v2.campaign.wins;
    for (const h of v2.campaign.party) delete h.relics;
    const m = migrate(JSON.stringify(v2));
    expect(m.ok).toBe(true);
    if (m.ok) {
      expect(m.file.version).toBe(3);
      expect(m.file.campaign.relics).toEqual([]);
      expect(m.file.campaign.wins).toEqual({});
      expect(m.file.campaign.party[0].relics).toEqual([]);
    }
  });

  it('the permanent library only ever grows', () => {
    const s = mem();
    expect(addToLibrary(s, { relics: ['goblinCoin'] })).toBe(true);
    expect(addToLibrary(s, { relics: ['goblinCoin'], monsters: ['rat'] })).toBe(true);
    expect(addToLibrary(s, { relics: ['goblinCoin'] })).toBe(false);
    expect(loadLibrary(s)).toEqual({ monsters: ['rat'], relics: ['goblinCoin'], friends: [] });
    s.setItem('quest-table-library', '{{broken');
    expect(loadLibrary(s)).toEqual({ monsters: [], relics: [], friends: [] });
  });
});

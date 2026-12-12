import { describe, expect, it } from 'vitest';
import { newCampaign } from '../src/engine/campaign';
import { badgesOf, chapterMonsters, friendList, mastery } from '../src/engine/collection';
import { createHero } from '../src/engine/character';
import { CONTENT } from '../src/engine/data';
import { HERO_NAMES, pickName } from '../src/engine/names';
import { Rng } from '../src/engine/rng';
import { colorNames, turnStrip } from '../src/ui/html';

const camp = () => newCampaign('lantern-of-dawn', [createHero({ name: 'A', speciesId: 'human', classId: 'fighter', backgroundId: 'soldier' })], 'T');
const none = { monsters: [], relics: [], friends: [] };

describe('hero names', () => {
  it('gives distinct, real names that start with different letters', () => {
    const rng = new Rng(5);
    const taken: string[] = [];
    for (let i = 0; i < 4; i++) taken.push(pickName(taken, rng));
    expect(new Set(taken).size).toBe(4);
    expect(new Set(taken.map((n) => n[0].toLowerCase())).size).toBe(4);
    for (const n of taken) expect(HERO_NAMES).toContain(n);
  });
});

describe('collection', () => {
  it('lists each chapter\'s small and big monsters only', () => {
    for (let i = 0; i < CONTENT.chapters.length; i++) {
      const ids = chapterMonsters(i);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(['minion', 'elite']).toContain(CONTENT.monsters.find((m) => m.id === id)!.kind);
    }
  });
  it('badges are earned from the save', () => {
    const c = camp();
    expect(badgesOf(c, none).some((b) => b.earned)).toBe(false);
    c.chapter = 2;
    c.flags['friend:babyDragon'] = true;
    c.flags['friend:bram'] = true;
    const got = badgesOf(c, none).filter((b) => b.earned).map((b) => b.id);
    expect(got).toEqual(expect.arrayContaining(['firstLight', 'friendMaker', 'dragonFriend']));
    expect(friendList(c, none).filter((f) => f.met).map((f) => f.id)).toEqual(expect.arrayContaining(['babyDragon', 'bram']));
  });
  it('mastery grows with wins', () => {
    const c = camp();
    expect(mastery(c, 'rat')).toBe(0);
    c.wins.rat = 1;
    expect(mastery(c, 'rat')).toBe(1);
    c.wins.rat = 3;
    expect(mastery(c, 'rat')).toBe(2);
  });
});

describe('hero colors in text', () => {
  it('colors names as whole words only', () => {
    const out = colorNames('Mira hits the Miranda rat.', [{ name: 'Mira', color: '#4c8dff' }]);
    expect(out).toContain('<b class="hname" style="color:#4c8dff">Mira</b> hits');
    expect(out).toContain('Miranda');
    expect(out.match(/hname/g)).toHaveLength(1);
  });
  it('shows now, next and then, skipping heroes who are down', () => {
    const mk = (n: string) => createHero({ name: n, speciesId: 'human', classId: 'fighter', backgroundId: 'soldier' });
    const hs = [mk('A'), mk('B'), mk('C'), mk('D')];
    hs[1].hp = 0;
    const html = turnStrip(hs, 0, () => '', (k) => k);
    expect(html).toContain('turn.now');
    expect(html.indexOf('>A<')).toBeLessThan(html.indexOf('>C<'));
    expect(html).not.toContain('>B<');
    expect(html).toContain('>D<');
  });
});

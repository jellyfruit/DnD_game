import { describe, expect, it } from 'vitest';
import {
  buy,
  campLevelUps,
  deserialize,
  finishChapter,
  isFinished,
  loadGame,
  newCampaign,
  saveGame,
  sell,
  serialize,
  shopItems,
  type Storage,
} from '../src/engine/campaign';
import { createHero, classFeatures } from '../src/engine/character';
import { chapterOf, createDungeon, move, DIRS } from '../src/engine/dungeon';
import { Rng } from '../src/engine/rng';

const hero = (classId: string, name = 'A') => createHero({ name, speciesId: 'human', classId, backgroundId: 'soldier' });
const mem = (): Storage & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

describe('campaign', () => {
  it('starts at chapter 1 and finishing it moves on and writes a recap', () => {
    const c = newCampaign('lantern-of-dawn', [hero('fighter'), hero('wizard', 'B')]);
    expect(c.chapter).toBe(1);
    const d = createDungeon(chapterOf(1), c.party, new Rng(1));
    d.outcome = 'won';
    finishChapter(c, d, ['goblin']);
    expect(c.chapter).toBe(2);
    expect(c.collection).toContain('goblin');
    expect(c.recap.length).toBeGreaterThan(0);
    expect(c.recap.length).toBeLessThanOrEqual(3);
    expect(isFinished(c)).toBe(false); // chapter 2 is next
  });

  it('friends made in a chapter are remembered for the finale', () => {
    const c = newCampaign('lantern-of-dawn', [hero('fighter')]);
    const d = createDungeon(chapterOf(1), c.party, new Rng(1));
    d.outcome = 'won';
    d.friends.push('bram', 'babyDragon');
    finishChapter(c, d);
    expect(c.flags['friend:bram']).toBe(true);
    expect(c.flags['friend:babyDragon']).toBe(true);
  });

  it('a lost chapter keeps the chapter number', () => {
    const c = newCampaign('lantern-of-dawn', [hero('fighter')]);
    const d = createDungeon(chapterOf(1), c.party, new Rng(1));
    d.outcome = 'failed';
    finishChapter(c, d);
    expect(c.chapter).toBe(1);
  });

  it('camp levels heroes up to the chapter milestone and rests them', () => {
    const c = newCampaign('lantern-of-dawn', [hero('fighter'), hero('rogue', 'B')]);
    expect(campLevelUps(c)).toHaveLength(0);
    c.chapter = 2;
    c.party[0].hp = 1;
    const ups = campLevelUps(c);
    expect(ups).toHaveLength(2);
    expect(c.party[0].level).toBe(2);
    expect(c.party[0].hp).toBe(c.party[0].maxHp);
    expect(classFeatures(c.party[0]).some((f) => f.id === 'actionSurge')).toBe(true);
    expect(c.party[0].uses.actionSurge).toBe(1);
    expect(campLevelUps(c)).toHaveLength(0);
  });

  it('shop checks gold and backpack space, and sell gives half back', () => {
    const h = hero('fighter');
    h.gold = 4;
    h.items = [];
    const potion = shopItems().find((s) => s.id === 'potion')!;
    expect(buy(h, potion)).toBe(true);
    expect(h.gold).toBe(1);
    expect(buy(h, potion)).toBe(false);
    expect(sell(h, 'potion')).toBe(1);
    expect(h.gold).toBe(2);
    h.gold = 99;
    h.items = ['rope', 'rope', 'rope', 'rope'];
    expect(buy(h, potion)).toBe(false);
  });
});

describe('saving', () => {
  it('round-trips a chapter in progress, including the random state', () => {
    const rng = new Rng(7);
    const c = newCampaign('lantern-of-dawn', [hero('fighter'), hero('cleric', 'B')]);
    const d = createDungeon(chapterOf(1), c.party, rng);
    for (let i = 0; i < 6; i++) if (!d.pending) move(d, DIRS[i % 4], rng);
    const text = serialize(c, d, rng);
    const back = deserialize(text)!;
    expect(back.dungeon!.chapter).toBe(d.chapter);
    expect(back.dungeon!.heroes).toBe(back.campaign.party);
    expect(back.dungeon!.tiles).toEqual(d.tiles);
    expect(back.rng.next()).toBe(rng.next());
    expect(back.campaign.party[1].name).toBe('B');
  });

  it('saves and loads through storage; damaged or unknown saves give null', () => {
    const s = mem();
    const rng = new Rng(3);
    const c = newCampaign('lantern-of-dawn', [hero('fighter')]);
    saveGame(s, c, null, rng);
    expect(loadGame(s)!.campaign.id).toBe(c.id);
    expect(loadGame(mem())).toBeNull();
    expect(deserialize('{not json')).toBeNull();
    expect(deserialize(JSON.stringify({ version: 99, campaign: c }))).toBeNull();
    expect(deserialize(serialize({ ...c, packId: 'nope' }, null, rng))).toBeNull();
  });
});

describe('save slots', () => {
  it('keeps several campaigns apart, lists them, deletes, exports and imports', async () => {
    const { saveGame, loadGame, listSaves, deleteSave, exportSave, importSave } = await import('../src/engine/campaign');
    const s = mem();
    const a = newCampaign('lantern-of-dawn', [hero('fighter', 'Dad')], 'Dad and Mia');
    const b = newCampaign('lantern-of-dawn', [hero('wizard', 'Kai')], 'Kai');
    expect(a.id).not.toBe(b.id);
    saveGame(s, a, null, new Rng(1));
    saveGame(s, b, null, new Rng(2));
    const list = listSaves(s);
    expect(list.map((x) => x.name).sort()).toEqual(['Dad and Mia', 'Kai']);
    expect(loadGame(s, a.id)!.campaign.party[0].name).toBe('Dad');
    expect(loadGame(s, b.id)!.campaign.name).toBe('Kai');
    const text = exportSave(s, a.id)!;
    deleteSave(s, a.id);
    expect(listSaves(s)).toHaveLength(1);
    expect(importSave(s, 'not a save')).toBeNull();
    expect(importSave(s, text)).toBe(a.id);
    expect(listSaves(s)).toHaveLength(2);
  });
  it('moves an old single save into a slot', async () => {
    const { listSaves, serialize } = await import('../src/engine/campaign');
    const s = mem();
    s.setItem('quest-table-save', serialize(newCampaign('lantern-of-dawn', [hero('fighter')], 'Old'), null, new Rng(1)));
    expect(listSaves(s).map((x) => x.name)).toEqual(['Old']);
    expect(s.getItem('quest-table-save')).toBeNull();
  });
});

describe('lantern light carries across chapters', () => {
  const play = (c: ReturnType<typeof newCampaign>, chapter: number, left: number | null, outcome: 'won' | 'failed' = 'won') => {
    const d = createDungeon(chapterOf(chapter), c.party, new Rng(1), c.flags);
    const start = d.resources.light;
    if (left !== null) d.resources.light = left;
    d.outcome = outcome;
    finishChapter(c, d);
    return { d, start };
  };

  it('light saved in one chapter is added to the next chapter that uses light', () => {
    const c = newCampaign('lantern-of-dawn', [hero('fighter')]);
    play(c, 1, null); // the Goblin Cave has no lantern
    const wood = play(c, 2, 2);
    expect(wood.start).toBe(chapterOf(2).resources!.light.start); // nothing saved yet
    expect(c.flags['carry:light']).toBe(2);
    const d = createDungeon(chapterOf(3), c.party, new Rng(1), c.flags);
    expect(d.resources.light).toBe(chapterOf(3).resources!.light.start + 2);
    expect(d.log.some((l) => l.key === 'dlog.resourceCarried.light' && l.params?.n === 2)).toBe(true);
  });

  it('carried light never goes over the lantern maximum, and an empty lantern still gets the chapter start', () => {
    const c = newCampaign('lantern-of-dawn', [hero('fighter')]);
    c.flags['carry:light'] = 99;
    expect(createDungeon(chapterOf(3), c.party, new Rng(1), c.flags).resources.light).toBe(chapterOf(3).resources!.light.max);
    c.flags['carry:light'] = 0;
    const d = createDungeon(chapterOf(3), c.party, new Rng(1), c.flags);
    expect(d.resources.light).toBe(chapterOf(3).resources!.light.start);
    expect(d.log.some((l) => l.key === 'dlog.resourceCarried.light')).toBe(false);
  });

  it('a lost chapter does not change the saved light, so a retry starts the same way', () => {
    const c = newCampaign('lantern-of-dawn', [hero('fighter')]);
    c.chapter = 3;
    c.flags['carry:light'] = 2;
    play(c, 3, 0, 'failed');
    expect(c.flags['carry:light']).toBe(2);
  });

  it('the saved light survives a save and load', () => {
    const c = newCampaign('lantern-of-dawn', [hero('fighter')]);
    c.flags['carry:light'] = 3;
    const back = deserialize(serialize(c, null, new Rng(1)))!;
    expect(back.campaign.flags['carry:light']).toBe(3);
  });
});

import { describe, expect, it } from 'vitest';
import { CONTENT, getMonster } from '../src/engine/data';
import { Rng } from '../src/engine/rng';
import { createHero } from '../src/engine/character';
import { actionOptions, isShielded, startBattle } from '../src/engine/combat';
import { createPuzzle, hintFor, pickShadow, useHint, type ShadowData } from '../src/engine/puzzle';

const heroes = () => [createHero({ name: 'A', speciesId: 'human', classId: 'fighter', backgroundId: CONTENT.backgrounds[0].id })];

describe('chapter 2: Whispering Wood', () => {
  it('has the chapter with a light resource and a puzzle', () => {
    const ch = CONTENT.chapters[1];
    expect(ch.id).toBe('whisperingWood');
    expect(ch.resources?.light.start).toBeGreaterThan(0);
    expect(ch.story.some((r) => r.puzzle)).toBe(true);
  });

  it('a shadow sprite blocks attacks until the party shines the lantern', () => {
    const res = { light: 2 };
    const b = startBattle(getMonster('shadowSprite'), heroes(), new Rng(1), { resources: res });
    expect(isShielded(b)).toBe(true);
    const atk = actionOptions(b).filter((o) => o.group === 'attack');
    expect(atk.every((o) => !o.enabled)).toBe(true);
    const shine = actionOptions(b).find((o) => o.action.type === 'counter')!;
    expect(shine.enabled).toBe(true);
  });

  it('with no light left the cloak fades so the game never gets stuck', () => {
    const b = startBattle(getMonster('shadowSprite'), heroes(), new Rng(1), { resources: { light: 0 } });
    expect(isShielded(b)).toBe(false);
  });

  it('Oakheart shows a hidden tell each round', () => {
    const b = startBattle(getMonster('oakheart'), heroes(), new Rng(2), { resources: { light: 3 } });
    expect(b.shield?.tell).toBeTruthy();
    expect(b.log.some((l) => l.key.startsWith('tell.oakheart.'))).toBe(true);
  });

  for (const kind of ['pattern', 'tracks', 'mirrors', 'alchemy'] as const) {
    it(`${kind} puzzle: right answer solves, hint 3 crosses out two wrong ones`, () => {
      const p = createPuzzle(kind, new Rng(3));
      const s = p.data as ShadowData;
      expect(s.options).toHaveLength(4);
      expect(new Set(s.options).size).toBe(4);
      useHint(p); useHint(p); useHint(p);
      expect(s.out).toHaveLength(2);
      expect(hintFor(p, 1).key).toBe(`puzzle.${kind}.hint1`);
      const wrong = [0, 1, 2, 3].find((i) => i !== s.answer && !s.out.includes(i))!;
      expect(pickShadow(p, wrong)).toBe(false);
      expect(pickShadow(p, s.answer)).toBe(true);
    });
  }
});

describe('chapter 3: Lost Dwarf Mine', () => {
  it('has gems as resources and the two new puzzles', async () => {
    const ch = CONTENT.chapters[2];
    expect(ch.id).toBe('lostDwarfMine');
    expect(Object.keys(ch.resources ?? {})).toEqual(expect.arrayContaining(['light', 'gemRed', 'gemBlue', 'gemGreen']));
    expect(ch.story.map((r) => r.puzzle).filter(Boolean).sort()).toEqual(['echo', 'scale']);
  });
  it('the Stone Warden is only open to the gem that glows', () => {
    const res = { gemRed: 2, gemBlue: 2, gemGreen: 2 };
    const b = startBattle(getMonster('stoneWarden'), heroes(), new Rng(4), { resources: res });
    const tell = b.shield!.tell!;
    expect(['red', 'blue', 'green']).toContain(tell);
    expect(isShielded(b)).toBe(true);
    expect(actionOptions(b).filter((o) => o.action.type === 'counter')).toHaveLength(3);
  });
  it('scale: the gems that add up to the target balance it; echo: copying the song works', async () => {
    const { addToPot, serveSoup, pressEcho, type: _ignore } = { ...(await import('../src/engine/puzzle')), type: 0 };
    void _ignore;
    const sc = createPuzzle('scale', new Rng(7));
    expect(serveSoup(sc)).toBe(false);
    for (const g of (sc.data as unknown as { solution: string[] }).solution) addToPot(sc, g);
    expect(serveSoup(sc)).toBe(true);
    const ec = createPuzzle('echo', new Rng(8));
    const seq = (ec.data as unknown as { seq: string[] }).seq;
    expect(pressEcho(ec, seq[0] === '🔴' ? '🔵' : '🔴')).toBe('wrong');
    let r = 'more';
    for (const n of seq) r = pressEcho(ec, n);
    expect(r).toBe('open');
  });
});

describe('chapter 4: Wizard\'s Tower', () => {
  it('has pages and light, both puzzles, and the Shade opens to a mirror or a page', () => {
    const ch = CONTENT.chapters[3];
    expect(ch.id).toBe('wizardTower');
    expect(Object.keys(ch.resources ?? {})).toEqual(expect.arrayContaining(['light', 'pages']));
    expect(ch.story.map((r) => r.puzzle).filter(Boolean)).toEqual(expect.arrayContaining(['mirrors', 'alchemy']));
    const b = startBattle(getMonster('shadeOfQuill'), heroes(), new Rng(3), { resources: { light: 1, pages: 1 } });
    expect(isShielded(b)).toBe(true);
    expect(actionOptions(b).filter((o) => o.action.type === 'counter').map((o) => o.labelKey).sort()).toEqual(['counter.mirror', 'counter.page']);
  });
  it('the mirror puzzle follows the light correctly', () => {
    for (let seed = 1; seed < 30; seed++) {
      const p = createPuzzle('mirrors', new Rng(seed));
      const s = p.data as ShadowData;
      let dir = 'E';
      const slash: Record<string, string> = { E: 'N', N: 'E', W: 'S', S: 'W' };
      const back: Record<string, string> = { E: 'S', S: 'E', W: 'N', N: 'W' };
      for (const m of s.prompt!.slice(2)) dir = (m.endsWith('╱') ? slash : back)[dir];
      expect(s.options[s.answer]).toBe({ N: '⬆️', E: '➡️', S: '⬇️', W: '⬅️' }[dir]);
    }
  });
});

describe("chapter 5: Nocturna's Lair", () => {
  const boss = (friends: string[]) => startBattle(getMonster('nocturna'), heroes(), new Rng(9), { friends });
  it('is the last chapter and has the parley boss and the riddle and star puzzles', () => {
    const ch = CONTENT.chapters[4];
    expect(ch.id).toBe('nocturnaLair');
    expect(CONTENT.chapters).toHaveLength(5);
    expect(ch.story.map((r) => r.puzzle).filter(Boolean).sort()).toEqual(['riddle', 'stars']);
  });
  it('showing the bottle pauses the fight and offers the endings the friends allow', async () => {
    const { performAction } = await import('../src/engine/combat');
    const b = boss(['babyDragon', 'bram', 'hermit']);
    const show = actionOptions(b).find((o) => o.action.type === 'parley')!;
    expect(show.enabled).toBe(true);
    performAction(b, show.action, new Rng(1));
    expect(b.parley).toBe('open');
    const picks = actionOptions(b);
    expect(picks.map((o) => o.labelKey)).toEqual(['parley.share', 'parley.together', 'parley.fight']);
    expect(picks.every((o) => o.enabled)).toBe(true);
    performAction(b, picks[0].action, new Rng(1));
    expect(b.outcome).toBe('befriended');
    expect(b.ending?.kind).toBe('shared');
  });
  it('without friends only "fight on" is open, and fighting on makes her angrier', async () => {
    const { performAction } = await import('../src/engine/combat');
    const b = boss([]);
    performAction(b, { type: 'parley' }, new Rng(1));
    const picks = actionOptions(b);
    expect(picks.filter((o) => o.enabled).map((o) => o.labelKey)).toEqual(['parley.fight']);
    performAction(b, { type: 'parleyPick', id: 'fight' }, new Rng(1));
    expect(b.parley).toBe('done');
    expect(b.enraged).toBe(true);
    expect(b.outcome).toBe('ongoing');
  });
  it('the all-together ending needs three friends', async () => {
    const { performAction } = await import('../src/engine/combat');
    const b = boss(['bram', 'goblinKing', 'lostWolf']);
    performAction(b, { type: 'parley' }, new Rng(1));
    const t = actionOptions(b).find((o) => o.labelKey === 'parley.together')!;
    expect(t.enabled).toBe(true);
    performAction(b, t.action, new Rng(1));
    expect(b.ending?.kind).toBe('together');
  });
});

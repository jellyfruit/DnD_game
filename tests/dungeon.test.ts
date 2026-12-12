import { describe, expect, it } from 'vitest';
import { buildCheck, performAction, startBattle } from '../src/engine/combat';
import { getMonster } from '../src/engine/data';
import { evaluateCheck } from '../src/engine/dice';
import {
  CHAPTER_1,
  DIRS,
  createDungeon,
  currentHero,
  endTurn,
  helpUp,
  key,
  lootChoices,
  move,
  moveTargets,
  resolveFight,
  resolveStory,
  senseFrom,
  skipStory,
  takeLoot,
  zoneOf,
  tileAt,
  turnsUntilWake,
  type Dungeon,
} from '../src/engine/dungeon';
import { puzzleAction, puzzleForceCheck, puzzleForceResolve, puzzleSkip } from '../src/engine/dungeon';
import { MAX_HINTS, soupSolution, sumPot, type DoorData, type ShadowData, type SoupData } from '../src/engine/puzzle';
import { PLUGINS, wickOf } from '../src/engine/plugins';
import { courageOf, createHero, earnCourage, giveCourage, spendCourage } from '../src/engine/character';
import { Rng } from '../src/engine/rng';

let SEED = 4;
const party = () => [
  createHero({ name: 'A', speciesId: 'human', classId: 'fighter', backgroundId: 'soldier' }),
  createHero({ name: 'B', speciesId: 'dwarf', classId: 'cleric', backgroundId: 'acolyte' }),
];

/** Clear whatever the last step asked for, as if the players handled it quickly. */
function settle(d: Dungeon, rng: Rng) {
  while (d.pending) {
    const p = d.pending;
    if (p.type === 'fight') {
      const heroes = p.heroIds.map((id) => d.heroes.find((h) => h.id === id)!);
      const b = startBattle(getMonster(p.monster), heroes, rng, { oneShot: p.oneShot });
      b.outcome = 'won';
      resolveFight(d, b);
    } else if (p.type === 'loot') takeLoot(d, null);
    else d.pending = null;
  }
}

describe('dungeon', () => {
  it('starts everyone on the entrance with 4 steps', () => {
    const d = createDungeon(CHAPTER_1, party(), new Rng(1));
    expect(d.steps).toBe(4);
    expect(Object.values(d.pos).every((p) => p.x === 0 && p.y === 0)).toBe(true);
    expect(moveTargets(d)).toHaveLength(4);
    expect(moveTargets(d).every((t) => t.reveal)).toBe(true);
    const dist = Math.abs(d.bossCell.x) + Math.abs(d.bossCell.y);
    expect(dist).toBeGreaterThanOrEqual(5);
    expect(dist).toBeLessThanOrEqual(6);
  });

  it('flipping a tile places it with a door back and ends movement', () => {
    const rng = new Rng(2);
    const d = createDungeon(CHAPTER_1, party(), rng);
    move(d, 'E', rng);
    const t = tileAt(d, { x: 1, y: 0 })!;
    expect(t.exits).toContain('W');
    expect(d.steps).toBe(0);
  });

  it('always lets the party reach the throne room', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = new Rng(seed);
      const d = createDungeon(CHAPTER_1, party(), rng);
      let flips = 0;
      while (!d.bossFound && flips < 40) {
        // A player following the clues: step through the unexplored doorway closest to the throne room.
        const hero = currentHero(d);
        const frontier: { x: number; y: number; dir: (typeof DIRS)[number]; dist: number }[] = [];
        for (const t of Object.values(d.tiles)) {
          for (const dir of t.exits) {
            const [dx, dy] = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }[dir];
            const n = { x: t.x + dx, y: t.y + dy };
            if (d.tiles[key(n)]) continue;
            frontier.push({ x: t.x, y: t.y, dir, dist: Math.abs(n.x - d.bossCell.x) + Math.abs(n.y - d.bossCell.y) });
          }
        }
        expect(frontier.length, `seed ${seed}: the cave closed up`).toBeGreaterThan(0);
        frontier.sort((a, b) => a.dist - b.dist);
        d.pos[hero.id] = { x: frontier[0].x, y: frontier[0].y };
        d.steps = 4;
        move(d, frontier[0].dir, rng);
        settle(d, rng);
        flips++;
        hero.hp = hero.maxHp;
      }
      expect(d.bossFound, `seed ${seed}`).toBe(true);
    }
  });

  it('a missed minion roll sends the hero back a step', () => {
    const rng = new Rng(3);
    const d = createDungeon(CHAPTER_1, party(), rng);
    const hero = currentHero(d);
    d.tiles['1,0'] = { x: 1, y: 0, kind: 'monster', exits: ['W'], monster: 'goblin' };
    move(d, 'E', rng);
    expect(d.pending?.type).toBe('fight');
    const p = d.pending as Extract<typeof d.pending, { type: 'fight' }>;
    const b = startBattle(getMonster(p.monster), [hero], rng, { oneShot: true });
    const action = { type: 'attack', weapon: 'longsword' } as const;
    performAction(b, action, rng, evaluateCheck(buildCheck(b, action)!, [1], rng));
    expect(b.outcome).toBe('retreat');
    resolveFight(d, b);
    expect(d.pos[hero.id]).toEqual({ x: 0, y: 0 });
    expect(tileAt(d, { x: 1, y: 0 })!.monster).toBe('goblin');
    expect(currentHero(d).id).not.toBe(hero.id);
  });

  it('friends next door join a big fight', () => {
    const rng = new Rng(4);
    const d = createDungeon(CHAPTER_1, party(), rng);
    d.tiles['1,0'] = { x: 1, y: 0, kind: 'monster', exits: ['W'], monster: 'troll' };
    move(d, 'E', rng);
    const p = d.pending as Extract<typeof d.pending, { type: 'fight' }>;
    expect(p.heroIds).toHaveLength(2);
  });

  it('beating the boss wins the chapter', () => {
    const rng = new Rng(5);
    const d = createDungeon(CHAPTER_1, party(), rng);
    d.bossCell = { x: 1, y: 0 };
    move(d, 'E', rng);
    expect(d.bossFound).toBe(true);
    expect(d.pending).toMatchObject({ type: 'puzzle', room: 'codeDoor' }); // the golden door comes first
    puzzleForceResolve(d, true);
    const p = d.pending as Extract<typeof d.pending, { type: 'fight' }>;
    expect(p.monster).toBe('goblinKing');
    const b = startBattle(getMonster('goblinKing'), d.heroes, rng);
    b.outcome = 'won';
    resolveFight(d, b);
    expect(d.outcome).toBe('won');
  });

  it('dizzy heroes are skipped and can be helped up', () => {
    const rng = new Rng(6);
    const d = createDungeon(CHAPTER_1, party(), rng);
    const [a, b] = d.heroes;
    b.hp = 0;
    endTurn(d);
    expect(currentHero(d).id).toBe(a.id);
    helpUp(d, b.id, new Rng(1));
    expect(b.hp).toBeGreaterThanOrEqual(2);
    expect(b.hp).toBeLessThanOrEqual(5);
  });

  it('a dizzy hero sits out 2 turns, then wakes up with 1 HP', () => {
    const d = createDungeon(CHAPTER_1, party(), new Rng(9));
    const [a, b] = d.heroes;
    b.hp = 0;
    endTurn(d); // B skipped (1), back to A
    expect(currentHero(d).id).toBe(a.id);
    expect(turnsUntilWake(d, b)).toBe(1);
    endTurn(d); // B skipped (2), back to A
    expect(currentHero(d).id).toBe(a.id);
    expect(b.hp).toBe(0);
    endTurn(d); // B wakes up and plays
    expect(currentHero(d).id).toBe(b.id);
    expect(b.hp).toBe(1);
    expect(turnsUntilWake(d, b)).toBe(2);
  });

  it('being helped up resets the wake-up countdown', () => {
    const d = createDungeon(CHAPTER_1, party(), new Rng(10));
    const [, b] = d.heroes;
    b.hp = 0;
    endTurn(d);
    endTurn(d); // B has waited 2 turns
    helpUp(d, b.id, new Rng(1)); // A helps B up, ending A's turn; B plays
    expect(b.hp).toBeGreaterThanOrEqual(2);
    b.hp = 0; // dizzy again later
    endTurn(d);
    expect(b.hp).toBe(0); // must wait the full 2 turns again
  });

  it('splits the cave into zones: mouth, warrens, throne approach', () => {
    const d = createDungeon(CHAPTER_1, party(), new Rng(SEED));
    expect(zoneOf(d, { x: 0, y: 0 })).toBe('mouth');
    expect(zoneOf(d, { x: d.bossCell.x + 1, y: d.bossCell.y })).toBe('throne');
    const mid = { x: Math.sign(d.bossCell.x) * 2, y: Math.sign(d.bossCell.y) * 1 };
    expect(zoneOf(d, mid)).toBe('warren');
  });

  it('each game draws 4 of the 6 story rooms (prisoner always) and puts them near the top of their zone decks', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const d = createDungeon(CHAPTER_1, party(), new Rng(seed));
      expect(d.drawn).toHaveLength(4);
      expect(d.drawn).toContain('prisoner');
      const all = [...d.decks.mouth, ...d.decks.warren, ...d.decks.throne].filter((c) => c.startsWith('story:')).map((c) => c.slice(6));
      expect(all.sort()).toEqual([...d.drawn].sort());
    }
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) createDungeon(CHAPTER_1, party(), new Rng(seed)).drawn.forEach((r) => seen.add(r));
    expect(seen.size).toBe(6);
  });

  it('a flag can add or hide story rooms', () => {
    const ch = { ...CHAPTER_1, storyDraw: undefined, story: [...CHAPTER_1.story, { ...CHAPTER_1.story[0], id: 'riverOnly', ifFlag: { key: 'lanternPath', value: 'river' } }] };
    expect(createDungeon(ch, party(), new Rng(1), {}).drawn).not.toContain('riverOnly');
    expect(createDungeon(ch, party(), new Rng(1), { lanternPath: 'river' }).drawn).toContain('riverOnly');
  });

  it('the drums get louder near the throne room', () => {
    const d = createDungeon(CHAPTER_1, party(), new Rng(4));
    const b = d.bossCell;
    expect(senseFrom(d, { x: 0, y: 0 })!.level).toBe('far');
    expect(senseFrom(d, { x: b.x + 1, y: b.y })).toEqual({ level: 'close', dirKey: 'dir.W' });
    expect(senseFrom(d, { x: b.x, y: b.y + 2 })).toEqual({ level: 'near', dirKey: 'dir.N' });
    d.bossFound = true;
    expect(senseFrom(d, { x: 0, y: 0 })).toBeNull();
  });

  /** Put a story room east of the entrance and walk the first hero into it. */
  function storyAt(id: string, seed: number) {
    const rng = new Rng(seed);
    const d = createDungeon(CHAPTER_1, party(), rng);
    d.tiles['1,0'] = { x: 1, y: 0, kind: 'story', story: id, exits: ['W', 'E'], zone: 'warren', flavor: 1 };
    move(d, 'E', rng);
    return { d, rng, hero: currentHero(d) };
  }

  it('entering a story room asks what to do', () => {
    const { d } = storyAt('echo', 11);
    expect(d.pending).toMatchObject({ type: 'story', story: 'echo' });
  });

  it('a key opens the prisoner cage without a roll, and Bram gives a clue and a gift', () => {
    const { d, hero } = storyAt('prisoner', 12);
    hero.items = ['key'];
    resolveStory(d, 'key', false, new Rng(1));
    expect(hero.items).not.toContain('key');
    expect(tileAt(d, { x: 1, y: 0 })!.done).toBe(true);
    expect(d.clue).not.toBeNull();
    expect(d.pending?.type).toBe('loot');
  });

  it('failing the bridge hurts and pushes you back; the bridge stays to try again', () => {
    const { d, hero } = storyAt('bridge', 13);
    const hp = hero.hp;
    resolveStory(d, 'jump', false, new Rng(1));
    expect(hero.hp).toBeLessThan(hp);
    expect(hero.hp).toBeGreaterThanOrEqual(hp - 4);
    expect(d.pos[hero.id]).toEqual({ x: 0, y: 0 });
    expect(tileAt(d, { x: 1, y: 0 })!.done).toBeFalsy();
    expect(currentHero(d).id).not.toBe(hero.id);
  });

  it('a noisy failure brings a guard; beat it and the room is still there', () => {
    const { d, rng, hero } = storyAt('prisoner', 14);
    resolveStory(d, 'force', false, new Rng(1));
    expect(d.pending).toMatchObject({ type: 'fight', monster: 'goblin' });
    const p = d.pending as Extract<typeof d.pending, { type: 'fight' }>;
    const b = startBattle(getMonster('goblin'), [hero], rng, { oneShot: true });
    b.outcome = 'won';
    resolveFight(d, b);
    expect(d.pending).toMatchObject({ type: 'story', story: 'prisoner' });
    expect(p.pos).toEqual({ x: 1, y: 0 });
  });

  it('"not now" on the bridge steps you back, elsewhere you stay', () => {
    const a = storyAt('bridge', 15);
    skipStory(a.d);
    expect(a.d.pos[a.hero.id]).toEqual({ x: 0, y: 0 });
    const b = storyAt('echo', 16);
    skipStory(b.d);
    expect(b.d.pos[b.hero.id]).toEqual({ x: 1, y: 0 });
  });

  it('everyone dizzy fails the chapter', () => {
    const d = createDungeon(CHAPTER_1, party(), new Rng(7));
    d.heroes.forEach((h) => (h.hp = 0));
    endTurn(d);
    expect(d.outcome).toBe('failed');
  });

  it('loot respects class rules and full backpacks', () => {
    const [warrior, cleric] = party();
    expect(lootChoices(cleric, { type: 'armor', id: 'chainMail' })).toEqual([]); // not trained in heavy armor
    expect(lootChoices(warrior, { type: 'armor', id: 'chainShirt' })).toHaveLength(1);
    // A fighter has a sword and shield: the two slots are full, so a new weapon means swapping.
    expect(lootChoices(warrior, { type: 'weapon', id: 'handaxe' })).toHaveLength(1);
    warrior.shield = false;
    expect(lootChoices(warrior, { type: 'weapon', id: 'handaxe' })).toEqual([{ replace: null }]);
    warrior.items = ['potion', 'potion', 'potion', 'potion'];
    expect(lootChoices(warrior, { type: 'item', id: 'torch' })).toHaveLength(4);
  });

  it('only connected doorways can be walked through', () => {
    const rng = new Rng(8);
    const d = createDungeon(CHAPTER_1, party(), rng);
    d.tiles['1,0'] = { x: 1, y: 0, kind: 'corridor', exits: ['N'] };
    expect(moveTargets(d).find((t) => t.dir === 'E')).toBeUndefined();
    expect(DIRS).toHaveLength(4);
  });
});

describe('lantern wick and courage', () => {
  const fresh = (seed = 21) => createDungeon(CHAPTER_1, party(), new Rng(seed));

  it('burns one segment each full round, and the boss comes when it is out', () => {
    const d = fresh();
    expect(wickOf(d)).toEqual({ left: 12, max: 12, surged: false });
    for (let i = 0; i < 2; i++) endTurn(d); // two heroes = one round
    expect(wickOf(d)!.left).toBe(11);
    wickOf(d)!.left = 1;
    d.pending = null;
    for (let i = 0; i < 2 && !d.pending; i++) endTurn(d);
    expect(wickOf(d)!.surged).toBe(true);
    expect(d.pending).toMatchObject({ type: 'fight', monster: d.chapter.boss });
    expect(d.outcome).toBe('exploring'); // never a loss
  });

  it('the boss only comes once', () => {
    const d = fresh();
    wickOf(d)!.left = 1;
    for (let i = 0; i < 2 && !d.pending; i++) endTurn(d);
    d.pending = null;
    d.tiles['0,0'].monster = null;
    for (let i = 0; i < 6; i++) endTurn(d);
    expect(d.pending).toBeNull();
  });

  it('a campfire relights 3 segments but never past the max', () => {
    const d = fresh();
    wickOf(d)!.left = 5;
    d.tiles['1,0'] = { x: 1, y: 0, kind: 'campfire', exits: ['W', 'E'], zone: 'mouth', flavor: 1 };
    move(d, 'E', new Rng(1));
    expect(wickOf(d)!.left).toBe(8);
  });

  it('courage: earned up to 3, spent for advantage, given to a friend', () => {
    const [a, b] = party();
    expect([earnCourage(a), earnCourage(a), earnCourage(a), earnCourage(a)]).toEqual([true, true, true, false]);
    expect(courageOf(a)).toBe(3);
    const spec = { adv: [] as string[] };
    expect(spendCourage(a, spec)).toBe(true);
    expect(spec.adv).toEqual(['adv.courage']);
    expect(spendCourage(a, spec)).toBe(false); // already has advantage
    expect(courageOf(a)).toBe(2);
    expect(giveCourage(a, b)).toBe(true);
    expect([courageOf(a), courageOf(b)]).toEqual([1, 1]);
    expect(giveCourage(a, a)).toBe(false);
  });
});

describe('puzzle rooms', () => {
  function puzzleAt(id: string, seed: number) {
    const rng = new Rng(seed);
    const d = createDungeon(CHAPTER_1, party(), rng);
    d.tiles['1,0'] = { x: 1, y: 0, kind: 'story', story: id, exits: ['W', 'E'], zone: 'warren', flavor: 1 };
    move(d, 'E', rng);
    const pz = () => (d.pending as Extract<typeof d.pending, { type: 'puzzle' }>).puzzle;
    return { d, hero: currentHero(d), pz };
  }

  it('every chapter-1 game has at least one puzzle room', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const d = createDungeon(CHAPTER_1, party(), new Rng(seed));
      expect(d.drawn.some((id) => CHAPTER_1.story.find((r) => r.id === id)!.puzzle)).toBe(true);
    }
  });

  it('shadow match: a wrong pick wiggles, the right one gives a star and loot', () => {
    const { d, hero, pz } = puzzleAt('shadowMatch', 31);
    const s = pz().data as ShadowData;
    const wrong = [0, 1, 2, 3].find((i) => i !== s.answer)!;
    puzzleAction(d, { type: 'pick', i: wrong });
    expect(d.pending?.type).toBe('puzzle');
    expect(pz().lastWrong).toBe(true);
    const stars = hero.stars;
    puzzleAction(d, { type: 'pick', i: s.answer });
    expect(hero.stars).toBeGreaterThan(stars);
    expect(tileAt(d, { x: 1, y: 0 })!.done).toBe(true);
    expect(d.pending === null || d.pending.type === 'loot').toBe(true);
  });

  it('shadow match: the third hint crosses out two wrong answers', () => {
    const { d, pz } = puzzleAt('shadowMatch', 32);
    for (let i = 0; i < MAX_HINTS + 2; i++) puzzleAction(d, { type: 'hint' });
    const s = pz().data as ShadowData;
    expect(pz().hints).toBe(MAX_HINTS);
    expect(s.out).toHaveLength(2);
    expect(s.out).not.toContain(s.answer);
  });

  it('soup: the target is 5-9, a wrong soup empties the pot, the right one wins', () => {
    for (let n = 5; n <= 9; n++) expect(sumPot(soupSolution(n))).toBe(n);
    const { d, pz } = puzzleAt('goblinSoup', 33);
    const s = pz().data as SoupData;
    expect(s.target).toBeGreaterThanOrEqual(5);
    expect(s.target).toBeLessThanOrEqual(9);
    puzzleAction(d, { type: 'add', v: '🐀' });
    puzzleAction(d, { type: 'serve' });
    expect(pz().lastWrong).toBe(true);
    expect((pz().data as SoupData).pot).toEqual([]);
    for (const e of s.solution) puzzleAction(d, { type: 'add', v: e });
    puzzleAction(d, { type: 'serve' });
    expect(tileAt(d, { x: 1, y: 0 })!.done).toBe(true);
  });

  it('forcing it gives only a coin, and a failed force leaves the puzzle open', () => {
    const { d, hero } = puzzleAt('goblinSoup', 34);
    expect(puzzleForceCheck(d)!.target).toBe(8);
    const gold = hero.gold;
    const stars = hero.stars;
    puzzleForceResolve(d, false);
    expect(d.pending?.type).toBe('puzzle');
    puzzleForceResolve(d, true);
    expect(hero.gold).toBe(gold + 1);
    expect(hero.stars).toBe(stars);
    expect(d.pending).toBeNull();
  });

  it('"not now" leaves the puzzle for later', () => {
    const { d, hero } = puzzleAt('shadowMatch', 35);
    puzzleSkip(d);
    expect(d.pending).toBeNull();
    expect(tileAt(d, { x: 1, y: 0 })!.done).toBeFalsy();
    expect(d.pos[hero.id]).toEqual({ x: 1, y: 0 });
  });

  it('code door: symbols show up on walls as rooms are flipped, and the right code opens the way', () => {
    const rng = new Rng(36);
    const d = createDungeon(CHAPTER_1, party(), rng);
    expect(d.door!.code).toHaveLength(3);
    expect(new Set(d.door!.code).size).toBe(3);
    // flip enough rooms to find all three symbols
    d.flips = 0;
    d.bossCell = { x: 9, y: 9 };
    for (let i = 0; i < 8; i++) {
      d.tiles[key({ x: i + 1, y: 0 })] && delete d.tiles[key({ x: i + 1, y: 0 })];
    }
    d.door!.revealAt = [1, 2, 3];
    let x = 0;
    while (d.flips < 3) {
      d.pending = null;
      d.steps = 4;
      const t = moveTargets(d).find((m) => m.reveal);
      if (!t) break;
      move(d, t.dir, rng);
      x++;
      if (x > 20) break;
    }
    expect(d.door!.found.every(Boolean)).toBe(true);
    expect(d.log.filter((e) => e.key === 'dlog.glyph')).toHaveLength(3);

    d.bossCell = { x: 0, y: 0 };
    const boss = { x: 0, y: -1 };
    d.bossCell = boss;
    d.tiles[key(boss)] = { ...boss, kind: 'boss', exits: [...DIRS], monster: 'goblinKing', zone: 'throne', flavor: 1 };
    d.pos[currentHero(d).id] = { x: 0, y: 0 };
    d.pending = null;
    d.steps = 4;
    d.tiles['0,0'].exits = [...DIRS];
    move(d, 'N', rng);
    expect(d.pending).toMatchObject({ type: 'puzzle', room: 'codeDoor' });
    const door = (d.pending as unknown as { puzzle: { data: DoorData; lastWrong?: boolean } }).puzzle;
    expect((door.data as DoorData).found.every(Boolean)).toBe(true);
    const wrongCode = d.door!.code.slice().reverse();
    for (const g of wrongCode[0] === d.door!.code[0] ? [d.door!.code[1], d.door!.code[0], d.door!.code[2]] : wrongCode) puzzleAction(d, { type: 'symbol', v: g });
    expect(door.lastWrong).toBe(true);
    for (const g of d.door!.code) puzzleAction(d, { type: 'symbol', v: g });
    expect(tileAt(d, boss)!.opened).toBe(true);
    expect(d.pending).toMatchObject({ type: 'fight', monster: 'goblinKing' });
  });
});

describe('chapter plugins', () => {
  it('a chapter without the wick plugin has no wick and never calls the boss', () => {
    const d = createDungeon({ ...CHAPTER_1, plugins: [] }, party(), new Rng(41));
    expect(wickOf(d)).toBeUndefined();
    for (let i = 0; i < 40; i++) endTurn(d);
    expect(d.bossCalled).toBeFalsy();
  });

  it('a new plugin can be added with only hooks: it keeps its own saved state', () => {
    PLUGINS.counter = {
      id: 'counter',
      start: (api) => void (api.state.rounds = 0),
      roundEnd: (api) => void (api.state.rounds = (api.state.rounds as number) + 1),
    };
    const d = createDungeon({ ...CHAPTER_1, plugins: ['counter'] }, party(), new Rng(42));
    for (let i = 0; i < 6; i++) endTurn(d); // two heroes: 3 rounds
    expect(d.plugins.counter.rounds).toBe(3);
    delete PLUGINS.counter;
  });
});

describe('regression: a dungeon started before friends were tracked', () => {
  it('rescuing the prisoner (Bend the bars) still works and remembers the friend', async () => {
    const { CONTENT } = await import('../src/engine/data');
    const { createDungeon, resolveStory } = await import('../src/engine/dungeon');
    const { createHero } = await import('../src/engine/character');
    const { Rng } = await import('../src/engine/rng');
    const { serialize, deserialize, newCampaign } = await import('../src/engine/campaign');
    const h = createHero({ name: 'A', speciesId: 'human', classId: 'fighter', backgroundId: 'soldier' });
    const d = createDungeon(CONTENT.chapters[0], [h], new Rng(3));
    delete (d as { friends?: string[] }).friends; // what an older running game looks like
    d.pending = { type: 'story', heroId: h.id, story: 'prisoner', pos: { x: 0, y: 0 } } as never;
    expect(() => resolveStory(d, 'force', true, new Rng(3))).not.toThrow();
    expect(d.friends).toContain('bram');
    // and an old save without the field loads with an empty list
    const c = newCampaign('lantern-of-dawn', [h]);
    const text = JSON.parse(serialize(c, createDungeon(CONTENT.chapters[0], [h], new Rng(4)), new Rng(1)));
    delete text.dungeon.friends;
    expect(deserialize(JSON.stringify(text))!.dungeon!.friends).toEqual([]);
  });
});

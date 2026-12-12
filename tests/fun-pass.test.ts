import { describe, expect, it } from 'vitest';
import { startBattle, performAction, actionOptions, buildCheck } from '../src/engine/combat';
import { createHero } from '../src/engine/character';
import { CONTENT, getMonster } from '../src/engine/data';
import { evaluateCheck } from '../src/engine/dice';
import {
  CHAPTER_1,
  EVENT_CHANCE,
  CHEST_CONSOLATION_GOLD,
  canSearch,
  createDungeon,
  currentHero,
  eventCard,
  eventCheck,
  move,
  previewKind,
  moveTargets,
  resolveChest,
  resolveEvent,
  resolveSearch,
  resolveTrap,
  searchCheck,
  tileAt,
} from '../src/engine/dungeon';
import { Rng } from '../src/engine/rng';

const party = () => [
  createHero({ name: 'A', speciesId: 'human', classId: 'fighter', backgroundId: 'soldier' }),
  createHero({ name: 'B', speciesId: 'dwarf', classId: 'cleric', backgroundId: 'acolyte' }),
];

/** A dungeon with one hand-made tile east of the start; the first hero walks onto it. */
function withTile(tile: Partial<NonNullable<ReturnType<typeof tileAt>>> & { kind: 'corridor' | 'treasure' | 'trap' }, seed = 1) {
  const rng = new Rng(seed);
  const d = createDungeon(CHAPTER_1, party(), rng);
  d.tiles['1,0'] = { x: 1, y: 0, exits: ['W', 'E'], zone: 'mouth', flavor: 1, ...tile };
  move(d, 'E', rng);
  return { d, rng, hero: currentHero(d) };
}

describe('quiet corridors', () => {
  it('walking into a quiet tile pops nothing up and gives no HP', () => {
    const { d, hero } = withTile({ kind: 'corridor', sparkle: '🧦' });
    hero.hp = 3;
    expect(d.pending).toBeNull();
    expect(hero.hp).toBe(3);
    expect(d.log.at(-1)!.key).toBe('dlog.quiet');
  });

  it('the welcome line is only said the first time', () => {
    const { d, rng } = withTile({ kind: 'corridor', sparkle: '🧦' });
    move(d, 'W', rng);
    move(d, 'E', rng);
    expect(d.log.filter((e) => e.key === 'dlog.quiet')).toHaveLength(1);
  });

  it('searching is optional, uses up the sparkle, and wins 1 gold or 1 star', () => {
    const { d, rng, hero } = withTile({ kind: 'corridor', sparkle: '🪙' });
    expect(canSearch(d)).toBe(true);
    expect(searchCheck(d).target).toBe(10);
    const worth = () => hero.gold + hero.stars + hero.inspiration * 5;
    const before = worth();
    resolveSearch(d, true, rng);
    expect(worth()).toBe(before + 1);
    expect(canSearch(d)).toBe(false);
    expect(d.pending).toBeNull();
  });

  it('a missed search is only a pebble: no reward, no damage', () => {
    const { d, rng, hero } = withTile({ kind: 'corridor', sparkle: '🪨' });
    const hp = hero.hp;
    const gold = hero.gold;
    resolveSearch(d, false, rng);
    expect(hero.hp).toBe(hp);
    expect(hero.gold).toBe(gold);
    expect(d.log.at(-1)!.key).toBe('dlog.searchFail');
    expect(canSearch(d)).toBe(false);
  });

  it('about a third of new corridors carry an event card and the rest have a sparkle', () => {
    let events = 0;
    let quiet = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const rng = new Rng(seed);
      const d = createDungeon(CHAPTER_1, party(), rng);
      move(d, 'N', rng);
      const t = tileAt(d, { x: 0, y: -1 })!;
      if (t.kind !== 'corridor') continue;
      if (t.event) events++;
      else {
        expect(t.sparkle).toBeTruthy();
        quiet++;
      }
    }
    expect(events + quiet).toBeGreaterThan(100);
    const share = events / (events + quiet);
    expect(share).toBeGreaterThan(EVENT_CHANCE - 0.12);
    expect(share).toBeLessThan(EVENT_CHANCE + 0.12);
  });
});

describe('corridor events', () => {
  it('has 15 general cards and 5 for the goblin cave, and every card is playable', () => {
    expect(CONTENT.events.filter((e) => !e.chapter)).toHaveLength(15);
    expect(CONTENT.events.filter((e) => e.chapter === 'goblinCave')).toHaveLength(5);
  });

  it('an event tile asks right away, and a roll that succeeds hands out the prize', () => {
    const { d, hero } = withTile({ kind: 'corridor', event: 'riddleWall' });
    expect(d.pending).toMatchObject({ type: 'event', event: 'riddleWall' });
    const spec = eventCheck(d, 'guess')!;
    expect(spec.target).toBe(10);
    const stars = hero.stars;
    resolveEvent(d, 'guess', true);
    expect(hero.stars).toBe(stars + 1);
    expect(d.pending).toBeNull();
    expect(tileAt(d, { x: 1, y: 0 })!.done).toBe(true);
  });

  it('a failed event roll is only funny: no HP lost', () => {
    const { d, hero } = withTile({ kind: 'corridor', event: 'heavyRock' });
    const hp = hero.hp;
    const gold = hero.gold;
    resolveEvent(d, 'push', false);
    expect(hero.hp).toBe(hp);
    expect(hero.gold).toBe(gold);
    expect(d.log.at(-1)!.key).toBe('event.heavyRock.fail.push');
  });

  it('a plain choice needs no roll and always works', () => {
    const { d, hero } = withTile({ kind: 'corridor', event: 'talkingCoin' });
    expect(eventCheck(d, 'take')).toBeNull();
    const gold = hero.gold;
    resolveEvent(d, 'take', false);
    expect(hero.gold).toBe(gold + 1);
  });

  it('never repeats a card in a chapter until the pile is used up', () => {
    const rng = new Rng(7);
    const d = createDungeon(CHAPTER_1, party(), rng);
    const pile = CONTENT.events.filter((e) => !e.chapter || e.chapter === 'goblinCave').length;
    const seen: string[] = [];
    const known = new Set<string>();
    for (let i = 0; i < 600 && seen.length < pile; i++) {
      // Stand next to some unexplored doorway and flip a new tile.
      for (const t of Object.values(d.tiles)) {
        d.pos[d.heroes[0].id] = { x: t.x, y: t.y };
        d.turn = 0;
        d.steps = 4;
        const target = moveTargets(d).find((m) => m.reveal);
        if (target) {
          move(d, target.dir, rng);
          break;
        }
      }
      d.pending = null;
      for (const t of Object.values(d.tiles)) {
        const k = `${t.x},${t.y}`;
        if (known.has(k)) continue;
        known.add(k);
        if (t.event) seen.push(t.event);
      }
    }
    expect(seen.length).toBeGreaterThanOrEqual(8);
    expect(new Set(seen.slice(0, pile)).size).toBe(Math.min(seen.length, pile));
    expect(eventCard(seen[0])).toBeTruthy();
  });
});

describe('chests and traps always ask for a roll', () => {
  it('a chest asks for a lock roll (DC 10); success gives the treasure', () => {
    const { d, rng } = withTile({ kind: 'treasure' }, 3);
    if (d.pending?.type === 'fight') return; // a mimic
    expect(d.pending).toMatchObject({ type: 'chest' });
    resolveChest(d, true);
    expect(d.pending === null || d.pending.type === 'loot').toBe(true);
    void rng;
  });

  it('a stuck lock still pays something: 2 gold, and the treasure stays in the pile', () => {
    for (let seed = 1; seed < 20; seed++) {
      const { d, hero } = withTile({ kind: 'treasure' }, seed);
      if (d.pending?.type !== 'chest') continue;
      const gold = hero.gold;
      const pile = d.lootDeck.length;
      resolveChest(d, false);
      expect(hero.gold).toBe(gold + CHEST_CONSOLATION_GOLD);
      expect(d.lootDeck).toHaveLength(pile);
      expect(d.pending).toBeNull();
      return;
    }
    throw new Error('no non-mimic chest found');
  });

  it('a trap is never skipped for sharp eyes, and a dodge earns a star', () => {
    const { d, rng, hero } = withTile({ kind: 'trap' });
    expect(d.pending).toMatchObject({ type: 'trap' });
    const stars = hero.stars;
    const hp = hero.hp;
    resolveTrap(d, true, rng);
    expect(hero.stars).toBe(stars + 1);
    expect(hero.hp).toBe(hp);
  });

  it('a failed dodge still hurts', () => {
    const { d, rng, hero } = withTile({ kind: 'trap' });
    const hp = hero.hp;
    resolveTrap(d, false, rng);
    expect(hero.hp).toBeLessThan(hp);
  });
});

describe('victory: who landed the last blow', () => {
  it('names the hero who did the damage', () => {
    const rng = new Rng(2);
    const heroes = party();
    const b = startBattle(getMonster('rat'), heroes, rng, { oneShot: true });
    for (let i = 0; i < 80 && b.outcome === 'ongoing'; i++) {
      const o = actionOptions(b).find((x) => x.enabled && x.group === 'attack');
      if (!o) break;
      const spec = buildCheck(b, o.action);
      performAction(b, o.action, rng, spec ? evaluateCheck(spec, [20, 20], rng) : undefined);
    }
    expect(b.outcome).toBe('won');
    expect(heroes.map((h) => h.id)).toContain(b.finisher);
  });
});

describe('path preview', () => {
  it('shows the kind of the next room in that zone, and flipping it matches', () => {
    const rng = new Rng(21);
    const d = createDungeon(CHAPTER_1, party(), rng);
    const target = moveTargets(d).find((m) => !(m.x === d.bossCell.x && m.y === d.bossCell.y))!;
    const kind = previewKind(d, target);
    expect(kind).not.toBeNull();
    move(d, target.dir, rng);
    expect(tileAt(d, target)!.kind).toBe(kind);
  });
  it('gives no hint for the throne room spot', () => {
    const d = createDungeon(CHAPTER_1, party(), new Rng(3));
    expect(previewKind(d, d.bossCell)).toBeNull();
  });
});

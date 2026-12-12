import { usesInitiative } from './rules';
import { actionOptions, buildCheck, pageSpellsOf, performAction, startBattle } from './combat';
import { createHero } from './character';
import { CONTENT, getMonster } from './data';
import { evaluateCheck, d20Count, type CheckSpec } from './dice';
import {
  DIRS,
  createDungeon,
  endTurn,
  key,
  lootChoices,
  move,
  moveTargets,
  puzzleAction,
  puzzleForceCheck,
  puzzleForceResolve,
  puzzleSkip,
  resolveFight,
  resolveStory,
  resolveTrap,
  skipStory,
  storyCheck,
  storyRoom,
  takeLoot,
  trapCheck,
  chestCheck,
  resolveChest,
  eventCard,
  eventCheck,
  resolveEvent,
  canSearch,
  searchCheck,
  resolveSearch,
  type Dungeon,
} from './dungeon';
import { CHOICE_KINDS, type DoorData, type EchoData, type ShadowData, type SoupData } from './puzzle';
import type { Rng } from './rng';

export interface PlayResult {
  outcome: 'won' | 'failed' | 'stuck';
  turns: number;
  fights: number;
}

const roll = (spec: CheckSpec, rng: Rng) => evaluateCheck(spec, Array.from({ length: d20Count(spec) }, () => rng.int(1, 20)), rng);

/** A random-but-sensible player for tests: plays a whole chapter of the current pack on its own. */
export function autoPlayChapter(chapterNo: number, rng: Rng, classes = ['fighter', 'cleric']): PlayResult {
  const speciesList = CONTENT.species;
  const heroes = classes.map((c, i) => createHero({ name: `P${i}`, speciesId: speciesList[i % speciesList.length].id, classId: c, backgroundId: CONTENT.backgrounds[0].id }));
  const d: Dungeon = createDungeon(CONTENT.chapters[chapterNo - 1], heroes, rng);
  let fights = 0;
  let guard = 0;
  while (d.outcome === 'exploring' && guard++ < 4000) {
    const p = d.pending;
    if (p?.type === 'fight') {
      fights++;
      const hs = p.heroIds.map((id) => d.heroes.find((h) => h.id === id)!);
      const b = startBattle(getMonster(p.monster), hs, rng, { oneShot: p.oneShot, resources: d.resources, pageSpells: pageSpellsOf(d.chapter.resources), friends: d.friends, initiative: usesInitiative(hs, getMonster(p.monster).kind, false) });
      let g = 0;
      while (b.outcome === 'ongoing' && g++ < 300) {
        const opts = actionOptions(b).filter((o) => o.enabled && o.action.type !== 'row');
        const atk = opts.filter((o) => o.group === 'attack' || o.group === 'magic');
        const pool = atk.length ? atk : opts;
        const o = pool[rng.int(0, pool.length - 1)];
        const spec = buildCheck(b, o.action);
        performAction(b, o.action, rng, spec ? roll(spec, rng) : undefined);
      }
      resolveFight(d, b);
    } else if (p?.type === 'loot') {
      const hero = d.heroes.find((h) => h.id === p.heroId)!;
      const choices = lootChoices(hero, p.loot);
      takeLoot(d, choices.length && choices[0].replace === null ? choices[0] : null);
    } else if (p?.type === 'trap') {
      resolveTrap(d, roll(trapCheck(d), rng).success, rng);
    } else if (p?.type === 'chest') {
      resolveChest(d, roll(chestCheck(d), rng).success, rng);
    } else if (p?.type === 'event') {
      const opts = eventCard(p.event).options;
      const o = opts[rng.int(0, opts.length - 1)];
      const spec = eventCheck(d, o.id);
      resolveEvent(d, o.id, spec ? roll(spec, rng).success : true);
    } else if (p?.type === 'puzzle') {
      // A clever player solves it most of the time; otherwise they force it.
      const z = p.puzzle;
      if (rng.next() < 0.7) {
        if (CHOICE_KINDS.includes(z.kind)) puzzleAction(d, { type: 'pick', i: (z.data as ShadowData).answer });
        else if (z.kind === 'soup' || z.kind === 'scale') {
          for (const e of (z.data as SoupData).solution) puzzleAction(d, { type: 'add', v: e });
          puzzleAction(d, { type: 'serve' });
        } else if (z.kind === 'echo') for (const g of (z.data as EchoData).seq) puzzleAction(d, { type: 'symbol', v: g });
        else for (const g of (z.data as DoorData).code) puzzleAction(d, { type: 'symbol', v: g });
      } else {
        const spec = puzzleForceCheck(d);
        if (spec && roll(spec, rng).success) puzzleForceResolve(d, true);
        else puzzleSkip(d);
      }
    } else if (p?.type === 'story') {
      const room = storyRoom(d, p.story);
      const hero = d.heroes.find((h) => h.id === p.heroId)!;
      const usable = room.options.filter((o) => !o.item || hero.items.includes(o.item));
      if (!usable.length) skipStory(d);
      else {
        const o = usable[rng.int(0, usable.length - 1)];
        const spec = storyCheck(d, o.id);
        resolveStory(d, o.id, spec ? roll(spec, rng).success : true, rng);
      }
    } else if (canSearch(d) && rng.next() < 0.5) {
      resolveSearch(d, roll(searchCheck(d), rng).success, rng);
    } else if (d.steps > 0 && moveTargets(d).length) {
      // Walk toward the unexplored doorway nearest the throne room (like a player following clues).
      const targets = moveTargets(d);
      const dist = (x: number, y: number) => Math.abs(x - d.bossCell.x) + Math.abs(y - d.bossCell.y);
      const best = targets.reduce((a, b) => (dist(b.x, b.y) < dist(a.x, a.y) ? b : a));
      const frontier = Object.values(d.tiles).some((t) => DIRS.some((dir) => t.exits.includes(dir) && !d.tiles[key({ x: t.x + { N: 0, E: 1, S: 0, W: -1 }[dir], y: t.y + { N: -1, E: 0, S: 1, W: 0 }[dir] })]));
      if (!frontier && !d.bossFound) break;
      move(d, best.dir, rng);
    } else {
      endTurn(d);
    }
  }
  return { outcome: d.outcome === 'exploring' ? 'stuck' : d.outcome, turns: d.round, fights };
}

import { describe, expect, it } from 'vitest';
import { stepToward } from './helpers';
import {
  adjacentIds, applyRegionBonus, centerOf, cellsOf, clearTile, directionOf, distance, dropPathSceneRecords, drawPathEvent, fallbackFlipsOf,
  findCompletedRegions, finishCurrentTile, isInReach, routesFrom, stepsPerTurnOf, flipCostOf, hasFixedPosition, initialMapState, isEnterable, isSelectable, mapStateForTile,
  nextStoryTile, pathSceneId, pathTileId, pickAnchor, positionsOf, reachableCamps, refreshAvailability, regionBonusOf, requiredCluesOf,
  resolveTransition, searchScenes, sealOf, spendSupply, supplyIsEmpty, syncMapToScene, terrainRegions, tileById, travelTo, turnBossIntoCamp,
  withoutPathScenes,
} from '../src/engine/mapEngine';
import type { PathEventSpec, TileBoardSave, TileBoardDefinition, TileDefinition, SaveSlotState, StoryCartridge } from '../src/types/engine';
import { MAP_EXIT } from '../src/types/engine';
import { createSaveSlot } from '../src/engine/saveManager';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { stageCartridge } from './helpers';

const node = (id: string, p: Partial<TileDefinition> = {}): TileDefinition => ({
  id, kind: 'encounter', title: id, storytellerHook: '', recommendedStats: [], iconKey: '', ...p,
});

/**
 * Campaign fog board 7 × 5. The tiles array is the story order: a (start, in the center), k, b, c (boss), camp.
 * None of them has a row or col; the engine puts them down as the story goes.
 */
const story: TileBoardDefinition = {
  id: 'st', mode: 'campaign', title: 'Story', startTileId: 'a',
  tiles: [
    node('a', { kind: 'start', targetEncounterId: 's-a' }),
    node('k', { targetEncounterId: 's-k' }),
    node('b', { targetEncounterId: 's-b' }),
    node('c', { kind: 'boss', targetEncounterId: 's-c' }),
    node('camp', { kind: 'camp_hub', campId: 's-camp', revisitable: true }),
  ],
};
const P = pathTileId;

const deck: PathEventSpec[] = [
  { id: 'atm', kind: 'atmosphere', text: 'quiet' },
  { id: 'hint', kind: 'hint', text: 'go {direction}' },
  { id: 'find', kind: 'search', text: 'look?', check: { stat: 'sense', dc: 9 }, successText: 'yes', failText: 'no', rewardItemIds: ['gem', 'pearl'] },
];

/**
 *   row0: m0 m1 g0      m = meadow, g = grove (grants a clue)
 *   row1: m2 .  g1
 *   row2: .  .  B       B = boss
 */
const grid: TileBoardDefinition = {
  id: 'g', mode: 'expedition', title: 'Grid', rows: 3, cols: 3, startTileId: 'm0', requiredClues: 2,
  tiles: [
    node('m0', { kind: 'start', row: 0, col: 0, terrainTag: 'meadow', targetEncounterId: 's-m0' }),
    node('m1', { row: 0, col: 1, terrainTag: 'meadow' }),
    node('g0', { kind: 'puzzle_clue', row: 0, col: 2, terrainTag: 'grove', grantsObjectiveClue: true, targetEncounterId: 's-g0' }),
    node('m2', { row: 1, col: 0, terrainTag: 'meadow' }),
    node('g1', { kind: 'puzzle_clue', row: 1, col: 2, terrainTag: 'grove', grantsObjectiveClue: true, targetEncounterId: 's-g1' }),
    node('g2', { row: 2, col: 1, terrainTag: 'grove' }),
    node('B', { kind: 'boss', row: 2, col: 2, terrainTag: 'dunes', targetEncounterId: 's-boss' }),
  ],
};

const adjacentAvailable = (save: TileBoardSave) => cellsOf(story, save).filter((c) => (save.tileStatus[c.id] ?? 'locked') === 'available' && isEnterable(story, save, c.id));

/** Plays the story board: always flips the first open neighbour; scenes are finished at once. Returns the beats in order. */
function playStory(seed: string, pickIdx = 0) {
  let s = clearTile(story, initialMapState(story, seed), 'a', seed).save;
  const order: string[] = [];
  const spots: Record<string, { row: number; col: number }> = {};
  let flips = 0;
  while (!tileById(story, 'camp') || !s.placed.camp) {
    const open = adjacentAvailable(s);
    if (!open.length) {
      // DESIGN §14.10: nothing to flip within one move, so walk toward the nearest face-down cell first
      const far = cellsOf(story, s).find((c) => s.tileStatus[c.id] === 'available');
      if (!far || flips > 200) throw new Error('stuck');
      s = travelTo(story, s, stepToward(story, s, far.id))!.save;
      flips++;
      continue;
    }
    if (flips > 200) throw new Error('stuck');
    const r = travelTo(story, s, open[pickIdx % open.length].id, { deck, seedKey: seed })!;
    flips++;
    s = r.save;
    if (r.placedTileId) {
      order.push(r.placedTileId);
      spots[r.placedTileId] = s.placed[r.placedTileId];
      s = clearTile(story, s, r.placedTileId, seed).save;
      if (r.placedTileId === 'c') s = turnBossIntoCamp(story, s, 'c')!.save;
    } else if (r.clearedNow) s = clearTile(story, s, s.partyCurrentTileId, seed).save;
    else s = clearTile(story, s, s.partyCurrentTileId, seed).save; // search scenes just finish
  }
  return { order, spots, flips };
}

describe('fog board layout (DESIGN §14.7)', () => {
  it('the start sits in the center of a 7 × 5 board; even sizes use floor(n/2)', () => {
    expect(centerOf(story)).toEqual({ row: 2, col: 3 });
    expect(centerOf({ ...story, rows: 4, cols: 6 })).toEqual({ row: 2, col: 3 });
    expect(positionsOf(story, {}).get('a')).toEqual({ row: 2, col: 3 });
    expect(hasFixedPosition(story.tiles[0])).toBe(false);
    expect(cellsOf(story).length).toBe(35);
  });

  it('only the start is out and nothing else is open before it is cleared', () => {
    const s = initialMapState(story, 'x');
    expect(s.partyCurrentTileId).toBe('a');
    expect(s.tileStatus).toEqual({ a: 'revealed' });
    expect(s.anchor).toBeUndefined(); // the start scene is still being played
  });

  it('after the start only its four neighbours are available; story tiles are not out yet', () => {
    const s = clearTile(story, initialMapState(story, 'x'), 'a', 'x').save;
    expect(adjacentAvailable(s).map((c) => c.id).sort()).toEqual([P(1, 3), P(2, 2), P(2, 4), P(3, 3)].sort());
    expect(s.placed).toEqual({});
  });
});

describe('hidden anchor (DESIGN §14.7)', () => {
  it('lies 2-3 steps from the cleared tile, on an unflipped path cell, and names the next beat', () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
      const s = clearTile(story, initialMapState(story, seed), 'a', seed).save;
      expect(s.anchor?.tileId).toBe('k');
      const d = distance(s.anchor!, centerOf(story));
      expect(d).toBeGreaterThanOrEqual(2);
      expect(d).toBeLessThanOrEqual(3);
      expect(s.flipsSinceAnchor).toBe(0);
    }
  });

  it('is reproducible for a seed and varies across seeds', () => {
    const at = (seed: string) => clearTile(story, initialMapState(story, seed), 'a', seed).save.anchor;
    expect(at('same')).toEqual(at('same'));
    const spots = new Set(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'].map((x) => JSON.stringify(at(x))));
    expect(spots.size).toBeGreaterThan(1);
  });

  it('never picks a cell that is already flipped; falls back to the nearest unflipped cell', () => {
    const base = clearTile(story, initialMapState(story, 'x'), 'a', 'x').save;
    // flip every cell at distance 2-3 from the center
    const flipped: Record<string, 'revealed'> = {};
    for (const c of cellsOf(story, base)) {
      const d = distance(c, centerOf(story));
      if (d >= 2 && d <= 3) flipped[c.id] = 'revealed';
    }
    const crowded: TileBoardSave = { ...base, anchor: undefined, tileStatus: { ...base.tileStatus, ...flipped } };
    const s = pickAnchor(story, crowded, 'a', 'x');
    expect(s.anchor).toBeDefined();
    expect(flipped[pathTileId(s.anchor!.row, s.anchor!.col)]).toBeUndefined();
    expect(distance(s.anchor!, centerOf(story))).toBe(1); // nearest left
  });

  it('there is no anchor once no story beat is left (camp comes from the boss)', () => {
    const { spots } = playStory('end');
    expect(Object.keys(spots)).toEqual(['k', 'b', 'c']);
    const s = clearTile(story, initialMapState(story, 'x'), 'a', 'x').save;
    expect(pickAnchor({ ...story, tiles: story.tiles.slice(0, 1) }, s, 'a', 'x').anchor).toBeUndefined();
  });
});

describe('flipping the story beat (DESIGN §14.7)', () => {
  const start = (seed = 'x') => clearTile(story, initialMapState(story, seed), 'a', seed).save;

  it('flipping the anchor places the beat on that cell, takes the party there and clears the anchor', () => {
    let s = start();
    const spot = s.anchor!;
    // walk next to the anchor through path cells (flip cells until the anchor is available), staying under the fallback
    const target = pathTileId(spot.row, spot.col);
    // pretend the party already walked to a cleared cell next to the anchor
    const beside = cellsOf(story, s).find((c) => !c.tile && Math.abs(c.row - spot.row) + Math.abs(c.col - spot.col) === 1)!;
    const s2: TileBoardSave = { ...s, partyCurrentTileId: beside.id, tileStatus: { ...s.tileStatus, [beside.id]: 'cleared', [target]: 'available' } };
    const r = travelTo(story, s2, target, { deck, seedKey: 'x' })!;
    expect(r.placedTileId).toBe('k');
    expect(r.sceneId).toBe('s-k');
    expect(r.save.placed.k).toEqual({ row: spot.row, col: spot.col });
    expect(r.save.tileStatus.k).toBe('revealed');
    expect(r.save.tileStatus[target]).toBeUndefined();
    expect(r.save.partyCurrentTileId).toBe('k');
    expect(r.save.anchor).toBeUndefined();
    s = r.save;
    expect(cellsOf(story, s).find((c) => c.row === spot.row && c.col === spot.col)?.id).toBe('k');
  });

  it('any other flip is a path event and counts toward the fallback', () => {
    const s = start();
    const wrong = adjacentAvailable(s).find((c) => c.row !== s.anchor!.row || c.col !== s.anchor!.col)!;
    const r = travelTo(story, s, wrong.id, { deck, seedKey: 'x' })!;
    expect(r.placedTileId).toBeUndefined();
    expect(r.pathEvent).toBeDefined();
    expect(r.save.flipsSinceAnchor).toBe(1);
    expect(r.save.anchor).toEqual(s.anchor);
  });

  it('after 4 path flips the 5th flip is the beat wherever it is (storyFallbackFlips changes the count)', () => {
    expect(fallbackFlipsOf(story)).toBe(4);
    expect(fallbackFlipsOf({ ...story, storyFallbackFlips: 2 })).toBe(2);
    for (const [board, n] of [[story, 4], [{ ...story, storyFallbackFlips: 2 }, 2]] as const) {
      // an anchor far from the walkable cells so that it cannot be hit by accident
      let s: TileBoardSave = { ...clearTile(board, initialMapState(board, 'x'), 'a', 'x').save, anchor: { tileId: 'k', row: 0, col: 0 } };
      for (let i = 0; i < n; i++) {
        const open = adjacentAvailable(s).find((c) => c.row !== 0 || c.col !== 0)!;
        const r = travelTo(board, s, open.id, { deck, seedKey: 'x' })!;
        expect(r.placedTileId).toBeUndefined();
        s = clearTile(board, r.save, open.id, 'x').save;
      }
      expect(s.flipsSinceAnchor).toBe(n);
      const open = adjacentAvailable(s)[0];
      const r = travelTo(board, s, open.id, { deck, seedKey: 'x' })!;
      expect(r.placedTileId).toBe('k');
      expect(r.save.placed.k).toEqual({ row: open.row, col: open.col });
    }
  });

  it('the story is always k → b → c, whatever the walk, and the order is reproducible', () => {
    for (const seed of ['p', 'q', 'r', 's']) for (const idx of [0, 1, 3]) {
      const a = playStory(seed, idx);
      expect(a.order).toEqual(['k', 'b', 'c']);
      expect(playStory(seed, idx)).toEqual(a);
    }
  });

  it('nextStoryTile follows the array order', () => {
    expect(nextStoryTile(story, { placed: { a: centerOf(story) } })?.id).toBe('k');
    expect(nextStoryTile(story, { placed: { a: centerOf(story), k: { row: 0, col: 0 } } })?.id).toBe('b');
    expect(nextStoryTile(story, { placed: { k: { row: 0, col: 0 }, b: { row: 1, col: 0 }, c: { row: 2, col: 0 } } })).toBeUndefined();
  });
});

describe('boss and camp (DESIGN §14.7)', () => {
  it('the camp takes the boss cell and the party stands on it; other tiles return null', () => {
    const s: TileBoardSave = {
      ...initialMapState(story, 'x'), placed: { a: centerOf(story), c: { row: 0, col: 6 } },
      tileStatus: { a: 'cleared', c: 'cleared' }, partyCurrentTileId: 'c',
    };
    const r = turnBossIntoCamp(story, s, 'c')!;
    expect(r.camp.id).toBe('camp');
    expect(r.save.placed).toEqual({ a: centerOf(story), camp: { row: 0, col: 6 } });
    expect(r.save.partyCurrentTileId).toBe('camp');
    expect(r.save.tileStatus.camp).toBe('revealed');
    expect(turnBossIntoCamp(story, s, 'b')).toBeNull();
    expect(turnBossIntoCamp(story, r.save, 'c')).toBeNull();
    expect(turnBossIntoCamp(grid, initialMapState(grid), 'B')).toBeNull(); // no camp tile
  });

  it('a boss with a clue seal is selectable but not enterable until the clues are in', () => {
    const sealed = { ...story, requiredClues: 1, tiles: story.tiles.map((t) => (t.id === 'a' ? { ...t, grantsObjectiveClue: false } : t)) };
    const s: TileBoardSave = {
      ...clearTile(sealed, initialMapState(sealed, 'x'), 'a', 'x').save, placed: { a: centerOf(sealed), c: { row: 1, col: 3 } },
    };
    const next = refreshAvailability(sealed, s);
    expect(sealOf(sealed, next, tileById(sealed, 'c')!)).toEqual({ cluesMissing: 1 });
    expect(isEnterable(sealed, next, 'c')).toBe(false);
    expect(isSelectable(sealed, next, 'c')).toBe(true);
  });
});

describe('mapStateForTile (restarts, old saves)', () => {
  it('puts a story tile in the center; earlier story is done and not drawn', () => {
    const s = mapStateForTile(story, 'b', 'x');
    expect(s.placed).toEqual({ b: centerOf(story) });
    expect(s.partyCurrentTileId).toBe('b');
    expect(s.tileStatus.b).toBe('revealed');
    expect(s.anchor).toBeUndefined();
  });

  it('a cleared tile also hides the next beat', () => {
    const s = mapStateForTile(story, 'b', 'x', { cleared: true });
    expect(s.tileStatus.b).toBe('cleared');
    expect(s.anchor?.tileId).toBe('c');
  });

  it('fixed-position boards: the start is cleared when the party is somewhere else', () => {
    const s = mapStateForTile(grid, 'g0');
    expect(s.tileStatus.m0).toBe('cleared');
    expect(s.tileStatus.g0).toBe('revealed');
  });
});

describe('path events (DESIGN §14.2)', () => {
  const seed = 'pe';
  const open = () => clearTile(story, initialMapState(story, seed), 'a', seed).save;
  const wrongCell = (s: TileBoardSave) => adjacentAvailable(s).find((c) => c.row !== s.anchor!.row || c.col !== s.anchor!.col)!;

  it('a path flip draws an event; the same cell always draws the same one; none repeats before the deck is used', () => {
    const s = open();
    const id = wrongCell(s).id;
    const a = drawPathEvent(deck, story, s, id, seed)!;
    expect(drawPathEvent(deck, story, s, id, seed)).toEqual(a);
    const seen = new Set<string>();
    let cur = s;
    for (let i = 0; i < 3; i++) {
      const e = drawPathEvent(deck, story, cur, P(i, 0), seed)!;
      seen.add(e.id);
      cur = { ...cur, pathEvents: { ...cur.pathEvents, [P(i, 0)]: e.id } };
    }
    expect(seen.size).toBe(3);
  });

  it('hints are only drawn while a beat is hidden', () => {
    const s = open();
    const noAnchor = { ...s, anchor: undefined };
    for (let i = 0; i < 12; i++) expect(drawPathEvent(deck, story, noAnchor, P(0, i), `k${i}`)!.kind).not.toBe('hint');
  });

  it('a hint points toward the anchor; a neighbouring anchor sets near', () => {
    const s = open();
    const from = P(2, 2);
    const hintOnly = [deck[1]];
    const toRight: TileBoardSave = { ...s, anchor: { tileId: 'k', row: 2, col: 5 } };
    const r = travelTo(story, toRight, from, { deck: hintOnly, seedKey: seed })!;
    expect(r.pathEvent?.kind).toBe('hint');
    expect(r.direction).toBe('right');
    expect(r.near).toBe(false);
    const near: TileBoardSave = { ...s, anchor: { tileId: 'k', row: 2, col: 1 } };
    const r2 = travelTo(story, near, from, { deck: hintOnly, seedKey: seed })!;
    expect(r2.direction).toBe('left');
    expect(r2.near).toBe(true);
  });

  it('directionOf: the longer axis wins, a tie counts as sideways, same cell is null', () => {
    expect(directionOf({ row: 2, col: 3 }, { row: 0, col: 3 })).toBe('up');
    expect(directionOf({ row: 2, col: 3 }, { row: 4, col: 4 })).toBe('down');
    expect(directionOf({ row: 2, col: 3 }, { row: 3, col: 5 })).toBe('right');
    expect(directionOf({ row: 2, col: 3 }, { row: 3, col: 2 })).toBe('left');
    expect(directionOf({ row: 2, col: 3 }, { row: 2, col: 3 })).toBeNull();
  });

  it('a search event opens a run-time scene and the cell is marked searched', () => {
    const s = open();
    const id = wrongCell(s).id;
    const r = travelTo(story, s, id, { deck: [deck[2]], seedKey: seed })!;
    expect(r.sceneId).toBe(pathSceneId('st', id));
    expect(r.save.searched).toContain(id);
    expect(r.clearedNow).toBe(false);
    expect(r.save.tileStatus[id]).toBe('revealed');
  });

  it('atmosphere flips are cleared at once and open their neighbours', () => {
    const s = open();
    const id = wrongCell(s).id;
    const r = travelTo(story, s, id, { deck: [deck[0]], seedKey: seed })!;
    expect(r.clearedNow).toBe(true);
    const c = clearTile(story, r.save, id, seed).save;
    expect(c.tileStatus[id]).toBe('cleared');
    expect(adjacentAvailable(c).length).toBeGreaterThan(adjacentAvailable(s).length - 1);
  });
});

describe('search scenes and helpers', () => {
  it('flip cost: free on campaign boards, 1 on expeditions, overridable', () => {
    expect(flipCostOf(story)).toBe(0);
    expect(flipCostOf({ ...story, mode: 'expedition' })).toBe(1);
    expect(flipCostOf({ ...story, flipCost: 2 })).toBe(2);
  });

  it('search scenes: look closer rolls the check, success grants one reward trinket, everything leaves with "@map"', () => {
    const items = [{ id: 'gem' }, { id: 'pearl' }] as StoryCartridge['items'];
    const built = searchScenes(story, P(2, 4), deck[2], {
      items, fromScene: { chapterId: 'c1', backdropId: 'bg' }, seedKey: 'pe',
      labels: { title: 'Look around', lookLabel: 'Look closer', goLabel: 'Keep walking', okLabel: 'OK' },
    });
    const id = pathSceneId('st', P(2, 4));
    expect(built.sceneId).toBe(id);
    const offer = built.scenes[id];
    expect(offer.choices.map((c) => c.id)).toEqual(['look', 'go']);
    expect(offer.choices[0]).toMatchObject({ stat: 'sense', dc: 9, damage: 0, successNextSceneId: `${id}-found`, failNextSceneId: `${id}-none` });
    expect(offer.choices[1].successNextSceneId).toBe(MAP_EXIT);
    expect(['gem', 'pearl']).toContain(built.scenes[`${id}-found`].grantsItemIds![0]);
    expect(built.scenes[`${id}-found`].choices[0].successNextSceneId).toBe(MAP_EXIT);
    expect(built.scenes[`${id}-none`].grantsItemIds).toBeUndefined();
  });

  it('run-time scenes are removed from the cartridge and the save when the tile is left', () => {
    const cart = stageCartridge();
    const withScene = { ...cart, scenes: { ...cart.scenes, [pathSceneId('st', 'x')]: cart.scenes[Object.keys(cart.scenes)[0]] } };
    expect(Object.keys(withoutPathScenes(withScene).scenes)).toEqual(Object.keys(cart.scenes));
    const slot = { visitedSceneIds: ['a', pathSceneId('st', 'x')], completedSceneIds: [pathSceneId('st', 'x-found')] } as SaveSlotState;
    expect(dropPathSceneRecords(slot)).toMatchObject({ visitedSceneIds: ['a'], completedSceneIds: [] });
  });

  it('a camp that is cleared and revisitable is reachable from elsewhere, not while standing on it', () => {
    const away: TileBoardSave = { ...initialMapState(story, 'x'), placed: { camp: { row: 0, col: 0 } }, tileStatus: { a: 'cleared', camp: 'cleared' }, partyCurrentTileId: 'a' };
    expect(reachableCamps(story, away).map((t) => t.id)).toEqual(['camp']);
    expect(reachableCamps(story, { ...away, partyCurrentTileId: 'camp' })).toEqual([]);
  });
});

describe('expedition rules (DESIGN §12.3 - §12.4)', () => {
  it('adjacency is up / down / left / right only', () => {
    expect(adjacentIds(grid, 'm1').sort()).toEqual(['g0', 'm0', P(1, 1)].sort());
    expect(adjacentIds(grid, 'm0').sort()).toEqual(['m1', 'm2']);
    expect(adjacentIds(grid, 'g2').sort()).toEqual(['B', P(1, 1), P(2, 0)].sort()); // empty cells are path tiles; diagonals do not count
    expect(adjacentIds(grid, 'g1').sort()).toEqual(['B', 'g0', P(1, 1)].sort());
  });

  it('after the start tile is cleared its neighbours glow, diagonal tiles stay locked', () => {
    const s = clearTile(grid, initialMapState(grid), 'm0').save;
    expect(s.tileStatus).toMatchObject({ m1: 'available', m2: 'available' });
    for (const id of ['g0', 'g1', 'g2']) expect(s.tileStatus[id] ?? 'locked').toBe('locked');
  });

  it('flipping a face-down tile is reported (costs supply); revisiting a revealed tile is not a flip', () => {
    const s = clearTile(grid, initialMapState(grid), 'm0').save;
    const r = travelTo(grid, s, 'm1')!;
    expect(r.flipped).toBe(true);
    expect(r.save.tileStatus.m1).toBe('revealed');
    expect(r.clearedNow).toBe(true); // m1 has no scene
  });

  it('supply goes down per flip, never below 0, and an empty supply gives Disadvantage only where flips cost supply', () => {
    expect(spendSupply(5, 1)).toBe(4);
    expect(spendSupply(0, 1)).toBe(0);
    expect(spendSupply(1, 3)).toBe(0);
    expect(supplyIsEmpty(grid, { supply: 0 })).toBe(true);
    expect(supplyIsEmpty(grid, { supply: 1 })).toBe(false);
        expect(supplyIsEmpty(undefined, { supply: 0 })).toBe(false);
  });

  it('the boss tile stays sealed until the objective clues are found, even beside a cleared tile', () => {
    let s = mapStateForTile(grid, 'g0'); // g0 revealed, start cleared
    s = clearTile(grid, s, 'g0').save; // 1 clue, g1 opens
    s = clearTile(grid, s, 'g1').save; // 2 clues
    // g1 and g2 are cleared next to B, but only now are there 2 clues
    expect(s.objectiveCluesFound).toBe(2);
    expect(s.tileStatus.B).toBe('available');

    // with only 1 clue: B is next to a cleared tile yet stays locked
    let t = mapStateForTile(grid, 'g1');
    t = clearTile(grid, t, 'g1').save;
    expect(t.objectiveCluesFound).toBe(1);
    expect(t.tileStatus.B ?? 'locked').toBe('locked');
    // finding the second clue elsewhere opens it without touching B's neighbours again
    t = clearTile(grid, t, 'g0').save;
    expect(t.tileStatus.B).toBe('available');
  });

  it('requiredClues defaults to 2 when a tile grants a clue, to 0 (no seal) when none does, ', () => {
    const { requiredClues: _r, ...noReq } = grid;
    void _r;
    expect(requiredCluesOf(noReq as TileBoardDefinition)).toBe(2);
    expect(requiredCluesOf({ ...noReq, tiles: grid.tiles.map((n) => ({ ...n, grantsObjectiveClue: false })) } as TileBoardDefinition)).toBe(0);
    expect(requiredCluesOf({ ...grid, requiredClues: 3 })).toBe(3);
    expect(requiredCluesOf(story)).toBe(0);
  });
});

describe('region completion (≥3 connected same-terrain tiles)', () => {
  it('finds connected same-terrain groups', () => {
    const regions = terrainRegions(grid);
    expect(regions.map((r) => [r.tag, r.tileIds])).toEqual([
      ['meadow', ['m0', 'm1', 'm2']],
      ['grove', ['g0', 'g1']],
      ['grove', ['g2']],
      ['dunes', ['B']],
    ]);
  });

  it('pays once when every tile of a 3+ region is cleared; groups under 3 never pay', () => {
    let s = initialMapState(grid);
    s = clearTile(grid, s, 'm0').save;
    s = clearTile(grid, travelTo(grid, s, 'm1')!.save, 'm1').save;
    expect(findCompletedRegions(grid, s)).toEqual([]); // m2 still open
    const last = clearTile(grid, travelTo(grid, s, 'm2')!.save, 'm2');
    expect(last.newRegionIds).toEqual(['meadow#m0']);
    expect(last.save.completedRegionIds).toEqual(['meadow#m0']);
    // grove {g0,g1} is only 2 tiles: clearing both pays nothing
    let g = last.save;
    g = clearTile(grid, { ...g, tileStatus: { ...g.tileStatus, g0: 'revealed' } }, 'g0').save;
    const done = clearTile(grid, { ...g, tileStatus: { ...g.tileStatus, g1: 'revealed' } }, 'g1');
    expect(done.newRegionIds).toEqual([]);
    // clearing another meadow-adjacent tile later does not pay meadow again
    expect(findCompletedRegions(grid, last.save)).toEqual([]);
  });

  it('two same-terrain groups that do not touch are separate regions', () => {
    const b: TileBoardDefinition = {
      ...grid, id: 'g2', cols: 5, rows: 1, startTileId: 'x0',
      tiles: ['x0', 'x1', 'x2', 'y3', 'x4'].map((id, i) => node(id, { row: 0, col: i, terrainTag: id.startsWith('x') ? 'x' : 'y', kind: i === 0 ? 'start' : 'encounter' })),
    };
    expect(terrainRegions(b).map((r) => r.tileIds)).toEqual([['x0', 'x1', 'x2'], ['y3'], ['x4']]);
  });

  it('the default bonus is +1 focus for every hero (capped); a cartridge can pay supply or items instead', () => {
    const cart = stageCartridge();
    const base = createSaveSlot(cart, 's', demoPartyFor(cart));
    const hurt: SaveSlotState = { ...base, party: base.party.map((h, i) => ({ ...h, focusPool: i === 0 ? 0 : h.maxFocusPool })) };
    const paid = applyRegionBonus(cart, grid, hurt, 1);
    expect(paid.party[0].focusPool).toBe(1);
    expect(paid.party.slice(1).every((h) => h.focusPool === h.maxFocusPool)).toBe(true);
    expect(applyRegionBonus(cart, grid, hurt, 0)).toBe(hurt);

    expect(regionBonusOf(grid)).toEqual({ focus: 1, supply: 0, itemIds: [] });
    const custom: TileBoardDefinition = { ...grid, regionBonus: { restoreSupply: 2, grantItemIds: ['snack'] } };
    expect(regionBonusOf(custom)).toEqual({ focus: 0, supply: 2, itemIds: ['snack'] });
    const low = { ...hurt, supply: 3, maxSupply: 4 };
    const p2 = applyRegionBonus(cart, custom, low, 1);
    expect(p2.supply).toBe(4); // capped at maxSupply
    expect(p2.party[0].focusPool).toBe(0); // focus untouched when the cartridge overrides the bonus
    const carried = [...p2.party.flatMap((h) => h.quickSlots), ...p2.sharedStash, ...p2.party.flatMap((h) => Object.values(h.equipped))];
    expect(carried.some((i) => i?.id === 'snack')).toBe(true);
  });
});

function demoPartyFor(cart: StoryCartridge) {
  return [createHeroFromPreset(cart, cart.presets[0], 'h0'), createHeroFromPreset(cart, cart.presets[1], 'h1')];
}

describe('scene chains and the map (DESIGN §12.2)', () => {
  const cart = stageCartridge();
  const slotAt = (sceneId: string) => {
    // a minimal slot: only the fields the map code reads
    const base = createSaveSlot(cart, 'm', demoPartyFor(cart));
    return syncMapToScene(cart, { ...base, currentSceneId: sceneId }, sceneId);
  };

  it('"@map" and another node of the same board return to the map; a node\'s own scenes and other chapters do not', () => {
    const s = slotAt('gx-start');
    expect(s.map?.boardId).toBe('maze');
    expect(resolveTransition(cart, s, MAP_EXIT)).toEqual({ kind: 'map' });
    expect(resolveTransition(cart, s, 'gx-clue1')).toEqual({ kind: 'map' }); // another tile's entry
    expect(resolveTransition(cart, s, 'gx-start')).toEqual({ kind: 'stay' }); // own entry
    expect(resolveTransition(cart, s, 'start')).toEqual({ kind: 'stay' }); // another chapter
    const noMap = { ...s, map: undefined };
    expect(resolveTransition(cart, noMap, MAP_EXIT)).toEqual({ kind: 'stay' });
  });

  it('entering a grid board refills the supply; scenes outside any map drop the map', () => {
    const base = createSaveSlot(cart, 'm', demoPartyFor(cart));
    const low = { ...base, supply: 2 };
    const inMaze = syncMapToScene(cart, low, 'gx-start');
    expect(inMaze.supply).toBe(inMaze.maxSupply);
    const out = syncMapToScene(cart, inMaze, 'rest');
    expect(out.map).toBeUndefined();
  });

  it('finishCurrentTile clears the node, counts its clue and pays a finished region', () => {
    let s = slotAt('gx-start');
    s = finishCurrentTile(cart, s).slot;
    expect(s.map!.tileStatus.t00).toBe('cleared');
    expect(s.map!.tileStatus).toMatchObject({ t01: 'available', t10: 'available' });
  });
});


describe('step-limited movement (DESIGN §14.10)', () => {
  /**
   * Party on the start `a` (r2c3). Cleared walk going left and up: r2c2, r2c1, r2c0, r1c0.
   * Face-down next to it: among others r0c0 (5 steps away) and r1c3 (1 step away).
   */
  const walked = (): TileBoardSave => refreshAvailability(story, {
    ...initialMapState(story, 'x'),
    anchor: undefined,
    partyCurrentTileId: 'a',
    tileStatus: { a: 'cleared', [P(2, 2)]: 'cleared', [P(2, 1)]: 'cleared', [P(2, 0)]: 'cleared', [P(1, 0)]: 'cleared' },
  });

  it('a move is 4 steps unless the board says otherwise', () => {
    expect(stepsPerTurnOf(story)).toBe(4);
    expect(stepsPerTurnOf({ ...story, stepsPerTurn: 2 })).toBe(2);
  });

  it('routes go one orthogonal step at a time over cleared cells, from where the party stands', () => {
    const r = routesFrom(story, walked());
    expect(r.get(P(2, 2))).toEqual({ steps: 1, path: [P(2, 2)] });
    expect(r.get(P(1, 0))).toEqual({ steps: 4, path: [P(2, 2), P(2, 1), P(2, 0), P(1, 0)] });
    expect(r.get(P(0, 0))?.steps).toBe(5);
    expect(r.get(P(1, 3))).toEqual({ steps: 1, path: [P(1, 3)] });
  });

  it('a face-down cell is always the last step: nothing behind it can be reached', () => {
    const s = walked();
    expect(s.tileStatus[P(1, 3)]).toBe('available');
    expect(routesFrom(story, s).has(P(0, 3))).toBe(false);
  });

  it('only cells within the step budget can be entered; farther ones can still be tapped', () => {
    const s = walked();
    expect(isEnterable(story, s, P(1, 0))).toBe(true);
    expect(isEnterable(story, s, P(0, 0))).toBe(false);
    expect(isSelectable(story, s, P(0, 0))).toBe(true);
    expect(isInReach({ ...story, stepsPerTurn: 5 }, s, P(0, 0))).toBe(true);
    expect(travelTo(story, s, P(0, 0), { deck, seedKey: 'x' })).toBeNull();
    expect(travelTo({ ...story, stepsPerTurn: 5 }, s, P(0, 0), { deck, seedKey: 'x' })?.flipped).toBe(true);
  });

  it('walking back over cleared ground only moves the token: no flip, no event, no fallback count', () => {
    const s = walked();
    const r = travelTo(story, s, P(2, 0), { deck, seedKey: 'x' })!;
    expect(r).toMatchObject({ flipped: false, clearedNow: false });
    expect(r.sceneId ?? r.pathEvent).toBeUndefined();
    expect(r.path).toEqual([P(2, 2), P(2, 1), P(2, 0)]);
    expect(r.save.partyCurrentTileId).toBe(P(2, 0));
    expect(r.save.tileStatus).toEqual(s.tileStatus);
    expect(r.save.flipsSinceAnchor).toBe(s.flipsSinceAnchor);
    // from there, r0c0 is now 2 steps away
    expect(isEnterable(story, r.save, P(0, 0))).toBe(true);
  });

  it('walking onto a finished story tile does not play its scene again', () => {
    const s: TileBoardSave = { ...walked(), placed: { k: { row: 2, col: 4 } } };
    s.tileStatus = { ...s.tileStatus, k: 'cleared' };
    const r = travelTo(story, s, 'k', { deck, seedKey: 'x' })!;
    expect(r.sceneId).toBeUndefined();
    expect(r.save.partyCurrentTileId).toBe('k');
  });

  it('the camp button goes back to a camp however far it is; tapping the board does not', () => {
    const s: TileBoardSave = { ...walked(), placed: { camp: { row: 0, col: 6 } } };
    s.tileStatus = { ...s.tileStatus, camp: 'cleared' };
    expect(isEnterable(story, s, 'camp')).toBe(false);
    expect(travelTo(story, s, 'camp', { deck, seedKey: 'x' })).toBeNull();
    const r = travelTo(story, s, 'camp', { deck, seedKey: 'x', fastTravel: true })!;
    expect(r.sceneId).toBe('s-camp');
    expect(r.path).toEqual(['camp']);
  });
});

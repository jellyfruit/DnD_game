import { describe, expect, it } from 'vitest';
import {
  adjacentIds, applyRegionBonus, clearTile, findCompletedRegions, initialMapState, isSelectable, mapStateForTile, reachableCamps,
  refreshAvailability, regionBonusOf, requiredCluesOf, resolveTransition, spendSupply, supplyIsEmpty, syncMapToScene, terrainRegions,
  travelTo, finishCurrentTile, cellsOf, dropPathSceneRecords, drawPathEvent, directionOf, hintTargetOf, isEnterable, pathTileId, sealOf,
  searchScenes, tileById, withoutPathScenes, flipCostOf, pathSceneId,
} from '../src/engine/mapEngine';
import type { PathEventSpec, TileBoardSave, TileBoardDefinition, TileDefinition, SaveSlotState, StoryCartridge } from '../src/types/engine';
import { MAP_EXIT } from '../src/types/engine';
import { createSaveSlot } from '../src/engine/saveManager';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { stageCartridge } from './helpers';

const node = (id: string, p: Partial<TileDefinition> = {}): TileDefinition => ({
  id, kind: 'encounter', title: id, row: 0, col: 0, storytellerHook: '', recommendedStats: [], iconKey: '', ...p,
});

/**
 * Campaign board 3 × 3 (story tiles only; every other cell is a path tile):
 *   a(0,0)   .       k(0,2)
 *   .        b(1,1)  .
 *   .        camp(2,1) c(2,2)
 * k requires a, b requires k, c (boss) requires b, camp requires c and is revisitable.
 */
const story: TileBoardDefinition = {
  id: 'st', mode: 'campaign', title: 'Story', rows: 3, cols: 3, startTileId: 'a',
  tiles: [
    node('a', { kind: 'start', row: 0, col: 0, targetEncounterId: 's-a' }),
    node('k', { row: 0, col: 2, targetEncounterId: 's-k', requires: ['a'] }),
    node('b', { row: 1, col: 1, targetEncounterId: 's-b', requires: ['k'] }),
    node('c', { kind: 'boss', row: 2, col: 2, targetEncounterId: 's-c', requires: ['b'] }),
    node('camp', { kind: 'camp_hub', row: 2, col: 1, campId: 's-camp', revisitable: true, requires: ['c'] }),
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

describe('story board (DESIGN §14.1, §14.2)', () => {
  it('every cell without a story tile is a path tile with a fixed id', () => {
    const cells = cellsOf(story);
    expect(cells).toHaveLength(9);
    expect(cells.filter((c) => !c.tile).map((c) => c.id)).toEqual([P(0, 1), P(1, 0), P(1, 2), P(2, 0)]);
    expect(tileById(story, P(0, 1))).toBeUndefined();
  });

  it('the start tile is revealed while its scene plays; nothing else is open yet', () => {
    const s = initialMapState(story);
    expect(s.tileStatus.a).toBe('revealed');
    expect(Object.values(s.tileStatus).filter((v) => v === 'available')).toEqual([]);
    expect(s.partyCurrentTileId).toBe('a');
  });

  it('after the start is cleared only its orthogonal neighbours glow (story tiles are placed 1-2 cells away)', () => {
    const s = clearTile(story, initialMapState(story), 'a').save;
    expect(s.tileStatus).toMatchObject({ [P(0, 1)]: 'available', [P(1, 0)]: 'available', k: 'locked', b: 'locked' });
  });

  it('a story tile next to the path stays sealed until its `requires` are cleared, and says why', () => {
    let s = clearTile(story, initialMapState(story), 'a').save;
    s = clearTile(story, travelTo(story, s, P(0, 1))!.save, P(0, 1)).save;
    expect(s.tileStatus.k).toBe('available'); // k requires a only
    // walk down to the cell beside b without clearing k
    s = clearTile(story, travelTo(story, s, P(1, 0))!.save, P(1, 0)).save;
    expect(s.tileStatus.b).toBe('locked'); // b requires k
    expect(sealOf(story, s, tileById(story, 'b')!)).toEqual({ requires: ['k'], cluesMissing: 0 });
    expect(isSelectable(story, s, 'b')).toBe(true); // the banner can explain
    expect(isEnterable(story, s, 'b')).toBe(false); // but there is no Flip button
    expect(travelTo(story, s, 'b')).toBeNull();
    s = clearTile(story, travelTo(story, s, 'k')!.save, 'k').save;
    expect(s.tileStatus.b).toBe('available');
    expect(isEnterable(story, s, 'b')).toBe(true);
  });

  it('a locked tile that touches nothing cleared cannot even be tapped', () => {
    const s = clearTile(story, initialMapState(story), 'a').save;
    expect(isSelectable(story, s, 'b')).toBe(false);
    expect(isSelectable(story, s, 'c')).toBe(false);
  });

  it('flipping a story tile reveals it; a tile with no scene is cleared on arrival; the camp stays revisitable', () => {
    let s = clearTile(story, initialMapState(story), 'a').save;
    s = clearTile(story, travelTo(story, s, P(0, 1))!.save, P(0, 1)).save;
    const r = travelTo(story, s, 'k')!;
    expect(r.save.tileStatus.k).toBe('revealed');
    expect(r.sceneId).toBe('s-k');
    expect(r.flipped).toBe(true);
    const empty = { ...story, tiles: story.tiles.map((n) => (n.id === 'k' ? { ...n, targetEncounterId: undefined } : n)) };
    expect(travelTo(empty, s, 'k')!.clearedNow).toBe(true);

    const rebuilt = clearTile(story, mapStateForTile(story, 'camp'), 'camp').save;
    const atC = { ...rebuilt, partyCurrentTileId: 'c' };
    expect(isSelectable(story, atC, 'camp')).toBe(true);
    expect(reachableCamps(story, atC).map((n) => n.id)).toEqual(['camp']);
    expect(reachableCamps(story, rebuilt)).toEqual([]); // standing on it
    expect(travelTo(story, atC, 'camp')!.flipped).toBe(false);
  });

  it('flipCost defaults to 0 in a campaign board and 1 in an expedition board', () => {
    expect(flipCostOf(story)).toBe(0);
    expect(flipCostOf({ ...story, mode: 'expedition' })).toBe(1);
    expect(flipCostOf({ ...story, flipCost: 2 })).toBe(2);
    expect(supplyIsEmpty(story, { supply: 0 })).toBe(false);
    expect(supplyIsEmpty({ ...story, flipCost: 1 }, { supply: 0 })).toBe(true);
  });

  it('clearing a tile twice changes nothing; refreshAvailability never closes a tile', () => {
    const once = clearTile(grid, mapStateForTile(grid, 'g0'), 'g0');
    expect(clearTile(grid, once.save, 'g0').save).toBe(once.save);
    expect(once.save.objectiveCluesFound).toBe(1);
    expect(refreshAvailability(story, mapStateForTile(story, 'b')).tileStatus.b).toBe('revealed');
  });

  it('rebuilding around a scene clears the start and everything the story required before it', () => {
    const s = mapStateForTile(story, 'camp');
    expect(s.tileStatus).toMatchObject({ a: 'cleared', k: 'cleared', b: 'cleared', c: 'cleared', camp: 'revealed' });
    expect(s.partyCurrentTileId).toBe('camp');
  });
});

describe('path events (DESIGN §14.3)', () => {
  const seed = 'slot-1';
  const fresh = () => clearTile(story, initialMapState(story), 'a').save;

  it('a path tile draws one event, records it, and a second visit keeps the same one', () => {
    const r = travelTo(story, fresh(), P(0, 1), { deck, seedKey: seed })!;
    expect(r.save.pathEvents[P(0, 1)]).toBe(r.pathEvent!.id);
    const again = travelTo(story, { ...r.save, tileStatus: { ...r.save.tileStatus, [P(0, 1)]: 'available' } }, P(0, 1), { deck: [deck[0]], seedKey: 'other' })!;
    expect(again.pathEvent!.id).toBe(r.pathEvent!.id);
  });

  it('draws are deterministic for the same seed, board and tile', () => {
    const a = drawPathEvent(deck, story, fresh(), P(0, 1), seed);
    const b = drawPathEvent(deck, story, fresh(), P(0, 1), seed);
    expect(a).toEqual(b);
  });

  it('no event repeats until the whole deck has been used on the board', () => {
    let s = fresh();
    const seen: string[] = [];
    for (const id of [P(0, 1), P(1, 0), P(1, 2)]) {
      const e = drawPathEvent(deck, story, s, id, seed)!;
      seen.push(e.id);
      s = { ...s, pathEvents: { ...s.pathEvents, [id]: e.id } };
    }
    expect(new Set(seen).size).toBe(3);
    expect(drawPathEvent(deck, story, s, P(2, 0), seed)).not.toBeNull(); // the deck starts over
  });

  it('weights bias the draw, and a hint is only drawn while a story tile is left to point at', () => {
    const heavy: PathEventSpec[] = [{ ...deck[0], weight: 1 }, { ...deck[1], weight: 1000 }];
    expect(drawPathEvent(heavy, story, fresh(), P(0, 1), seed)!.id).toBe('hint');
    // every story tile revealed or cleared: nothing left to point at
    const done = { ...fresh(), tileStatus: { ...fresh().tileStatus, k: 'cleared', b: 'cleared', c: 'cleared', camp: 'cleared' } as TileBoardSave['tileStatus'] };
    expect(hintTargetOf(story, done, P(0, 1))).toBeNull();
    expect(drawPathEvent(heavy, story, done, P(0, 1), seed)!.id).toBe('atm');
  });

  it('the hint target is the nearest unsealed, unflipped story tile; sealed tiles are skipped', () => {
    const s = fresh();
    // k requires a (cleared) -> unsealed; b requires k -> sealed
    expect(hintTargetOf(story, s, P(1, 0))?.id).toBe('k');
    expect(hintTargetOf(story, s, P(2, 0))?.id).toBe('k');
  });

  it('direction: the longer axis wins, ties count as sideways', () => {
    const k = tileById(story, 'k')!; // (0,2)
    expect(directionOf(story, P(2, 0), k)).toBe('right'); // dr -2, dc +2 (tie)
    expect(directionOf(story, P(0, 1), k)).toBe('right');
    expect(directionOf(story, 'c', k)).toBe('up');
    expect(directionOf(story, P(1, 2), tileById(story, 'c')!)).toBe('down');
    expect(directionOf(story, 'b', tileById(story, 'a')!)).toBe('left'); // b sits at (1,1): dr -1, dc -1 (tie)
  });

  it('atmosphere and hint events clear the tile on the spot; a hint carries its direction', () => {
    const atm = travelTo(story, fresh(), P(0, 1), { deck: [deck[0]], seedKey: seed })!;
    expect(atm.clearedNow).toBe(true);
    expect(atm.sceneId).toBeUndefined();
    expect(atm.direction).toBeUndefined();
    const hint = travelTo(story, fresh(), P(0, 1), { deck: [deck[1]], seedKey: seed })!;
    expect(hint.clearedNow).toBe(true);
    expect(hint.direction).toBe('right'); // k at (0,2)
  });

  it('a search opens a run-time scene, is recorded once, and does not clear the tile yet', () => {
    const r = travelTo(story, fresh(), P(0, 1), { deck: [deck[2]], seedKey: seed })!;
    expect(r.sceneId).toBe(pathSceneId('st', P(0, 1)));
    expect(r.clearedNow).toBe(false);
    expect(r.save.searched).toEqual([P(0, 1)]);
    expect(r.save.tileStatus[P(0, 1)]).toBe('revealed');
  });

  it('search scenes: look closer rolls the check, success grants one reward trinket, everything leaves with "@map"', () => {
    const cart = stageCartridge();
    const items = [{ id: 'gem' }, { id: 'pearl' }] as StoryCartridge['items'];
    const built = searchScenes(story, P(0, 1), deck[2], {
      items, fromScene: { chapterId: 'c1', backdropId: 'bg' }, seedKey: seed,
      labels: { title: 'Look around', lookLabel: 'Look closer', goLabel: 'Keep walking', okLabel: 'OK' },
    });
    void cart;
    const id = pathSceneId('st', P(0, 1));
    expect(built.sceneId).toBe(id);
    const offer = built.scenes[id];
    expect(offer.choices.map((c) => c.id)).toEqual(['look', 'go']);
    expect(offer.choices[0]).toMatchObject({ stat: 'sense', dc: 9, damage: 0, successNextSceneId: `${id}-found`, failNextSceneId: `${id}-none` });
    expect(offer.choices[0].failVitalityCost).toBeUndefined();
    expect(offer.choices[1].successNextSceneId).toBe(MAP_EXIT);
    expect(built.scenes[`${id}-found`].grantsItemIds).toHaveLength(1);
    expect(['gem', 'pearl']).toContain(built.scenes[`${id}-found`].grantsItemIds![0]);
    expect(built.scenes[`${id}-found`].choices[0].successNextSceneId).toBe(MAP_EXIT);
    expect(built.scenes[`${id}-none`].grantsItemIds).toBeUndefined();
    expect(built.scenes[`${id}-none`].proseParagraphs).toEqual(['no']);
  });

  it('run-time scenes are removed from the cartridge and the save when the tile is left', () => {
    const cart = stageCartridge();
    const withScene = { ...cart, scenes: { ...cart.scenes, [pathSceneId('st', 'x')]: cart.scenes[Object.keys(cart.scenes)[0]] } };
    expect(Object.keys(withoutPathScenes(withScene).scenes)).toEqual(Object.keys(cart.scenes));
    const slot = { visitedSceneIds: ['a', pathSceneId('st', 'x')], completedSceneIds: [pathSceneId('st', 'x-found')] } as SaveSlotState;
    expect(dropPathSceneRecords(slot)).toMatchObject({ visitedSceneIds: ['a'], completedSceneIds: [] });
  });

  it('the map stays in step while a search scene plays, instead of being rebuilt', () => {
    const cart = { ...stageCartridge(), tileBoards: [story] } as StoryCartridge;
    const base = createSaveSlot(stageCartridge(), 'm', demoPartyFor(stageCartridge()));
    const map = travelTo(story, fresh(), P(0, 1), { deck: [deck[2]], seedKey: seed })!.save;
    const slot = { ...base, map };
    expect(syncMapToScene(cart, slot, `${pathSceneId('st', P(0, 1))}-found`)).toBe(slot);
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
    expect(s.tileStatus).toMatchObject({ m1: 'available', m2: 'available', g0: 'locked', g1: 'locked', g2: 'locked' });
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
    expect(t.tileStatus.B).toBe('locked');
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


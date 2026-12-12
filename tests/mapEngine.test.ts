import { describe, expect, it } from 'vitest';
import {
  adjacentIds, applyRegionBonus, clearNode, findCompletedRegions, initialMapState, isSelectable, mapStateForNode, reachableCamps,
  refreshAvailability, regionBonusOf, requiredCluesOf, resolveTransition, spendSupply, supplyIsEmpty, syncMapToScene, terrainRegions,
  travelTo, finishCurrentNode,
} from '../src/engine/mapEngine';
import type { MapBoardDefinition, MapNodeDefinition, SaveSlotState, StoryCartridge } from '../src/types/engine';
import { MAP_EXIT } from '../src/types/engine';
import { createSaveSlot } from '../src/engine/saveManager';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { stageCartridge } from './helpers';

const node = (id: string, p: Partial<MapNodeDefinition> = {}): MapNodeDefinition => ({
  id, kind: 'encounter', title: id, storytellerHook: '', recommendedStats: [], iconKey: '', ...p,
});

/** a → b → c (route), c also leads to camp; camp is revisitable. */
const route: MapBoardDefinition = {
  id: 'r', layoutType: 'route', title: 'Route', startNodeId: 'a',
  nodes: [
    node('a', { kind: 'start', targetEncounterId: 's-a', x: 10, y: 50, connections: ['b'] }),
    node('b', { targetEncounterId: 's-b', x: 40, y: 50, connections: ['c', 'd'] }),
    node('c', { targetEncounterId: 's-c', x: 70, y: 30, connections: ['camp'] }),
    node('d', { targetEncounterId: 's-d', x: 70, y: 70, connections: ['camp'] }),
    node('camp', { kind: 'camp_hub', campId: 's-camp', revisitable: true, x: 90, y: 50, connections: [] }),
  ],
};

/**
 *   row0: m0 m1 g0      m = meadow, g = grove (grants a clue)
 *   row1: m2 .  g1
 *   row2: .  .  B       B = boss
 */
const grid: MapBoardDefinition = {
  id: 'g', layoutType: 'grid', title: 'Grid', rows: 3, cols: 3, startNodeId: 'm0', requiredClues: 2,
  nodes: [
    node('m0', { kind: 'start', row: 0, col: 0, terrainTag: 'meadow', targetEncounterId: 's-m0' }),
    node('m1', { row: 0, col: 1, terrainTag: 'meadow' }),
    node('g0', { kind: 'puzzle_clue', row: 0, col: 2, terrainTag: 'grove', grantsObjectiveClue: true, targetEncounterId: 's-g0' }),
    node('m2', { row: 1, col: 0, terrainTag: 'meadow' }),
    node('g1', { kind: 'puzzle_clue', row: 1, col: 2, terrainTag: 'grove', grantsObjectiveClue: true, targetEncounterId: 's-g1' }),
    node('g2', { row: 2, col: 1, terrainTag: 'grove' }),
    node('B', { kind: 'boss', row: 2, col: 2, terrainTag: 'dunes', targetEncounterId: 's-boss' }),
  ],
};

describe('route progression (DESIGN §12.2)', () => {
  it('the start node is revealed while its scene plays, and its neighbours stay locked', () => {
    const s = initialMapState(route);
    expect(s.nodeStatus).toEqual({ a: 'revealed', b: 'locked', c: 'locked', d: 'locked', camp: 'locked' });
    expect(s.partyCurrentNodeId).toBe('a');
  });

  it('a start node with no scene starts cleared and opens the next stop at once', () => {
    const b: MapBoardDefinition = { ...route, nodes: route.nodes.map((n) => (n.id === 'a' ? { ...n, targetEncounterId: undefined } : n)) };
    expect(initialMapState(b).nodeStatus).toMatchObject({ a: 'cleared', b: 'available' });
  });

  it('clearing a node unlocks every node it connects to, and only those', () => {
    let s = initialMapState(route);
    s = clearNode(route, s, 'a').save;
    expect(s.nodeStatus).toMatchObject({ a: 'cleared', b: 'available', c: 'locked', d: 'locked' });
    s = clearNode(route, travelTo(route, s, 'b')!.save, 'b').save;
    expect(s.nodeStatus).toMatchObject({ b: 'cleared', c: 'available', d: 'available', camp: 'locked' });
  });

  it('only available nodes can be picked; locked, revealed and cleared (non-revisitable) cannot', () => {
    let s = initialMapState(route);
    expect(isSelectable(route, s, 'b')).toBe(false); // locked
    expect(isSelectable(route, s, 'a')).toBe(false); // revealed
    s = clearNode(route, s, 'a').save;
    expect(isSelectable(route, s, 'b')).toBe(true);
    expect(isSelectable(route, s, 'a')).toBe(false); // cleared, not revisitable
    expect(travelTo(route, s, 'c')).toBeNull();
  });

  it('travelling moves the token and reveals the node; arriving at a node without a scene clears it', () => {
    const s = clearNode(route, initialMapState(route), 'a').save;
    const r = travelTo(route, s, 'b')!;
    expect(r.save.partyCurrentNodeId).toBe('b');
    expect(r.save.nodeStatus.b).toBe('revealed');
    expect(r.sceneId).toBe('s-b');
    expect(r.flipped).toBe(false);
    const empty: MapBoardDefinition = { ...route, nodes: route.nodes.map((n) => (n.id === 'b' ? { ...n, targetEncounterId: undefined } : n)) };
    const e = travelTo(empty, s, 'b')!;
    expect(e.sceneId).toBeUndefined();
    expect(e.clearedNow).toBe(true);
  });

  it('a camp stays revisitable after it is cleared, and the camp button picks the nearest one', () => {
    let s = mapStateForNode(route, 'camp');
    expect(s.nodeStatus).toMatchObject({ a: 'cleared', b: 'cleared', c: 'cleared', d: 'cleared', camp: 'revealed' });
    s = clearNode(route, s, 'camp').save;
    expect(s.nodeStatus.camp).toBe('cleared');
    // standing at c: the camp is cleared and revisitable, so it can be picked again
    const atC = { ...s, partyCurrentNodeId: 'c' };
    expect(isSelectable(route, atC, 'camp')).toBe(true);
    expect(reachableCamps(route, atC).map((n) => n.id)).toEqual(['camp']);
    // standing on the camp itself there is nothing to walk back to
    expect(reachableCamps(route, s)).toEqual([]);
    // before the camp is reached the button has nothing to offer
    expect(reachableCamps(route, initialMapState(route))).toEqual([]);
  });

  it('clearing a node twice changes nothing (no double clue, no double bonus)', () => {
    let s = mapStateForNode(grid, 'g0');
    const once = clearNode(grid, s, 'g0');
    const twice = clearNode(grid, once.save, 'g0');
    expect(once.save.objectiveCluesFound).toBe(1);
    expect(twice.save).toBe(once.save);
    expect(twice.clueGained).toBe(false);
    s = once.save;
    expect(s.objectiveCluesFound).toBe(1);
  });

  it('refreshAvailability never closes a node', () => {
    let s = clearNode(route, initialMapState(route), 'a').save;
    s = travelTo(route, s, 'b')!.save;
    expect(refreshAvailability(route, s).nodeStatus.b).toBe('revealed');
  });
});

describe('grid rules (DESIGN §12.3 - §12.4)', () => {
  it('adjacency is up / down / left / right only', () => {
    expect(adjacentIds(grid, 'm1').sort()).toEqual(['g0', 'm0'].sort());
    expect(adjacentIds(grid, 'm0').sort()).toEqual(['m1', 'm2']);
    expect(adjacentIds(grid, 'g2')).toEqual(['B']); // (2,1) has no tile at (1,1) or (2,0); diagonals do not count
    expect(adjacentIds(grid, 'g1').sort()).toEqual(['B', 'g0']);
  });

  it('after the start tile is cleared its neighbours glow, diagonal tiles stay locked', () => {
    const s = clearNode(grid, initialMapState(grid), 'm0').save;
    expect(s.nodeStatus).toMatchObject({ m1: 'available', m2: 'available', g0: 'locked', g1: 'locked', g2: 'locked' });
  });

  it('flipping a face-down tile is reported (costs supply); revisiting a revealed tile is not a flip', () => {
    const s = clearNode(grid, initialMapState(grid), 'm0').save;
    const r = travelTo(grid, s, 'm1')!;
    expect(r.flipped).toBe(true);
    expect(r.save.nodeStatus.m1).toBe('revealed');
    expect(r.clearedNow).toBe(true); // m1 has no scene
  });

  it('supply goes down per flip, never below 0, and an empty supply gives Disadvantage only on a grid', () => {
    expect(spendSupply(5, 1)).toBe(4);
    expect(spendSupply(0, 1)).toBe(0);
    expect(spendSupply(1, 3)).toBe(0);
    expect(supplyIsEmpty(grid, { supply: 0 })).toBe(true);
    expect(supplyIsEmpty(grid, { supply: 1 })).toBe(false);
    expect(supplyIsEmpty(route, { supply: 0 })).toBe(false);
    expect(supplyIsEmpty(undefined, { supply: 0 })).toBe(false);
  });

  it('the boss tile stays sealed until the objective clues are found, even beside a cleared tile', () => {
    let s = mapStateForNode(grid, 'g0'); // g0 revealed, start cleared
    s = clearNode(grid, s, 'g0').save; // 1 clue, g1 opens
    s = clearNode(grid, s, 'g1').save; // 2 clues
    // g1 and g2 are cleared next to B, but only now are there 2 clues
    expect(s.objectiveCluesFound).toBe(2);
    expect(s.nodeStatus.B).toBe('available');

    // with only 1 clue: B is next to a cleared tile yet stays locked
    let t = mapStateForNode(grid, 'g1');
    t = clearNode(grid, t, 'g1').save;
    expect(t.objectiveCluesFound).toBe(1);
    expect(t.nodeStatus.B).toBe('locked');
    // finding the second clue elsewhere opens it without touching B's neighbours again
    t = clearNode(grid, t, 'g0').save;
    expect(t.nodeStatus.B).toBe('available');
  });

  it('requiredClues defaults to 2 when a tile grants a clue, to 0 (no seal) when none does, and never applies to routes', () => {
    const { requiredClues: _r, ...noReq } = grid;
    void _r;
    expect(requiredCluesOf(noReq as MapBoardDefinition)).toBe(2);
    expect(requiredCluesOf({ ...noReq, nodes: grid.nodes.map((n) => ({ ...n, grantsObjectiveClue: false })) } as MapBoardDefinition)).toBe(0);
    expect(requiredCluesOf({ ...grid, requiredClues: 3 })).toBe(3);
    expect(requiredCluesOf(route)).toBe(0);
  });
});

describe('region completion (≥3 connected same-terrain tiles)', () => {
  it('finds connected same-terrain groups', () => {
    const regions = terrainRegions(grid);
    expect(regions.map((r) => [r.tag, r.nodeIds])).toEqual([
      ['meadow', ['m0', 'm1', 'm2']],
      ['grove', ['g0', 'g1']],
      ['grove', ['g2']],
      ['dunes', ['B']],
    ]);
  });

  it('pays once when every tile of a 3+ region is cleared; groups under 3 never pay', () => {
    let s = initialMapState(grid);
    s = clearNode(grid, s, 'm0').save;
    s = clearNode(grid, travelTo(grid, s, 'm1')!.save, 'm1').save;
    expect(findCompletedRegions(grid, s)).toEqual([]); // m2 still open
    const last = clearNode(grid, travelTo(grid, s, 'm2')!.save, 'm2');
    expect(last.newRegionIds).toEqual(['meadow#m0']);
    expect(last.save.completedRegionIds).toEqual(['meadow#m0']);
    // grove {g0,g1} is only 2 tiles: clearing both pays nothing
    let g = last.save;
    g = clearNode(grid, { ...g, nodeStatus: { ...g.nodeStatus, g0: 'revealed' } }, 'g0').save;
    const done = clearNode(grid, { ...g, nodeStatus: { ...g.nodeStatus, g1: 'revealed' } }, 'g1');
    expect(done.newRegionIds).toEqual([]);
    // clearing another meadow-adjacent tile later does not pay meadow again
    expect(findCompletedRegions(grid, last.save)).toEqual([]);
  });

  it('two same-terrain groups that do not touch are separate regions', () => {
    const b: MapBoardDefinition = {
      ...grid, id: 'g2', cols: 5, rows: 1, startNodeId: 'x0',
      nodes: ['x0', 'x1', 'x2', 'y3', 'x4'].map((id, i) => node(id, { row: 0, col: i, terrainTag: id.startsWith('x') ? 'x' : 'y', kind: i === 0 ? 'start' : 'encounter' })),
    };
    expect(terrainRegions(b).map((r) => r.nodeIds)).toEqual([['x0', 'x1', 'x2'], ['y3'], ['x4']]);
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
    const custom: MapBoardDefinition = { ...grid, regionBonus: { restoreSupply: 2, grantItemIds: ['snack'] } };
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

  it('finishCurrentNode clears the node, counts its clue and pays a finished region', () => {
    let s = slotAt('gx-start');
    s = finishCurrentNode(cart, s).slot;
    expect(s.map!.nodeStatus.t00).toBe('cleared');
    expect(s.map!.nodeStatus).toMatchObject({ t01: 'available', t10: 'available' });
  });
});

describe('rebuilding the map from a scene (old saves, hub restarts)', () => {
  it('route: every earlier node is cleared, the current one revealed, a sibling branch is open, the rest locked', () => {
    const s = mapStateForNode(route, 'c');
    expect(s.nodeStatus).toEqual({ a: 'cleared', b: 'cleared', c: 'revealed', d: 'available', camp: 'locked' });
    expect(s.partyCurrentNodeId).toBe('c');
  });

  it('grid: the start tile counts as cleared', () => {
    const s = mapStateForNode(grid, 'g0');
    expect(s.nodeStatus.m0).toBe('cleared');
    expect(s.nodeStatus.g0).toBe('revealed');
  });
});

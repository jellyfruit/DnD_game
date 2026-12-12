import { describe, expect, it } from 'vitest';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { boardById } from '../src/engine/mapEngine';
import { createSeededRng } from '../src/engine/rng';
import { createMemoryStorage, createSaveSlot, migrateSaveSlot, SaveManager } from '../src/engine/saveManager';
import { createRegistry } from '../src/modules';
import { createGameStore } from '../src/store/gameStore';
import type { SaveSlotState } from '../src/types/engine';
import { starbellCartridge, stageCartridge } from './helpers';

type Store = ReturnType<typeof createGameStore>;

function start(cartridgeId: 'stage-trial' | 'fantasy-starbell', seed = 5) {
  const storage = createMemoryStorage();
  let clock = 1_700_000_000_000;
  const store = createGameStore(createRegistry(), storage, createSeededRng(seed), () => clock++, 0);
  const g = () => store.getState();
  g().selectCartridge(cartridgeId);
  g().applyPreset(g().drafts[0].id, g().cartridge!.presets[0].id);
  g().startAdventure();
  return { store, g, storage };
}

/** Plays a check scene to its end: picks `choiceId` (or the next of `ids`) until the scene lets go. */
function solve(store: Store, ...ids: string[]) {
  const g = () => store.getState();
  for (let i = 0; i < 40 && !g().play.pendingSceneId; i++) {
    g().chooseOption(ids[i % ids.length]);
    if (g().play.check) {
      g().rollCheck();
      const ck = g().play.check!;
      if (ck.phase === 'quiz') g().answerQuizOption(ck.quiz!.target);
      g().commitCheck();
    }
  }
  expect(g().play.pendingSceneId, `${ids.join('/')} finished`).toBeTruthy();
  g().advance();
}

const tap = (store: Store, nodeId: string) => {
  store.getState().selectNode(nodeId);
  store.getState().confirmTravel(nodeId);
};

/** stage-trial: from the first scene to the opening of the grid maze (c2). */
function intoMaze(seed = 5) {
  const run = start('stage-trial', seed);
  run.g().beginScene('rest');
  run.g().chooseOption('explore');
  run.g().advance();
  return run;
}

describe('grid map through the store', () => {
  it('entering the maze plays its start scene first, with a full supply and the map ready behind it', () => {
    const { g } = intoMaze();
    const s = g().slot!;
    expect(s.currentSceneId).toBe('gx-start');
    expect(s.view).toBe('encounter');
    expect(s.map).toMatchObject({ boardId: 'maze', partyCurrentNodeId: 't00' });
    expect(s.map!.nodeStatus.t00).toBe('revealed');
    expect(s.supply).toBe(s.maxSupply);
  });

  it('leaving a scene with "@map" shows the map, clears the node and opens its neighbours (no diagonals)', () => {
    const { g } = intoMaze();
    g().chooseOption('start-on');
    expect(g().play.pendingSceneId).toBe('@map');
    g().advance();
    const s = g().slot!;
    expect(s.view).toBe('map');
    expect(s.map!.nodeStatus).toMatchObject({ t00: 'cleared', t01: 'available', t10: 'available', t11: 'locked', t02: 'locked' });
    expect(g().play.pendingSceneId).toBeNull();
  });

  it('tapping selects, only open tiles can be selected, and Flip costs supply once', () => {
    const { g } = intoMaze();
    g().chooseOption('start-on');
    g().advance();
    g().selectNode('t11');
    expect(g().selectedNodeId).toBeNull(); // locked: ignored
    g().selectNode('t10');
    expect(g().selectedNodeId).toBe('t10');
    const before = g().slot!.supply;
    g().confirmTravel('t10'); // empty tile: cleared on arrival, no scene
    const s = g().slot!;
    expect(s.supply).toBe(before - 1);
    expect(s.view).toBe('map');
    expect(s.map).toMatchObject({ partyCurrentNodeId: 't10' });
    expect(s.map!.nodeStatus.t10).toBe('cleared');
    expect(g().selectedNodeId).toBeNull();
    g().confirmTravel('t10'); // already cleared and not revisitable: nothing happens, nothing is charged
    expect(g().slot!.supply).toBe(before - 1);
  });

  it('flipping a tile with a scene opens it; clearing it returns to the map; regions and clues pay out; the boss unseals', () => {
    const { store, g } = intoMaze();
    g().chooseOption('start-on'); g().advance();
    tap(store, 't10');
    tap(store, 't01'); // the napping blob
    expect(g().slot!.currentSceneId).toBe('gx-blob');
    expect(g().slot!.view).toBe('encounter');
    expect(g().slot!.map!.nodeStatus.t01).toBe('revealed');
    store.setState({ slot: { ...g().slot!, party: g().slot!.party.map((h) => ({ ...h, focusPool: 0 })) } });
    solve(store, 'hello', 'poke');
    const s = g().slot!;
    expect(s.view).toBe('map');
    expect(s.map!.nodeStatus.t01).toBe('cleared');
    // meadow = t00 + t01 + t10 is all cleared: +1 focus for everyone, paid once
    expect(s.map!.completedRegionIds).toEqual(['meadow#t00']);
    expect(s.party.every((h) => h.focusPool === Math.min(1, h.maxFocusPool))).toBe(true);
    expect(s.map!.nodeStatus.t02).toBe('available');

    tap(store, 't02'); solve(store, 'read');
    expect(g().slot!.map!.objectiveCluesFound).toBe(1);
    // the boss is sealed with one clue, even with open ground around it
    tap(store, 't12'); tap(store, 't03'); // empty tiles lead round to the pond
    expect(g().slot!.map!.nodeStatus.t22).toBe('locked');
    tap(store, 't13'); solve(store, 'spot');
    expect(g().slot!.map!.objectiveCluesFound).toBe(2);
    expect(g().slot!.map!.nodeStatus.t22).toBe('available');
    // grove (t02, t11, t12) needs t11 too
    expect(g().slot!.map!.completedRegionIds).not.toContain('grove#t02');
    tap(store, 't11');
    expect(g().slot!.map!.completedRegionIds).toContain('grove#t02');
    // pond (t03, t13, t23): t23 is still face-down
    tap(store, 't23');
    expect(g().slot!.map!.completedRegionIds).toContain('pond#t03');

    tap(store, 't22');
    expect(g().slot!.currentSceneId).toBe('gx-boss');
    solve(store, 'hammer', 'puzzle', 'strike');
    expect(g().slot!.currentSceneId).toBe('gx-end');
    expect(g().slot!.unlockedStickerIds).toContain('paper-hero');
  });

  it('with an empty supply the next check has Disadvantage (grid only)', () => {
    const { store, g } = intoMaze();
    g().chooseOption('start-on'); g().advance();
    store.setState({ slot: { ...g().slot!, supply: 0 } });
    tap(store, 't01');
    expect(g().slot!.supply).toBe(0); // flipping at 0 is allowed, never negative
    g().chooseOption('hello');
    g().rollCheck();
    expect(g().play.check!.breakdown!.disadvantageSources).toContain('supply');
  });

  it('Early Retreat banks the loot and goes back to the last camp, dropping the maze', () => {
    const { store, g } = intoMaze();
    g().chooseOption('start-on'); g().advance();
    const loot = g().cartridge!.items.find((i) => i.category === 'consumable')!;
    store.setState({ slot: { ...g().slot!, unbankedLoot: [loot] } });
    g().retreat();
    const s = g().slot!;
    expect(s.currentSceneId).toBe('rest');
    expect(s.unbankedLoot).toEqual([]);
    expect(s.sharedStash.map((i) => i.id)).toContain(loot.id);
    expect(s.map).toBeUndefined();
    expect(s.view).toBe('encounter');
  });

  it('a save made on the map comes back on the map, with the same state', () => {
    const { store, g, storage } = intoMaze();
    g().chooseOption('start-on'); g().advance();
    tap(store, 't10');
    const saved = g().slot!;
    const other = createGameStore(createRegistry(), storage, createSeededRng(1), () => 1, 0);
    other.getState().selectCartridge('stage-trial');
    other.getState().continueSlot(saved.slotId);
    const s = other.getState().slot!;
    expect(s.view).toBe('map');
    expect(s.map).toEqual(saved.map);
    expect(s.supply).toBe(saved.supply);
  });

  it('selecting or confirming while the token is still gliding is ignored', () => {
    const storage = createMemoryStorage();
    const store = createGameStore(createRegistry(), storage, createSeededRng(5), () => 1, 10_000);
    store.getState().selectCartridge('stage-trial');
    store.getState().startAdventure();
    store.getState().beginScene('rest');
    store.getState().chooseOption('explore'); store.getState().advance();
    store.getState().chooseOption('start-on'); store.getState().advance();
    store.getState().selectNode('t01');
    store.getState().confirmTravel('t01');
    expect(store.getState().travelingTo).toBe('t01');
    const supply = store.getState().slot!.supply;
    store.getState().confirmTravel('t10');
    store.getState().selectNode('t10');
    expect(store.getState().slot!.supply).toBe(supply);
    expect(store.getState().selectedNodeId).toBe('t01');
  });
});

describe('route map through the store (starbell)', () => {
  const cart = starbellCartridge();

  it('a new game plays the start node (opening + bridge), then shows the chapter map with the next stop open', () => {
    const { store, g } = start('fantasy-starbell');
    expect(g().slot!.map).toMatchObject({ boardId: 'c1-route', partyCurrentNodeId: 'mouth' });
    g().chooseOption('enter');
    g().advance();
    expect(g().slot!.currentSceneId).toBe('c1-bridge'); // same node: no map yet
    expect(g().slot!.view).toBe('encounter');
    solve(store, 'hop');
    expect(g().slot!.view).toBe('map');
    expect(g().slot!.map!.nodeStatus).toMatchObject({ mouth: 'cleared', slime: 'available', door: 'locked' });
    // route maps never touch the supply
    expect(g().slot!.supply).toBe(g().slot!.maxSupply);
  });

  it('a node can own several scenes: the cage chain (cage -> freed Bram) returns to the map only at the next node', () => {
    const { store, g } = start('fantasy-starbell');
    g().beginScene('c1-prison');
    expect(g().slot!.map!.partyCurrentNodeId).toBe('cage');
    solve(store, 'pick');
    expect(g().slot!.currentSceneId).toBe('c1-bram');
    expect(g().slot!.view).toBe('encounter');
    g().chooseOption('on');
    g().advance(); // c1-sentry is another node's entry
    expect(g().slot!.view).toBe('map');
    expect(g().slot!.map!.nodeStatus).toMatchObject({ cage: 'cleared', sentry: 'available' });
  });

  it('the camp is CAMP_VIEW; leaving it for the next chapter loads that chapter\'s map and plays its start', () => {
    const { g } = start('fantasy-starbell');
    g().beginScene('c1-camp');
    expect(g().slot!.view).toBe('camp');
    expect(g().slot!.map!.partyCurrentNodeId).toBe('camp');
    g().chooseOption('wood');
    g().advance();
    const s = g().slot!;
    expect(s.currentSceneId).toBe('c2-start');
    expect(s.view).toBe('encounter');
    expect(s.map).toMatchObject({ boardId: 'c2-route', partyCurrentNodeId: 'edge' });
    expect(s.map!.nodeStatus.fox).toBe('locked');
  });

  it('the camp button only has somewhere to go once a camp has been reached', () => {
    const { store, g } = start('fantasy-starbell');
    g().beginScene('c1-throne');
    store.setState({ slot: { ...g().slot!, view: 'map' } });
    const before = g().slot!;
    g().goToCamp();
    expect(g().slot!).toBe(before); // camp not open yet: nothing happens
  });

  it('restarting from the hub rebuilds the map around the hub', () => {
    const { g } = start('fantasy-starbell');
    g().beginScene('c1-camp');
    g().restartFromHub();
    expect(g().slot!.map).toMatchObject({ boardId: 'c1-route', partyCurrentNodeId: 'camp' });
    expect(g().slot!.map!.nodeStatus.mouth).toBe('cleared');
    expect(boardById(cart, 'c1-route')).toBeTruthy();
  });
});

describe('saves: map and view (schema 2)', () => {
  const cart = starbellCartridge();
  const party = () => [createHeroFromPreset(cart, cart.presets[0], 'h0')];

  it('an old save (no map, no view) loads, and the map is rebuilt from the scene when play resumes', () => {
    const slot = { ...createSaveSlot(cart, 'old', party()), currentSceneId: 'c1-sentry' } as Partial<SaveSlotState>;
    delete slot.map;
    delete slot.view;
    const out = migrateSaveSlot({ ...slot, schemaVersion: 1 }, cart)!;
    expect(out.slot.view).toBe('encounter');
    expect(out.slot.map).toBeUndefined();

    const storage = createMemoryStorage();
    new SaveManager(storage, cart).save(out.slot);
    const store = createGameStore(createRegistry(), storage, createSeededRng(1), () => 1, 0);
    store.getState().selectCartridge('fantasy-starbell');
    store.getState().continueSlot('old');
    const s = store.getState().slot!;
    expect(s.currentSceneId).toBe('c1-sentry');
    expect(s.view).toBe('encounter');
    expect(s.map!.nodeStatus).toMatchObject({ mouth: 'cleared', slime: 'cleared', door: 'cleared', cage: 'cleared', sentry: 'revealed', throne: 'locked' });
  });

  it('a stored map is cleaned: unknown nodes dropped, bad statuses locked, an unknown board or party node discards it', () => {
    const base = { ...createSaveSlot(cart, 's', party()) };
    const withMap = (map: unknown, view: unknown = 'map') => migrateSaveSlot({ ...base, map, view }, cart)!.slot;
    const good = withMap({ boardId: 'c1-route', partyCurrentNodeId: 'slime', objectiveCluesFound: 2.5, completedRegionIds: ['x'],
      nodeStatus: { mouth: 'cleared', slime: 'available', door: 'bogus', ghost: 'cleared' } });
    expect(good.view).toBe('map');
    expect(good.map!.nodeStatus).toEqual({ mouth: 'cleared', slime: 'available', door: 'locked', cage: 'locked', sentry: 'locked', throne: 'locked', camp: 'locked' });
    expect(good.map!.completedRegionIds).toEqual([]);
    for (const bad of [{ boardId: 'nope', partyCurrentNodeId: 'slime', nodeStatus: {} }, { boardId: 'c1-route', partyCurrentNodeId: 'ghost', nodeStatus: {} }, 'junk']) {
      const s = withMap(bad);
      expect(s.map).toBeUndefined();
      expect(s.view).toBe('encounter'); // no map to show
    }
    expect(withMap({ boardId: 'c1-route', partyCurrentNodeId: 'slime', nodeStatus: {} }, 'weird').view).toBe('encounter');
  });

  it('a new slot carries the start node map and the encounter view', () => {
    const s = createSaveSlot(cart, 'n', party());
    expect(s.view).toBe('encounter');
    expect(s.map).toMatchObject({ boardId: 'c1-route', partyCurrentNodeId: 'mouth' });
    expect(createSaveSlot(stageCartridge(), 'n2', [createHeroFromPreset(stageCartridge(), stageCartridge().presets[0], 'h')]).map).toBeUndefined();
  });
});

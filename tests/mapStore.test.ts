import { describe, expect, it } from 'vitest';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { boardById, cellsOf, pathSceneId, pathTileId } from '../src/engine/mapEngine';
import { createSeededRng } from '../src/engine/rng';
import { createMemoryStorage, createSaveSlot, migrateSaveSlot, SaveManager } from '../src/engine/saveManager';
import { createRegistry } from '../src/modules';
import { createGameStore } from '../src/store/gameStore';
import type { PathEventSpec, SaveSlotState } from '../src/types/engine';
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
  store.getState().selectTile(nodeId);
  store.getState().confirmFlip(nodeId);
};

/** stage-trial: from the first scene to the opening of the grid maze (c2). */
function intoMaze(seed = 5) {
  const run = start('stage-trial', seed);
  run.g().beginScene('rest');
  run.g().chooseOption('explore');
  run.g().advance();
  return run;
}

describe('expedition-style board through the store (stage-trial maze)', () => {
  it('entering the maze plays its start scene first, with a full supply and the map ready behind it', () => {
    const { g } = intoMaze();
    const s = g().slot!;
    expect(s.currentSceneId).toBe('gx-start');
    expect(s.view).toBe('encounter');
    expect(s.map).toMatchObject({ boardId: 'maze', partyCurrentTileId: 't00' });
    expect(s.map!.tileStatus.t00).toBe('revealed');
    expect(s.supply).toBe(s.maxSupply);
  });

  it('leaving a scene with "@map" shows the map, clears the node and opens its neighbours (no diagonals)', () => {
    const { g } = intoMaze();
    g().chooseOption('start-on');
    expect(g().play.pendingSceneId).toBe('@map');
    g().advance();
    const s = g().slot!;
    expect(s.view).toBe('map');
    expect(s.map!.tileStatus).toMatchObject({ t00: 'cleared', t01: 'available', t10: 'available' });
    expect(s.map!.tileStatus.t11 ?? 'locked').toBe('locked');
    expect(s.map!.tileStatus.t02 ?? 'locked').toBe('locked');
    expect(g().play.pendingSceneId).toBeNull();
  });

  it('tapping selects, only open tiles can be selected, and Flip costs supply once', () => {
    const { g } = intoMaze();
    g().chooseOption('start-on');
    g().advance();
    g().selectTile('t11');
    expect(g().selectedTileId).toBeNull(); // locked: ignored
    g().selectTile('t10');
    expect(g().selectedTileId).toBe('t10');
    const before = g().slot!.supply;
    g().confirmFlip('t10'); // empty tile: cleared on arrival, no scene
    const s = g().slot!;
    expect(s.supply).toBe(before - 1);
    expect(s.view).toBe('map');
    expect(s.map).toMatchObject({ partyCurrentTileId: 't10' });
    expect(s.map!.tileStatus.t10).toBe('cleared');
    expect(g().selectedTileId).toBeNull();
    g().confirmFlip('t10'); // already cleared and not revisitable: nothing happens, nothing is charged
    expect(g().slot!.supply).toBe(before - 1);
  });

  it('flipping a tile with a scene opens it; clearing it returns to the map; regions and clues pay out; the boss unseals', () => {
    const { store, g } = intoMaze();
    g().chooseOption('start-on'); g().advance();
    tap(store, 't10');
    tap(store, 't01'); // the napping blob
    expect(g().slot!.currentSceneId).toBe('gx-blob');
    expect(g().slot!.view).toBe('encounter');
    expect(g().slot!.map!.tileStatus.t01).toBe('revealed');
    store.setState({ slot: { ...g().slot!, party: g().slot!.party.map((h) => ({ ...h, focusPool: 0 })) } });
    solve(store, 'hello', 'poke');
    const s = g().slot!;
    expect(s.view).toBe('map');
    expect(s.map!.tileStatus.t01).toBe('cleared');
    // meadow = t00 + t01 + t10 is all cleared: +1 focus for everyone, paid once
    expect(s.map!.completedRegionIds).toEqual(['meadow#t00']);
    expect(s.party.every((h) => h.focusPool === Math.min(1, h.maxFocusPool))).toBe(true);
    expect(s.map!.tileStatus.t02).toBe('available');

    tap(store, 't02'); solve(store, 'read');
    expect(g().slot!.map!.objectiveCluesFound).toBe(1);
    // the boss is sealed with one clue, even with open ground around it
    tap(store, 't12'); tap(store, 't03'); // empty tiles lead round to the pond
    expect(g().slot!.map!.tileStatus.t22 ?? 'locked').toBe('locked');
    tap(store, 't13'); solve(store, 'spot');
    expect(g().slot!.map!.objectiveCluesFound).toBe(2);
    expect(g().slot!.map!.tileStatus.t22).toBe('available');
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

  it('with an empty supply the next check has Disadvantage (boards that charge for flips)', () => {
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
    store.getState().selectTile('t01');
    store.getState().confirmFlip('t01');
    expect(store.getState().travelingTo).toBe('t01');
    const supply = store.getState().slot!.supply;
    store.getState().confirmFlip('t10');
    store.getState().selectTile('t10');
    expect(store.getState().slot!.supply).toBe(supply);
    expect(store.getState().selectedTileId).toBe('t01');
  });
});

const P = pathTileId;

describe('story board through the store (starbell, fog)', () => {
  const cart = starbellCartridge();
  const board = () => boardById(cart, 'c1-route')!;
  const isPath = (id: string) => id.startsWith('p-r');

  it('a new game plays the start tile in the center, then shows only its four neighbours; the first beat hides somewhere', () => {
    const { store, g } = start('fantasy-starbell');
    expect(g().slot!.map).toMatchObject({ boardId: 'c1-route', partyCurrentTileId: 'mouth' });
    g().chooseOption('enter');
    g().advance();
    expect(g().slot!.currentSceneId).toBe('c1-bridge'); // same tile: no map yet
    expect(g().slot!.view).toBe('encounter');
    solve(store, 'hop');
    const s = g().slot!;
    expect(s.view).toBe('map');
    expect(s.map!.tileStatus.mouth).toBe('cleared');
    const open = Object.entries(s.map!.tileStatus).filter(([, v]) => v === 'available').map(([k]) => k).sort();
    expect(open).toEqual([P(1, 3), P(2, 2), P(2, 4), P(3, 3)].sort());
    expect(s.map!.anchor?.tileId).toBe('slime');
    expect(s.map!.placed).toEqual({});
    expect(s.supply).toBe(s.maxSupply); // story boards cost no supply
  });

  /** On the board with the start behind us, the cartridge's deck replaced by `deck`. */
  function onBoard(deck: PathEventSpec[], anchor = { row: 0, col: 0 }) {
    const run = start('fantasy-starbell');
    run.g().chooseOption('enter'); run.g().advance();
    solve(run.store, 'hop');
    const c = run.g().cartridge!;
    run.store.setState({ cartridge: { ...c, pathEvents: deck, tileBoards: c.tileBoards.map(({ pathEventIds: _p, ...b }) => b) } });
    run.store.setState({ slot: { ...run.g().slot!, map: { ...run.g().slot!.map!, anchor: { tileId: 'slime', ...anchor } } } });
    return run;
  }
  const atm: PathEventSpec = { id: 'atm', kind: 'atmosphere', text: 'Quiet drums.', iconKey: 'x' };
  const hint: PathEventSpec = { id: 'hint', kind: 'hint', text: 'Drums to the {direction}.', nearText: 'The drums are right beside you!' };
  const find: PathEventSpec = { id: 'find', kind: 'search', text: 'Look?', check: { stat: 'sense', dc: 2 }, successText: 'Found it.', failText: 'Nothing.', rewardItemIds: ['glow-pebble'] };

  it('flipping the hidden spot opens the story beat and puts it on that cell', () => {
    const { store, g } = onBoard([atm], { row: 2, col: 4 });
    tap(store, P(2, 4));
    const s = g().slot!;
    expect(s.currentSceneId).toBe('c1-slime');
    expect(s.view).toBe('encounter');
    expect(s.map!.partyCurrentTileId).toBe('slime');
    expect(s.map!.placed.slime).toEqual({ row: 2, col: 4 });
    expect(s.map!.anchor).toBeUndefined();
    expect(g().pathBanner).toBeNull();
  });

  it('after four path flips the fifth flip is the beat wherever it is', () => {
    const { store, g } = onBoard([atm], { row: 0, col: 0 });
    for (let i = 0; i < 4; i++) {
      const map = g().slot!.map!;
      const next = cellsOf(board(), map).find((c) => map.tileStatus[c.id] === 'available')!;
      tap(store, next.id);
      expect(g().slot!.view).toBe('map');
      expect(g().slot!.map!.placed.slime).toBeUndefined();
    }
    const map = g().slot!.map!;
    expect(map.flipsSinceAnchor).toBe(4);
    const last = cellsOf(board(), map).find((c) => map.tileStatus[c.id] === 'available')!;
    tap(store, last.id);
    expect(g().slot!.currentSceneId).toBe('c1-slime');
    expect(g().slot!.map!.placed.slime).toEqual({ row: last.row, col: last.col });
  });

  it('a boss that ends becomes the camp: same cell, and the camp scene starts straight away', () => {
    const { store, g } = start('fantasy-starbell');
    g().beginScene('c1-throne');
    const cell = g().slot!.map!.placed.throne;
    expect(cell).toEqual({ row: 2, col: 3 });
    store.setState({ play: { ...g().play, pendingSceneId: '@map' } });
    g().advance();
    const s = g().slot!;
    expect(s.currentSceneId).toBe('c1-camp');
    expect(s.view).toBe('camp');
    expect(s.map!.placed).toEqual({ camp: cell });
    expect(s.map!.partyCurrentTileId).toBe('camp');
  });

  it('a tile can own several scenes: the cage chain returns to the board only when it ends, and hides the next beat', () => {
    const { store, g } = start('fantasy-starbell');
    g().beginScene('c1-prison');
    expect(g().slot!.map!.partyCurrentTileId).toBe('cage');
    solve(store, 'pick');
    expect(g().slot!.currentSceneId).toBe('c1-bram');
    expect(g().slot!.view).toBe('encounter');
    g().chooseOption('on');
    expect(g().play.pendingSceneId).toBe('@map');
    g().advance();
    const s = g().slot!;
    expect(s.view).toBe('map');
    expect(s.map!.tileStatus.cage).toBe('cleared');
    expect(s.map!.anchor?.tileId).toBe('sentry');
  });

  it('the camp is CAMP_VIEW; leaving it for the next chapter loads that chapter\'s board and plays its start', () => {
    const { g } = start('fantasy-starbell');
    g().beginScene('c1-camp');
    expect(g().slot!.view).toBe('camp');
    expect(g().slot!.map!.partyCurrentTileId).toBe('camp');
    g().chooseOption('wood');
    g().advance();
    const s = g().slot!;
    expect(s.currentSceneId).toBe('c2-start');
    expect(s.view).toBe('encounter');
    expect(s.map).toMatchObject({ boardId: 'c2-route', partyCurrentTileId: 'edge' });
    expect(s.map!.tileStatus.fox ?? 'locked').toBe('locked');
  });

  it('the camp button only has somewhere to go once a camp has been reached', () => {
    const { store, g } = start('fantasy-starbell');
    g().beginScene('c1-throne');
    store.setState({ slot: { ...g().slot!, view: 'map' } });
    const before = g().slot!;
    g().goToCamp();
    expect(g().slot!).toBe(before);
  });

  it('restarting from the hub rebuilds the board around the hub', () => {
    const { g } = start('fantasy-starbell');
    g().beginScene('c1-camp');
    g().restartFromHub();
    expect(g().slot!.map).toMatchObject({ boardId: 'c1-route', partyCurrentTileId: 'camp' });
    expect(g().slot!.map!.placed.camp).toEqual({ row: 2, col: 3 });
  });

  it('an atmosphere path tile is read in the banner and cleared on the spot; no scene opens', () => {
    const { store, g } = onBoard([atm]);
    const supply = g().slot!.supply;
    tap(store, P(2, 4));
    expect(g().pathBanner).toMatchObject({ tileId: P(2, 4), kind: 'atmosphere', text: 'Quiet drums.' });
    expect(g().slot!.view).toBe('map');
    expect(g().slot!.map!.tileStatus[P(2, 4)]).toBe('cleared');
    expect(g().slot!.map!.pathEvents[P(2, 4)]).toBe('atm');
    expect(g().slot!.supply).toBe(supply);
    expect(g().slot!.map!.tileStatus[P(2, 5)]).toBe('available'); // the fog opens one step further
    g().selectTile(P(2, 5));
    expect(g().pathBanner).toBeNull();
  });

  it('a hint names the direction of the hidden beat; next to it the cartridge\'s nearText is used', () => {
    const far = onBoard([hint], { row: 2, col: 6 });
    tap(far.store, P(2, 4));
    expect(far.g().pathBanner).toMatchObject({ kind: 'hint', direction: 'right', text: 'Drums to the right.' });
    const near = onBoard([hint], { row: 2, col: 5 });
    tap(near.store, P(2, 4));
    expect(near.g().pathBanner!.text).toBe('The drums are right beside you!');
  });

  it('the cartridge can rename the four directions', () => {
    const { store, g } = onBoard([hint], { row: 2, col: 6 });
    const c = g().cartridge!;
    store.setState({ cartridge: { ...c, manifest: { ...c.manifest, theme: { ...c.manifest.theme, directionLabels: { right: 'east' } } } } });
    tap(store, P(2, 4));
    expect(g().pathBanner!.text).toBe('Drums to the east.');
  });

  it('a search is a run-time scene: keep walking returns to the board, scenes and records are cleaned up', () => {
    const { store, g } = onBoard([find]);
    tap(store, P(2, 4));
    const id = pathSceneId('c1-route', P(2, 4));
    expect(g().slot!.currentSceneId).toBe(id);
    expect(g().cartridge!.scenes[id]).toBeTruthy();
    const before = g().slot!;
    expect(g().slot!.map!.searched).toEqual([P(2, 4)]);
    g().chooseOption('go');
    g().advance();
    const s = g().slot!;
    expect(s.view).toBe('map');
    expect(s.map!.tileStatus[P(2, 4)]).toBe('cleared');
    expect(Object.keys(g().cartridge!.scenes).some((k) => k.startsWith('pe-'))).toBe(false);
    expect(s.visitedSceneIds.some((k) => k.startsWith('pe-'))).toBe(false);
    expect(s.sharedStash).toEqual(before.sharedStash);
    expect(s.party.map((h) => h.quickSlots)).toEqual(before.party.map((h) => h.quickSlots));
  });

  it('look closer rolls the check; a find puts the trinket in the pocket, a miss costs nothing', () => {
    const { store, g } = onBoard([find]);
    tap(store, P(2, 4));
    const before = g().slot!;
    const carried = (s: SaveSlotState) => [...s.sharedStash, ...s.party.flatMap((h) => [...h.quickSlots, ...Object.values(h.equipped)])].filter((i) => i?.id === 'glow-pebble').length;
    g().chooseOption('look');
    g().rollCheck();
    if (g().play.check!.phase === 'quiz') g().answerQuizOption(g().play.check!.quiz!.target);
    g().commitCheck();
    const id = pathSceneId('c1-route', P(2, 4));
    const hp = (s: SaveSlotState) => s.party.map((h) => h.vitality);
    g().advance();
    const here = g().slot!.currentSceneId;
    expect([`${id}-found`, `${id}-none`]).toContain(here);
    g().chooseOption(`ok-${here}`);
    g().advance();
    const after = g().slot!;
    expect(after.view).toBe('map');
    expect(carried(after)).toBe(here.endsWith('found') ? 1 : 0);
    expect(hp(after)).toEqual(hp(before));
    expect(after.map!.tileStatus[P(2, 4)]).toBe('cleared');
  });

  it('a search reloaded mid-scene is simply finished: the board comes back, no penalty', () => {
    const { store, g, storage } = onBoard([find]);
    tap(store, P(2, 4));
    const saved = g().slot!;
    expect(saved.currentSceneId.startsWith('pe-')).toBe(true);
    const other = createGameStore(createRegistry(), storage, createSeededRng(1), () => 1, 0);
    other.getState().selectCartridge('fantasy-starbell');
    other.getState().continueSlot(saved.slotId);
    const s = other.getState().slot!;
    expect(s.view).toBe('map');
    expect(s.currentSceneId.startsWith('pe-')).toBe(false);
    expect(s.map!.tileStatus[P(2, 4)]).toBe('cleared');
  });

  it('the dark cells cannot be selected', () => {
    const { g } = onBoard([atm]);
    g().selectTile(P(0, 0));
    expect(g().selectedTileId).toBeNull();
    g().selectTile(isPath('mouth') ? 'x' : P(2, 4));
    expect(g().selectedTileId).toBe(P(2, 4));
  });
});

describe('saves: map and view (schema 3)', () => {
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
    store.getState().setOut();
    const s = store.getState().slot!;
    expect(s.currentSceneId).toBe('c1-sentry');
    expect(s.view).toBe('encounter');
    expect(s.map!.partyCurrentTileId).toBe('sentry');
    expect(s.map!.placed.sentry).toEqual({ row: 2, col: 3 });
    expect(s.map!.tileStatus.sentry).toBe('revealed');
  });

  it('a schema 2 route save is rebuilt as a fresh fog board at the same story beat', () => {
    const base = createSaveSlot(cart, 's', party());
    const old = {
      ...base, schemaVersion: 2, view: 'map',
      map: { boardId: 'c1-route', partyCurrentNodeId: 'slime', objectiveCluesFound: 0, completedRegionIds: [],
        nodeStatus: { mouth: 'cleared', slime: 'cleared', door: 'available', cage: 'locked', sentry: 'locked', throne: 'locked', camp: 'locked' } },
    };
    const out = migrateSaveSlot(old, cart)!;
    expect(out.slot.schemaVersion).toBe(3);
    expect(out.slot.view).toBe('map');
    const m = out.slot.map!;
    expect(m.partyCurrentTileId).toBe('slime');
    expect(m.placed).toEqual({ slime: { row: 2, col: 3 } });
    expect(m.tileStatus.slime).toBe('cleared');
    expect(m.anchor?.tileId).toBe('door');
    expect(Object.values(m.tileStatus).filter((v) => v === 'available')).toHaveLength(4);
    expect(m.pathEvents).toEqual({});
    expect(m.searched).toEqual([]);
    expect(out.report.notes.join('\n')).toContain('fog board');
  });

  it('a stored fog map is cleaned: out-of-board spots, bad statuses and unknown events are dropped; a lost anchor is chosen again', () => {
    const base = { ...createSaveSlot(cart, 's', party()) };
    const withMap = (map: unknown, view: unknown = 'map') => migrateSaveSlot({ ...base, map, view }, cart)!.slot;
    const good = withMap({
      boardId: 'c1-route', partyCurrentTileId: 'slime', objectiveCluesFound: 2.5, completedRegionIds: ['x'],
      placed: { slime: { row: 2, col: 3 }, door: { row: 99, col: 0 }, ghost: { row: 0, col: 0 } },
      tileStatus: { slime: 'cleared', mouth: 'bogus', ghost: 'cleared', [P(2, 4)]: 'cleared' },
      pathEvents: { [P(2, 4)]: 'a-drip', slime: 'a-drip', [P(3, 3)]: 'nope' }, searched: [P(2, 4), 'slime', 'zzz'],
      anchor: { tileId: 'sentry', row: 0, col: 0 }, flipsSinceAnchor: -3,
    });
    expect(good.view).toBe('map');
    expect(good.map!.placed).toEqual({ slime: { row: 2, col: 3 } });
    expect(good.map!.tileStatus.mouth).toBeUndefined();
    expect(good.map!.tileStatus.ghost).toBeUndefined();
    expect(good.map!.tileStatus[P(2, 4)]).toBe('cleared');
    expect(good.map!.completedRegionIds).toEqual([]);
    expect(good.map!.pathEvents).toEqual({ [P(2, 4)]: 'a-drip' });
    expect(good.map!.searched).toEqual([P(2, 4)]);
    expect(good.map!.flipsSinceAnchor).toBe(0);
    expect(good.map!.anchor?.tileId).toBe('door'); // the stored anchor named the wrong beat
    for (const bad of [{ boardId: 'nope', partyCurrentTileId: 'slime', tileStatus: {} }, { boardId: 'c1-route', partyCurrentTileId: 'ghost', tileStatus: {} }, { boardId: 'c1-route', partyCurrentTileId: 'door', placed: {}, tileStatus: {} }, 'junk']) {
      const s = withMap(bad);
      expect(s.map).toBeUndefined();
      expect(s.view).toBe('encounter');
    }
    expect(withMap({ boardId: 'c1-route', partyCurrentTileId: 'mouth', placed: {}, tileStatus: {} }, 'weird').view).toBe('encounter');
  });

  it('a new slot carries the start tile board and the encounter view', () => {
    const s = createSaveSlot(cart, 'n', party());
    expect(s.view).toBe('encounter');
    expect(s.map).toMatchObject({ boardId: 'c1-route', partyCurrentTileId: 'mouth' });
    expect(createSaveSlot(stageCartridge(), 'n2', [createHeroFromPreset(stageCartridge(), stageCartridge().presets[0], 'h')]).map).toBeUndefined();
  });
});

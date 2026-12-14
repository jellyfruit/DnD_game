import { describe, expect, it } from 'vitest';
import { loadCartridge, type RawCartridgeFiles } from '../src/engine/moduleLoader';
import { discoverCartridges } from '../src/modules';

/* eslint-disable @typescript-eslint/no-explicit-any */
const raw = (id: string): RawCartridgeFiles => structuredClone(discoverCartridges()[id]);
type Camp = { chapters: any[]; tileBoards: any[]; scenes: any[]; pathEvents?: any[] };

/** Loads a cartridge after `edit` changed its campaign; returns the error messages (path: message). */
function errorsAfter(id: string, edit: (c: Camp) => void): string[] {
  const r = raw(id);
  edit(r.campaign as Camp);
  return loadCartridge(r).errors.map((e) => `${e.path}: ${e.message}`);
}
const stage = (edit: (c: Camp) => void) => errorsAfter('stage-trial', edit);
const star = (edit: (c: Camp) => void) => errorsAfter('fantasy-starbell', edit);
const board = (c: Camp, id: string) => c.tileBoards.find((b) => b.id === id);
const scene = (c: Camp, id: string) => c.scenes.find((s) => s.id === id);

describe('tile board validation (DESIGN §12.2, §14)', () => {
  it('the shipped cartridges load with no errors and no warnings', () => {
    for (const id of ['stage-trial', 'fantasy-starbell', 'demo-trial']) {
      const r = loadCartridge(raw(id));
      expect(r.errors, id).toEqual([]);
      expect(r.warnings, id).toEqual([]);
    }
  });

  it('exposes the boards and the chapter -> board mapping on the cartridge', () => {
    const c = loadCartridge(raw('fantasy-starbell')).cartridge!;
    expect(c.tileBoards.map((b) => b.id)).toEqual(['c1-route', 'c2-route', 'c3-route']);
    expect(c.chapterTileBoards).toEqual({ c1: 'c1-route', c2: 'c2-route', c3: 'c3-route' });
    expect(loadCartridge(raw('demo-trial')).cartridge!.tileBoards).toEqual([]);
  });

  it('"@map" is a legal choice target; an unknown scene still is not', () => {
    expect(stage((c) => { scene(c, 'gx-blob').choices[0].successNextSceneId = 'nowhere'; }).join('\n')).toContain('unknown scene "nowhere"');
  });

  it('board and chapter references', () => {
    expect(stage((c) => { c.chapters[1].tileBoardId = 'ghost'; }).join('\n')).toContain('unknown tile board "ghost"');
    expect(stage((c) => { c.tileBoards.push({ ...board(c, 'maze') }); }).join('\n')).toContain('duplicate id "maze"');
    expect(stage((c) => { board(c, 'maze').mode = 'hex'; }).join('\n')).toContain('mode: must be "campaign" or "expedition"');
    expect(stage((c) => { board(c, 'maze').startTileId = 'zz'; }).join('\n')).toContain('unknown tile "zz"');
    expect(stage((c) => { c.tileBoards = {} as any; }).join('\n')).toContain('tileBoards: must be an array');
  });

  it('fixed tiles need unique, in-range cells; tiles with neither row nor col are placed by the engine', () => {
    expect(stage((c) => { board(c, 'maze').tiles[1].row = 2; board(c, 'maze').tiles[1].col = 3; }).join('\n')).toContain('overlaps tile "t00"');
    expect(stage((c) => { board(c, 'maze').tiles[1].col = 9; }).join('\n')).toContain('needs whole-number row (0-4) and col (0-6)');
    expect(stage((c) => { delete board(c, 'maze').tiles[1].row; }).join('\n')).toContain('needs whole-number row');
    // an expedition board has to say where every tile (but the start, which is in the middle) goes
    expect(stage((c) => { delete board(c, 'maze').tiles[1].row; delete board(c, 'maze').tiles[1].col; }).join('\n')).toContain('an expedition tile needs row and col');
  });

  it('the array order is the story order: start first, camp last, and the board has room', () => {
    expect(star((c) => { const t = board(c, 'c1-route').tiles; [t[0], t[1]] = [t[1], t[0]]; }).join('\n')).toContain('the start tile must be the first tile');
    expect(star((c) => { const t = board(c, 'c1-route').tiles; t.push(t.splice(1, 1)[0]); }).join('\n')).toContain('must be the last tile');
    expect(star((c) => { board(c, 'c1-route').rows = 1; board(c, 'c1-route').cols = 3; }).join('\n')).toContain('has no room');
    expect(star((c) => { board(c, 'c1-route').tiles = board(c, 'c1-route').tiles.filter((t: any) => t.kind !== 'boss'); }).join('\n')).toContain('needs a boss tile');
  });

  it('stepsPerTurn must be a whole number of at least 1 (DESIGN §14.10)', () => {
    expect(star((c) => { board(c, 'c1-route').stepsPerTurn = 0; }).join('\n')).toContain('stepsPerTurn: must be a whole number');
    expect(star((c) => { board(c, 'c1-route').stepsPerTurn = 3; })).toEqual([]);
  });

  it('storyFallbackFlips must be a whole number of at least 1; a stale `requires` is only a warning', () => {
    expect(star((c) => { board(c, 'c1-route').storyFallbackFlips = 0; }).join('\n')).toContain('storyFallbackFlips: must be a whole number');
    expect(star((c) => { board(c, 'c1-route').storyFallbackFlips = 3; })).toEqual([]);
    const r = raw('fantasy-starbell');
    board(r.campaign as Camp, 'c1-route').tiles[1].requires = ['mouth'];
    expect(loadCartridge(r).warnings.map((w) => w.message).join('\n')).toContain('no longer used');
  });

  it('only a hint may have nearText', () => {
    const ev = (c: Camp, id: string) => c.pathEvents!.find((e) => e.id === id);
    expect(star((c) => { ev(c, 'a-drip').nearText = 'close!'; }).join('\n')).toContain('only a hint may have nearText');
  });

  it('story tiles may not use the reserved path tile ids', () => {
    expect(star((c) => { board(c, 'c1-route').tiles[1].id = 'p-r1c0'; }).join('\n')).toContain('reserved for path tiles');
  });

  it('path events: kind, text, search check and reward items are checked; board subsets must exist', () => {
    const ev = (c: Camp, id: string) => c.pathEvents!.find((e) => e.id === id);
    expect(star((c) => { ev(c, 'a-drip').kind = 'sing'; }).join('\n')).toContain('pathEvents[1].kind: must be one of');
    expect(star((c) => { delete ev(c, 'a-drip').text; }).join('\n')).toContain('pathEvents[1].text: required string');
    expect(star((c) => { delete ev(c, 's-pebble').check; }).join('\n')).toContain('a search event needs check');
    expect(star((c) => { ev(c, 's-pebble').check.stat = 'mana'; }).join('\n')).toContain('a search event needs check');
    expect(star((c) => { ev(c, 's-pebble').rewardItemIds = ['ghost']; }).join('\n')).toContain('unknown item "ghost"');
    expect(star((c) => { ev(c, 's-pebble').rewardItemIds = []; }).join('\n')).toContain('at least one reward item');
    expect(star((c) => { c.pathEvents!.push({ ...ev(c, 'a-drip') }); }).join('\n')).toContain('duplicate id "a-drip"');
    expect(star((c) => { board(c, 'c1-route').pathEventIds = ['ghost']; }).join('\n')).toContain('unknown path event "ghost"');
  });

  it('the shipped cartridges are fog boards: story order in the array, no fixed spots, a camp that takes the boss\'s cell', () => {
    for (const id of ['fantasy-starbell', 'detective-clocktower']) {
      const c = loadCartridge(raw(id)).cartridge!;
      expect(c.pathEvents.length, id).toBeGreaterThanOrEqual(12);
      expect(c.pathEvents.filter((e) => e.kind === 'atmosphere').length).toBeGreaterThanOrEqual(4);
      expect(c.pathEvents.filter((e) => e.kind === 'hint').length).toBeGreaterThanOrEqual(4);
      expect(c.pathEvents.filter((e) => e.kind === 'search').length).toBeGreaterThanOrEqual(4);
      expect(c.pathEvents.filter((e) => e.kind === 'hint').every((e) => e.nearText?.includes('{direction}'))).toBe(true);
      const trinkets = c.items.filter((i) => i.tags?.includes('trinket'));
      expect(trinkets.length, id).toBeGreaterThanOrEqual(6);
      for (const b of c.tileBoards) {
        expect(b.mode).toBe('campaign');
        expect(b.tileBackIconKey).toBeTruthy();
        expect(b.pathHook).toBeTruthy();
        expect(b.tiles[0].id).toBe(b.startTileId);
        expect(b.tiles[b.tiles.length - 1].kind).toBe('camp_hub');
        expect(b.tiles[b.tiles.length - 2].kind).toBe('boss');
        expect(b.tiles.some((t) => t.row !== undefined || t.col !== undefined || (t as any).requires), b.id).toBe(false);
        expect(b.tiles.length).toBeGreaterThanOrEqual(6);
        const deck = c.pathEvents.filter((e) => b.pathEventIds!.includes(e.id));
        for (const k of ['atmosphere', 'hint', 'search']) expect(deck.some((e) => e.kind === k), `${b.id} ${k}`).toBe(true);
      }
      for (const e of c.pathEvents.filter((x) => x.kind === 'search')) {
        for (const r of e.rewardItemIds!) expect(c.items.find((i) => i.id === r)?.tags).toContain('trinket');
      }
    }
  });

  it('entry scenes and camps point at real scenes', () => {
    expect(star((c) => { board(c, 'c1-route').tiles[1].targetEncounterId = 'ghost'; }).join('\n')).toContain('unknown scene "ghost"');
        expect(star((c) => { delete board(c, 'c1-route').tiles[6].campId; }).join('\n')).toContain('needs campId');
    expect(star((c) => { board(c, 'c1-route').tiles[6].campId = 'c1-slime'; }).join('\n')).toContain('is not a hub checkpoint');
  });

  it('recommended stats must be universal stat keys', () => {
    expect(star((c) => { board(c, 'c1-route').tiles[1].recommendedStats = ['mana']; }).join('\n')).toContain('"mana" is not a universal stat key');
  });

  it('an entry scene can belong to only one tile, and a scene to only one chain', () => {
    expect(star((c) => { board(c, 'c1-route').tiles[2].targetEncounterId = 'c1-slime'; }).join('\n')).toContain('already the entry of tile "slime"');
    // the slime scene's choices lead into the door node; make the door's own chain also reach c1-bridge
    expect(star((c) => { scene(c, 'c1-door').choices[0].successNextSceneId = 'c1-bridge'; }).join('\n')).toContain('reachable from two tiles');
  });

  it('a tile scene must leave with "@map", never jump straight to another tile', () => {
    expect(star((c) => { scene(c, 'c1-slime').choices.forEach((x: any) => { x.successNextSceneId = 'c1-sentry'; }); }).join('\n')).toContain('must leave with "@map"');
    expect(stage((c) => { scene(c, 'gx-blob').choices[0].successNextSceneId = 'gx-clue1'; }).join('\n')).toContain('must leave with "@map"');
  });

  it('another board must be entered at its start tile', () => {
    expect(star((c) => { scene(c, 'c1-camp').choices[0].successNextSceneId = 'c2-fox'; }).join('\n')).toContain('a chapter must be entered at its start tile');
  });

  it('warns about a tile whose scenes never leave it, and about scenes missing from a chapter map', () => {
    const r = raw('fantasy-starbell');
    const camp = r.campaign as Camp;
    scene(camp, 'c1-slime').choices.forEach((x: any) => { x.successNextSceneId = 'c1-slime'; x.failNextSceneId = undefined; });
    const out = loadCartridge(r);
    expect(out.warnings.map((w) => w.message).join('\n')).toContain('no scene in this tile leads out of it');
    const r2 = raw('fantasy-starbell');
    const c2 = r2.campaign as Camp;
    c2.scenes.push({ ...scene(c2, 'c1-bram'), id: 'c1-orphan' });
    c2.chapters[0].sceneIds.push('c1-orphan');
    expect(loadCartridge(r2).warnings.map((w) => w.message).join('\n')).toContain('scene "c1-orphan" is not on tile board "c1-route"');
  });
});

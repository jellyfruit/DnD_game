import { describe, expect, it } from 'vitest';
import { loadCartridge, type RawCartridgeFiles } from '../src/engine/moduleLoader';
import { discoverCartridges } from '../src/modules';

/* eslint-disable @typescript-eslint/no-explicit-any */
const raw = (id: string): RawCartridgeFiles => structuredClone(discoverCartridges()[id]);
type Camp = { chapters: any[]; mapBoards: any[]; scenes: any[] };

/** Loads a cartridge after `edit` changed its campaign; returns the error messages (path: message). */
function errorsAfter(id: string, edit: (c: Camp) => void): string[] {
  const r = raw(id);
  edit(r.campaign as Camp);
  return loadCartridge(r).errors.map((e) => `${e.path}: ${e.message}`);
}
const stage = (edit: (c: Camp) => void) => errorsAfter('stage-trial', edit);
const star = (edit: (c: Camp) => void) => errorsAfter('fantasy-starbell', edit);
const board = (c: Camp, id: string) => c.mapBoards.find((b) => b.id === id);
const scene = (c: Camp, id: string) => c.scenes.find((s) => s.id === id);

describe('map board validation (DESIGN §12.2)', () => {
  it('the shipped cartridges load with no errors and no warnings', () => {
    for (const id of ['stage-trial', 'fantasy-starbell', 'demo-trial']) {
      const r = loadCartridge(raw(id));
      expect(r.errors, id).toEqual([]);
      expect(r.warnings, id).toEqual([]);
    }
  });

  it('exposes the boards and the chapter -> board mapping on the cartridge', () => {
    const c = loadCartridge(raw('fantasy-starbell')).cartridge!;
    expect(c.mapBoards.map((b) => b.id)).toEqual(['c1-route', 'c2-route', 'c3-route']);
    expect(c.chapterMapBoards).toEqual({ c1: 'c1-route', c2: 'c2-route', c3: 'c3-route' });
    expect(loadCartridge(raw('demo-trial')).cartridge!.mapBoards).toEqual([]);
  });

  it('"@map" is a legal choice target; an unknown scene still is not', () => {
    expect(stage((c) => { scene(c, 'gx-blob').choices[0].successNextSceneId = 'nowhere'; }).join('\n')).toContain('unknown scene "nowhere"');
  });

  it('board and chapter references', () => {
    expect(stage((c) => { c.chapters[1].mapBoardId = 'ghost'; }).join('\n')).toContain('unknown map board "ghost"');
    expect(stage((c) => { c.mapBoards.push({ ...board(c, 'maze') }); }).join('\n')).toContain('duplicate id "maze"');
    expect(stage((c) => { board(c, 'maze').layoutType = 'hex'; }).join('\n')).toContain('layoutType: must be "route" or "grid"');
    expect(stage((c) => { board(c, 'maze').startNodeId = 'zz'; }).join('\n')).toContain('unknown node "zz"');
    expect(stage((c) => { c.mapBoards = {} as any; }).join('\n')).toContain('mapBoards: must be an array');
  });

  it('grid tiles need unique, in-range cells', () => {
    expect(stage((c) => { board(c, 'maze').nodes[1].row = 0; board(c, 'maze').nodes[1].col = 0; }).join('\n')).toContain('overlaps tile "t00"');
    expect(stage((c) => { board(c, 'maze').nodes[1].col = 9; }).join('\n')).toContain('needs whole-number row (0-2) and col (0-3)');
    expect(stage((c) => { delete board(c, 'maze').nodes[1].row; }).join('\n')).toContain('needs whole-number row');
  });

  it('route nodes need x and y from 0 to 100', () => {
    expect(star((c) => { delete board(c, 'c1-route').nodes[1].x; }).join('\n')).toContain('needs x and y from 0 to 100');
    expect(star((c) => { board(c, 'c1-route').nodes[1].y = 140; }).join('\n')).toContain('needs x and y from 0 to 100');
  });

  it('connections must exist and may not loop, except paths leaving a camp', () => {
    expect(star((c) => { board(c, 'c1-route').nodes[0].connections = ['nope']; }).join('\n')).toContain('unknown node "nope"');
    expect(star((c) => { board(c, 'c1-route').nodes[1].connections.push('mouth'); }).join('\n')).toContain('connections form a loop');
    // a camp may lead back to an earlier node
    expect(star((c) => { board(c, 'c1-route').nodes[6].connections = ['mouth']; })).toEqual([]);
  });

  it('entry scenes and camps point at real scenes', () => {
    expect(star((c) => { board(c, 'c1-route').nodes[1].targetEncounterId = 'ghost'; }).join('\n')).toContain('unknown scene "ghost"');
    expect(star((c) => { delete board(c, 'c1-route').nodes[1].targetEncounterId; }).join('\n')).toContain('a route node needs an entry scene');
    expect(star((c) => { delete board(c, 'c1-route').nodes[6].campId; }).join('\n')).toContain('needs campId');
    expect(star((c) => { board(c, 'c1-route').nodes[6].campId = 'c1-slime'; }).join('\n')).toContain('is not a hub checkpoint');
  });

  it('recommended stats must be universal stat keys', () => {
    expect(star((c) => { board(c, 'c1-route').nodes[1].recommendedStats = ['mana']; }).join('\n')).toContain('"mana" is not a universal stat key');
  });

  it('an entry scene can belong to only one node, and a scene to only one chain', () => {
    expect(star((c) => { board(c, 'c1-route').nodes[2].targetEncounterId = 'c1-slime'; }).join('\n')).toContain('already the entry of node "slime"');
    // the slime scene's choices lead into the door node; make the door's own chain also reach c1-bridge
    expect(star((c) => { scene(c, 'c1-door').choices[0].successNextSceneId = 'c1-bridge'; }).join('\n')).toContain('reachable from two nodes');
  });

  it('a route chain may only jump to a node it connects to, and a grid scene must leave with "@map"', () => {
    expect(star((c) => { scene(c, 'c1-slime').choices.forEach((x: any) => { x.successNextSceneId = 'c1-sentry'; }); }).join('\n')).toContain('does not connect to');
    expect(stage((c) => { scene(c, 'gx-blob').choices[0].successNextSceneId = 'gx-clue1'; }).join('\n')).toContain('must leave with "@map"');
  });

  it('another board must be entered at its start node', () => {
    expect(star((c) => { scene(c, 'c1-camp').choices[0].successNextSceneId = 'c2-fox'; }).join('\n')).toContain('a chapter must be entered at its start node');
  });

  it('warns about a map node whose scenes never leave it, and about scenes missing from a chapter map', () => {
    const r = raw('fantasy-starbell');
    const camp = r.campaign as Camp;
    scene(camp, 'c1-slime').choices.forEach((x: any) => { x.successNextSceneId = 'c1-slime'; x.failNextSceneId = undefined; });
    const out = loadCartridge(r);
    expect(out.warnings.map((w) => w.message).join('\n')).toContain('no scene in this node leads out of it');
    const r2 = raw('fantasy-starbell');
    const c2 = r2.campaign as Camp;
    c2.scenes.push({ ...scene(c2, 'c1-bram'), id: 'c1-orphan' });
    c2.chapters[0].sceneIds.push('c1-orphan');
    expect(loadCartridge(r2).warnings.map((w) => w.message).join('\n')).toContain('scene "c1-orphan" is not on map board "c1-route"');
  });
});

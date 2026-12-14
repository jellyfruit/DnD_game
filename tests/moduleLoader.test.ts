import { describe, expect, it } from 'vitest';
import { CartridgeRegistry, createAssetResolver, loadCartridge, placeholderColor, startSceneId, type RawCartridgeFiles } from '../src/engine/moduleLoader';
import { demoRaw } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const errorsOf = (raw: RawCartridgeFiles) => loadCartridge(raw).errors.map((e) => `${e.file}:${e.path} ${e.message}`);

describe('loadCartridge', () => {
  it('loads the demo cartridge with no errors and no warnings', () => {
    const r = loadCartridge(demoRaw());
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.cartridge?.manifest.id).toBe('demo-trial');
    expect(startSceneId(r.cartridge!)).toBe('start');
  });

  it('fills a scene target from entities.json (entity numbers win) and builds shield layers', () => {
    const raw = demoRaw() as any;
    raw.campaign.scenes.find((s: any) => s.id === 'blocked').targetEntity = { id: 'blocker', vitality: 99, name: 'Wrong' };
    const scene = loadCartridge(raw).cartridge!.scenes.blocked;
    expect(scene.targetEntity).toMatchObject({ id: 'blocker', name: 'Big Blocker', vitality: 3, maxVitality: 3, mood: 'wary' });
    expect(scene.shieldLayers).toEqual([{ id: 'crust', name: 'Hard Crust', counterStats: ['might'], maxHp: 1, hp: 1, isBroken: false }]);
  });

  it('does not mutate the raw input', () => {
    const raw = demoRaw();
    const before = JSON.stringify(raw);
    loadCartridge(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });

  it.each([
    ['unknown nextSceneId', (r: any) => (r.campaign.scenes[0].choices[0].successNextSceneId = 'nowhere'), /successNextSceneId.*nowhere/],
    ['unknown failNextSceneId', (r: any) => (r.campaign.scenes[1].choices[0].failNextSceneId = 'nowhere'), /failNextSceneId/],
    ['unknown target entity', (r: any) => (r.campaign.scenes[1].targetEntity = { id: 'ghost' }), /unknown entity "ghost"/],
    ['unknown granted item', (r: any) => (r.campaign.scenes[1].grantsItemIds = ['ghost']), /unknown item "ghost"/],
    ['unknown granted sticker', (r: any) => (r.campaign.scenes[4].grantsStickerIds = ['ghost']), /unknown sticker/],
    ['invalid stat key on a choice', (r: any) => (r.campaign.scenes[1].choices[0].stat = 'luck'), /not a universal stat key/],
    ['check without dc', (r: any) => delete r.campaign.scenes[1].choices[0].dc, /numeric dc/],
    ['invalid stat key in origin', (r: any) => (r.ruleset.origins[0].statAdjustments = { luck: 1 }), /not a universal stat key/],
    ['role missing a stat', (r: any) => delete r.ruleset.roles[0].recommendedStats.charm, /recommendedStats.charm/],
    ['preset with unknown role', (r: any) => (r.ruleset.presets[0].roleId = 'ghost'), /unknown role/],
    ['preset with too many bonus points', (r: any) => (r.ruleset.presets[0].bonusAllocated = { might: 5, logic: 1 }), /more than 5/],
    ['item bonus on a bad stat', (r: any) => (r.items.items[0].statBonuses = { luck: 1 }), /not a universal stat key/],
    ['duplicate scene id', (r: any) => (r.campaign.scenes[1].id = 'start'), /duplicate id/],
    ['chapter lists unknown scene', (r: any) => r.campaign.chapters[0].sceneIds.push('ghost'), /unknown scene "ghost"/],
    ['scene in unknown chapter', (r: any) => (r.campaign.scenes[0].chapterId = 'ghost'), /unknown chapter/],
    ['breaksShieldLayerId without that layer', (r: any) => (r.campaign.scenes[1].choices[0].breaksShieldLayerId = 'ghost'), /no shield layer/],
    ['shield layer nothing can break', (r: any) => (r.entities[0].shieldLayers[0].counterStats = []), /nothing can break it/],
    ['shield layer with a bad stat', (r: any) => (r.entities[0].shieldLayers[0].counterStats = ['luck']), /not a universal stat key/],
    ['shield layer with zero hp', (r: any) => (r.entities[0].shieldLayers[0].maxHp = 0), /maxHp/],
    ['manifest missing a stat definition', (r: any) => delete r.manifest.stats.charm, /stats.charm/],
    ['manifest with extra stat key', (r: any) => (r.manifest.stats.luck = {}), /not a universal stat key/],
    ['bad theme color', (r: any) => (r.manifest.theme.accentColorHex = 'orange'), /#rrggbb/],
    ['world modifier with a bad stat', (r: any) => (r.uncharted.worldModifiers = [{ id: 'w', title: 't', summary: '', atmosphereLead: '', advantageStats: ['luck'] }]), /not a universal stat key/],
    ['hotspot off the stage', (r: any) => (r.campaign.scenes[0].hotspots = [{ id: 'h', xPercent: 150, yPercent: 10, label: 'x', motion: 'idle', vfx: { preset: 'radial_burst', colorHex: '#ffffff' } }]), /0 to 100/],
    ['no chapters', (r: any) => (r.campaign.chapters = []), /at least|sceneIds|chapters/],
    ['grantsClueId that is not a clue item', (r: any) => (r.campaign.scenes[1].choices[1].grantsClueId = 'snack'), /not a clue_item/],
    ['grantsClueId that does not exist', (r: any) => (r.campaign.scenes[1].choices[1].grantsClueId = 'ghost'), /not a clue_item/],
    ['requiresClues without a clueMystery', (r: any) => (r.campaign.scenes[1].choices[0].requiresClues = true), /clueMystery/],
    ['clueMystery needing more clues than exist', (r: any) => (r.campaign.scenes[2].clueMystery = { targetName: 'x', cluesNeeded: 4, discoveredClueIds: [] }), /only has 3 clue items/],
    ['clueMystery with a non-clue starting id', (r: any) => (r.campaign.scenes[2].clueMystery = { targetName: 'x', cluesNeeded: 1, discoveredClueIds: ['snack'] }), /not a clue_item/],
    ['choice tags that are not strings', (r: any) => (r.campaign.scenes[1].choices[0].tags = [1]), /array of strings/],
    ['campaign is not an object', (r: any) => (r.campaign = 5), /./],
  ])('rejects: %s', (_name, mutate, pattern) => {
    const raw = demoRaw() as any;
    mutate(raw);
    const errors = errorsOf(raw);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.join('\n')).toMatch(pattern);
    expect(loadCartridge(raw).cartridge).toBeUndefined();
  });

  it('does not throw on garbage input', () => {
    for (const bad of [null, 5, 'x', [], {}]) {
      const raw: RawCartridgeFiles = { manifest: bad, ruleset: bad, entities: bad, items: bad, campaign: bad, uncharted: bad };
      expect(() => loadCartridge(raw)).not.toThrow();
      expect(loadCartridge(raw).errors.length).toBeGreaterThan(0);
    }
  });

  it('warns, not fails, for missing optional pieces and substitutes placeholders', () => {
    const raw = demoRaw() as any;
    delete raw.campaign.scenes[0].proseParagraphs;
    delete raw.campaign.scenes[0].choices[0].vfx;
    raw.campaign.scenes[0].choices[0].motion = 'moonwalk';
    delete raw.uncharted;
    const r = loadCartridge(raw);
    expect(r.errors).toEqual([]);
    expect(r.warnings.length).toBeGreaterThanOrEqual(4);
    const s = r.cartridge!.scenes.start;
    expect(s.proseParagraphs).toEqual([]);
    expect(s.choices[0].motion).toBe('idle');
    expect(s.choices[0].vfx.preset).toBe('radial_burst');
    expect(r.cartridge!.unchartedConfig.proseFragments.encounterDetails.guardian_boss).toEqual([]);
  });

  it('warns about unreachable scenes and missing assets (only when asset ids are given)', () => {
    const raw = demoRaw() as any;
    raw.campaign.scenes.push({ id: 'lonely', chapterId: 'c1', title: 'L', backdropId: 'bg-x', proseParagraphs: [], cues: [], hotspots: [], choices: [] });
    raw.campaign.chapters[0].sceneIds.push('lonely');
    expect(loadCartridge(raw).warnings.map((w) => w.message).join()).toMatch(/cannot be reached/);
    expect(loadCartridge(raw).warnings.some((w) => /asset/.test(w.message))).toBe(false);
    raw.assetIds = ['cover'];
    expect(loadCartridge(raw).warnings.some((w) => /asset "bg-start" not found/.test(w.message))).toBe(true);
  });

  it('accepts valid clues, tags and a reveal choice', () => {
    const raw = demoRaw() as any;
    raw.campaign.scenes[1].choices[1].grantsClueId = 'clue-a';
    raw.campaign.scenes[2].clueMystery = { targetName: 'Who?', cluesNeeded: 2, discoveredClueIds: [] };
    raw.campaign.scenes[2].choices[0].requiresClues = true;
    expect(errorsOf(raw)).toEqual([]);
    expect(loadCartridge(raw).cartridge!.scenes.blocked.choices[0].tags).toEqual(['shove']);
  });

  it('defaults baseFocusPool to 2 when a role omits it', () => {
    const raw = demoRaw() as any;
    delete raw.ruleset.roles[0].baseFocusPool;
    expect(loadCartridge(raw).cartridge!.roles[0].baseFocusPool).toBe(2);
  });
});

describe('campIntros (DESIGN §7)', () => {
  const intro = { c1: { proseParagraphs: ['Fire.'], cues: [{ type: 'tone', text: 'Cozy' }] } };
  it('is optional and is loaded when present', () => {
    expect(loadCartridge(demoRaw()).cartridge!.campIntros).toBeUndefined();
    const raw = demoRaw() as any;
    raw.campaign.campIntros = intro;
    const r = loadCartridge(raw);
    expect(r.errors).toEqual([]);
    expect(r.cartridge!.campIntros).toEqual(intro);
  });
  it.each([
    ['unknown chapter id', { ghost: { proseParagraphs: ['x'] } }, /unknown chapter "ghost"/],
    ['empty paragraphs', { c1: { proseParagraphs: [] } }, /proseParagraphs/],
    ['non-string paragraph', { c1: { proseParagraphs: [3] } }, /proseParagraphs/],
    ['bad cue type', { c1: { proseParagraphs: ['x'], cues: [{ type: 'smell', text: 'y' }] } }, /cues/],
    ['not an object', [1], /campIntros/],
  ])('rejects %s', (_n, value, re) => {
    const raw = demoRaw() as any;
    raw.campaign.campIntros = value;
    const r = loadCartridge(raw);
    expect(r.cartridge).toBeUndefined();
    expect(r.errors.map((e) => `${e.path} ${e.message}`).join('\n')).toMatch(re);
  });
  it('ships intros for chapter 1 of both story cartridges', async () => {
    const { createRegistry } = await import('../src/modules');
    for (const id of ['fantasy-starbell', 'detective-clocktower']) {
      const c = createRegistry().get(id)!;
      expect(c.campIntros?.c1.proseParagraphs).toHaveLength(2);
      expect(c.campIntros?.c1.cues?.map((q) => q.type)).toEqual(['tone', 'action_prompt', 'sound_effect']);
    }
  });
});

describe('CartridgeRegistry', () => {
  it('lists good and broken cartridges without crashing and isolates them', () => {
    const reg = new CartridgeRegistry();
    reg.register('demo-trial', demoRaw());
    const broken = demoRaw() as any;
    broken.manifest.id = 'broken-one';
    broken.campaign.scenes[0].choices[0].successNextSceneId = 'nowhere';
    reg.register('broken-one', broken);
    reg.register('junk', { manifest: null, ruleset: null, entities: null, items: null, campaign: null, uncharted: null });
    const list = reg.list();
    expect(list.map((x) => [x.id, x.ok])).toEqual([['demo-trial', true], ['broken-one', false], ['junk', false]]);
    expect(reg.get('demo-trial')).toBeDefined();
    expect(reg.get('broken-one')).toBeUndefined();
    expect(reg.diagnostics('broken-one').length).toBeGreaterThan(0);
  });

  it('uses manifest shortTitle for the strip, falling back to title (DESIGN §7)', () => {
    const reg = new CartridgeRegistry();
    reg.register('demo-trial', demoRaw());
    const short = demoRaw() as any;
    short.manifest.id = 'short-one';
    short.manifest.shortTitle = 'Short';
    reg.register('short-one', short);
    const list = reg.list();
    expect(list[0].shortTitle).toBe(list[0].title);
    expect(list[1].shortTitle).toBe('Short');
  });

  it('rejects a non-string shortTitle', () => {
    const raw = demoRaw() as any;
    raw.manifest.shortTitle = 42;
    expect(loadCartridge(raw).cartridge).toBeUndefined();
  });
});

describe('asset resolver', () => {
  it('returns the url when known and a stable placeholder otherwise, reporting each miss once', () => {
    const missing: string[] = [];
    const r = createAssetResolver({ hero: '/hero.png', chime: '/chime.mp3' }, (id) => missing.push(id));
    expect(r.image('hero')).toEqual({ kind: 'image', url: '/hero.png' });
    const p = r.image('nope');
    expect(p).toMatchObject({ kind: 'placeholder', label: 'nope' });
    expect(r.image('nope')).toEqual(p);
    expect(placeholderColor('nope')).toBe((p as any).colorHex);
    expect(r.audio('chime')).toBe('/chime.mp3');
    expect(r.audio('missing-cue')).toBeNull();
    expect(r.audio(undefined)).toBeNull();
    expect(missing).toEqual(['nope', 'missing-cue']);
  });
});

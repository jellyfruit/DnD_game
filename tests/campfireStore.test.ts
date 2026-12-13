import { describe, expect, it } from 'vitest';
import { createRegistry } from '../src/modules';
import { createSeededRng } from '../src/engine/rng';
import { createMemoryStorage, SaveManager } from '../src/engine/saveManager';
import { createGameStore } from '../src/store/gameStore';

const storage = () => createMemoryStorage();
const make = (st = storage()) => {
  let clock = 1_700_000_000_000;
  const store = createGameStore(createRegistry(), st, createSeededRng(5), () => clock++, 0);
  return { store, st, g: () => store.getState() };
};
type G = ReturnType<typeof make>['g'];

const startNew = (g: G) => {
  g().selectCartridge('fantasy-starbell');
  g().applyPreset(g().drafts[0].id, g().cartridge!.presets[0].id);
  g().startAdventure();
};
const hubOf = (g: G) => Object.values(g().cartridge!.scenes).find((s) => s.isHubCheckpoint)!.id;

describe('CAMP_VIEW campfire store', () => {
  it("'new': Start adventure opens the campfire before any scene; Set out enters the chapter as before", () => {
    const { g } = make();
    startNew(g);
    expect(g().screen).toBe('playing');
    expect(g().campfire).toEqual({ mode: 'new' });
    expect(g().play.fx.seq).toBe(0); // no scene entered yet
    g().setOut();
    expect(g().campfire).toBeNull();
    expect(g().play.fx.seq).toBeGreaterThan(0); // beginScene ran
    expect(g().slot!.currentSceneId).toBe(g().cartridge!.chapters[0].sceneIds[0]);
  });

  it("'recap': continuing opens the campfire with the save untouched (no heal, no scene entered); Set out resumes", () => {
    const { g, st } = make();
    startNew(g);
    g().setOut();
    const cart = g().cartridge!;
    const hub = hubOf(g);
    const hurt = { ...g().slot!, currentSceneId: hub, view: 'encounter' as const, party: g().slot!.party.map((h) => ({ ...h, vitality: 1 })) };
    new SaveManager(st, cart).save(hurt);

    const { g: g2 } = make(st);
    g2().continueSaved('fantasy-starbell', hurt.slotId);
    expect(g2().screen).toBe('playing');
    expect(g2().campfire).toEqual({ mode: 'recap' });
    expect(g2().slot!.party.every((h) => h.vitality === 1)).toBe(true);
    expect(g2().slot!.currentSceneId).toBe(hub);
    const before = JSON.stringify(g2().slot);
    g2().setOut();
    expect(g2().campfire).toBeNull();
    expect(g2().slot!.currentSceneId).toBe(hub);
    expect(before).toContain('"vitality":1');
  });

  it("'recap' of a map save resumes on the map without replaying a scene", () => {
    const { g, st } = make();
    startNew(g);
    g().setOut();
    const saved = JSON.stringify(g().slot);
    const { g: g2 } = make(st);
    g2().continueSaved('fantasy-starbell', g().slot!.slotId);
    expect(g2().campfire).toEqual({ mode: 'recap' });
    g2().setOut();
    expect(g2().campfire).toBeNull();
    expect(g2().slot!.slotId).toBe(JSON.parse(saved).slotId);
  });

  it("'hub': arriving at a hub checkpoint opens the hub campfire (engine rests the party); Set out just closes it", () => {
    const { g } = make();
    startNew(g);
    g().setOut();
    const hub = hubOf(g);
    g().beginScene(hub);
    expect(g().campfire).toEqual({ mode: 'hub' });
    expect(g().slot!.party.every((h) => h.vitality === h.maxVitality)).toBe(true);
    expect(g().slot!.lastHubSceneId).toBe(hub);
    g().setOut();
    expect(g().campfire).toBeNull();
    expect(g().slot!.currentSceneId).toBe(hub);
  });

  it('a non-hub scene has no campfire, and the menu closes one', () => {
    const { g } = make();
    startNew(g);
    g().setOut();
    expect(g().campfire).toBeNull();
    g().beginScene(hubOf(g));
    g().toCover();
    expect(g().campfire).toBeNull();
    expect(g().screen).toBe('cover');
  });

  it("Fresh Recruits (Uncharted) never shows the 'new' campfire", () => {
    const { g } = make();
    g().selectCartridge('fantasy-starbell');
    g().startUnchartedFresh();
    expect(g().campfire?.mode).not.toBe('new');
  });

  it('giveItemTo hands a quick-slot item to a named hero and refuses a full pack', () => {
    const { g, store } = make();
    g().selectCartridge('fantasy-starbell');
    g().addDraft();
    g().startAdventure();
    g().setOut();
    const [a, b] = g().slot!.party;
    const item = g().cartridge!.items[0];
    store.setState({ slot: { ...g().slot!, party: g().slot!.party.map((h) => (h.id === a.id ? { ...h, quickSlots: [item] } : { ...h, quickSlots: [] })) } });
    g().giveItemTo(a.id, b.id, item.id);
    expect(g().slot!.party.find((h) => h.id === a.id)!.quickSlots).toHaveLength(0);
    expect(g().slot!.party.find((h) => h.id === b.id)!.quickSlots.map((i) => i.id)).toEqual([item.id]);
    store.setState({ slot: { ...g().slot!, party: g().slot!.party.map((h) => (h.id === a.id ? { ...h, quickSlots: [item] } : { ...h, quickSlots: [item, item] })) } });
    g().giveItemTo(a.id, b.id, item.id);
    expect(g().slot!.party.find((h) => h.id === a.id)!.quickSlots).toHaveLength(1);
    expect(g().play.notice).toBe('full');
  });
});

import { describe, expect, it } from 'vitest';
import { createHeroFromPreset, addSoloCompanions } from '../src/engine/heroBuilder';
import { loadCartridge } from '../src/engine/moduleLoader';
import { createSeededRng } from '../src/engine/rng';
import {
  SAVE_SCHEMA_VERSION, SaveManager, createMemoryStorage, createSaveSlot, migrateSaveSlot, slotKey, slotsKey,
} from '../src/engine/saveManager';
import { demoCartridge, demoRaw } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const cart = demoCartridge();
const party = () => [createHeroFromPreset(cart, cart.presets[0], 'h0')];
const newSlot = (id = 'one') => createSaveSlot(cart, id, party());

describe('createSaveSlot', () => {
  it('starts at the first scene with the cartridge identity', () => {
    const s = newSlot();
    expect(s).toMatchObject({
      schemaVersion: SAVE_SCHEMA_VERSION, cartridgeId: 'demo-trial', cartridgeVersion: '0.1.0', mode: 'campaign',
      currentSceneId: 'start', lastHubSceneId: 'start', activeHeroId: 'h0', campaignCompleted: false, discoveredClueIds: [],
    });
  });
  it('activeHeroId skips companions', () => {
    const p = addSoloCompanions(createSeededRng(1), cart, party(), 2);
    expect(createSaveSlot(cart, 's', [p[1], p[0], p[2]]).activeHeroId).toBe('h0');
  });
});

describe('SaveManager', () => {
  it('saves and loads a slot using the DESIGN §8 keys', () => {
    const storage = createMemoryStorage();
    const m = new SaveManager(storage, cart);
    const slot = { ...newSlot(), currentSceneId: 'gate', unlockedStickerIds: ['first-steps'] };
    m.save(slot, new Date('2026-01-02T03:04:05Z'));
    expect(Object.keys(storage.dump()).sort()).toEqual([slotKey('demo-trial', 'one'), slotsKey('demo-trial')].sort());
    expect(slotsKey('demo-trial')).toBe('adv:demo-trial:slots');
    expect(slotKey('demo-trial', 'one')).toBe('adv:demo-trial:slot:one');
    const out = m.load('one');
    expect(out.ok && out.slot).toEqual(slot);
    expect(m.listSlots()).toEqual([{ slotId: 'one', updatedAt: '2026-01-02T03:04:05.000Z', heroNames: ['Bruno'], currentSceneId: 'gate', mode: 'campaign', campaignCompleted: false }]);
  });

  it('re-saving replaces the index entry; delete removes it', () => {
    const m = new SaveManager(createMemoryStorage(), cart);
    m.save(newSlot('a'));
    m.save(newSlot('b'));
    m.save({ ...newSlot('a'), currentSceneId: 'rest' });
    expect(m.listSlots().map((e) => e.slotId).sort()).toEqual(['a', 'b']);
    m.delete('a');
    expect(m.listSlots().map((e) => e.slotId)).toEqual(['b']);
    expect(m.load('a')).toEqual({ ok: false, reason: 'missing' });
  });

  it('keeps slots isolated per cartridge', () => {
    const storage = createMemoryStorage();
    const raw = demoRaw() as any;
    raw.manifest.id = 'other';
    const other = loadCartridge(raw).cartridge!;
    new SaveManager(storage, cart).save(newSlot('one'));
    const mo = new SaveManager(storage, other);
    expect(mo.listSlots()).toEqual([]);
    expect(mo.load('one')).toEqual({ ok: false, reason: 'missing' });
    expect(() => mo.save(newSlot('x'))).toThrow(/belongs to cartridge/);
  });

  it('a slot written under another cartridge id is refused', () => {
    const storage = createMemoryStorage();
    const m = new SaveManager(storage, cart);
    storage.setItem(slotKey('demo-trial', 'x'), JSON.stringify({ ...newSlot('x'), cartridgeId: 'other' }));
    expect(m.load('x')).toEqual({ ok: false, reason: 'wrong_cartridge' });
  });

  it('reports corrupt data without throwing or deleting it', () => {
    const storage = createMemoryStorage();
    storage.setItem(slotKey('demo-trial', 'bad'), '{not json');
    storage.setItem(slotsKey('demo-trial'), 'also not json');
    const m = new SaveManager(storage, cart);
    expect(m.load('bad')).toEqual({ ok: false, reason: 'corrupt' });
    expect(m.listSlots()).toEqual([]);
    expect(storage.getItem(slotKey('demo-trial', 'bad'))).toBe('{not json');
    storage.setItem(slotKey('demo-trial', 'empty'), JSON.stringify({ cartridgeId: 'demo-trial', party: [] }));
    expect(m.load('empty')).toEqual({ ok: false, reason: 'unusable' });
  });
});

describe('migrateSaveSlot', () => {
  it('fills missing fields with safe defaults', () => {
    const minimal = { cartridgeId: 'demo-trial', party: [{ id: 'h0', name: 'Old', originId: 'north', roleId: 'guard' }] };
    const r = migrateSaveSlot(minimal, cart)!;
    expect(r.slot).toMatchObject({
      schemaVersion: SAVE_SCHEMA_VERSION, view: 'encounter', mode: 'campaign', currentSceneId: 'start', lastHubSceneId: 'start', activeHeroId: 'h0',
      sharedStash: [], unlockedStickerIds: [], discoveredClueIds: [], supply: 10, maxSupply: 10, relicsRequired: 2,
    });
    expect(r.slot.party[0]).toMatchObject({ level: 1, vitality: 12, maxVitality: 12, focusPool: 2, mathMode: 'math_quiz' });
    expect(r.slot.party[0].baseStats.might).toBe(14); // role default
  });

  it('removes stale item, sticker and scene references', () => {
    const slot: any = JSON.parse(JSON.stringify(newSlot()));
    slot.party[0].quickSlots = [{ id: 'snack' }, { id: 'gone-item' }];
    slot.party[0].equipped = { main_hand: { id: 'gone-item' }, trinket: { id: 'sturdy-stick' } };
    slot.sharedStash = [{ id: 'gone-item' }, { id: 'brass-key' }];
    slot.unlockedStickerIds = ['first-steps', 'gone-sticker'];
    slot.currentSceneId = 'deleted-scene';
    slot.lastHubSceneId = 'rest';
    const { slot: out, report } = migrateSaveSlot(slot, cart)!;
    expect(out.party[0].quickSlots.map((i) => i.id)).toEqual(['snack']);
    expect(out.party[0].equipped.main_hand).toBeUndefined();
    expect(out.party[0].equipped.trinket?.id).toBe('sturdy-stick');
    expect(out.sharedStash.map((i) => i.id)).toEqual(['brass-key']);
    expect(out.unlockedStickerIds).toEqual(['first-steps']);
    expect(out.currentSceneId).toBe('rest'); // falls back to the last hub
    expect(report.notes.length).toBeGreaterThanOrEqual(4);
  });

  it('replaces items with the cartridge definition (no stale copies)', () => {
    const slot: any = JSON.parse(JSON.stringify(newSlot()));
    slot.party[0].quickSlots = [{ id: 'snack', name: 'OLD NAME' }];
    expect(migrateSaveSlot(slot, cart)!.slot.party[0].quickSlots[0].name).toBe('Trail Snack');
  });

  it('clamps out-of-range numbers and caps quick slots at 2', () => {
    const slot: any = JSON.parse(JSON.stringify(newSlot()));
    Object.assign(slot.party[0], { vitality: 999, focusPool: -4, level: 99, xp: -3, focusStars: -1 });
    slot.party[0].baseStats.might = 99;
    slot.party[0].quickSlots = [{ id: 'snack' }, { id: 'snack' }, { id: 'snack' }];
    slot.supply = 999;
    const h = migrateSaveSlot(slot, cart)!.slot;
    expect(h.party[0]).toMatchObject({ vitality: 12, focusPool: 0, level: 5, xp: 0, focusStars: 0 });
    expect(h.party[0].baseStats.might).toBe(18);
    expect(h.party[0].quickSlots).toHaveLength(2);
    expect(h.supply).toBe(10);
  });

  it('drops heroes with unknown origin or role, and picks a valid active hero', () => {
    const slot: any = JSON.parse(JSON.stringify(newSlot()));
    const ghost = { ...slot.party[0], id: 'ghost', roleId: 'deleted-role' };
    slot.party = [ghost, slot.party[0]];
    slot.activeHeroId = 'ghost';
    const out = migrateSaveSlot(slot, cart)!.slot;
    expect(out.party.map((h) => h.id)).toEqual(['h0']);
    expect(out.activeHeroId).toBe('h0');
    slot.party = [ghost];
    expect(migrateSaveSlot(slot, cart)).toBeNull();
  });

  it('an uncharted slot without a grid falls back to campaign mode', () => {
    const slot: any = { ...JSON.parse(JSON.stringify(newSlot())), mode: 'uncharted' };
    expect(migrateSaveSlot(slot, cart)!.slot.mode).toBe('campaign');
  });

  it('keeps discovered clues, dropping duplicates and ids that are not clue items', () => {
    const slot: any = { ...JSON.parse(JSON.stringify(newSlot())), discoveredClueIds: ['clue-a', 'clue-a', 'snack', 'ghost', 7] };
    expect(migrateSaveSlot(slot, cart)!.slot.discoveredClueIds).toEqual(['clue-a']);
    delete slot.discoveredClueIds;
    expect(migrateSaveSlot(slot, cart)!.slot.discoveredClueIds).toEqual([]);
  });

  it('trims creation bonus points to a total of 5', () => {
    const slot: any = JSON.parse(JSON.stringify(newSlot()));
    slot.party[0].bonusAllocated = { might: 4, agility: 4, grit: 4, logic: 0, sense: 0, charm: 0 };
    const b = migrateSaveSlot(slot, cart)!.slot.party[0].bonusAllocated;
    expect(Object.values(b).reduce((a, c) => a + c, 0)).toBe(5);
  });

  it('rejects non-objects and other cartridges', () => {
    expect(migrateSaveSlot(null, cart)).toBeNull();
    expect(migrateSaveSlot('x', cart)).toBeNull();
    expect(migrateSaveSlot({ ...newSlot(), cartridgeId: 'other' }, cart)).toBeNull();
  });

  it('round-trips an already-valid slot unchanged', () => {
    const slot = newSlot();
    expect(migrateSaveSlot(JSON.parse(JSON.stringify(slot)), cart)!.slot).toEqual(slot);
  });
});

describe('phase 2 save fields', () => {
  it('old slots without visited/completed scenes load with safe defaults and drop unknown ids', () => {
    const slot = { ...newSlot() } as any;
    delete slot.visitedSceneIds;
    slot.completedSceneIds = ['gate', 'ghost', 5];
    const out = migrateSaveSlot(slot, cart)!.slot;
    expect(out.visitedSceneIds).toEqual([]);
    expect(out.completedSceneIds).toEqual(['gate']);
  });
});

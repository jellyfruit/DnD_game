import { describe, expect, it } from 'vitest';
import { createRegistry } from '../src/modules';
import { createSeededRng } from '../src/engine/rng';
import { createMemoryStorage, slotKey } from '../src/engine/saveManager';
import { createGameStore } from '../src/store/gameStore';

const make = (seed = 1) => {
  const storage = createMemoryStorage();
  let clock = 1_700_000_000_000;
  const store = createGameStore(createRegistry(), storage, createSeededRng(seed), () => clock++);
  return { store, storage };
};

describe('game store: selector and party builder', () => {
  it('lists the discovered cartridges', () => {
    const { store } = make();
    expect(store.getState().cartridges.map((c) => [c.id, c.ok])).toEqual([['demo-trial', true], ['detective-clocktower', true], ['fantasy-starbell', true], ['stage-trial', true]]);
  });

  it('selecting a cartridge opens the builder with one random hero', () => {
    const { store } = make();
    store.getState().selectCartridge('demo-trial');
    const s = store.getState();
    expect(s.screen).toBe('party');
    expect(s.drafts).toHaveLength(1);
    expect(s.cartridge?.manifest.id).toBe('demo-trial');
    store.getState().selectCartridge('nope');
    expect(store.getState().error).toBeTruthy();
  });

  it('builds a party of up to 4 and can remove heroes down to 1', () => {
    const { store } = make();
    const g = () => store.getState();
    g().selectCartridge('demo-trial');
    for (let i = 0; i < 6; i++) g().addDraft();
    expect(g().drafts).toHaveLength(4);
    for (const d of [...g().drafts]) g().removeDraft(d.id);
    expect(g().drafts).toHaveLength(1);
  });

  it('applies presets, randomizes, rerolls names and spends bonus points within limits', () => {
    const { store } = make(3);
    const g = () => store.getState();
    g().selectCartridge('demo-trial');
    const id = g().drafts[0].id;
    g().applyPreset(id, 'p-scout');
    expect(g().drafts[0]).toMatchObject({ name: 'Pip', roleId: 'scout', originId: 'coast' });
    expect(g().drafts[0].bonusAllocated).toMatchObject({ agility: 2, sense: 1 });
    g().patchDraft(id, { roleId: 'guard' }); // baseline changes → bonus resets
    expect(Object.values(g().drafts[0].bonusAllocated).reduce((a, b) => a + b, 0)).toBe(0);
    for (let i = 0; i < 9; i++) g().adjustDraftBonus(id, 'might', 1);
    expect(g().drafts[0].bonusAllocated.might).toBe(4); // guard might 14 → capped at 18
    g().adjustDraftBonus(id, 'logic', 1);
    g().adjustDraftBonus(id, 'logic', 1);
    expect(g().drafts[0].bonusAllocated.logic).toBe(1); // only 5 points total
    g().randomizeDraft(id);
    expect(g().drafts[0].bonusAllocated.might).toBe(0);
    g().rerollName(id);
    expect(g().cartridge!.namePool).toContain(g().drafts[0].name);
  });

  it('starting a solo game adds companions and saves a slot that can be continued', () => {
    const { store, storage } = make();
    const g = () => store.getState();
    g().selectCartridge('demo-trial');
    g().setCompanionCount(2);
    g().startAdventure();
    expect(g().screen).toBe('playing');
    const slot = g().slot!;
    expect(slot.party).toHaveLength(3);
    expect(slot.party.filter((h) => h.isCompanion)).toHaveLength(2);
    expect(storage.getItem(slotKey('demo-trial', slot.slotId))).not.toBeNull();
    g().backToSelect();
    g().selectCartridge('demo-trial');
    expect(g().slots).toHaveLength(1);
    g().continueSlot(slot.slotId);
    expect(g().slot).toEqual(slot);
  });

  it('a 2-hero party gets no companions; delete removes the slot', () => {
    const { store } = make();
    const g = () => store.getState();
    g().selectCartridge('demo-trial');
    g().addDraft();
    g().startAdventure();
    expect(g().slot!.party).toHaveLength(2);
    expect(g().slot!.party.some((h) => h.isCompanion)).toBe(false);
    g().backToSelect();
    g().selectCartridge('demo-trial');
    g().deleteSlot(g().slots[0].slotId);
    expect(g().slots).toEqual([]);
  });

  it('reports a missing or damaged slot instead of crashing', () => {
    const { store, storage } = make();
    const g = () => store.getState();
    g().selectCartridge('demo-trial');
    storage.setItem(slotKey('demo-trial', 'bad'), '{{');
    g().continueSlot('bad');
    expect(g().error).toBe('corrupt');
    expect(g().screen).toBe('party');
  });
});

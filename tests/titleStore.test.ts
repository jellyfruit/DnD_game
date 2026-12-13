import { describe, expect, it } from 'vitest';
import { createRegistry } from '../src/modules';
import { createSeededRng } from '../src/engine/rng';
import { createMemoryStorage } from '../src/engine/saveManager';
import { createGameStore } from '../src/store/gameStore';
import { DEFAULT_SETTINGS, SETTINGS_KEY, loadSettings, saveSettings } from '../src/store/settings';

const make = (unlock = false) => {
  const storage = createMemoryStorage();
  let clock = 1_700_000_000_000;
  const store = createGameStore(createRegistry(), storage, createSeededRng(3), () => (clock += 1000), 1250, unlock);
  return { store, storage };
};
const g = (s: ReturnType<typeof make>['store']) => s.getState();

describe('title screen store', () => {
  it('peek without saves shows the cartridge presets and never navigates', () => {
    const { store } = make();
    const peek = g(store).peekCartridge('demo-trial');
    expect(peek.saves).toEqual([]);
    expect(peek.puppets.length).toBeGreaterThan(0);
    expect(peek.puppets.length).toBeLessThanOrEqual(4);
    expect(g(store).screen).toBe('select');
    expect(g(store).cartridge).toBeNull();
    expect(g(store).peekCartridge('nope')).toEqual({ saves: [], puppets: [] });
  });

  it('peek lists saves newest first and uses the latest party for puppets', () => {
    const { store } = make();
    g(store).selectCartridge('demo-trial');
    g(store).patchDraft(g(store).drafts[0].id, { name: 'Aaa' });
    g(store).startAdventure();
    g(store).backToSelect();
    g(store).selectCartridge('demo-trial');
    g(store).patchDraft(g(store).drafts[0].id, { name: 'Zed' });
    g(store).startAdventure();
    g(store).backToSelect();
    const peek = g(store).peekCartridge('demo-trial');
    expect(peek.saves).toHaveLength(2);
    expect(peek.saves[0].heroNames).toEqual(['Zed']);
    expect(peek.puppets.map((p) => p.name)).toContain('Zed');
    expect(g(store).screen).toBe('select');
  });

  it('continueSaved opens the save of any cartridge; a missing save stays on the title', () => {
    const { store } = make();
    g(store).selectCartridge('demo-trial');
    g(store).startAdventure();
    const slotId = g(store).slot!.slotId;
    g(store).backToSelect();
    g(store).continueSaved('demo-trial', 'missing');
    expect(g(store).screen).toBe('select');
    expect(g(store).cartridge).toBeNull();
    g(store).continueSaved('demo-trial', slotId);
    expect(g(store).screen).toBe('playing');
    expect(g(store).slot?.slotId).toBe(slotId);
  });

  it('deleteSaved removes one save without opening the cartridge', () => {
    const { store } = make();
    g(store).selectCartridge('demo-trial');
    g(store).startAdventure();
    const slotId = g(store).slot!.slotId;
    g(store).backToSelect();
    g(store).deleteSaved('demo-trial', slotId);
    expect(g(store).peekCartridge('demo-trial').saves).toEqual([]);
    expect(g(store).screen).toBe('select');
  });

  it('startUnchartedSaved is refused while locked', () => {
    const { store } = make();
    g(store).selectCartridge('demo-trial');
    g(store).startAdventure();
    const slotId = g(store).slot!.slotId;
    g(store).backToSelect();
    expect(g(store).peekCartridge('demo-trial').saves[0].unchartedReady).toBe(false);
    g(store).startUnchartedSaved('demo-trial', slotId);
    expect(g(store).screen).toBe('select');
  });

  it('the table-wide math default applies to new drafts only; heroes can still override', () => {
    const { store } = make();
    g(store).setDefaultMathMode('auto_calc');
    g(store).selectCartridge('demo-trial');
    expect(g(store).drafts[0].mathMode).toBe('auto_calc');
    g(store).addDraft();
    expect(g(store).drafts[1].mathMode).toBe('auto_calc');
    g(store).patchDraft(g(store).drafts[1].id, { mathMode: 'math_quiz' });
    g(store).setDefaultMathMode('math_quiz');
    expect(g(store).drafts[0].mathMode).toBe('auto_calc');
    expect(g(store).drafts[1].mathMode).toBe('math_quiz');
  });
});

describe('table settings', () => {
  it('round-trips and falls back on damage or blocked storage', () => {
    const storage = createMemoryStorage();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    saveSettings(storage, { muted: true, duck: false, mathMode: 'auto_calc', focusedId: 'x' });
    expect(loadSettings(storage)).toEqual({ muted: true, duck: false, mathMode: 'auto_calc', focusedId: 'x' });
    storage.setItem(SETTINGS_KEY, '{oops');
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    const blocked = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() {} };
    expect(loadSettings(blocked)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(blocked, DEFAULT_SETTINGS)).not.toThrow();
  });
});

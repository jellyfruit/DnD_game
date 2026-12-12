import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { CartridgeRegistry, CartridgeSummary } from '../engine/moduleLoader';
import {
  PARTY_MAX, adjustBonus, addSoloCompanions, baselineStats, createHero, emptyStatBlock,
  randomHeroSpec, randomName, validateParty,
} from '../engine/heroBuilder';
import { createSaveSlot, SaveManager, type SlotIndexEntry, type StorageLike } from '../engine/saveManager';
import { createAdventureActions, emptyPlay, type AdventureActions, type PlayState } from './adventure';
import type { Rng } from '../engine/rng';
import type { HeroInstance, MathAssistMode, SaveSlotState, StatBlock, StoryCartridge, UniversalStatKey } from '../types/engine';

export interface HeroDraft {
  id: string;
  name: string;
  originId: string;
  roleId: string;
  bonusAllocated: StatBlock;
  mathMode: MathAssistMode;
  quirk: string;
  visuals?: HeroInstance['visuals'];
}

export type Screen = 'select' | 'party' | 'playing';

export interface GameState extends AdventureActions {
  play: PlayState;
  screen: Screen;
  cartridges: CartridgeSummary[];
  cartridge: StoryCartridge | null;
  slots: SlotIndexEntry[];
  drafts: HeroDraft[];
  /** Solo play: 1 or 2 computer companions. */
  companionCount: 1 | 2;
  slot: SaveSlotState | null;
  error: string | null;
  /** DESIGN §12.5: node focused on the map (screen state, not saved). */
  selectedNodeId: string | null;
  /** Node the party token is gliding to; the map ignores taps until it arrives. */
  travelingTo: string | null;

  refreshCartridges(): void;
  selectCartridge(id: string): void;
  backToSelect(): void;
  continueSlot(slotId: string): void;
  deleteSlot(slotId: string): void;

  addDraft(): void;
  removeDraft(id: string): void;
  patchDraft(id: string, patch: Partial<Pick<HeroDraft, 'name' | 'originId' | 'roleId' | 'mathMode' | 'quirk'>>): void;
  applyPreset(id: string, presetId: string): void;
  randomizeDraft(id: string): void;
  rerollName(id: string): void;
  adjustDraftBonus(id: string, stat: UniversalStatKey, delta: 1 | -1): void;
  setCompanionCount(n: 1 | 2): void;
  startAdventure(): void;
}

/** Zustand store factory; storage, registry and randomness are injected so tests and the app share one code path. */
export function createGameStore(
  registry: CartridgeRegistry, storage: StorageLike, rng: Rng = Math.random, now: () => number = Date.now, travelDelayMs = 450,
) {
  let counter = 0;
  const newId = (prefix: string) => `${prefix}-${now().toString(36)}-${(counter++).toString(36)}`;
  const saves = (c: StoryCartridge) => new SaveManager(storage, c);

  const blankDraft = (c: StoryCartridge): HeroDraft => {
    const spec = randomHeroSpec(rng, c, newId('hero'));
    return { id: spec.id, name: spec.name, originId: spec.originId, roleId: spec.roleId, bonusAllocated: emptyStatBlock(), mathMode: 'math_quiz', quirk: spec.quirk ?? '' };
  };

  return createStore<GameState>()((set, get) => {
    const patch = (id: string, fn: (d: HeroDraft, c: StoryCartridge) => HeroDraft) => {
      const c = get().cartridge;
      if (!c) return;
      set({ drafts: get().drafts.map((d) => (d.id === id ? fn(d, c) : d)) });
    };
    const adventure = createAdventureActions(
      get, (p) => set(p),
      rng,
      (slot) => {
        const c = get().cartridge;
        if (!c) return;
        try { saves(c).save(slot, new Date(now())); set({ slots: saves(c).listSlots() }); } catch { /* storage full or blocked: keep playing */ }
      },
      travelDelayMs,
    );
    return {
      ...adventure,
      play: emptyPlay(),
      screen: 'select',
      cartridges: registry.list(),
      cartridge: null,
      slots: [],
      drafts: [],
      companionCount: 1,
      slot: null,
      error: null,
      selectedNodeId: null,
      travelingTo: null,

      refreshCartridges: () => set({ cartridges: registry.list() }),

      selectCartridge(id) {
        const c = registry.get(id);
        if (!c) return set({ error: 'unknown or broken cartridge' });
        set({ cartridge: c, slots: saves(c).listSlots(), drafts: [blankDraft(c)], screen: 'party', error: null, slot: null });
      },

      backToSelect: () => set({ play: emptyPlay(), screen: 'select', cartridge: null, drafts: [], slot: null, error: null }),

      continueSlot(slotId) {
        const c = get().cartridge;
        if (!c) return;
        const out = saves(c).load(slotId);
        if (!out.ok) return set({ error: out.reason });
        set({ slot: out.slot, screen: 'playing', error: null, selectedNodeId: null, travelingTo: null });
        // A save made on the map comes back to the map; anything else replays the current scene.
        if (!(out.slot.view === 'map' && out.slot.map)) get().beginScene();
      },

      deleteSlot(slotId) {
        const c = get().cartridge;
        if (!c) return;
        saves(c).delete(slotId);
        set({ slots: saves(c).listSlots() });
      },

      addDraft() {
        const c = get().cartridge;
        if (!c || get().drafts.length >= PARTY_MAX) return;
        set({ drafts: [...get().drafts, blankDraft(c)] });
      },

      removeDraft(id) {
        if (get().drafts.length <= 1) return;
        set({ drafts: get().drafts.filter((d) => d.id !== id) });
      },

      // Changing origin or role changes the baseline, so spent bonus points reset to stay legal.
      patchDraft: (id, p) =>
        patch(id, (d) => ({ ...d, ...p, ...(p.originId || p.roleId ? { bonusAllocated: emptyStatBlock(), visuals: undefined } : {}) })),

      applyPreset(id, presetId) {
        const c = get().cartridge;
        const preset = c?.presets.find((p) => p.id === presetId);
        if (!c || !preset) return;
        patch(id, (d) => ({
          ...d, name: preset.name, originId: preset.originId, roleId: preset.roleId, quirk: preset.quirk,
          bonusAllocated: { ...emptyStatBlock(), ...preset.bonusAllocated }, visuals: preset.visuals,
        }));
      },

      randomizeDraft(id) {
        patch(id, (d, c) => {
          const s = randomHeroSpec(rng, c, d.id);
          return { ...d, name: s.name, originId: s.originId, roleId: s.roleId, quirk: s.quirk ?? '', bonusAllocated: emptyStatBlock(), visuals: undefined };
        });
      },

      rerollName(id) {
        const taken = get().drafts.filter((d) => d.id !== id).map((d) => d.name);
        patch(id, (d, c) => ({ ...d, name: randomName(rng, c, taken) }));
      },

      adjustDraftBonus(id, stat, delta) {
        patch(id, (d, c) => {
          const origin = c.origins.find((o) => o.id === d.originId)!;
          const role = c.roles.find((r) => r.id === d.roleId)!;
          return { ...d, bonusAllocated: adjustBonus(baselineStats(origin, role), d.bonusAllocated, stat, delta) };
        });
      },

      setCompanionCount: (n) => set({ companionCount: n }),

      startAdventure() {
        const { cartridge: c, drafts, companionCount } = get();
        if (!c) return;
        let party: HeroInstance[];
        try {
          party = drafts.map((d) => createHero(c, { ...d }));
          if (party.length === 1) party = addSoloCompanions(rng, c, party, companionCount);
        } catch (e) {
          return set({ error: e instanceof Error ? e.message : String(e) });
        }
        const problem = validateParty(party);
        if (problem) return set({ error: problem });
        const slot = createSaveSlot(c, newId('slot'), party);
        saves(c).save(slot, new Date(now()));
        set({ slot, slots: saves(c).listSlots(), screen: 'playing', error: null });
        get().beginScene();
      },
    };
  });
}

export type GameStore = ReturnType<typeof createGameStore>;

export function useGame<T>(store: GameStore, selector: (s: GameState) => T): T {
  return useStore(store, selector);
}


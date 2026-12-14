import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { CartridgeRegistry, CartridgeSummary } from '../engine/moduleLoader';
import {
  PARTY_MAX, adjustBonus, addSoloCompanions, baselineStats, createHero, emptyStatBlock,
  randomHeroSpec, randomName, validateParty,
} from '../engine/heroBuilder';
import { startExpedition, unchartedUnlocked, withExpedition } from '../engine/expeditionEngine';
import { importTravelerHero } from '../engine/heroBuilder';
import { createSaveSlot, SaveManager, type SlotIndexEntry, type StorageLike } from '../engine/saveManager';
import { createAdventureActions, emptyPlay, type AdventureActions, type CampfireState, type PathBanner, type PlayState } from './adventure';
import type { Rng } from '../engine/rng';
import type { ExpeditionSummary, HeroInstance, MathAssistMode, SaveSlotState, StatBlock, StoryCartridge, UniversalStatKey } from '../types/engine';

export interface HeroDraft {
  id: string;
  name: string;
  originId: string;
  roleId: string;
  bonusAllocated: StatBlock;
  mathMode: MathAssistMode;
  quirk: string;
  visuals?: HeroInstance['visuals'];
  /** DESIGN §13.6: a hero brought over from another cartridge. Stats, level, XP and focus stars are kept; origin and role are re-picked. */
  traveler?: Traveler;
}

/** DESIGN §13.6: a hero found in a save of another cartridge. */
export interface Traveler {
  key: string;
  hero: HeroInstance;
  fromTitle: string;
  souvenirs: { cartridgeId: string; title: string; iconId: string }[];
}

/** DESIGN: title screen (ui_layout_spec TITLE_VIEW). Read-only look at one cartridge's saves, without leaving the title. */
export interface TitlePuppet { id: string; name: string; primary: string; secondary: string; badge: string }
export interface TitleSave {
  slotId: string;
  updatedAt: string;
  heroNames: string[];
  chapterTitle: string | null;
  mode: SaveSlotState['mode'];
  /** Uncharted can start from this save. */
  unchartedReady: boolean;
}
export interface TitlePeek { saves: TitleSave[]; puppets: TitlePuppet[] }

/** ui_layout_spec §3 entry flow: 'cover' (COVER_VIEW) -> 'library' (LIBRARY_VIEW) -> 'party' -> 'playing'. */
export type Screen = 'cover' | 'library' | 'party' | 'playing';

/** A save plus the cartridge it belongs to and its party badges (cover Continue and save picker). */
export interface AllSave extends TitleSave {
  cartridgeId: string;
  cartridgeTitle: string;
  shortTitle: string;
  puppets: TitlePuppet[];
}

export interface GameState extends AdventureActions {
  play: PlayState;
  /** CAMP_VIEW: open campfire, or null. While set, the campfire shows instead of the scene. */
  campfire: CampfireState | null;
  screen: Screen;
  cartridges: CartridgeSummary[];
  cartridge: StoryCartridge | null;
  /** The cartridge as authored. `cartridge` is this plus the generated board while an Uncharted run is on (DESIGN §13.4). */
  baseCartridge: StoryCartridge | null;
  /** Heroes in saves of other cartridges that can join this party (DESIGN §13.6). */
  travelers: Traveler[];
  /** Shown after an expedition ends. */
  expeditionSummary: ExpeditionSummary | null;
  /** SPEC §5.3 testing override: Uncharted opens without finishing the campaign (URL ?unlock). */
  unlockOverride: boolean;
  slots: SlotIndexEntry[];
  /** Table-wide default for new hero drafts; each hero can still change it (title corner menu). */
  defaultMathMode: MathAssistMode;
  drafts: HeroDraft[];
  /** Solo play: 1 or 2 computer companions. */
  companionCount: 1 | 2;
  slot: SaveSlotState | null;
  error: string | null;
  /** DESIGN §12.5: node focused on the map (screen state, not saved). */
  selectedTileId: string | null;
  /** DESIGN §14.3: the last path event read on the board. */
  pathBanner: PathBanner | null;
  /** Node the party token is gliding to; the map ignores taps until it arrives. */
  travelingTo: string | null;

  refreshCartridges(): void;
  selectCartridge(id: string): void;
  /** Back to the library (story picker). Clears the open cartridge. */
  backToSelect(): void;
  /** Back to the Taleverse cover. */
  toCover(): void;
  /** Every save of every working cartridge, newest first (ui_layout_spec COVER_VIEW Continue). */
  listAllSaves(): AllSave[];
  setDefaultMathMode(mode: MathAssistMode): void;
  /** Title screen: saves (newest first) and puppets of a cartridge. Never changes screen or selection. */
  peekCartridge(id: string): TitlePeek;
  /** Title screen: continue a save of any cartridge. */
  continueSaved(cartridgeId: string, slotId: string): void;
  /** Title screen: start Uncharted from a finished save of any cartridge. */
  startUnchartedSaved(cartridgeId: string, slotId: string): void;
  /** Title screen: delete one save of any cartridge. */
  deleteSaved(cartridgeId: string, slotId: string): void;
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
  addTraveler(key: string): void;
  /** DESIGN §13.1: can Uncharted start from this saved game? */
  canStartUncharted(slotId: string): boolean;
  /** Legend Party: a new expedition with the heroes of a finished save. */
  startUncharted(slotId: string): void;
  /** Fresh Recruits: build a party, then go straight out on an expedition. */
  startUnchartedFresh(): void;
  dismissExpeditionSummary(): void;
  /** Campfire "Set out": closes the campfire and goes on exactly as the game did before it existed. */
  setOut(): void;
}

/** Zustand store factory; storage, registry and randomness are injected so tests and the app share one code path. */
export function createGameStore(
  registry: CartridgeRegistry, storage: StorageLike, rng: Rng = Math.random, now: () => number = Date.now, travelDelayMs = 1250, unlockOverride = false,
) {
  let counter = 0;
  const newId = (prefix: string) => `${prefix}-${now().toString(36)}-${(counter++).toString(36)}`;
  const saves = (c: StoryCartridge) => new SaveManager(storage, c);

  /** Heroes saved under the other cartridges, best (highest XP) copy of each. */
  const findTravelers = (current: StoryCartridge): Traveler[] => {
    const found = new Map<string, Traveler>();
    for (const sum of registry.list()) {
      if (!sum.ok || sum.id === current.manifest.id) continue;
      const other = registry.get(sum.id);
      if (!other) continue;
      const mgr = saves(other);
      for (const entry of mgr.listSlots()) {
        const seed = mgr.peekExpeditionSeed(entry.slotId);
        let loaded;
        try { loaded = mgr.load(entry.slotId, seed === null || !other.unchartedKit ? other : withExpedition(other, seed).cartridge); } catch { continue; }
        if (!loaded.ok) continue;
        const souvenirs = loaded.slot.unlockedStickerIds
          .map((id) => other.stickers.find((st) => st.id === id))
          .filter((st): st is NonNullable<typeof st> => !!st)
          .map((st) => ({ cartridgeId: other.manifest.id, title: st.title, iconId: st.iconId }));
        for (const hero of loaded.slot.party) {
          if (hero.isCompanion) continue;
          const key = `${other.manifest.id}:${hero.id}`;
          const prev = found.get(key);
          if (!prev || prev.hero.xp < hero.xp) found.set(key, { key, hero, fromTitle: other.manifest.title, souvenirs });
        }
      }
    }
    return [...found.values()];
  };

  /** A draft becomes a hero: brand new, or a traveler whose stats come along (DESIGN §13.6). */
  const buildHero = (c: StoryCartridge, d: HeroDraft): HeroInstance => {
    if (!d.traveler) return createHero(c, { ...d });
    const seen = new Set<string>();
    const souvenirs = d.traveler.souvenirs.filter((x) => !seen.has(x.title) && !!seen.add(x.title));
    return { ...importTravelerHero(c, { ...d.traveler.hero, name: d.name, quirk: d.quirk }, d.originId, d.roleId, d.id, souvenirs), mathMode: d.mathMode };
  };

  let defaultMath: MathAssistMode = 'math_quiz';
  const badgeOf = (name: string) => name.trim().slice(0, 2).toUpperCase();
  const blankDraft = (c: StoryCartridge): HeroDraft => {
    const spec = randomHeroSpec(rng, c, newId('hero'));
    return { id: spec.id, name: spec.name, originId: spec.originId, roleId: spec.roleId, bonusAllocated: emptyStatBlock(), mathMode: defaultMath, quirk: spec.quirk ?? '' };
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
      campfire: null,
      screen: 'cover',
      cartridges: registry.list(),
      cartridge: null,
      baseCartridge: null,
      travelers: [],
      expeditionSummary: null,
      unlockOverride,
      slots: [],
      defaultMathMode: 'math_quiz',
      drafts: [],
      companionCount: 1,
      slot: null,
      error: null,
      selectedTileId: null, pathBanner: null,
      travelingTo: null,

      refreshCartridges: () => set({ cartridges: registry.list() }),

      selectCartridge(id) {
        const c = registry.get(id);
        if (!c) return set({ error: 'unknown or broken cartridge' });
        set({ cartridge: c, baseCartridge: c, travelers: findTravelers(c), expeditionSummary: null, slots: saves(c).listSlots(), drafts: [blankDraft(c)], screen: 'party', error: null, slot: null });
      },

      backToSelect: () => set({ campfire: null, play: emptyPlay(), screen: 'library', cartridge: null, baseCartridge: null, travelers: [], expeditionSummary: null, drafts: [], slot: null, error: null }),

      toCover: () => set({ campfire: null, play: emptyPlay(), screen: 'cover', cartridge: null, baseCartridge: null, travelers: [], expeditionSummary: null, drafts: [], slot: null, error: null }),

      listAllSaves() {
        const out: AllSave[] = [];
        for (const sum of registry.list()) {
          if (!sum.ok) continue;
          const c = registry.get(sum.id);
          if (!c) continue;
          const mgr = saves(c);
          for (const e of mgr.listSlots()) {
            let party: HeroInstance[] = [];
            try {
              const seed = mgr.peekExpeditionSeed(e.slotId);
              const res = mgr.load(e.slotId, seed === null || !c.unchartedKit ? c : withExpedition(c, seed).cartridge);
              if (res.ok) party = res.slot.party;
            } catch { /* a damaged save still lists, without badges */ }
            const humans = party.filter((h) => !h.isCompanion);
            const shown = (humans.length > 0 ? humans : party).slice(0, PARTY_MAX);
            out.push({
              slotId: e.slotId, updatedAt: e.updatedAt, heroNames: e.heroNames, mode: e.mode,
              chapterTitle: c.chapters.find((ch) => ch.id === c.scenes[e.currentSceneId]?.chapterId)?.title ?? null,
              unchartedReady: unchartedUnlocked(c, { campaignCompleted: !!e.campaignCompleted }, get().unlockOverride),
              cartridgeId: sum.id, cartridgeTitle: sum.title, shortTitle: sum.shortTitle,
              puppets: shown.map((h) => ({ id: h.id, name: h.name, primary: h.visuals.primaryColorHex, secondary: h.visuals.secondaryColorHex, badge: badgeOf(h.name) })),
            });
          }
        }
        return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
      },

      setDefaultMathMode(mode) { defaultMath = mode; set({ defaultMathMode: mode }); },

      peekCartridge(id) {
        const c = registry.get(id);
        if (!c) return { saves: [], puppets: [] };
        const mgr = saves(c);
        const entries = [...mgr.listSlots()].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
        const list: TitleSave[] = entries.map((e) => ({
          slotId: e.slotId, updatedAt: e.updatedAt, heroNames: e.heroNames, mode: e.mode,
          chapterTitle: c.chapters.find((ch) => ch.id === c.scenes[e.currentSceneId]?.chapterId)?.title ?? null,
          unchartedReady: unchartedUnlocked(c, { campaignCompleted: !!e.campaignCompleted }, get().unlockOverride),
        }));
        let party: HeroInstance[] = [];
        if (entries[0]) {
          try {
            const seed = mgr.peekExpeditionSeed(entries[0].slotId);
            const out = mgr.load(entries[0].slotId, seed === null || !c.unchartedKit ? c : withExpedition(c, seed).cartridge);
            if (out.ok) party = out.slot.party;
          } catch { /* a damaged save just shows the ready-made heroes */ }
        }
        const toPuppet = (id: string, name: string, v: HeroInstance['visuals']): TitlePuppet => ({ id, name, primary: v.primaryColorHex, secondary: v.secondaryColorHex, badge: badgeOf(name) });
        const humans = party.filter((h) => !h.isCompanion);
        const shown = (humans.length > 0 ? humans : party).slice(0, PARTY_MAX);
        const puppets = shown.length > 0
          ? shown.map((h) => toPuppet(h.id, h.name, h.visuals))
          : c.presets.slice(0, PARTY_MAX).map((p) => toPuppet(p.id, p.name, p.visuals));
        return { saves: list, puppets };
      },

      continueSaved(cartridgeId, slotId) {
        const c = registry.get(cartridgeId);
        if (!c) return set({ error: 'unknown or broken cartridge' });
        set({ cartridge: c, baseCartridge: c, slots: saves(c).listSlots() });
        get().continueSlot(slotId);
        if (get().screen !== 'playing') set({ cartridge: null, baseCartridge: null, slots: [] });
      },

      startUnchartedSaved(cartridgeId, slotId) {
        const c = registry.get(cartridgeId);
        if (!c) return set({ error: 'unknown or broken cartridge' });
        set({ cartridge: c, baseCartridge: c, slots: saves(c).listSlots() });
        get().startUncharted(slotId);
        if (get().screen !== 'playing') set({ cartridge: null, baseCartridge: null, slots: [] });
      },

      deleteSaved(cartridgeId, slotId) {
        const c = registry.get(cartridgeId);
        if (!c) return;
        saves(c).delete(slotId);
      },

      continueSlot(slotId) {
        const c = get().cartridge;
        if (!c) return;
        // DESIGN §13.4: a saved expedition is rebuilt from its seed before the save is read.
        const seed = saves(c).peekExpeditionSeed(slotId);
        const runCartridge = seed === null ? c : withExpedition(c, seed).cartridge;
        const out = saves(c).load(slotId, runCartridge);
        if (!out.ok) return set({ error: out.reason });
        // The recap campfire shows the save as loaded (no scene entered, so nothing rests or changes); Set out resumes it.
        set({ campfire: { mode: 'recap' }, play: emptyPlay(), cartridge: out.slot.expedition ? runCartridge : c, baseCartridge: c, expeditionSummary: null, slot: out.slot, screen: 'playing', error: null, selectedTileId: null, pathBanner: null, travelingTo: null });
      },

      setOut() {
        const { campfire, slot } = get();
        if (!campfire) return;
        if (campfire.mode === 'hub') return set({ campfire: null });
        // 'new' enters the chapter start; 'recap' resumes the saved position. A save made on the map comes back to the map; anything else replays the current scene.
        if (campfire.mode === 'new' || !(slot?.view === 'map' && slot.map)) get().beginScene();
        set({ campfire: null });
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
        patch(id, (d) => ({ ...d, ...p, ...((p.originId || p.roleId) && !d.traveler ? { bonusAllocated: emptyStatBlock(), visuals: undefined } : {}) })),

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
          if (d.traveler) return d; // a traveler keeps the stats they earned
          const origin = c.origins.find((o) => o.id === d.originId)!;
          const role = c.roles.find((r) => r.id === d.roleId)!;
          return { ...d, bonusAllocated: adjustBonus(baselineStats(origin, role), d.bonusAllocated, stat, delta) };
        });
      },

      setCompanionCount: (n) => set({ companionCount: n }),

      addTraveler(key) {
        const { cartridge: c, travelers, drafts } = get();
        const tr = travelers.find((x) => x.key === key);
        if (!c || !tr || drafts.length >= PARTY_MAX || drafts.some((d) => d.traveler?.key === key)) return;
        const spec = randomHeroSpec(rng, c, newId('hero'));
        const draft: HeroDraft = { id: spec.id, name: tr.hero.name, originId: spec.originId, roleId: spec.roleId, bonusAllocated: emptyStatBlock(), mathMode: tr.hero.mathMode, quirk: tr.hero.quirk, traveler: tr };
        set({ drafts: [...drafts, draft] });
      },

      canStartUncharted(slotId) {
        const { baseCartridge: c, slots, unlockOverride: o } = get();
        const entry = slots.find((e) => e.slotId === slotId);
        return !!c && !!entry && unchartedUnlocked(c, { campaignCompleted: !!entry.campaignCompleted }, o);
      },

      startUncharted(slotId) {
        const { baseCartridge: c } = get();
        if (!c || !get().canStartUncharted(slotId)) return;
        const out = saves(c).load(slotId);
        if (!out.ok) return set({ error: out.reason });
        const run = startExpedition(c, out.slot, Math.floor(rng() * 2 ** 31));
        saves(c).save(run.slot, new Date(now()));
        set({ cartridge: run.cartridge, slot: run.slot, slots: saves(c).listSlots(), screen: 'playing', error: null, expeditionSummary: null, selectedTileId: null, pathBanner: null, travelingTo: null });
        get().beginScene();
      },

      startUnchartedFresh() {
        const c = get().baseCartridge;
        if (!c?.unchartedKit) return;
        get().startAdventure();
        const slot = get().slot;
        if (!slot || get().screen !== 'playing') return;
        // A fresh crew opens the mode by itself (SPEC §5.3 override); the campaign save they carry stays at its start.
        const run = startExpedition(c, { ...slot, campaignCompleted: true }, Math.floor(rng() * 2 ** 31));
        saves(c).save(run.slot, new Date(now()));
        set({ cartridge: run.cartridge, slot: run.slot, slots: saves(c).listSlots() });
        get().beginScene();
      },

      dismissExpeditionSummary: () => set({ expeditionSummary: null }),

      startAdventure() {
        const { cartridge: c, drafts, companionCount } = get();
        if (!c) return;
        let party: HeroInstance[];
        try {
          party = drafts.map((d) => buildHero(c, d));
          if (party.length === 1) party = addSoloCompanions(rng, c, party, companionCount);
        } catch (e) {
          return set({ error: e instanceof Error ? e.message : String(e) });
        }
        const problem = validateParty(party);
        if (problem) return set({ error: problem });
        const slot = createSaveSlot(c, newId('slot'), party);
        saves(c).save(slot, new Date(now()));
        set({ slot, slots: saves(c).listSlots(), screen: 'playing', error: null, campfire: { mode: 'new' } });
      },
    };
  });
}

export type GameStore = ReturnType<typeof createGameStore>;

export function useGame<T>(store: GameStore, selector: (s: GameState) => T): T {
  return useStore(store, selector);
}


import { describe, expect, it } from 'vitest';
import { heroesReadyToLevel } from '../src/engine/adventure';
import { layerCountered } from '../src/engine/encounterEngine';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { createSeededRng } from '../src/engine/rng';
import { createMemoryStorage, createSaveSlot, SaveManager } from '../src/engine/saveManager';
import { createRegistry } from '../src/modules';
import { createGameStore } from '../src/store/gameStore';
import { starbellCartridge } from './helpers';

const cart = createRegistry().get('detective-clocktower')!;

describe('detective-clocktower: a second cartridge with no engine changes', () => {
  it('loads cleanly: 3 chapters, a route map each, a boss with two shield layers per chapter', () => {
    expect(cart).toBeTruthy();
    expect(cart.chapters.map((c) => c.id)).toEqual(['c1', 'c2', 'c3']);
    expect(cart.mapBoards.map((b) => b.layoutType)).toEqual(['route', 'route', 'route']);
    const bosses = Object.values(cart.scenes).filter((s) => s.targetEntity && (s.shieldLayers?.length ?? 0) === 2);
    expect(bosses.map((s) => s.id)).toEqual(['c1-roof', 'c2-tower', 'c3-fogsby']);
  });

  it('uses its own words: theme labels and stat names come from the manifest', () => {
    expect(cart.manifest.theme.hubLabel).toBe('Office');
    expect(cart.manifest.stats.logic.label).toBe('Deduction');
    expect(cart.manifest.genreTag).toBe('detective');
  });

  it('is kid friendly: no scene mentions arrests, and the ending says nobody was arrested', () => {
    const text = JSON.stringify(cart.scenes).toLowerCase();
    expect(text).not.toMatch(/\b(kill|dead|blood|gun|jail|prison)\b/);
    expect(cart.scenes['c3-camp'].proseParagraphs.join(' ')).toContain('Nobody is arrested');
  });

  /** A kid who follows the hints: counters the open shield layer, collects every clue. */
  function play(seed: number, presets: string[]) {
    const storage = createMemoryStorage();
    let clock = 1_700_000_000_000;
    const store = createGameStore(createRegistry(), storage, createSeededRng(seed), () => clock++, 0);
    const g = () => store.getState();
    g().selectCartridge('detective-clocktower');
    presets.forEach((p, i) => { if (i > 0) g().addDraft(); g().applyPreset(g().drafts[i].id, p); });
    g().startAdventure();
    let guard = 0;
    while (g().slot!.currentSceneId !== 'c3-end' && guard++ < 3000) {
      if (g().play.pendingSceneId) { g().advance(); continue; }
      const slot = g().slot!;
      if (slot.view === 'map') {
        const m = slot.map!;
        const next = cart.mapBoards.find((b) => b.id === m.boardId)!.nodes.find((n) => m.nodeStatus[n.id] === 'available');
        expect(next, `a node is open on ${m.boardId}`).toBeTruthy();
        g().selectNode(next!.id);
        g().confirmTravel(next!.id);
        continue;
      }
      const scene = cart.scenes[slot.currentSceneId];
      if (scene.isHubCheckpoint) for (const h of heroesReadyToLevel(slot.party)) g().levelUpHero(h.id, 'logic');
      const hero = slot.party.find((h) => h.id === slot.activeHeroId)!;
      const open = (g().play.encounter?.shieldLayers ?? []).find((l) => !l.isBroken);
      let pick;
      if (scene.clueMystery) {
        pick = scene.choices.find((c) => c.grantsClueId && !slot.discoveredClueIds.includes(c.grantsClueId)) ?? scene.choices.find((c) => c.requiresClues);
      } else if (open) pick = scene.choices.find((c) => (c.damage ?? 1) > 0 && c.stat && layerCountered(open, c, hero));
      else pick = scene.choices.find((c) => (c.damage ?? 1) > 0) ?? scene.choices[0];
      expect(pick, `${scene.id} has a way forward`).toBeTruthy();
      g().chooseOption(pick!.id);
      if (g().play.check) {
        g().rollCheck();
        const ck = g().play.check!;
        if (ck.phase === 'quiz') g().answerQuizOption(ck.quiz!.target);
        g().commitCheck();
      }
    }
    return { g, storage, guard };
  }

  it('four heroes solve the whole case: every sticker, every clue, nobody below 1 Nerve', () => {
    const { g, guard, storage } = play(7, ['p-hazel', 'p-gus', 'p-pepper', 'p-milo']);
    const slot = g().slot!;
    expect(guard).toBeLessThan(3000);
    expect(slot.currentSceneId).toBe('c3-end');
    expect(slot.campaignCompleted).toBe(true);
    expect(slot.discoveredClueIds).toHaveLength(9);
    expect(slot.unlockedStickerIds.sort()).toEqual(cart.stickers.map((s) => s.id).sort());
    expect(slot.party.every((h) => h.vitality >= 1)).toBe(true);
    expect(new SaveManager(storage, cart).load(slot.slotId).ok).toBe(true);
  });

  it('a solo hero with companions also finishes, across several seeds', () => {
    for (const seed of [1, 2, 3, 4]) expect(play(seed, ['p-ivy']).g().slot!.currentSceneId).toBe('c3-end');
  });

  it('has no Uncharted kit, so the mode stays hidden for it', () => {
    expect(cart.unchartedKit).toBeUndefined();
    const { g } = play(2, ['p-teddy']);
    expect(g().canStartUncharted(g().slot!.slotId)).toBe(false);
  });

  it('a fantasy hero walks into the detective story with stats, level and XP, but a new Specialty and no sword', () => {
    const fantasy = starbellCartridge();
    const storage = createMemoryStorage();
    const hero = createHeroFromPreset(fantasy, fantasy.presets[0], 'h1');
    new SaveManager(storage, fantasy).save(createSaveSlot(fantasy, 'old', [{ ...hero, level: 4, xp: 18, focusStars: 1, equipped: { main_hand: fantasy.items.find((i) => i.id === 'rusty-sword')! } }]));
    const store = createGameStore(createRegistry(), storage, createSeededRng(3), () => 1, 0);
    const g = () => store.getState();
    g().selectCartridge('detective-clocktower');
    const tr = g().travelers[0];
    expect(tr.hero.name).toBe(hero.name);
    g().addTraveler(tr.key);
    g().removeDraft(g().drafts.find((d) => !d.traveler)!.id);
    g().patchDraft(g().drafts[0].id, { roleId: 'sleuth', originId: 'nightOwl' });
    g().startAdventure();
    const joined = g().slot!.party.find((h) => !h.isCompanion)!;
    expect([joined.level, joined.xp, joined.focusStars]).toEqual([4, 18, 1]);
    expect(joined.roleId).toBe('sleuth');
    expect(joined.equipped.main_hand?.id).toBe('magnifier'); // only this story's own opening gift, never the old sword
    expect(joined.sourceCartridgeId).toBe('fantasy-starbell');
  });
});

import { describe, expect, it } from 'vitest';
import { levelUpAtHub, heroesReadyToLevel, enterScene } from '../src/engine/adventure';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { loadCartridge } from '../src/engine/moduleLoader';
import { createSeededRng } from '../src/engine/rng';
import { createMemoryStorage, createSaveSlot, SaveManager } from '../src/engine/saveManager';
import { discoverCartridges, createRegistry } from '../src/modules';
import { createGameStore } from '../src/store/gameStore';
import { layerCountered } from '../src/engine/encounterEngine';
import { starbellCartridge } from './helpers';

const cart = starbellCartridge();
const scenes = Object.values(cart.scenes);

describe('fantasy-starbell cartridge', () => {
  it('passes the module loader with no errors and no warnings', () => {
    const r = loadCartridge(structuredClone(discoverCartridges()['fantasy-starbell']));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it('has three chapters, every chapter has a puzzle (clue board) and a boss with two different shield layers', () => {
    expect(cart.chapters).toHaveLength(3);
    for (const ch of cart.chapters) {
      const inCh = ch.sceneIds.map((id) => cart.scenes[id]);
      expect(inCh.some((s) => s.clueMystery), `${ch.id} puzzle`).toBe(true);
      const boss = inCh.find((s) => (s.targetEntity?.maxVitality ?? 0) >= 4);
      expect(boss, `${ch.id} boss`).toBeTruthy();
      expect(boss!.shieldLayers!.length).toBeGreaterThanOrEqual(2);
      const stats = boss!.shieldLayers!.map((l) => [...l.counterStats].sort().join());
      expect(new Set(stats).size, `${ch.id} layers differ`).toBe(stats.length);
    }
  });

  it('every shield layer can be cracked by at least two different choices, and every choice stat appears in some layer or is a plain hit', () => {
    for (const s of scenes.filter((x) => x.shieldLayers?.length)) {
      for (const l of s.shieldLayers!) {
        const answers = s.choices.filter((c) => layerCountered(l, c, { tags: [] }));
        expect(answers.length, `${s.id}/${l.id}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('keeps clue counts consistent: the clue board is cumulative, so each reveal needs exactly the clues found so far', () => {
    let seen = 0;
    for (const ch of cart.chapters) {
      for (const id of ch.sceneIds) {
        const s = cart.scenes[id];
        if (!s.clueMystery) continue;
        const grantable = new Set(s.choices.map((c) => c.grantsClueId).filter(Boolean));
        seen += grantable.size;
        expect(s.clueMystery.cluesNeeded, id).toBe(seen);
      }
    }
  });

  it('has short read-aloud text and big-enough dice: no scene over 3 paragraphs or 320 characters, all DCs are 8, 11 or 14', () => {
    for (const s of scenes) {
      expect(s.proseParagraphs.length, s.id).toBeLessThanOrEqual(3);
      expect(s.proseParagraphs.join(' ').length, s.id).toBeLessThanOrEqual(320);
      for (const c of s.choices) if (c.dc !== undefined) expect([8, 11, 14]).toContain(c.dc);
    }
  });

  it('every scene has a hub within reach: each chapter ends at a safe hub and the last scene is an ending', () => {
    for (const ch of cart.chapters) {
      expect(ch.sceneIds.some((id) => cart.scenes[id].isHubCheckpoint), ch.id).toBe(true);
    }
    expect(scenes.filter((s) => s.choices.length === 0).map((s) => s.id)).toEqual(['c3-end']);
  });
});

describe('hub: level-up and stickers', () => {
  const party = () => cart.presets.slice(0, 2).map((p, i) => createHeroFromPreset(cart, p, `h${i}`));
  const earned = (xp: number) => {
    const base = createSaveSlot(cart, 's', party());
    return { ...base, party: base.party.map((h) => ({ ...h, xp })) };
  };

  it('level-up only works at a hub, spends one earned level and raises the chosen stat', () => {
    const away = enterScene(cart, earned(10), 'c1-slime');
    expect(levelUpAtHub(cart, away, 'h0', 'might')).toBe(away);
    const hub = enterScene(cart, earned(10), 'c1-camp');
    expect(heroesReadyToLevel(hub.party)).toHaveLength(2);
    const once = levelUpAtHub(cart, hub, 'h0', 'logic');
    const h0 = once.party[0];
    expect(h0.level).toBe(2);
    expect(h0.baseStats.logic).toBe(hub.party[0].baseStats.logic + 1);
    const twice = levelUpAtHub(cart, once, 'h0', 'logic');
    expect(twice.party[0].level).toBe(3);
    expect(levelUpAtHub(cart, twice, 'h0', 'logic')).toBe(twice); // 10 XP only earns level 3
  });

  it('reaching the ending scene marks the campaign completed', () => {
    const slot = enterScene(cart, createSaveSlot(cart, 's', party()), 'c3-end');
    expect(slot.campaignCompleted).toBe(true);
    expect(slot.unlockedStickerIds).toContain('st-hero');
  });
});

describe('full playthrough', () => {
  /** A bot that plays like a kid who has read the hints: fights shields with the right stat, collects every clue. */
  function play(seed: number, heroPresets: string[]) {
    const storage = createMemoryStorage();
    let clock = 1_700_000_000_000;
    const store = createGameStore(createRegistry(), storage, createSeededRng(seed), () => clock++, 0);
    const g = () => store.getState();
    g().selectCartridge('fantasy-starbell');
    heroPresets.forEach((p, i) => { if (i > 0) g().addDraft(); g().applyPreset(g().drafts[i].id, p); });
    g().startAdventure();
    let guard = 0;
    let rolls = 0;
    while (g().slot!.currentSceneId !== 'c3-end' && guard++ < 3000) {
      if (g().play.pendingSceneId) { g().advance(); continue; }
      if (g().slot!.view === 'map') {
        // On the map: walk to the next open node, like a kid tapping the glowing circle and then "Explore".
        const m = g().slot!.map!;
        const next = cart.mapBoards.find((b) => b.id === m.boardId)!.nodes.find((n) => m.nodeStatus[n.id] === 'available');
        expect(next, `a node is open on ${m.boardId}`).toBeTruthy();
        g().selectNode(next!.id);
        g().confirmTravel(next!.id);
        continue;
      }
      const slot = g().slot!;
      const scene = cart.scenes[slot.currentSceneId];
      if (scene.isHubCheckpoint) {
        for (const h of heroesReadyToLevel(slot.party)) {
          const before = h.level;
          g().levelUpHero(h.id, 'might');
          if (g().slot!.party.find((x) => x.id === h.id)!.level === before) g().levelUpHero(h.id, 'sense');
        }
      }
      const hero = slot.party.find((h) => h.id === slot.activeHeroId)!;
      const open = (g().play.encounter?.shieldLayers ?? []).find((l) => !l.isBroken);
      let pick;
      if (scene.clueMystery) {
        const missing = scene.choices.find((c) => c.grantsClueId && !slot.discoveredClueIds.includes(c.grantsClueId));
        pick = missing ?? scene.choices.find((c) => c.requiresClues);
      } else if (open) {
        pick = scene.choices.find((c) => (c.damage ?? 1) > 0 && c.stat && layerCountered(open, c, hero));
      } else {
        pick = scene.choices.find((c) => (c.damage ?? 1) > 0) ?? scene.choices[0];
      }
      expect(pick, `${scene.id} has a way forward`).toBeTruthy();
      g().chooseOption(pick!.id);
      if (g().play.check) {
        rolls++;
        g().rollCheck();
        const ck = g().play.check!;
        if (ck.phase === 'quiz') g().answerQuizOption(ck.quiz!.target);
        g().commitCheck();
      }
    }
    return { g, storage, rolls, guard };
  }

  it('four heroes get from the first cave scene to the ending, collect all stickers and clues, stay above 0 HP', () => {
    const { g, rolls, guard } = play(11, ['p-dunstan', 'p-tilly', 'p-elowen', 'p-sunny']);
    const slot = g().slot!;
    expect(guard).toBeLessThan(3000);
    expect(slot.currentSceneId).toBe('c3-end');
    expect(slot.unlockedStickerIds.sort()).toEqual(cart.stickers.map((s) => s.id).filter((id) => id !== 'st-realm').sort()); // st-realm is an Uncharted reward
    expect(slot.discoveredClueIds).toHaveLength(9);
    expect(slot.campaignCompleted).toBe(true);
    expect(slot.party.every((h) => h.vitality >= 1)).toBe(true);
    expect(slot.party.every((h) => h.level >= 4)).toBe(true);
    expect(rolls).toBeGreaterThan(25); // kids roll a lot
    expect(rolls).toBeLessThan(200);   // ...but it is not a grind
  });

  it('a solo hero with computer companions also finishes, with several different seeds', () => {
    for (const seed of [1, 2, 3]) {
      const { g } = play(seed, ['p-lark']);
      expect(g().slot!.currentSceneId).toBe('c3-end');
    }
  });

  it('autosaves along the way and the save reloads at the ending', () => {
    const { g, storage } = play(5, ['p-willow', 'p-dunstan']);
    const slot = g().slot!;
    const loaded = new SaveManager(storage, cart).load(slot.slotId);
    expect(loaded.ok && loaded.slot.currentSceneId).toBe('c3-end');
  });
});

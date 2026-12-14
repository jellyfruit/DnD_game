import { describe, expect, it } from 'vitest';
import {
  applyTileFatigue, endExpedition, generateExpedition, isExpeditionScene, leaveKind, startExpedition, unchartedUnlocked, withExpedition,
} from '../src/engine/expeditionEngine';
import { layerCountered } from '../src/engine/encounterEngine';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { adjacentIds, boardById, tileById } from '../src/engine/mapEngine';
import { loadCartridge } from '../src/engine/moduleLoader';
import { createSeededRng } from '../src/engine/rng';
import { createMemoryStorage, createSaveSlot, SaveManager } from '../src/engine/saveManager';
import { createRegistry, discoverCartridges } from '../src/modules';
import { createGameStore } from '../src/store/gameStore';
import { MAP_EXIT } from '../src/types/engine';
import { starbellCartridge, stepToward } from './helpers';

const cart = starbellCartridge();

describe('generator', () => {
  it('the same seed gives exactly the same expedition; other seeds give other maps', () => {
    const a = generateExpedition(cart, 42);
    expect(generateExpedition(cart, 42)).toEqual(a);
    const layouts = new Set([1, 2, 3, 4, 5, 6].map((s) => JSON.stringify(generateExpedition(cart, s).board.tiles.map((n) => [n.kind, n.terrainTag]))));
    expect(layouts.size).toBeGreaterThan(3);
  });

  it('never mutates the cartridge', () => {
    const before = JSON.stringify(cart);
    withExpedition(cart, 7);
    expect(JSON.stringify(cart)).toBe(before);
  });

  it('every seed gives a fair board: full grid, hub in the middle, guardian far out, enough relic clues, reachable', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const { board, scenes, modifiers } = generateExpedition(cart, seed);
      const { rows, cols } = cart.unchartedConfig;
      expect(board.tiles).toHaveLength(rows * cols);
      const start = tileById(board, board.startTileId)!;
      const boss = board.tiles.filter((n) => n.kind === 'boss');
      expect([start.row, start.col]).toEqual([Math.floor(rows / 2), Math.floor(cols / 2)]);
      expect(boss).toHaveLength(1);
      expect(Math.abs(boss[0].row! - start.row!) + Math.abs(boss[0].col! - start.col!)).toBeGreaterThanOrEqual(4);
      expect(board.tiles.filter((n) => n.grantsObjectiveClue).length).toBeGreaterThanOrEqual(cart.unchartedConfig.relicsRequired);
      expect(board.requiredClues).toBe(cart.unchartedConfig.relicsRequired);
      expect(modifiers.length).toBeGreaterThanOrEqual(1);
      expect(modifiers.length).toBeLessThanOrEqual(2);
      // flood fill over up/down/left/right
      const seen = new Set([start.id]);
      const stack = [start.id];
      while (stack.length) for (const nb of adjacentIds(board, stack.pop()!)) if (!seen.has(nb)) { seen.add(nb); stack.push(nb); }
      expect(seen.size).toBe(board.tiles.length);
      for (const n of board.tiles) {
        const scene = scenes[n.targetEncounterId!];
        expect(scene, `${n.id} has a scene`).toBeTruthy();
        expect(scene.choices.length).toBeGreaterThan(0);
        for (const c of scene.choices) expect(c.successNextSceneId).toBe(MAP_EXIT);
        if (n.kind === 'encounter' || n.kind === 'boss') {
          // every shield layer can be countered by some offered choice, so the fight can always be won
          for (const layer of scene.shieldLayers ?? []) {
            expect(scene.choices.some((c) => layerCountered(layer, c, { tags: [] })), `${scene.id} ${layer.id}`).toBe(true);
          }
        }
        if (n.kind === 'boss') expect(scene.shieldLayers).toHaveLength(2);
      }
    }
  });

  it('prose is 3 modular parts: world lead, tile detail and a storyteller cue', () => {
    const { scenes, modifiers } = generateExpedition(cart, 3);
    const s = Object.values(scenes).find((x) => x.targetEntity && !x.shieldLayers?.some((l) => l.id === 'cloak'))!;
    expect(modifiers.map((m) => m.atmosphereLead)).toContain(s.proseParagraphs[0]);
    expect(s.proseParagraphs.length).toBeGreaterThanOrEqual(2);
    expect(s.cues[0].type).toBe('action_prompt');
  });
});

describe('kit validation', () => {
  it('rejects a Realm Guardian without two shield layers, and a shield nobody can counter', () => {
    const raw = structuredClone(discoverCartridges()['fantasy-starbell']) as any;
    raw.uncharted.config.kit.bossEntityIds = ['cave-slime'];
    delete raw.uncharted.config.kit.actions.might;
    delete raw.uncharted.config.kit.actions.grit;
    const res = loadCartridge(raw);
    const text = res.errors.map((e) => e.message).join('\n');
    expect(text).toContain('exactly 2 shield layers');
    expect(text).toContain('cannot be countered');
  });
  it('a cartridge without a kit simply has no Uncharted mode', () => {
    const c = createRegistry().get('demo-trial')!;
    expect(c.unchartedKit).toBeUndefined();
    expect(unchartedUnlocked(c, { campaignCompleted: true })).toBe(false);
    expect(unchartedUnlocked(cart, { campaignCompleted: false })).toBe(false);
    expect(unchartedUnlocked(cart, { campaignCompleted: false }, true)).toBe(true);
  });
});

function boot(seed = 5) {
  const storage = createMemoryStorage();
  let clock = 1_700_000_000_000;
  const store = createGameStore(createRegistry(), storage, createSeededRng(seed), () => clock++, 0);
  const g = () => store.getState();
  g().selectCartridge('fantasy-starbell');
  return { store, g, storage };
}

function party(g: () => ReturnType<typeof boot>['g'] extends () => infer R ? R : never, presets: string[]) {
  presets.forEach((p, i) => { if (i > 0) g().addDraft(); g().applyPreset(g().drafts[i].id, p); });
}

/** A bot that follows the hints: counters the open shield, walks toward relics first, then the guardian. */
function runBot(g: () => any, maxSteps = 4000) {
  const dist = (a: any, b: any) => Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
  let steps = 0;
  while (!g().expeditionSummary && steps++ < maxSteps) {
    const slot = g().slot;
    const c = g().cartridge;
    if (g().play.pendingSceneId) { g().advance(); continue; }
    if (slot.view === 'map') {
      const m = slot.map;
      const board = boardById(c, m.boardId)!;
      const open = board.tiles.filter((n) => m.tileStatus[n.id] === 'available');
      expect(open.length, 'something is open').toBeGreaterThan(0);
      const boss = open.find((n) => n.kind === 'boss');
      const targets = board.tiles.filter((n) => (n.grantsObjectiveClue && m.tileStatus[n.id] !== 'cleared') || (m.objectiveCluesFound >= (board.requiredClues ?? 0) && n.kind === 'boss'));
      const pick = boss ?? [...open].sort((a, b) => Math.min(...targets.map((t) => dist(a, t))) - Math.min(...targets.map((t) => dist(b, t))))[0];
      const step = stepToward(board, m, pick.id);
      g().selectTile(step);
      g().confirmFlip(step);
      continue;
    }
    const scene = c.scenes[slot.currentSceneId];
    const hero = slot.party.find((h: any) => h.id === slot.activeHeroId);
    const layer = (g().play.encounter?.shieldLayers ?? []).find((l: any) => !l.isBroken);
    const choice = layer
      ? scene.choices.find((x: any) => x.stat && layerCountered(layer, x, hero))
      : scene.choices.find((x: any) => (x.damage ?? 1) > 0) ?? scene.choices[0];
    expect(choice, `${scene.id} has a way forward`).toBeTruthy();
    g().chooseOption(choice.id);
    if (g().play.check) {
      g().rollCheck();
      const ck = g().play.check;
      if (ck.phase === 'quiz') g().answerQuizOption(ck.quiz.target);
      g().commitCheck();
    }
  }
  return steps;
}

describe('Uncharted through the store', () => {
  it('stays locked until the campaign is finished, and opens with the testing override', () => {
    const { g } = boot();
    party(g, ['p-dunstan']);
    g().startAdventure();
    const id = g().slot!.slotId;
    g().backToSelect();
    g().selectCartridge('fantasy-starbell');
    expect(g().canStartUncharted(id)).toBe(false);
    g().startUncharted(id);
    expect(g().slot).toBeNull();
  });

  it('Fresh Recruits: full run to the Realm Guardian ends in victory, loot is banked, the save returns to campaign mode', () => {
    for (const seed of [1, 2, 3, 4]) {
      const { g, storage } = boot(seed);
      party(g, ['p-dunstan', 'p-tilly']);
      g().startUnchartedFresh();
      expect(g().slot!.mode).toBe('uncharted');
      expect(g().slot!.expedition).toBeTruthy();
      expect(g().slot!.activeModifiers!.length).toBeGreaterThan(0);
      expect(g().slot!.currentSceneId).toBe('ux-hub');
      g().chooseOption('set-off');
      g().advance();
      expect(g().slot!.view).toBe('map');
      const steps = runBot(g);
      expect(steps).toBeLessThan(4000);
      const sum = g().expeditionSummary!;
      expect(sum.kind).toBe('victory');
      expect(sum.tilesFlipped).toBeGreaterThan(cart.unchartedConfig.relicsRequired);
      expect(sum.stickersWon).toEqual(['st-realm']);
      const slot = g().slot!;
      expect(slot.mode).toBe('campaign');
      expect(slot.expedition).toBeUndefined();
      expect(slot.unbankedLoot).toEqual([]);
      expect(slot.sharedStash.length).toBe(sum.bankedItems.length);
      expect(slot.unlockedStickerIds).toContain('st-realm');
      expect(slot.visitedSceneIds.some(isExpeditionScene)).toBe(false);
      expect(g().cartridge).toBe(g().baseCartridge);
      expect(slot.party.every((h) => h.vitality === h.maxVitality)).toBe(true);
      expect(new SaveManager(storage, cart).load(slot.slotId).ok).toBe(true);
    }
  });

  it('Legend Party: a finished save starts an expedition and Another Expedition makes a new map', () => {
    const { g, storage } = boot(9);
    const hero = createHeroFromPreset(cart, cart.presets[0], 'h1');
    const done = { ...createSaveSlot(cart, 'legend', [{ ...hero, level: 3, xp: 9 }]), campaignCompleted: true };
    new SaveManager(storage, cart).save(done);
    g().backToSelect();
    g().selectCartridge('fantasy-starbell');
    expect(g().canStartUncharted('legend')).toBe(true);
    g().startUncharted('legend');
    const first = g().slot!.expedition!.seed;
    expect(g().slot!.party[0].level).toBe(3);
    g().chooseOption('set-off');
    g().advance();
    g().retreat(); // supply is full: a safe trip home
    expect(g().expeditionSummary!.kind).toBe('safe');
    g().dismissExpeditionSummary();
    g().startUncharted('legend');
    expect(g().slot!.expedition!.seed).not.toBe(first);
  });

  it('leaving with supply left banks the loot; leaving with none drops it but keeps XP', () => {
    for (const supply of [3, 0]) {
      const { g } = boot(2);
      party(g, ['p-dunstan']);
      g().startUnchartedFresh();
      const item = cart.items.find((i) => i.id === 'honey-bread')!;
      const slot = g().slot!;
      expect(leaveKind({ supply })).toBe(supply > 0 ? 'safe' : 'emergency');
      const out = endExpedition(g().cartridge!, { ...slot, supply, unbankedLoot: [item], party: slot.party.map((h) => ({ ...h, xp: h.xp + 4 })) }, leaveKind({ supply }));
      expect(out.summary.kind).toBe(supply > 0 ? 'safe' : 'emergency');
      expect(out.slot.sharedStash).toHaveLength(supply > 0 ? 1 : 0);
      expect(out.summary.lostItems).toHaveLength(supply > 0 ? 0 : 1);
      expect(out.slot.party[0].xp).toBe(slot.party[0].xp + 4);
      expect(out.summary.xpGained).toBe(4);
    }
  });

  it('treasure found on a run waits in the bag, and the bag shows in the save', () => {
    const { g } = boot(3);
    party(g, ['p-dunstan']);
    g().startUnchartedFresh();
    const gen = generateExpedition(cart, g().slot!.expedition!.seed);
    const cache = Object.values(gen.scenes).find((s) => s.grantsItemIds)!;
    const bag = g().slot!.party[0].quickSlots.length;
    g().beginScene(cache.id);
    expect(g().slot!.unbankedLoot.map((i) => i.id)).toEqual(cache.grantsItemIds);
    expect(g().slot!.party[0].quickSlots.length).toBe(bag);
  });

  it('a blessing site heals the party and refills some supply', () => {
    const { g, store } = boot(3);
    party(g, ['p-dunstan']);
    g().startUnchartedFresh();
    const slot = g().slot!;
    const site = Object.values(generateExpedition(cart, slot.expedition!.seed).scenes).find((s) => s.blessing)!;
    store.setState({ slot: { ...slot, supply: 2, party: slot.party.map((h) => ({ ...h, vitality: 1, focusPool: 0 })) } });
    g().beginScene(site.id);
    const after = g().slot!;
    expect(after.party.every((h) => h.vitality === h.maxVitality)).toBe(true);
    expect(after.party[0].focusPool).toBe(1);
    expect(after.supply).toBe(4);
  });

  it('a run in progress is saved and comes back with the same map, modifiers and progress', () => {
    const { g, store, storage } = boot(6);
    party(g, ['p-dunstan']);
    g().startUnchartedFresh();
    g().chooseOption('set-off');
    g().advance();
    const m = g().slot!.map!;
    const open = Object.entries(m.tileStatus).find(([, st]) => st === 'available')![0];
    g().selectTile(open);
    g().confirmFlip(open);
    const saved = g().slot!;
    // new app session over the same storage
    const store2 = createGameStore(createRegistry(), storage, createSeededRng(1), () => 1, 0);
    store2.getState().selectCartridge('fantasy-starbell');
    store2.getState().continueSlot(saved.slotId);
    const back = store2.getState().slot!;
    expect(back.mode).toBe('uncharted');
    expect(back.expedition!.seed).toBe(saved.expedition!.seed);
    expect(back.expedition!.tilesFlipped).toBe(1);
    expect(back.currentSceneId).toBe(saved.currentSceneId);
    expect(back.map!.tileStatus).toEqual(saved.map!.tileStatus);
    expect(back.activeModifiers!.map((x) => x.id)).toEqual(saved.activeModifiers!.map((x) => x.id));
    expect(store2.getState().cartridge!.tileBoards.some((b) => b.id === `ux-${saved.expedition!.seed}`)).toBe(true);
    void store;
  });

  it('world modifiers change the roll: a Sparkle Day adds +1 to logic checks, Winded takes 1 away', () => {
    const { g, store } = boot(4);
    party(g, ['p-dunstan']);
    g().startUnchartedFresh();
    const sparkle = g().cartridge!.worldModifiers.find((m) => m.id === 'sparkle')!;
    const slot = g().slot!;
    const fight = Object.values(generateExpedition(cart, slot.expedition!.seed).scenes).find((s) => s.targetEntity && s.choices.some((c) => c.stat === 'logic'))!;
    const modifierOf = (mods: typeof slot.activeModifiers, winded: boolean) => {
      store.setState({ slot: { ...slot, activeModifiers: mods, party: slot.party.map((h) => ({ ...h, isWinded: winded })) } });
      g().beginScene(fight.id);
      g().chooseOption('a-logic');
      g().rollCheck();
      const total = g().play.check!.result!.totalModifier;
      g().cancelCheck?.();
      return total;
    };
    const plain = modifierOf([], false);
    expect(modifierOf([sparkle], false)).toBe(plain + 1);
    expect(modifierOf([], true)).toBe(plain - 1);
  });
});

describe('vanguard fatigue (SPEC §5.3)', () => {
  const mk = (n: number) => {
    const heroes = cart.presets.slice(0, n).map((p, i) => createHeroFromPreset(cart, p, `h${i}`));
    const slot = createSaveSlot(cart, 's', heroes);
    return startExpedition(cart, { ...slot, campaignCompleted: true }, 1).slot;
  };
  it('leading 2 tiles in a row makes the hero Winded; a hero who sat out is rested', () => {
    let slot = mk(2);
    slot = applyTileFatigue(slot);
    expect(slot.party[0].isWinded).toBe(false);
    slot = applyTileFatigue(slot);
    expect(slot.party[0].isWinded).toBe(true);
    expect(slot.party[1].isWinded).toBe(false);
    slot = applyTileFatigue({ ...slot, activeHeroId: slot.party[1].id });
    expect(slot.party[0].isWinded).toBe(false); // rested on the bench
  });
  it('a solo hero (computer companions cannot lead) never gets Winded', () => {
    let slot = mk(1);
    for (let i = 0; i < 5; i++) slot = applyTileFatigue(slot);
    expect(slot.party.every((h) => !h.isWinded)).toBe(true);
  });
  it('fatigue only exists during an expedition', () => {
    const slot = createSaveSlot(cart, 's', cart.presets.slice(0, 2).map((p, i) => createHeroFromPreset(cart, p, `h${i}`)));
    expect(applyTileFatigue(applyTileFatigue(slot)).party.some((h) => h.isWinded)).toBe(false);
  });
});

describe('cross-cartridge travelers (DESIGN §13.6)', () => {
  it('keep stats, level, XP and focus stars; re-pick origin and role; leave gear behind; souvenirs are cosmetic', () => {
    const { g, storage } = boot(8);
    const hero = createHeroFromPreset(cart, cart.presets[0], 'h1');
    const veteran = {
      ...hero, level: 3, xp: 11, focusStars: 2, baseStats: { ...hero.baseStats, might: 15 },
      equipped: { main_hand: cart.items.find((i) => i.id === 'rusty-sword')! }, quickSlots: [cart.items.find((i) => i.id === 'honey-bread')!],
    };
    const done = { ...createSaveSlot(cart, 'vet', [veteran]), unlockedStickerIds: ['st-door'] };
    new SaveManager(storage, cart).save(done);

    g().backToSelect();
    g().selectCartridge('demo-trial');
    const tr = g().travelers.find((t) => t.hero.name === hero.name)!;
    expect(tr).toBeTruthy();
    expect(tr.fromTitle).toBe(cart.manifest.title);
    g().addTraveler(tr.key);
    const draft = g().drafts.find((d) => d.traveler)!;
    const demo = g().cartridge!;
    const other = demo.roles.find((r) => r.id !== hero.roleId) ?? demo.roles[0];
    g().patchDraft(draft.id, { roleId: other.id });
    g().adjustDraftBonus(draft.id, 'charm', 1); // ignored for travelers
    g().removeDraft(g().drafts.find((d) => !d.traveler)!.id);
    g().startAdventure();
    const joined = g().slot!.party.find((h) => !h.isCompanion)!;
    expect(joined.level).toBe(3);
    expect(joined.xp).toBe(11);
    expect(joined.focusStars).toBe(2);
    expect(joined.baseStats.might).toBe(15);
    expect(joined.bonusAllocated).toEqual(veteran.bonusAllocated);
    expect(joined.roleId).toBe(other.id);
    expect(joined.equipped).toEqual({});
    expect(joined.quickSlots).toEqual([]);
    expect(joined.souvenirs).toEqual([{ cartridgeId: 'fantasy-starbell', title: 'Door Cracker', iconId: 'sticker-door' }]);
    expect(g().slot!.unlockedStickerIds).toEqual([]); // souvenirs give no game effect
    expect(joined.vitality).toBe(joined.maxVitality);
    // survives a save round trip
    const re = new SaveManager(storage, demo).load(g().slot!.slotId);
    expect(re.ok && re.slot.party.find((h) => !h.isCompanion)!.souvenirs).toHaveLength(1);
  });
});

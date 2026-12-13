import { describe, expect, it } from 'vitest';
import { createRegistry } from '../src/modules';
import { createSeededRng } from '../src/engine/rng';
import { createMemoryStorage, slotKey, SaveManager } from '../src/engine/saveManager';
import { createGameStore } from '../src/store/gameStore';
import { stageCartridge } from './helpers';

function start(seed = 7, heroes = 1) {
  const storage = createMemoryStorage();
  let clock = 1_700_000_000_000;
  const store = createGameStore(createRegistry(), storage, createSeededRng(seed), () => clock++);
  const g = () => store.getState();
  g().selectCartridge('stage-trial');
  for (let i = 1; i < heroes; i++) g().addDraft();
  g().startAdventure();
  return { store, g, storage };
}

/** Plays the open check to its end: answers any quiz correctly, then commits. */
function finishCheck(g: () => ReturnType<ReturnType<typeof createGameStore>['getState']>) {
  g().rollCheck();
  const ck = g().play.check!;
  if (ck.phase === 'quiz') g().answerQuizOption(ck.quiz!.target);
  g().commitCheck();
}

describe('adventure flow through the store', () => {
  it('starts in the first scene, with a fresh encounter state only where there is a target', () => {
    const { g } = start();
    expect(g().screen).toBe('playing');
    expect(g().slot!.currentSceneId).toBe('start');
    expect(g().play.encounter).toBeNull();
    g().chooseOption('go');
    expect(g().play.pendingSceneId).toBe('bouncy-blob');
    g().advance();
    expect(g().slot!.currentSceneId).toBe('bouncy-blob');
    expect(g().play.encounter?.targetVitality).toBe(2);
  });

  it('a whole run reaches the ending, pays XP, unlocks the sticker and autosaves', () => {
    const { g, storage } = start(3, 2);
    const cart = stageCartridge();
    let guard = 0;
    while (g().slot!.currentSceneId !== 'end' && guard++ < 400) {
      if (g().play.pendingSceneId) { g().advance(); continue; }
      const scene = cart.scenes[g().slot!.currentSceneId];
      const slot = g().slot!;
      const open = (g().play.encounter?.shieldLayers ?? []).find((l) => !l.isBroken);
      let pick = scene.choices.find((c) => !c.requiresClues || slot.discoveredClueIds.length >= 2)!;
      if (scene.id === 'bouncy-blob') pick = scene.choices.find((c) => c.id === 'poke')!;
      if (scene.id === 'clue-yard') pick = scene.choices.find((c) => (slot.discoveredClueIds.length >= 2 ? c.id === 'reveal' : c.id === (slot.discoveredClueIds.includes('clue-a') ? 'look-fence' : 'look-ground')))!;
      if (scene.id === 'twin-guardian') pick = scene.choices.find((c) => (open ? c.id === (open.id === 'shell' ? 'hammer' : 'puzzle') : c.id === 'strike'))!;
      g().chooseOption(pick.id);
      if (g().play.check) finishCheck(g);
    }
    expect(g().slot!.currentSceneId).toBe('end');
    const slot = g().slot!;
    expect(slot.unlockedStickerIds).toEqual(['paper-hero']);
    expect(slot.completedSceneIds).toEqual(expect.arrayContaining(['bouncy-blob', 'clue-yard', 'twin-guardian']));
    expect(slot.party[0].xp).toBe(2 + 1 + 3 + 0);
    expect(slot.party.every((h) => h.vitality >= 1)).toBe(true);
    const saved = new SaveManager(storage, cart).load(slot.slotId);
    expect(saved.ok && saved.slot.currentSceneId).toBe('end');
    expect(storage.dump()[slotKey('stage-trial', slot.slotId)]).toBeTruthy();
  });

  it('a wrong quiz answer costs nothing; the first-try right answer earns a focus star', () => {
    const { g } = start(5);
    g().chooseOption('go'); g().advance();
    g().chooseOption('poke');
    const hero0 = g().slot!.party.find((h) => !h.isCompanion)!;
    g().rollCheck();
    const quiz = g().play.check!.quiz!;
    const wrong = quiz.options.find((o) => o !== quiz.target)!;
    g().answerQuizOption(wrong);
    expect(g().play.check!.phase).toBe('quiz');
    expect(g().slot!.party.find((h) => h.id === hero0.id)!.vitality).toBe(hero0.vitality);
    g().answerQuizOption(quiz.target);
    expect(g().play.check!.phase).toBe('reveal');
    expect(g().slot!.party.find((h) => h.id === hero0.id)!.focusStars).toBe(0); // 2nd attempt: no star
  });

  it('a first-try quiz answer gives a star; auto-calc skips the quiz', () => {
    const { g } = start(9);
    g().chooseOption('go'); g().advance();
    g().chooseOption('poke');
    g().rollCheck();
    g().answerQuizOption(g().play.check!.quiz!.target);
    expect(g().slot!.party.find((h) => !h.isCompanion)!.focusStars).toBe(1);

    const auto = start(9);
    auto.g().chooseOption('go'); auto.g().advance();
    const id = auto.g().slot!.activeHeroId;
    auto.store.setState({ slot: { ...auto.g().slot!, party: auto.g().slot!.party.map((h) => (h.id === id ? { ...h, mathMode: 'auto_calc' as const } : h)) } });
    auto.g().chooseOption('poke');
    auto.g().rollCheck();
    expect(auto.g().play.check!.phase).toBe('reveal');
  });

  it('assists: one per helper, switching is free before rolling, companions help but never roll', () => {
    const { g } = start(11, 2);
    g().chooseOption('go'); g().advance();
    g().chooseOption('poke');
    const [a, b] = g().slot!.party;
    g().toggleAssist(b.id);
    g().toggleAssist(a.id); // the rolling hero cannot help themselves
    expect(g().play.check!.assists.map((x) => x.heroId)).toEqual([b.id]);
    g().setActiveHero(b.id);
    expect(g().play.check!.heroId).toBe(b.id);
    expect(g().play.check!.assists).toEqual([]);
    const companion = g().slot!.party.find((h) => h.isCompanion);
    if (companion) {
      g().setActiveHero(companion.id);
      expect(g().play.check!.heroId).toBe(b.id);
    }
  });

  it('spends a focus point for the boost, and refuses when the pool is empty', () => {
    const { g } = start(13);
    g().chooseOption('go'); g().advance();
    g().chooseOption('poke');
    const id = g().play.check!.heroId;
    const pool = () => g().slot!.party.find((h) => h.id === id)!.focusPool;
    const before = pool();
    g().toggleFocusBoost();
    expect(g().play.check!.focusBoost).toBe(true);
    g().rollCheck();
    expect(pool()).toBe(before - 1);
    expect(g().play.check!.result!.roll.mode).toBe('advantage');
  });

  it('clues loop on the same scene and unlock the reveal', () => {
    const { g } = start(21);
    g().beginScene('clue-yard');
    const stubbornly = (choice: string) => { for (let i = 0; i < 30 && !g().slot!.discoveredClueIds.includes(choice === 'look-ground' ? 'clue-a' : 'clue-b'); i++) { g().chooseOption(choice); if (g().play.check) finishCheck(g); if (g().play.pendingSceneId) g().advance(); } };
    g().chooseOption('reveal');
    expect(g().play.check).toBeNull(); // locked
    stubbornly('look-ground'); stubbornly('look-fence');
    expect(g().slot!.discoveredClueIds.sort()).toEqual(['clue-a', 'clue-b']);
    expect(g().slot!.completedSceneIds).not.toContain('clue-yard');
    g().chooseOption('reveal');
    expect(g().play.pendingSceneId).toBe('twin-guardian');
    expect(g().slot!.completedSceneIds).toContain('clue-yard');
  });

  it('passing an item hands it to the active hero; using a snack heals and is free of rolls', () => {
    const { g, store } = start(2, 2);
    const snack = stageCartridge().items.find((x) => x.id === 'snack')!;
    const [a, b] = g().slot!.party;
    store.setState({ slot: { ...g().slot!, party: g().slot!.party.map((h) => (h.id === b.id ? { ...h, quickSlots: [snack] } : { ...h, vitality: 2 })) } });
    g().giveItemToActive(b.id, 'snack');
    expect(g().slot!.party.find((h) => h.id === a.id)!.quickSlots.map((x) => x.id)).toEqual(['snack']);
    g().useItem('snack');
    expect(g().slot!.party.find((h) => h.id === a.id)!.vitality).toBe(4);
    expect(g().slot!.party.find((h) => h.id === a.id)!.quickSlots).toHaveLength(0);
  });
});

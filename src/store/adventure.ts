import { completeScene, enterScene, isEnding, levelUpAtHub, useConsumable } from '../engine/adventure';
import { applyTileFatigue, endExpedition, leaveKind } from '../engine/expeditionEngine';
import {
  addAssist, answerQuiz, applyQuizReward, applyVitalityCost, computeCheckBreakdown, finishCheck, freeReroll,
  passItem, quizForCheck, rollD20, spendFocus, type Assist, type CheckBreakdown, type CheckResult, type MathQuiz,
  type QuizState,
} from '../engine/diceEngine';
import { choiceAvailability, discoverClue } from "../engine/clues";
import {
  boardById, flipCostOf, finishCurrentNode, isSelectable, reachableCamps, resolveTransition, spendSupply, supplyIsEmpty, syncMapToScene, travelTo,
} from '../engine/mapEngine';
import { resolveChoice, resetAssists, startEncounter, type ChoiceResolution } from '../engine/encounterEngine';
import type { Rng } from '../engine/rng';
import type { ChoiceSpec, EncounterState, ExpeditionSummary, HeroInstance, SaveSlotState, SceneSpec, StoryCartridge, UniversalStatKey, VfxSpec } from '../types/engine';
import { MAP_EXIT, type PuppetMotionId } from '../types/engine';

/** One thing the stage should play. The store emits them; the stage animates them (DESIGN §2 "stage only plays"). */
export type StageEvent =
  | { kind: 'motion'; who: 'hero' | 'target'; motion: PuppetMotionId }
  | { kind: 'vfx'; spec: VfxSpec; from: 'hero' | 'target' | 'stage'; to: 'hero' | 'target' | 'stage' }
  | { kind: 'float'; who: 'hero' | 'target'; text: string; tone: 'good' | 'bad' | 'info' }
  | { kind: 'sfx'; name: 'roll' | 'hit' | 'miss' | 'shield' | 'win' | 'tap' | 'wrong' | 'critical' };

/** Where the player is inside one check. */
export type CheckPhase = 'prepare' | 'quiz' | 'reveal';

export interface CheckSession {
  choiceId: string;
  heroId: string;
  assists: Assist[];
  focusBoost: boolean;
  phase: CheckPhase;
  /** Set once rolled. */
  result: CheckResult | null;
  breakdown: CheckBreakdown | null;
  quiz: MathQuiz | null;
  quizState: QuizState;
  /** Wrong quiz answers, so the UI can shake them. */
  wrongAnswers: number[];
  rerolled: boolean;
}

export interface Outcome {
  /** Incremented per outcome so the UI can re-announce identical text. */
  seq: number;
  choiceId: string;
  heroName: string;
  result: CheckResult | null;
  effect: ChoiceResolution['effect'];
  vitalityLost: number;
  xpGained: number;
  clueGranted: boolean;
}

export interface PlayState {
  encounter: EncounterState | null;
  check: CheckSession | null;
  outcome: Outcome | null;
  /** Latest batch of stage events; `seq` changes whenever a new batch is emitted. */
  fx: { seq: number; events: StageEvent[] };
  /** Reason the last tap did nothing (shown softly), e.g. a full backpack. */
  notice: string | null;
  /** The current scene has been left for the next one only after the player taps Next. */
  pendingSceneId: string | null;
}

export const emptyPlay = (): PlayState => ({
  encounter: null, check: null, outcome: null, fx: { seq: 0, events: [] }, notice: null, pendingSceneId: null,
});

type Get = () => { cartridge: StoryCartridge | null; baseCartridge: StoryCartridge | null; slot: SaveSlotState | null; play: PlayState; travelingTo: string | null };
type Set = (p: { cartridge?: StoryCartridge | null; expeditionSummary?: ExpeditionSummary | null; slot?: SaveSlotState; play?: PlayState; screen?: 'select' | 'party' | 'playing'; selectedNodeId?: string | null; travelingTo?: string | null }) => void;

export interface AdventureActions {
  beginScene(sceneId?: string): void;
  tapHotspot(hotspotId: string): void;
  setActiveHero(heroId: string): void;
  toggleAssist(heroId: string): void;
  toggleFocusBoost(): void;
  chooseOption(choiceId: string): void;
  cancelCheck(): void;
  rollCheck(): void;
  answerQuizOption(n: number): void;
  freeRerollCheck(): void;
  commitCheck(): void;
  advance(): void;
  giveItemToActive(fromHeroId: string, itemId: string): void;
  useItem(itemId: string): void;
  restartFromHub(): void;
  /** DESIGN §12.5, MAP_VIEW: first tap focuses a node and shows the Storyteller banner. Only pickable nodes can be focused. */
  selectNode(nodeId: string): void;
  /** MAP_VIEW second tap ("Explore" / "Flip Tile"): moves the token, flips the tile (grid) and opens the scene. */
  confirmTravel(nodeId: string): void;
  /** Route map: walk to the nearest camp the party may revisit. */
  goToCamp(): void;
  /** Grid map: Early Retreat. Banks the loot and returns to the last camp. */
  retreat(): void;
  /** DESIGN §5: at a safe hub, take one earned level and put the stat point on `stat`. */
  levelUpHero(heroId: string, stat: UniversalStatKey): void;
}

export function createAdventureActions(
  get: Get, set: Set, rng: Rng, persist: (slot: SaveSlotState) => void, travelDelayMs = 450,
): AdventureActions {
  let fxSeq = 0;
  let outcomeSeq = 0;
  const emit = (play: PlayState, events: StageEvent[]): PlayState => ({ ...play, fx: { seq: ++fxSeq, events } });
  const ctx = () => {
    const { cartridge, slot, play } = get();
    if (!cartridge || !slot) return null;
    const scene = cartridge.scenes[slot.currentSceneId];
    return scene ? { cartridge, slot, play, scene } : null;
  };
  const hero = (slot: SaveSlotState, id: string) => slot.party.find((h) => h.id === id);
  const patchHero = (slot: SaveSlotState, h: HeroInstance): SaveSlotState => ({ ...slot, party: slot.party.map((x) => (x.id === h.id ? h : x)) });

  const actions: AdventureActions = {
    beginScene(sceneId) {
      const c = ctx();
      const base = get();
      if (!base.cartridge || !base.slot) return;
      const target = sceneId ?? base.slot.currentSceneId;
      let slot = enterScene(base.cartridge, base.slot, target);
      slot = syncMapToScene(base.cartridge, slot, slot.currentSceneId);
      const scene = base.cartridge.scenes[slot.currentSceneId];
      // DESIGN §12.5: a hub scene opened from a map is CAMP_VIEW; every other scene is ENCOUNTER_VIEW.
      slot = { ...slot, view: slot.map && scene?.isHubCheckpoint ? 'camp' : 'encounter' };
      persist(slot);
      void c;
      set({ selectedNodeId: null, travelingTo: null, slot, play: { ...emptyPlay(), encounter: scene ? startEncounter(scene) : null, fx: { seq: ++fxSeq, events: [{ kind: 'sfx', name: 'tap' }] } } });
    },

    tapHotspot(hotspotId) {
      const c = ctx();
      const spot = c?.scene.hotspots.find((h) => h.id === hotspotId);
      if (!c || !spot) return;
      set({
        play: emit(c.play, [
          { kind: 'motion', who: 'hero', motion: spot.motion },
          { kind: 'vfx', spec: spot.vfx, from: 'stage', to: 'stage' },
          { kind: 'sfx', name: 'tap' },
        ]),
      });
    },

    setActiveHero(heroId) {
      const c = ctx();
      const h = c && hero(c.slot, heroId);
      if (!c || !h || h.isCompanion || c.play.check?.phase === 'reveal' || c.play.check?.phase === 'quiz') return;
      const slot = { ...c.slot, activeHeroId: heroId };
      // Switching heroes before rolling resets the assists: the new hero cannot assist themselves.
      const check = c.play.check ? { ...c.play.check, heroId, assists: c.play.check.assists.filter((a) => a.heroId !== heroId) } : null;
      set({ slot, play: { ...c.play, check, notice: null } });
    },

    toggleAssist(heroId) {
      const c = ctx();
      const ck = c?.play.check;
      if (!c || !ck || ck.phase !== 'prepare') return;
      const helper = hero(c.slot, heroId);
      if (!helper) return;
      const existing = ck.assists.find((a) => a.heroId === heroId);
      let assists: Assist[];
      if (existing) assists = ck.assists.filter((a) => a.heroId !== heroId);
      else {
        const r = addAssist(ck.assists, ck.heroId, helper);
        if (!r.ok) return;
        assists = r.assists;
      }
      set({ play: { ...c.play, check: { ...ck, assists } } });
    },

    toggleFocusBoost() {
      const c = ctx();
      const ck = c?.play.check;
      if (!c || !ck || ck.phase !== 'prepare') return;
      const h = hero(c.slot, ck.heroId);
      if (!h || (!ck.focusBoost && h.focusPool < 1)) return;
      set({ play: { ...c.play, check: { ...ck, focusBoost: !ck.focusBoost } } });
    },

    chooseOption(choiceId) {
      const c = ctx();
      if (!c || c.play.check || c.play.pendingSceneId) return;
      const choice = c.scene.choices.find((x) => x.id === choiceId);
      if (!choice) return;
      const avail = choiceAvailability(choice, c.scene, c.slot.discoveredClueIds);
      if (!avail.available) return;
      if (!choice.stat) {
        // Pure story choice: no roll (SPEC §6.1).
        finish(c.cartridge, c.slot, c.scene, choice, hero(c.slot, c.slot.activeHeroId)!, null, c.play);
        return;
      }
      set({
        play: {
          ...c.play, notice: null,
          check: { choiceId, heroId: c.slot.activeHeroId, assists: [], focusBoost: false, phase: 'prepare', result: null, breakdown: null, quiz: null, quizState: { attempts: 0, solved: false }, wrongAnswers: [], rerolled: false },
        },
      });
    },

    cancelCheck() {
      const c = ctx();
      if (!c || !c.play.check || c.play.check.phase !== 'prepare') return;
      set({ play: { ...c.play, check: null } });
    },

    rollCheck() {
      const c = ctx();
      const ck = c?.play.check;
      if (!c || !ck || ck.phase !== 'prepare') return;
      const choice = c.scene.choices.find((x) => x.id === ck.choiceId)!;
      let h = hero(c.slot, ck.heroId)!;
      let slot = c.slot;
      if (ck.focusBoost) {
        const spent = spendFocus(h);
        if (!spent) return;
        h = spent;
        slot = patchHero(slot, h);
      }
      const board = slot.map && boardById(c.cartridge, slot.map.boardId);
      const input = {
        hero: h, stat: choice.stat!, dc: choice.dc ?? 11, choiceTags: choice.tags ?? [], assists: ck.assists, focusBoost: ck.focusBoost,
        supplyEmpty: supplyIsEmpty(board || undefined, slot),
        worldModifiers: slot.expedition ? slot.activeModifiers : undefined,
      };
      const breakdown = computeCheckBreakdown(input);
      const result = finishCheck(rollD20(rng, breakdown.mode), breakdown, input.dc);
      const useQuiz = h.mathMode === 'math_quiz';
      const quiz = useQuiz ? quizForCheck(rng, result) : null;
      const next: CheckSession = { ...ck, phase: useQuiz ? 'quiz' : 'reveal', result, breakdown, quiz };
      set({ slot, play: emit({ ...c.play, check: next }, [{ kind: 'sfx', name: 'roll' }]) });
    },

    answerQuizOption(n) {
      const c = ctx();
      const ck = c?.play.check;
      if (!c || !ck || ck.phase !== 'quiz' || !ck.quiz) return;
      const r = answerQuiz(ck.quiz, ck.quizState, n);
      if (!r.correct) {
        set({ play: emit({ ...c.play, check: { ...ck, quizState: r.state, wrongAnswers: [...ck.wrongAnswers, n] } }, [{ kind: 'sfx', name: 'wrong' }]) });
        return;
      }
      const slot = patchHero(c.slot, applyQuizReward(hero(c.slot, ck.heroId)!, r.firstTry));
      set({ slot, play: emit({ ...c.play, check: { ...ck, quizState: r.state, phase: 'reveal' } }, [{ kind: 'sfx', name: 'tap' }]) });
    },

    freeRerollCheck() {
      const c = ctx();
      const ck = c?.play.check;
      if (!c || !ck || ck.phase !== 'reveal' || !ck.result || ck.rerolled) return;
      const out = freeReroll(rng, hero(c.slot, ck.heroId)!, ck.result);
      if (!out) return;
      set({
        slot: patchHero(c.slot, out.hero),
        play: emit({ ...c.play, check: { ...ck, result: out.result, rerolled: true } }, [{ kind: 'sfx', name: 'roll' }]),
      });
    },

    commitCheck() {
      const c = ctx();
      const ck = c?.play.check;
      if (!c || !ck || ck.phase !== 'reveal' || !ck.result) return;
      const choice = c.scene.choices.find((x) => x.id === ck.choiceId)!;
      finish(c.cartridge, c.slot, c.scene, choice, hero(c.slot, ck.heroId)!, ck.result, { ...c.play, check: null });
    },

    advance() {
      const c = ctx();
      const next = c?.play.pendingSceneId;
      if (!c || !next) return;
      if (resolveTransition(c.cartridge, c.slot, next).kind === 'stay') return actions.beginScene(next);
      // DESIGN §12.2: the node is done. Mark it cleared, open its neighbours, pay region bonuses, show the map.
      const wasGuardian = !!c.slot.expedition && !!c.slot.map && boardById(c.cartridge, c.slot.map.boardId)?.nodes.find((n) => n.id === c.slot.map!.partyCurrentNodeId)?.kind === 'boss';
      const fin = finishCurrentNode(c.cartridge, c.slot);
      if (wasGuardian) return finishExpedition(fin.slot, 'victory');
      const slot: SaveSlotState = { ...fin.slot, view: 'map' };
      persist(slot);
      const events: StageEvent[] = fin.newRegionIds.length ? [{ kind: 'sfx', name: 'win' }] : [{ kind: 'sfx', name: 'tap' }];
      set({ slot, selectedNodeId: null, travelingTo: null, play: emit(emptyPlay(), events) });
    },

    selectNode(nodeId) {
      const base = get();
      const { cartridge, slot } = base;
      if (!cartridge || !slot?.map || base.travelingTo) return;
      const board = boardById(cartridge, slot.map.boardId);
      if (!board || !isSelectable(board, slot.map, nodeId)) return;
      set({ selectedNodeId: nodeId });
    },

    confirmTravel(nodeId) {
      const base = get();
      const { cartridge, slot } = base;
      if (!cartridge || !slot?.map || base.travelingTo) return;
      const board = boardById(cartridge, slot.map.boardId);
      const res = board && travelTo(board, slot.map, nodeId);
      if (!board || !res) return;
      let next: SaveSlotState = { ...slot, map: res.save };
      if (res.flipped) next = { ...next, supply: spendSupply(next.supply, flipCostOf(board)) };
      // DESIGN §13.4: every flipped tile counts for the run summary and tires the hero who led it.
      if (res.flipped && next.expedition) next = applyTileFatigue({ ...next, expedition: { ...next.expedition, tilesFlipped: next.expedition.tilesFlipped + 1 } });
      // An empty tile (nothing to play) is cleared by arriving on it.
      const fin = res.clearedNow ? finishCurrentNode(cartridge, next) : null;
      if (fin) next = fin.slot;
      persist(next);
      const sceneId = res.sceneId;
      if (!sceneId) return set({ slot: next, selectedNodeId: null, travelingTo: null, play: emit(base.play, [{ kind: 'sfx', name: fin?.newRegionIds.length ? 'win' : 'tap' }]) });
      // The token glides first; the scene opens when it arrives.
      const go = () => {
        if (get().travelingTo !== nodeId) return;
        actions.beginScene(sceneId);
      };
      set({ slot: next, selectedNodeId: nodeId, travelingTo: nodeId });
      if (travelDelayMs <= 0) go();
      else setTimeout(go, travelDelayMs);
    },

    goToCamp() {
      const { cartridge, slot } = get();
      if (!cartridge || !slot?.map) return;
      const board = boardById(cartridge, slot.map.boardId);
      const camp = board && reachableCamps(board, slot.map)[0];
      if (camp) actions.confirmTravel(camp.id);
    },

    retreat() {
      const { cartridge, slot } = get();
      if (!cartridge || !slot) return;
      // DESIGN §13.5: leaving an expedition is a safe trip home while supply lasts, an emergency retreat once it is gone.
      if (slot.expedition) return finishExpedition(slot, leaveKind(slot));
      const banked: SaveSlotState = { ...slot, sharedStash: [...slot.sharedStash, ...slot.unbankedLoot], unbankedLoot: [] };
      persist(banked);
      set({ slot: banked });
      actions.beginScene(banked.lastHubSceneId);
    },

    giveItemToActive(fromHeroId, itemId) {
      const c = ctx();
      if (!c || c.play.check) return;
      const r = passItem(c.slot, fromHeroId, c.slot.activeHeroId, itemId);
      if (!r.ok) return set({ play: { ...c.play, notice: r.reason === 'target_full' ? 'full' : null } });
      const slot = { ...c.slot, ...r.state };
      persist(slot);
      set({ slot, play: emit({ ...c.play, notice: null }, [{ kind: 'sfx', name: 'tap' }]) });
    },

    useItem(itemId) {
      const c = ctx();
      if (!c || c.play.check) return;
      const used = useConsumable(hero(c.slot, c.slot.activeHeroId)!, itemId);
      if (!used) return;
      const eaten = hero(c.slot, c.slot.activeHeroId)!.quickSlots.find((i) => i.id === itemId);
      let slot = patchHero(c.slot, used);
      if (slot.expedition && eaten?.restoresSupply) slot = { ...slot, supply: Math.min(slot.maxSupply, slot.supply + eaten.restoresSupply) };
      persist(slot);
      set({ slot, play: emit(c.play, [{ kind: 'vfx', spec: { preset: 'radial_burst', colorHex: '#6bd18b' }, from: 'hero', to: 'hero' }, { kind: 'sfx', name: 'win' }]) });
    },

    levelUpHero(heroId, stat) {
      const c = ctx();
      if (!c || c.play.check) return;
      const slot = levelUpAtHub(c.cartridge, c.slot, heroId, stat);
      if (slot === c.slot) return;
      persist(slot);
      set({ slot, play: emit(c.play, [{ kind: 'vfx', spec: { preset: 'radial_burst', colorHex: '#ffd34e', iconId: 'star' }, from: 'hero', to: 'hero' }, { kind: 'sfx', name: 'win' }]) });
    },

    restartFromHub() {
      const base = get();
      if (!base.slot) return;
      actions.beginScene(base.slot.lastHubSceneId);
    },
  };

  /** Ends the run: loot is banked or lost, the save goes back to campaign mode and the summary is shown. */
  function finishExpedition(slotIn: SaveSlotState, kind: ExpeditionSummary['kind']) {
    const { cartridge, baseCartridge } = get();
    if (!cartridge || !slotIn.expedition) return;
    const { slot, summary } = endExpedition(cartridge, slotIn, kind);
    persist(slot);
    set({ cartridge: baseCartridge ?? cartridge, slot, expeditionSummary: summary, selectedNodeId: null, travelingTo: null, play: emit(emptyPlay(), [{ kind: 'sfx', name: kind === 'emergency' ? 'tap' : 'win' }]) });
  }

  /** Applies a finished check (or story choice) to encounter, hero, save, and queues the stage events. */
  function finish(
    cartridge: StoryCartridge, slotIn: SaveSlotState, scene: SceneSpec, choice: ChoiceSpec,
    actor: HeroInstance, result: CheckResult | null, play: PlayState,
  ) {
    const res = resolveChoice(play.encounter, choice, actor, result);
    let slot = slotIn;
    const events: StageEvent[] = [];
    const hit = res.effect.kind === 'target_hit' || res.effect.kind === 'shield_hit';

    // Hero acts first, then the target answers.
    events.push({ kind: 'motion', who: 'hero', motion: choice.motion });
    if (result?.miracleTriumph) events.push({ kind: 'float', who: 'hero', text: '★', tone: 'good' }, { kind: 'sfx', name: 'critical' });
    if (result?.sillyMishap) events.push({ kind: 'motion', who: 'hero', motion: 'stumble' }, { kind: 'float', who: 'hero', text: '?!', tone: 'info' });
    if (!result || result.success) {
      events.push({ kind: 'vfx', spec: choice.vfx, from: 'hero', to: play.encounter ? 'target' : 'stage' });
      if (res.effect.kind === 'deflected') events.push({ kind: 'motion', who: 'target', motion: 'shield_up' }, { kind: 'float', who: 'target', text: '?', tone: 'info' }, { kind: 'sfx', name: 'shield' });
      else if (hit) events.push({ kind: 'float', who: 'target', text: `-${res.damageDealt}`, tone: 'good' }, { kind: 'sfx', name: res.effect.kind === 'shield_hit' ? 'shield' : 'hit' });
      if (res.effect.kind === 'target_hit' && res.effect.defeated) events.push({ kind: 'motion', who: 'hero', motion: 'celebrate' }, { kind: 'sfx', name: 'win' });
    } else {
      events.push({ kind: 'motion', who: 'target', motion: 'lunge' }, { kind: 'float', who: 'hero', text: res.heroVitalityCost ? `-${res.heroVitalityCost}` : '…', tone: 'bad' }, { kind: 'sfx', name: 'miss' });
    }

    if (res.heroVitalityCost > 0) slot = patchHero(slot, applyVitalityCost(hero(slot, actor.id)!, res.heroVitalityCost));
    let clueGranted = false;
    if (res.grantsClueId && !slot.discoveredClueIds.includes(res.grantsClueId)) {
      slot = { ...slot, discoveredClueIds: discoverClue(slot.discoveredClueIds, res.grantsClueId) };
      clueGranted = true;
    }
    let xpGained = 0;
    // A choice that loops back to its own scene (collecting clues) does not finish the scene.
    if (res.completed && res.nextSceneId !== scene.id) {
      const done = completeScene(slot, scene);
      slot = done.slot;
      xpGained = done.xpGained;
    }
    const encounter = resetAssists(res.state);
    const outcome: Outcome = {
      seq: ++outcomeSeq, choiceId: choice.id, heroName: actor.name, result, effect: res.effect,
      vitalityLost: res.heroVitalityCost, xpGained, clueGranted,
    };
    persist(slot);
    // Leaving for another scene waits for the player's Next tap so the result can be read (and shown on stage).
    const pendingSceneId = res.nextSceneId && (res.nextSceneId === MAP_EXIT || cartridge.scenes[res.nextSceneId]) ? res.nextSceneId : null;
    set({ slot, play: emit({ ...play, encounter, outcome, check: null, notice: null, pendingSceneId }, events) });
  }

  return actions;
}

export { isEnding };

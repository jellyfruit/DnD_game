import type {
  HeroInstance,
  ItemDefinition,
  UniversalStatKey,
  WorldModifierSpec,
} from '../types/engine';
import { randInt, shuffle, type Rng } from './rng';

// ───────────── Modifiers (DESIGN §1, SPEC §3.3) ─────────────

export const STAT_KEYS: readonly UniversalStatKey[] = [
  'might',
  'agility',
  'grit',
  'logic',
  'sense',
  'charm',
];

/** floor((score - 10) / 2): 8–9 → −1, 10–11 → 0, … 18 → +4. */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** Base score plus any bonus points allocated to it. */
export function finalStat(hero: Pick<HeroInstance, 'baseStats' | 'bonusAllocated'>, stat: UniversalStatKey): number {
  return hero.baseStats[stat] + (hero.bonusAllocated[stat] ?? 0);
}

/** Difficulty stars shown on a choice button: DC ≤ 9 ★, 10–13 ★★, ≥ 14 ★★★. */
export function difficultyStars(dc: number): 1 | 2 | 3 {
  if (dc <= 9) return 1;
  if (dc <= 13) return 2;
  return 3;
}

/** Sum of equipped-item bonuses for one stat (DESIGN §1: added directly to the modifier). */
export function equipmentBonus(hero: Pick<HeroInstance, 'equipped'>, stat: UniversalStatKey): number {
  const slots = [hero.equipped.main_hand, hero.equipped.off_hand, hero.equipped.trinket];
  return slots.reduce((sum, item) => sum + (item?.statBonuses?.[stat] ?? 0), 0);
}

// ───────────── Rolling d20 ─────────────

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

export interface D20Roll {
  mode: RollMode;
  /** All dice rolled: one for normal, two for advantage / disadvantage. */
  dice: number[];
  /** The die that counts (higher for advantage, lower for disadvantage). */
  kept: number;
  /** Index into `dice` of the die to highlight. */
  keptIndex: number;
}

export function rollD20(rng: Rng, mode: RollMode = 'normal'): D20Roll {
  const first = randInt(rng, 1, 20);
  if (mode === 'normal') return { mode, dice: [first], kept: first, keptIndex: 0 };
  const second = randInt(rng, 1, 20);
  const dice = [first, second];
  const useHigher = mode === 'advantage';
  const keptIndex = (second > first) === useHigher ? 1 : 0;
  // Equal dice: keep the first.
  const idx = first === second ? 0 : keptIndex;
  return { mode, dice, kept: dice[idx], keptIndex: idx };
}

/** Advantage and Disadvantage cancel each other out (5e rule). */
export function combineRollMode(hasAdvantage: boolean, hasDisadvantage: boolean): RollMode {
  if (hasAdvantage === hasDisadvantage) return 'normal';
  return hasAdvantage ? 'advantage' : 'disadvantage';
}

// ───────────── Assists (DESIGN §3) ─────────────

export type AssistKind = 'bonus' | 'advantage';

export interface Assist {
  heroId: string;
  kind: AssistKind;
}

export const ASSIST_BONUS = 1;
export const ASSIST_BONUS_CAP = 2;

export type AssistRejection = 'same_hero' | 'already_assisted';

/**
 * Adds an assist from `assister` to the hero making the check.
 * Each non-active hero may assist at most once per check. Companions may assist.
 */
export function addAssist(
  assists: readonly Assist[],
  activeHeroId: string,
  assister: Pick<HeroInstance, 'id'>,
  kind: AssistKind = 'bonus',
): { ok: true; assists: Assist[] } | { ok: false; reason: AssistRejection } {
  if (assister.id === activeHeroId) return { ok: false, reason: 'same_hero' };
  if (assists.some((a) => a.heroId === assister.id)) return { ok: false, reason: 'already_assisted' };
  return { ok: true, assists: [...assists, { heroId: assister.id, kind }] };
}

/** Bonus assists add +1 each, capped at +2 total. Advantage assists give no bonus. */
export function assistBonus(assists: readonly Assist[]): number {
  const bonuses = assists.filter((a) => a.kind === 'bonus').length * ASSIST_BONUS;
  return Math.min(ASSIST_BONUS_CAP, bonuses);
}

export function assistGrantsAdvantage(assists: readonly Assist[]): boolean {
  return assists.some((a) => a.kind === 'advantage');
}

// ───────────── Focus pool and focus stars (DESIGN §4) ─────────────

export const FOCUS_STARS_PER_REROLL = 3;

/** Spend 1 focus pool point to roll with Advantage. Returns null if the pool is empty. */
export function spendFocus(hero: HeroInstance): HeroInstance | null {
  if (hero.focusPool < 1) return null;
  return { ...hero, focusPool: hero.focusPool - 1 };
}

export function awardFocusStar(hero: HeroInstance): HeroInstance {
  return { ...hero, focusStars: hero.focusStars + 1 };
}

export function canFreeReroll(hero: Pick<HeroInstance, 'focusStars'>): boolean {
  return hero.focusStars >= FOCUS_STARS_PER_REROLL;
}

/** Spends 3 stars for a free d20 reroll. Returns null if not enough stars. */
export function spendStarsForReroll(hero: HeroInstance): HeroInstance | null {
  if (!canFreeReroll(hero)) return null;
  return { ...hero, focusStars: hero.focusStars - FOCUS_STARS_PER_REROLL };
}

// ───────────── Check resolution (DESIGN §1) ─────────────

/** Equipped items whose advantageTags overlap the choice's tags. Shown on the choice button. */
export function itemsGrantingAdvantage(
  hero: Pick<HeroInstance, 'equipped'>,
  choiceTags: readonly string[] = [],
): ItemDefinition[] {
  const slots = [hero.equipped.main_hand, hero.equipped.off_hand, hero.equipped.trinket];
  return slots.filter(
    (item): item is ItemDefinition => !!item && (item.advantageTags ?? []).some((tag) => choiceTags.includes(tag)),
  );
}

export interface CheckInput {
  hero: HeroInstance;
  stat: UniversalStatKey;
  dc: number;
  /** The choice's `tags` (DESIGN §1): matched against equipped items' advantageTags and world disadvantageTags. */
  choiceTags?: readonly string[];
  assists?: readonly Assist[];
  /** Hero spent a focus point (caller must already have called spendFocus). */
  focusBoost?: boolean;
  worldModifiers?: readonly WorldModifierSpec[];
  /** DESIGN §12.4: the expedition supply is empty (grid map), so the check has Disadvantage. */
  supplyEmpty?: boolean;
  /** Winded costs −1 (default, Uncharted) or Disadvantage (campaign actions). */
  windedEffect?: 'penalty' | 'disadvantage';
}

export interface CheckBreakdown {
  /** Advantage / disadvantage sources, for display. */
  advantageSources: string[];
  disadvantageSources: string[];
  mode: RollMode;
  statModifier: number;
  equipmentBonus: number;
  assistBonus: number;
  windedPenalty: number;
  worldBonus: number;
  /** Everything added to the raw die. */
  totalModifier: number;
}

export interface CheckResult extends CheckBreakdown {
  roll: D20Roll;
  total: number;
  dc: number;
  success: boolean;
  /** Natural 20: always succeeds (Miracle Triumph, +1 damage). */
  miracleTriumph: boolean;
  /** Natural 1: funny animation only; success still follows the total (Silly Mishap). */
  sillyMishap: boolean;
}

/** Everything that feeds a check except the die itself. Needed to show the quiz equation before rolling. */
export function computeCheckBreakdown(input: CheckInput): CheckBreakdown {
  const { hero, stat, assists = [], focusBoost = false, worldModifiers = [], choiceTags = [], supplyEmpty = false } = input;
  const advantageSources: string[] = [];
  const disadvantageSources: string[] = [];
  if (focusBoost) advantageSources.push('focus');
  if (assistGrantsAdvantage(assists)) advantageSources.push('assist');
  for (const item of itemsGrantingAdvantage(hero, choiceTags)) advantageSources.push(`item:${item.id}`);
  for (const mod of worldModifiers) {
    if (mod.advantageStats?.includes(stat)) advantageSources.push(`world:${mod.id}`);
    if (mod.disadvantageTags?.some((t) => choiceTags.includes(t))) disadvantageSources.push(`world:${mod.id}`);
  }
  if (supplyEmpty) disadvantageSources.push('supply');
  if (hero.isWinded && input.windedEffect === 'disadvantage') disadvantageSources.push('winded');
  const mode = combineRollMode(advantageSources.length > 0, disadvantageSources.length > 0);
  const statModifier = abilityModifier(finalStat(hero, stat));
  const equip = equipmentBonus(hero, stat);
  const assist = assistBonus(assists);
  const winded = hero.isWinded && input.windedEffect !== 'disadvantage' ? -1 : 0;
  const world = worldModifiers.reduce((s, m) => s + (m.statAdjustments?.[stat] ?? 0), 0);
  return {
    advantageSources,
    disadvantageSources,
    mode,
    statModifier,
    equipmentBonus: equip,
    assistBonus: assist,
    windedPenalty: winded,
    worldBonus: world,
    totalModifier: statModifier + equip + assist + winded + world,
  };
}

/** Companions cannot be the hero who rolls (DESIGN §3). */
export function resolveCheck(rng: Rng, input: CheckInput): CheckResult {
  if (input.hero.isCompanion) throw new Error('A companion cannot roll checks; they can only assist.');
  const breakdown = computeCheckBreakdown(input);
  const roll = rollD20(rng, breakdown.mode);
  return finishCheck(roll, breakdown, input.dc);
}

/** Build a result from an already-made roll (used for free rerolls and physical-dice entry). */
export function finishCheck(roll: D20Roll, breakdown: CheckBreakdown, dc: number): CheckResult {
  const total = roll.kept + breakdown.totalModifier;
  const miracleTriumph = roll.kept === 20;
  return {
    ...breakdown,
    roll,
    total,
    dc,
    miracleTriumph,
    sillyMishap: roll.kept === 1,
    success: miracleTriumph || total >= dc,
  };
}

/** Free reroll with Focus Stars: spends 3 stars and rolls again with the same breakdown. */
export function freeReroll(
  rng: Rng,
  hero: HeroInstance,
  previous: CheckResult,
): { hero: HeroInstance; result: CheckResult } | null {
  const spent = spendStarsForReroll(hero);
  if (!spent) return null;
  const roll = rollD20(rng, previous.mode);
  return { hero: spent, result: finishCheck(roll, previous, previous.dc) };
}

// ───────────── Arithmetic quiz (SPEC §5.1, §6.3) ─────────────

export interface MathQuiz {
  base: number;
  modifier: number;
  /** Correct sum. */
  target: number;
  /** Exactly 3 distinct options in shuffled order, including the target. */
  options: number[];
}

/** For `base + modifier = target`: target plus 2 distractors within ±3 of it, distinct, never below 0. */
export function generateMathQuiz(rng: Rng, base: number, modifier: number): MathQuiz {
  const target = base + modifier;
  const candidates: number[] = [];
  for (let n = Math.max(0, target - 3); n <= target + 3; n++) {
    if (n !== target) candidates.push(n);
  }
  const distractors = shuffle(rng, candidates).slice(0, 2);
  return { base, modifier, target, options: shuffle(rng, [target, ...distractors]) };
}

/** Quiz for a check: base is the rolled die, modifier is the total modifier. */
export function quizForCheck(rng: Rng, result: Pick<CheckResult, 'roll' | 'totalModifier'>): MathQuiz {
  return generateMathQuiz(rng, result.roll.kept, result.totalModifier);
}

export interface QuizState {
  attempts: number;
  solved: boolean;
}

/** Wrong answers never cost vitality. A first-try correct answer earns +1 focus star. */
export function answerQuiz(
  quiz: MathQuiz,
  state: QuizState,
  choice: number,
): { state: QuizState; correct: boolean; firstTry: boolean } {
  const correct = choice === quiz.target;
  const attempts = state.attempts + 1;
  return {
    state: { attempts, solved: state.solved || correct },
    correct,
    firstTry: correct && attempts === 1,
  };
}

export function applyQuizReward(hero: HeroInstance, firstTry: boolean): HeroInstance {
  return firstTry ? awardFocusStar(hero) : hero;
}

// ───────────── Items (DESIGN §3) ─────────────

export const QUICK_SLOT_MAX = 2;

export interface ItemHolders {
  party: HeroInstance[];
  sharedStash: ItemDefinition[];
}

/** Gives an item to a hero's quick slots, or to the shared stash when they are full. */
export function giveItem(state: ItemHolders, heroId: string, item: ItemDefinition): ItemHolders {
  const hero = state.party.find((h) => h.id === heroId);
  if (!hero || hero.quickSlots.length >= QUICK_SLOT_MAX) {
    return { ...state, sharedStash: [...state.sharedStash, item] };
  }
  return {
    ...state,
    party: state.party.map((h) => (h.id === heroId ? { ...h, quickSlots: [...h.quickSlots, item] } : h)),
  };
}

export type PassItemResult =
  | { ok: true; state: ItemHolders }
  | { ok: false; reason: 'no_such_hero' | 'no_such_item' | 'same_hero' | 'target_full' };

/**
 * Hands one quick-slot item to another hero at no action cost.
 * If the receiver's slots are full the caller should show a swap prompt: `target_full`.
 */
export function passItem(state: ItemHolders, fromId: string, toId: string, itemId: string): PassItemResult {
  if (fromId === toId) return { ok: false, reason: 'same_hero' };
  const from = state.party.find((h) => h.id === fromId);
  const to = state.party.find((h) => h.id === toId);
  if (!from || !to) return { ok: false, reason: 'no_such_hero' };
  const idx = from.quickSlots.findIndex((i) => i.id === itemId);
  if (idx < 0) return { ok: false, reason: 'no_such_item' };
  if (to.quickSlots.length >= QUICK_SLOT_MAX) return { ok: false, reason: 'target_full' };
  const item = from.quickSlots[idx];
  return {
    ok: true,
    state: {
      ...state,
      party: state.party.map((h) => {
        if (h.id === fromId) return { ...h, quickSlots: h.quickSlots.filter((_, i) => i !== idx) };
        if (h.id === toId) return { ...h, quickSlots: [...h.quickSlots, item] };
        return h;
      }),
    },
  };
}

/** Swap prompt result: receiver trades `giveBackId` for the passed item. */
export function swapItems(
  state: ItemHolders,
  fromId: string,
  toId: string,
  itemId: string,
  giveBackId: string,
): PassItemResult {
  const from = state.party.find((h) => h.id === fromId);
  const to = state.party.find((h) => h.id === toId);
  if (!from || !to) return { ok: false, reason: 'no_such_hero' };
  const out = from.quickSlots.find((i) => i.id === itemId);
  const back = to.quickSlots.find((i) => i.id === giveBackId);
  if (!out || !back) return { ok: false, reason: 'no_such_item' };
  return {
    ok: true,
    state: {
      ...state,
      party: state.party.map((h) => {
        if (h.id === fromId) return { ...h, quickSlots: h.quickSlots.map((i) => (i.id === itemId ? back : i)) };
        if (h.id === toId) return { ...h, quickSlots: h.quickSlots.map((i) => (i.id === giveBackId ? out : i)) };
        return h;
      }),
    },
  };
}

// ───────────── Vitality floor (SPEC §6.3) ─────────────

/** Story checks never take a hero below 1 vitality. */
export function applyVitalityCost(hero: HeroInstance, cost: number): HeroInstance {
  return { ...hero, vitality: Math.max(1, hero.vitality - cost) };
}

export function allHeroesAtFloor(party: readonly HeroInstance[]): boolean {
  return party.length > 0 && party.every((h) => h.vitality <= 1);
}

// ───────────── Vanguard fatigue (SPEC §5.3) ─────────────

export const WINDED_AFTER_LEAD_TILES = 2;

/**
 * Call once per revealed tile with the hero who led it.
 * Leading 2 tiles in a row sets Winded; any hero who sat out the tile rests (counter to 0, Winded cleared).
 */
export function advanceFatigue(party: readonly HeroInstance[], leadHeroId: string): HeroInstance[] {
  return party.map((h) => {
    if (h.id === leadHeroId) {
      const consecutiveLeadTiles = h.consecutiveLeadTiles + 1;
      return {
        ...h,
        consecutiveLeadTiles,
        isWinded: h.isWinded || consecutiveLeadTiles >= WINDED_AFTER_LEAD_TILES,
      };
    }
    return { ...h, consecutiveLeadTiles: 0, isWinded: false };
  });
}

/** DESIGN §3 (David 2026-12-13): campaign chapters tire a vanguard after this many primary actions in a row. */
export const WINDED_AFTER_ACTIONS = 2;

/**
 * Campaign fatigue: call once per primary action (a rolled check) with the hero who acted. `consecutiveLeadTiles`
 * doubles as the in-a-row action counter here. Reaching `threshold` sets Winded; any other real hero who sat out
 * the action rests (counter to 0, Winded cleared). Companions never act, so they stay as they are.
 */
export function advanceActionFatigue(party: readonly HeroInstance[], actorId: string, threshold = WINDED_AFTER_ACTIONS): HeroInstance[] {
  return party.map((h) => {
    if (h.isCompanion) return h;
    if (h.id !== actorId) return { ...h, consecutiveLeadTiles: 0, isWinded: false };
    const n = h.consecutiveLeadTiles + 1;
    return { ...h, consecutiveLeadTiles: n, isWinded: h.isWinded || n >= threshold };
  });
}

/** Recovery item or hub rest: clears Winded. */
export function clearWinded(hero: HeroInstance): HeroInstance {
  return { ...hero, consecutiveLeadTiles: 0, isWinded: false };
}

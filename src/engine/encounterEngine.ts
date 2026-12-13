import type {
  ChoiceSpec,
  EncounterState,
  HeroInstance,
  SceneSpec,
  ShieldLayerSpec,
} from '../types/engine';
import type { CheckResult } from './diceEngine';

/**
 * Pip / shield resolution for face-off encounters (DESIGN §2).
 * Pure functions: no React, no randomness. The die has already been rolled by diceEngine.
 */

/** A scene is an encounter when it has a target. Returns the starting runtime state, or null for narrative scenes. */
export function startEncounter(scene: SceneSpec): EncounterState | null {
  if (!scene.targetEntity) return null;
  return {
    sceneId: scene.id,
    targetVitality: Math.max(0, scene.targetEntity.vitality),
    targetMaxVitality: Math.max(1, scene.targetEntity.maxVitality),
    shieldLayers: (scene.shieldLayers ?? []).map((l) => ({ ...l, hp: l.maxHp, isBroken: false })),
    assistsThisCheck: [],
  };
}

export function isTargetDown(state: EncounterState): boolean {
  return state.targetVitality <= 0;
}

export function unbrokenLayers(state: Pick<EncounterState, 'shieldLayers'>): ShieldLayerSpec[] {
  return state.shieldLayers.filter((l) => !l.isBroken && l.hp > 0);
}

/** Does this choice (rolled by this hero) counter the layer? Matches stat, or the hero's tags (DESIGN §2). */
export function layerCountered(
  layer: Pick<ShieldLayerSpec, 'counterStats' | 'counterTags'>,
  choice: Pick<ChoiceSpec, 'stat'>,
  hero: Pick<HeroInstance, 'tags'>,
): boolean {
  const byStat = !!choice.stat && layer.counterStats.includes(choice.stat);
  const byTag = (layer.counterTags ?? []).some((t) => hero.tags.includes(t));
  return byStat || byTag;
}

/** Base pips a successful check removes: the choice's `damage`, default 1; 0 stays 0. Natural 20 adds 1 (only if it damages). */
export function damageFor(choice: Pick<ChoiceSpec, 'damage'>, miracleTriumph: boolean): number {
  const base = choice.damage ?? 1;
  return base > 0 && miracleTriumph ? base + 1 : base;
}

/** True when the choice can ever hurt the target. Choices without a stat are pure story and never do. */
export function isDamaging(choice: Pick<ChoiceSpec, 'stat' | 'damage'>): boolean {
  return !!choice.stat && (choice.damage ?? 1) > 0;
}

/** "This layer fears X": the stats that would counter the first unbroken layer, for the hint line. */
export function shieldHint(state: Pick<EncounterState, 'shieldLayers'>): ShieldLayerSpec | null {
  return unbrokenLayers(state)[0] ?? null;
}

export type ChoiceEffect =
  | { kind: 'no_target' }
  | { kind: 'fail' }
  | { kind: 'no_damage' }
  | { kind: 'deflected'; hintLayerIds: string[] }
  | { kind: 'shield_hit'; layerId: string; damage: number; broken: boolean }
  | { kind: 'target_hit'; damage: number; defeated: boolean };

export interface ChoiceResolution {
  state: EncounterState | null;
  effect: ChoiceEffect;
  /** Pips (or shield hp) actually removed. */
  damageDealt: number;
  /** Vitality the active hero loses; 0 on success. The floor of 1 is applied by diceEngine.applyVitalityCost. */
  heroVitalityCost: number;
  /** Scene to move to, or null to stay and try again. */
  nextSceneId: string | null;
  /** The scene was solved: the target is down, or the choice is a story/no-damage route. Gives XP and clues. */
  completed: boolean;
  /** Clue to add to the board (only on success). */
  grantsClueId: string | null;
}

/**
 * Applies one finished check to the encounter. Does not mutate `state`.
 *
 * - Pure story choice (no stat): always succeeds, takes `successNextSceneId`.
 * - Fail: hero pays `failVitalityCost`; goes to `failNextSceneId` if there is one, otherwise stays.
 * - Success on a damaging choice: shield layers absorb first (a layer the choice cannot counter deflects it);
 *   once all layers are broken the pips drop; the scene ends only when the target hits 0.
 * - Success on a non-damaging choice (damage 0): leaves via `successNextSceneId` (DESIGN §2 note, pending approval).
 */
export function resolveChoice(
  state: EncounterState | null,
  choice: ChoiceSpec,
  hero: Pick<HeroInstance, 'tags'>,
  result: Pick<CheckResult, 'success' | 'miracleTriumph'> | null,
): ChoiceResolution {
  const grants = choice.grantsClueId ?? null;
  if (!choice.stat || !result) {
    return {
      state, effect: { kind: 'no_target' }, damageDealt: 0, heroVitalityCost: 0,
      nextSceneId: choice.successNextSceneId, completed: true, grantsClueId: grants,
    };
  }
  if (!result.success) {
    return {
      state, effect: { kind: 'fail' }, damageDealt: 0,
      heroVitalityCost: Math.max(0, choice.failVitalityCost ?? 0),
      nextSceneId: choice.failNextSceneId ?? null, completed: false, grantsClueId: null,
    };
  }
  const damage = damageFor(choice, result.miracleTriumph);
  // Non-damaging checks, and checks in scenes with no target, are an alternative route out.
  if (!state || damage === 0) {
    return {
      state, effect: state ? { kind: 'no_damage' } : { kind: 'no_target' }, damageDealt: 0, heroVitalityCost: 0,
      nextSceneId: choice.successNextSceneId, completed: true, grantsClueId: grants,
    };
  }

  const open = unbrokenLayers(state);
  if (open.length > 0) {
    const aimed = choice.breaksShieldLayerId ? open.filter((l) => l.id === choice.breaksShieldLayerId) : open;
    const layer = aimed.find((l) => layerCountered(l, choice, hero));
    if (!layer) {
      return {
        state, effect: { kind: 'deflected', hintLayerIds: (aimed.length ? aimed : open).map((l) => l.id) },
        damageDealt: 0, heroVitalityCost: 0, nextSceneId: null, completed: false, grantsClueId: null,
      };
    }
    const dealt = Math.min(damage, layer.hp);
    const hp = layer.hp - dealt;
    const broken = hp <= 0;
    const shieldLayers = state.shieldLayers.map((l) => (l.id === layer.id ? { ...l, hp, isBroken: broken } : l));
    return {
      state: { ...state, shieldLayers, assistsThisCheck: [] },
      effect: { kind: 'shield_hit', layerId: layer.id, damage: dealt, broken },
      damageDealt: dealt, heroVitalityCost: 0, nextSceneId: null, completed: false, grantsClueId: grants,
    };
  }

  const dealt = Math.min(damage, state.targetVitality);
  const targetVitality = state.targetVitality - dealt;
  const defeated = targetVitality <= 0;
  return {
    state: { ...state, targetVitality, assistsThisCheck: [] },
    effect: { kind: 'target_hit', damage: dealt, defeated },
    damageDealt: dealt, heroVitalityCost: 0,
    nextSceneId: defeated ? choice.successNextSceneId : null,
    completed: defeated, grantsClueId: grants,
  };
}

/** Clears per-check assist bookkeeping after a failed or deflected check (a hit already clears it). */
export function resetAssists(state: EncounterState | null): EncounterState | null {
  return state ? { ...state, assistsThisCheck: [] } : state;
}

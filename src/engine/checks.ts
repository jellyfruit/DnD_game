import { fireEffects, hasSave, hasSkill, mod, prof, saveBonus, skillBonus } from './character';
import { newSpec, type CheckSpec, type Modifier } from './dice';
import type { Ability, Hero, Skill } from './types';

export const ABILITY_ICON: Record<Ability, string> = { str: '💪', dex: '🏹', con: '❤️', int: '🧠', wis: '🦉', cha: '💛' };

/** Hero mode is a little harder: every DC and AC is +1. */
export const difficultyBump = (hero: Hero): number => (hero.difficulty === 'hero' ? 1 : 0);

/** Things every d20 roll the hero makes gets: Lucky, hero-mode DC. Story mode advantage is added by the caller. */
export function finishSpec(hero: Hero, spec: CheckSpec): CheckSpec {
  spec.target += difficultyBump(hero);
  if (fireEffects(hero, 'check').lucky) spec.lucky = true;
  return spec;
}

export function abilityMods(hero: Hero, a: Ability): Modifier[] {
  return [{ key: `stat.${a}`, icon: ABILITY_ICON[a], value: mod(hero, a) }];
}

/** A skill check: ability modifier, plus proficiency when the hero is trained in the skill. */
export function skillSpec(hero: Hero, ability: Ability, skill: Skill | undefined, dc: number, actionKey: string): CheckSpec {
  const mods = abilityMods(hero, ability);
  if (skill && hasSkill(hero, skill)) mods.push({ key: 'mod.prof', icon: '🎓', value: prof(hero) });
  return finishSpec(hero, newSpec(actionKey, dc, mods));
}

/** A saving throw (e.g. jumping clear of a trap). */
export function saveSpec(hero: Hero, ability: Ability, dc: number, actionKey: string): CheckSpec {
  const mods = abilityMods(hero, ability);
  if (hasSave(hero, ability)) mods.push({ key: 'mod.prof', icon: '🎓', value: prof(hero) });
  const spec = finishSpec(hero, newSpec(actionKey, dc, mods));
  spec.save = true;
  return spec;
}

export { saveBonus, skillBonus };

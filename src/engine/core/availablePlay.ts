import type { Cartridge } from '../cartridge/types';
import { neededRoll } from '../rules/check';
import { attackInput, pacifyInput } from '../systems/combatChecks';
import { currentIntent } from '../systems/monster';
import { ATTACK_SKILLS, PASSIVE_SKILLS, SKILL_COST, skillOf } from '../systems/skills';
import { breathOf } from '../systems/traits';
import type { AvailableAction } from './available';
import { CHEER_COST } from './cheer';
import type { Fight } from './combatContext';
import { isUsableConsumable } from './itemActions';
import type { GameState, Player } from './state';

const sameTile = (a: Player, b: Player) =>
  a.position.row === b.position.row && a.position.col === b.position.col;

/** Conscious players on the actor's tile (the actor included). */
const companions = (state: GameState, actor: Player): Player[] =>
  state.players.filter((p) => !p.ko && sameTile(p, actor));

/** The actor's skill: attack skills in fights only; heal and inspire in fights and EXPLORE. */
export function skillEntries(
  state: GameState,
  cartridge: Cartridge,
  actor: Player,
  fight: Fight | null,
): AvailableAction[] {
  const skill = skillOf(actor, cartridge);
  if (!skill || PASSIVE_SKILLS.includes(skill.id)) return [];
  const attackSkill = ATTACK_SKILLS[skill.id];
  const needsFight = attackSkill !== undefined || skill.id === 'steal_or_evade';
  if (needsFight && !fight) return [];
  const base = { type: 'useSkill', playerId: actor.id } as const;
  if (actor.energy < SKILL_COST) return [{ ...base, enabled: false, reason: 'noEnergy' }];
  if (attackSkill && fight) {
    const guarded = currentIntent(fight.monster, fight.data).type === 'guard';
    const need = neededRoll(attackInput(actor, fight.data, guarded, cartridge, attackSkill));
    return [{ ...base, enabled: true, need }];
  }
  if (skill.id === 'heal_ally') {
    return companions(state, actor).map((p) => ({ ...base, enabled: true, targetId: p.id }));
  }
  return [{ ...base, enabled: true }];
}

/** Race breath for a `dragon_flame` race, once per monster. */
export function breathEntries(
  actor: Player,
  cartridge: Cartridge,
  fight: Fight,
): AvailableAction[] {
  if (!breathOf(actor, cartridge)) return [];
  return fight.monster.breathUsedBy.includes(actor.id)
    ? [{ type: 'breath', enabled: false, reason: 'breathUsed', playerId: actor.id }]
    : [{ type: 'breath', enabled: true, playerId: actor.id }];
}

export function pacifyEntries(
  actor: Player,
  cartridge: Cartridge,
  fight: Fight,
): AvailableAction[] {
  const base = { type: 'pacify', playerId: actor.id } as const;
  if (fight.data.unpacifiable) return [{ ...base, enabled: false, reason: 'unpacifiable' }];
  if (fight.monster.pacifyTried) return [{ ...base, enabled: false, reason: 'alreadyTried' }];
  return [{ ...base, enabled: true, need: neededRoll(pacifyInput(actor, fight.data, cartridge)) }];
}

/** One entry per consumable in the bag and valid target (items that only hurt the monster have no target). */
export function itemEntries(
  state: GameState,
  cartridge: Cartridge,
  actor: Player,
  inFight: boolean,
): AvailableAction[] {
  const ids = [...new Set(actor.bag)].filter((id) => isUsableConsumable(cartridge, id));
  return ids.flatMap((itemId): AvailableAction[] => {
    const effects = cartridge.byId.items[itemId]?.use ?? [];
    const onlyMonster = effects.length > 0 && effects.every((e) => e.type === 'damageMonster');
    if (onlyMonster) {
      return inFight ? [{ type: 'useItem', enabled: true, itemId, playerId: actor.id }] : [];
    }
    return companions(state, actor).map((p) => ({
      type: 'useItem',
      enabled: true,
      itemId,
      targetId: p.id,
      playerId: actor.id,
    }));
  });
}

/** Cheer: every conscious ally on the tile. */
export function cheerEntries(state: GameState, actor: Player): AvailableAction[] {
  return companions(state, actor)
    .filter((p) => p.id !== actor.id)
    .map(
      (p): AvailableAction =>
        actor.energy < CHEER_COST
          ? {
              type: 'cheer',
              enabled: false,
              reason: 'noEnergy',
              targetId: p.id,
              playerId: actor.id,
            }
          : { type: 'cheer', enabled: true, targetId: p.id, playerId: actor.id },
    );
}

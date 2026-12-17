import type { Cartridge } from '../cartridge/types';
import { applyPlayerEffects } from '../systems/playerEffects';
import { ATTACK_SKILLS, PASSIVE_SKILLS, SKILL_COST, skillOf } from '../systems/skills';
import { healEffects } from '../systems/skills/healAlly';
import { inspire } from '../systems/skills/inspireParty';
import { steal } from '../systems/skills/stealOrEvade';
import { type Actor, actorOf, completeAction, isRejected, patchPlayer, tileTarget } from './actor';
import { startAttack } from './attack';
import { type Outcome, reject, withMonster } from './combatContext';
import type { GameEvent } from './events';
import type { GameState } from './state';

function heal(
  state: GameState,
  cartridge: Cartridge,
  who: Actor,
  targetId: string | undefined,
  params: Record<string, number | string | boolean>,
): Outcome {
  const target = tileTarget(state, who.player, targetId, true);
  if (isRejected(target)) return target;
  const out = applyPlayerEffects(state, target.id, healEffects(params));
  return completeAction(out.state, cartridge, who.fight !== null, who.player.id, out.events);
}

function stealOrEvade(state: GameState, cartridge: Cartridge, who: Actor): Outcome {
  if (!who.fight) return reject('notAllowedNow');
  const theft = steal(who.fight.monster, who.player.bag.length);
  const bagged = theft.item !== null && !theft.stashed;
  let next = withMonster(state, who.fight, theft.monster);
  next = patchPlayer(next, who.player.id, (p) => ({
    ...p,
    gold: p.gold + theft.gold,
    bag: bagged ? [...p.bag, theft.item as string] : p.bag,
  }));
  if (theft.stashed && theft.item !== null) {
    next = { ...next, campStash: [...next.campStash, theft.item] };
  }
  const stolen: GameEvent = {
    type: 'stolen',
    playerId: who.player.id,
    gold: theft.gold,
    item: theft.item,
    stashed: theft.stashed,
  };
  return completeAction(next, cartridge, true, who.player.id, [stolen]);
}

function inspireParty(state: GameState, cartridge: Cartridge, who: Actor): Outcome {
  const next = { ...state, players: state.players.map(inspire) };
  const ids = state.players.filter((p) => !p.ko).map((p) => p.id);
  return completeAction(next, cartridge, who.fight !== null, who.player.id, [
    { type: 'inspired', playerIds: ids },
  ]);
}

/** The actor's archetype skill. Costs 1 energy; an attack skill rolls to hit. */
export function useSkill(
  state: GameState,
  cartridge: Cartridge,
  targetId: string | undefined,
  rolls: number[] | undefined,
): Outcome {
  const who = actorOf(state, cartridge);
  if (isRejected(who)) return who;
  const skill = skillOf(who.player, cartridge);
  if (!skill || PASSIVE_SKILLS.includes(skill.id)) return reject('notAllowedNow');
  if (who.player.energy < SKILL_COST) return reject('noEnergy');
  const paid = patchPlayer(state, who.player.id, (p) => ({ ...p, energy: p.energy - SKILL_COST }));
  const used: GameEvent = { type: 'skillUsed', playerId: who.player.id, skill: skill.id };
  let out: Outcome;
  if (ATTACK_SKILLS[skill.id]) {
    out = who.fight
      ? startAttack(paid, cartridge, { kind: 'skill', skill: skill.id }, rolls)
      : reject('notAllowedNow');
  } else if (skill.id === 'heal_ally') {
    out = heal(paid, cartridge, who, targetId, skill.params);
  } else if (skill.id === 'steal_or_evade') {
    out = stealOrEvade(paid, cartridge, who);
  } else if (skill.id === 'inspire_party') {
    out = inspireParty(paid, cartridge, who);
  } else {
    out = reject('notAllowedNow');
  }
  return 'rejected' in out ? out : { ...out, events: [used, ...out.events] };
}

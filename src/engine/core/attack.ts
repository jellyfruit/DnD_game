import type { Cartridge, MoveData } from '../cartridge/types';
import type { CheckResult } from '../rules/check';
import { rollPlayerCheck } from '../systems/checkPipeline';
import { attackInput } from '../systems/combatChecks';
import { pickOne } from '../systems/encounters';
import { weaponStats } from '../systems/gear';
import { afterCheck } from '../systems/momentum';
import { currentIntent, interruptCharge } from '../systems/monster';
import { MOVE_TIERS, movesOf } from '../systems/moves';
import { ATTACK_SKILLS, skillOf } from '../systems/skills';
import { candidatesOn } from '../systems/targeting';
import { settleCheck } from './checkFlow';
import {
  fightOf,
  type Outcome,
  participate,
  reject,
  withEncounter,
  withMonster,
} from './combatContext';
import { win } from './combatOutcome';
import type { GameEvent } from './events';
import { monsterActs } from './monsterTurn';
import type { CheckContext, GameState, Player } from './state';

const FLANK_BONUS = 1;
const CRIT_BONUS = 1;

type AttackContext = Extract<CheckContext, { kind: 'attack' | 'skill' }>;

/** The move a basic attack uses; null for skills and for archetypes without moves. */
const moveFor = (player: Player, cartridge: Cartridge, context: AttackContext): MoveData | null =>
  context.kind === 'attack'
    ? (movesOf(player, cartridge).find((m) => m.id === context.moveId) ?? null)
    : null;

/** The player at the front of the queue attacks: a basic attack, or an attack skill. */
export function startAttack(
  state: GameState,
  cartridge: Cartridge,
  context: AttackContext,
  rolls: number[] | undefined,
): Outcome {
  const fight = fightOf(state, cartridge);
  const player = state.players.find((p) => p.id === fight?.enc.queue[0]);
  if (!fight || !player) return reject('notAllowedNow');
  const skill = context.kind === 'skill' ? ATTACK_SKILLS[context.skill] : undefined;
  if (context.kind === 'skill' && !skill) return reject('notAllowedNow');
  const guarded = currentIntent(fight.monster, fight.data).type === 'guard';
  const move = moveFor(player, cartridge, context);
  const hasMoves = movesOf(player, cartridge).length > 0;
  if (context.kind === 'attack' && (hasMoves ? !move : context.moveId !== undefined)) {
    return reject('unknownMove');
  }
  const input = attackInput(player, fight.data, guarded, cartridge, {
    ...(skill ? { skill } : {}),
    ...(move ? { move } : {}),
  });
  const rolled = rollPlayerCheck(state, player.id, input, rolls);
  if ('error' in rolled) return reject(rolled.error);
  return settleCheck(
    rolled.state,
    cartridge,
    player.id,
    context,
    input,
    rolled.result,
    [],
    continueAttack,
  );
}

/** Damage of a basic hit: the move's tier applied to the weapon damage. */
function hitDamage(
  player: Player,
  cartridge: Cartridge,
  context: AttackContext,
  weaponDamage: number,
): number {
  const move = moveFor(player, cartridge, context);
  return move ? MOVE_TIERS[move.tier].damage(weaponDamage) : weaponDamage;
}

/** Damage, immunity and flanking for an attack with its final result. */
function resolveDamage(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  context: AttackContext,
  result: CheckResult,
) {
  const fight = fightOf(state, cartridge);
  const player = state.players.find((p) => p.id === playerId);
  if (!fight || !player) return null;
  const weapon = weaponStats(player, cartridge);
  const immune =
    weapon.damageType !== undefined && (fight.data.immuneTo ?? []).includes(weapon.damageType);
  const flanked = candidatesOn(state, fight.enc.cell).some((p) => p.id !== player.id);
  let damage = 0;
  if (result.success && !immune) {
    const own = skillOf(player, cartridge);
    const skill = context.kind === 'skill' ? ATTACK_SKILLS[context.skill] : undefined;
    const base = skill
      ? skill.damage({
          params: own?.params ?? {},
          player,
          result,
          weaponDamage: weapon.damage,
        })
      : hitDamage(player, cartridge, context, weapon.damage) +
        (result.natural === 10 ? CRIT_BONUS : 0);
    damage = base + (flanked ? FLANK_BONUS : 0);
  }
  return { fight, player, weapon, immune, damage };
}

/** Apply a finished attack roll: damage, momentum, interrupt, then win or the next actor. */
export function continueAttack(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  context: CheckContext,
  result: CheckResult,
  prior: GameEvent[],
): Outcome {
  if (context.kind !== 'attack' && context.kind !== 'skill') return reject('notAllowedNow');
  const resolved = resolveDamage(state, cartridge, playerId, context, result);
  if (!resolved) return reject('notAllowedNow');
  const { fight, player, weapon, immune, damage } = resolved;
  const { data, monster } = fight;
  let rng = state.rng;
  const health = Math.max(0, monster.health - damage);
  const events: GameEvent[] = [
    ...prior,
    {
      type: 'attackRolled',
      playerId: player.id,
      result,
      damage,
      ...(context.kind === 'attack' && context.moveId ? { moveId: context.moveId } : {}),
    },
  ];
  if (result.success && immune) {
    events.push({ type: 'immune', playerId: player.id, damageType: weapon.damageType as string });
  } else if (result.success) {
    events.push({ type: 'monsterDamaged', amount: damage, health });
  } else {
    const [text, after] = pickOne(data.narration.miss, rng);
    rng = after;
    if (text) events.push({ type: 'attackMissed', playerId: player.id, text });
  }

  let updated = {
    ...participate(monster, player.id),
    health,
    lastAttackerId: damage > 0 ? player.id : monster.lastAttackerId,
  };
  const interrupts = context.kind === 'skill' && ATTACK_SKILLS[context.skill]?.interrupts;
  if (result.success && interrupts && health > 0) {
    const stunned = interruptCharge(updated, data);
    if (stunned) {
      updated = stunned;
      events.push({ type: 'monsterInterrupted' });
    }
  }
  let next: GameState = {
    ...state,
    rng,
    players: state.players.map((p) => (p.id === player.id ? afterCheck(p, result.success) : p)),
  };
  next = withMonster(next, fight, updated);
  if (health === 0) {
    const won = win(next, { ...fight, monster: updated });
    return { state: won.state, events: [...events, ...won.events] };
  }
  return advanceQueue(next, cartridge, events);
}

/** A basic attack by the player at the front of the queue. */
export const attack = (
  state: GameState,
  cartridge: Cartridge,
  rolls: number[] | undefined,
  moveId?: string,
) => startAttack(state, cartridge, moveId ? { kind: 'attack', moveId } : { kind: 'attack' }, rolls);

/** Pop the front of the queue; when empty the monster acts. */
export function advanceQueue(state: GameState, cartridge: Cartridge, events: GameEvent[]): Outcome {
  const fight = fightOf(state, cartridge);
  if (!fight) return reject('notAllowedNow');
  const queue = fight.enc.queue.slice(1);
  const next = withEncounter(state, { ...fight.enc, queue });
  if (queue.length > 0) return { state: next, events };
  const acted = monsterActs(next, cartridge);
  return 'rejected' in acted ? acted : { ...acted, events: [...events, ...acted.events] };
}

import type { Cartridge } from '../cartridge/types';
import type { CheckResult } from '../rules/check';
import { rollPlayerCheck } from '../systems/checkPipeline';
import { dodgeInput } from '../systems/combatChecks';
import { afterCheck } from '../systems/momentum';
import { advanceIntent, currentIntent } from '../systems/monster';
import { applyPlayerEffects } from '../systems/playerEffects';
import { candidatesOn, pickTarget } from '../systems/targeting';
import { immunityOf } from '../systems/traits';
import { knockOut } from '../systems/turns';
import { settleCheck } from './checkFlow';
import {
  type Fight,
  fightOf,
  type Outcome,
  reject,
  withEncounter,
  withMonster,
} from './combatContext';
import { lost, roundOver } from './combatOutcome';
import type { GameEvent } from './events';
import { intentView, startRound } from './round';
import type { CheckContext, GameState, MonsterState } from './state';

const MAX_RECENT = 2;
export const DEFAULT_HEAL = 2;

const isAttack = (type: string): boolean => type === 'attack' || type === 'heavy';

/** The monster takes its turn. Manual dice: stop and wait for the target's dodge roll. */
export function monsterActs(state: GameState, cartridge: Cartridge): Outcome {
  const fight = fightOf(state, cartridge);
  if (!fight) return reject('notAllowedNow');
  if (fight.monster.stunned) {
    const woken = withMonster(state, fight, { ...fight.monster, stunned: false });
    const closing = finishRound(woken, cartridge);
    return { ...closing, events: [{ type: 'monsterStunned' }, ...closing.events] };
  }
  let monster = fight.monster;
  let next = state;
  const valid = candidatesOn(state, fight.enc.cell).some((p) => p.id === monster.targetId);
  if (!valid) {
    const pick = pickTarget(state, monster, fight.data.targeting, fight.enc.cell);
    monster = { ...pick.monster, targetId: pick.targetId };
    next = { ...state, rng: pick.rng };
  }
  const intent = currentIntent(monster, fight.data);
  const acted: GameEvent = {
    type: 'monsterActed',
    intent: intentView(intent),
    targetId: monster.targetId,
  };
  next = withMonster(next, fight, monster);
  if (isAttack(intent.type) && monster.targetId && !monster.negated && next.diceMode === 'manual') {
    const pending = { type: 'dodge', playerId: monster.targetId } as const;
    return { state: withEncounter(next, { ...fight.enc, queue: [], pending }), events: [acted] };
  }
  const out = resolveIntent(next, cartridge, undefined);
  return 'rejected' in out ? out : { ...out, events: [acted, ...out.events] };
}

const damageOf = (fight: Fight): number => {
  const intent = currentIntent(fight.monster, fight.data);
  return intent.amount ?? fight.data.damage;
};

/** The target's dodge roll for an attack intent; it may pause for a reroll offer. */
function startDodge(
  state: GameState,
  cartridge: Cartridge,
  fight: Fight,
  rolls: number[] | undefined,
): Outcome {
  const target = state.players.find((p) => p.id === fight.monster.targetId);
  if (!target)
    return finishIntent(state, cartridge, [], currentIntent(fight.monster, fight.data).type);
  const input = dodgeInput(target, fight.data.hitValue, cartridge);
  const rolled = rollPlayerCheck(state, target.id, input, rolls);
  if ('error' in rolled) return reject(rolled.error);
  return settleCheck(
    rolled.state,
    cartridge,
    target.id,
    { kind: 'dodge', playerId: target.id },
    input,
    rolled.result,
    [],
    continueDodge,
  );
}

/** A dodge has its final result: momentum, damage (unless immune), knock-out, then the intent ends. */
export function continueDodge(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  _context: CheckContext,
  result: CheckResult,
  prior: GameEvent[],
): Outcome {
  const fight = fightOf(state, cartridge);
  const target = state.players.find((p) => p.id === playerId);
  if (!fight || !target) return reject('notAllowedNow');
  const events: GameEvent[] = [...prior, { type: 'dodgeRolled', playerId, result }];
  let next: GameState = {
    ...state,
    players: state.players.map((p) => (p.id === playerId ? afterCheck(p, result.success) : p)),
  };
  const immune =
    fight.data.damageType !== undefined && fight.data.damageType === immunityOf(target, cartridge);
  const damage = immune ? 0 : damageOf(fight);
  if (!result.success && damage > 0) {
    const health = Math.max(0, target.health - damage);
    events.push({ type: 'playerDamaged', playerId, amount: damage });
    next = {
      ...next,
      players: next.players.map((p) => (p.id === playerId ? { ...p, health } : p)),
    };
    if (health === 0) {
      const ko = knockOut(next, playerId);
      next = ko.state;
      events.push(...ko.events);
    }
  }
  const type = currentIntent(fight.monster, fight.data).type;
  return finishIntent(next, cartridge, events, type);
}

/** Carry out the current intent (after any manual dodge roll), advance it, then end the round. */
export function resolveIntent(
  state: GameState,
  cartridge: Cartridge,
  rolls: number[] | undefined,
): Outcome {
  const fight = fightOf(state, cartridge);
  if (!fight) return reject('notAllowedNow');
  const { data, monster } = fight;
  const intent = currentIntent(monster, data);
  if (isAttack(intent.type)) {
    if (monster.negated)
      return finishIntent(state, cartridge, [{ type: 'monsterEvaded' }], intent.type);
    return startDodge(state, cartridge, fight, rolls);
  }
  let next = state;
  let events: GameEvent[] = [];
  let updated: MonsterState = monster;
  if (intent.type === 'charge') {
    updated = { ...monster, charging: intent.amount ?? data.damage * 2 };
  } else if (intent.type === 'heal') {
    const health = Math.min(monster.maxHealth, monster.health + (intent.amount ?? DEFAULT_HEAL));
    events = [{ type: 'monsterHealed', amount: health - monster.health, health }];
    updated = { ...monster, health };
  } else if (intent.type === 'special' && monster.targetId) {
    const out = applyPlayerEffects(state, monster.targetId, intent.effects ?? []);
    next = out.state;
    events = out.events;
  }
  return finishIntent(withMonster(next, fight, updated), cartridge, events, intent.type);
}

/** After the intent's effect: a heavy hit uses up the charge, the telegraph advances, the round ends. */
function finishIntent(
  state: GameState,
  cartridge: Cartridge,
  events: GameEvent[],
  type: string,
): Outcome {
  const fight = fightOf(state, cartridge);
  if (!fight) return reject('notAllowedNow');
  const { data } = fight;
  let monster = type === 'heavy' ? { ...fight.monster, charging: null } : fight.monster;
  const recent = monster.targetId
    ? [...monster.recentTargets, monster.targetId].slice(-MAX_RECENT)
    : monster.recentTargets;
  const intentIndex = type === 'heavy' ? monster.intentIndex : advanceIntent(monster, data);
  monster = { ...monster, recentTargets: recent, intentIndex };
  const next = withMonster(state, fight, monster);
  if (next.phase === 'DEFEAT') return { state: { ...next, encounter: null }, events };
  const closing = finishRound(next, cartridge);
  return { state: closing.state, events: [...events, ...closing.events] };
}

function finishRound(state: GameState, cartridge: Cartridge) {
  const fight = fightOf(state, cartridge) as Fight;
  const cleared = withMonster(state, fight, { ...fight.monster, negated: false });
  if (fight.data.tier !== 'minion') return roundOver(cleared, fight);
  if (candidatesOn(cleared, fight.enc.cell).length === 0) return lost(cleared, fight);
  return startRound(cleared, cartridge);
}

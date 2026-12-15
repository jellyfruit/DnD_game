import type { Cartridge } from '../cartridge/types';
import { resolveCheck } from '../rules/check';
import type { DiceSource } from '../rules/dice';
import { dodgeInput } from '../systems/combatChecks';
import { afterCheck } from '../systems/momentum';
import { advanceIntent, currentIntent } from '../systems/monster';
import { applyPlayerEffects } from '../systems/playerEffects';
import { candidatesOn, pickTarget } from '../systems/targeting';
import { knockOut } from '../systems/turns';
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
import type { GameState, MonsterState } from './state';

const MAX_RECENT = 2;
const DEFAULT_HEAL = 2;

const diceFor = (state: GameState, rolls: number[] | undefined): DiceSource =>
  state.diceMode === 'digital'
    ? { kind: 'digital', rng: state.rng }
    : { kind: 'manual', values: rolls ?? [] };

const isAttack = (type: string): boolean => type === 'attack' || type === 'heavy';

/** The monster takes its turn. Manual dice: stop and wait for the target's dodge roll. */
export function monsterActs(state: GameState, cartridge: Cartridge): Outcome {
  const fight = fightOf(state, cartridge);
  if (!fight) return reject('notAllowedNow');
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
  if (isAttack(intent.type) && monster.targetId && next.diceMode === 'manual') {
    const pending = { type: 'dodge', playerId: monster.targetId } as const;
    return { state: withEncounter(next, { ...fight.enc, queue: [], pending }), events: [acted] };
  }
  const out = resolveIntent(next, cartridge, undefined);
  return 'rejected' in out ? out : { ...out, events: [acted, ...out.events] };
}

function attackStep(
  state: GameState,
  cartridge: Cartridge,
  fight: Fight,
  damage: number,
  rolls: number[] | undefined,
): Outcome {
  const targetId = fight.monster.targetId;
  const target = state.players.find((p) => p.id === targetId);
  if (!target) return { state, events: [] };
  const out = resolveCheck(
    dodgeInput(target, fight.data.hitValue, cartridge),
    diceFor(state, rolls),
  );
  if ('error' in out) return reject(out.error);
  const rng = out.dice.kind === 'digital' ? out.dice.rng : state.rng;
  const events: GameEvent[] = [{ type: 'dodgeRolled', playerId: target.id, result: out.result }];
  let next: GameState = {
    ...state,
    rng,
    players: state.players.map((p) => (p.id === target.id ? afterCheck(p, out.result.success) : p)),
  };
  if (!out.result.success && damage > 0) {
    const health = Math.max(0, target.health - damage);
    events.push({ type: 'playerDamaged', playerId: target.id, amount: damage });
    next = {
      ...next,
      players: next.players.map((p) => (p.id === target.id ? { ...p, health } : p)),
    };
    if (health === 0) {
      const ko = knockOut(next, target.id);
      next = ko.state;
      events.push(...ko.events);
    }
  }
  return { state: next, events };
}

/** Carry out the current intent (after any manual dodge roll), advance it, then end the round. */
export function resolveIntent(
  state: GameState,
  cartridge: Cartridge,
  rolls: number[] | undefined,
): Outcome {
  const fight = fightOf(state, cartridge);
  if (!fight) return reject('notAllowedNow');
  const { data } = fight;
  const intent = currentIntent(fight.monster, data);
  let next = state;
  let events: GameEvent[] = [];
  let monster: MonsterState = fight.monster;
  if (isAttack(intent.type)) {
    const out = attackStep(state, cartridge, fight, intent.amount ?? data.damage, rolls);
    if ('rejected' in out) return out;
    next = out.state;
    events = out.events;
    if (intent.type === 'heavy') monster = { ...monster, charging: null };
  } else if (intent.type === 'charge') {
    monster = { ...monster, charging: intent.amount ?? data.damage * 2 };
  } else if (intent.type === 'heal') {
    const health = Math.min(monster.maxHealth, monster.health + (intent.amount ?? DEFAULT_HEAL));
    events = [{ type: 'monsterHealed', amount: health - monster.health, health }];
    monster = { ...monster, health };
  } else if (intent.type === 'special' && monster.targetId) {
    const out = applyPlayerEffects(state, monster.targetId, intent.effects ?? []);
    next = out.state;
    events = out.events;
  }
  const recent = monster.targetId
    ? [...monster.recentTargets, monster.targetId].slice(-MAX_RECENT)
    : monster.recentTargets;
  const intentIndex = intent.type === 'heavy' ? monster.intentIndex : advanceIntent(monster, data);
  monster = { ...monster, recentTargets: recent, intentIndex };
  next = withMonster(next, fight, monster);
  if (next.phase === 'DEFEAT') return { state: { ...next, encounter: null }, events };
  const closing = finishRound(next, cartridge);
  return { state: closing.state, events: [...events, ...closing.events] };
}

function finishRound(state: GameState, cartridge: Cartridge) {
  const fight = fightOf(state, cartridge) as Fight;
  if (fight.data.tier !== 'minion') return roundOver(state, fight);
  if (candidatesOn(state, fight.enc.cell).length === 0) return lost(state, fight);
  return startRound(state, cartridge);
}

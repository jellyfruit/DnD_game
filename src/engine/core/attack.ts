import type { Cartridge } from '../cartridge/types';
import { type CheckResult, resolveCheck } from '../rules/check';
import type { DiceSource } from '../rules/dice';
import { attackInput } from '../systems/combatChecks';
import { pickOne } from '../systems/encounters';
import { weaponStats } from '../systems/gear';
import { afterCheck } from '../systems/momentum';
import { currentIntent } from '../systems/monster';
import { candidatesOn } from '../systems/targeting';
import { fightOf, type Outcome, reject, withEncounter, withMonster } from './combatContext';
import { win } from './combatOutcome';
import type { GameEvent } from './events';
import { monsterActs } from './monsterTurn';
import type { GameState } from './state';

const FLANK_BONUS = 1;
const CRIT_BONUS = 1;

/** The player at the front of the queue makes a basic attack. */
export function attack(
  state: GameState,
  cartridge: Cartridge,
  rolls: number[] | undefined,
): Outcome {
  const fight = fightOf(state, cartridge);
  const id = fight?.enc.queue[0];
  const player = state.players.find((p) => p.id === id);
  if (!fight || !player) return reject('notAllowedNow');
  const { data, monster } = fight;
  const guarded = currentIntent(monster, data).type === 'guard';
  const dice: DiceSource =
    state.diceMode === 'digital'
      ? { kind: 'digital', rng: state.rng }
      : { kind: 'manual', values: rolls ?? [] };
  const out = resolveCheck(attackInput(player, data, guarded, cartridge), dice);
  if ('error' in out) return reject(out.error);
  const result: CheckResult = out.result;
  let rng = out.dice.kind === 'digital' ? out.dice.rng : state.rng;

  const weapon = weaponStats(player, cartridge);
  const immune =
    weapon.damageType !== undefined && (data.immuneTo ?? []).includes(weapon.damageType);
  const flanked = candidatesOn(state, fight.enc.cell).some((p) => p.id !== player.id);
  let damage = 0;
  if (result.success && !immune) {
    damage = weapon.damage + (flanked ? FLANK_BONUS : 0) + (result.natural === 10 ? CRIT_BONUS : 0);
  }
  const health = Math.max(0, monster.health - damage);
  const events: GameEvent[] = [{ type: 'attackRolled', playerId: player.id, result, damage }];
  if (result.success && immune) {
    events.push({ type: 'immune', playerId: player.id, damageType: weapon.damageType as string });
  } else if (result.success) {
    events.push({ type: 'monsterDamaged', amount: damage, health });
  } else {
    const [text, after] = pickOne(data.narration.miss, rng);
    rng = after;
    if (text) events.push({ type: 'attackMissed', playerId: player.id, text });
  }

  const updated = {
    ...monster,
    health,
    participants: monster.participants.includes(player.id)
      ? monster.participants
      : [...monster.participants, player.id],
    lastAttackerId: damage > 0 ? player.id : monster.lastAttackerId,
  };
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

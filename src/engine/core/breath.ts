import type { Cartridge } from '../cartridge/types';
import { breathOf } from '../systems/traits';
import { actorOf, completeAction, isRejected } from './actor';
import { type Outcome, participate, reject, withMonster } from './combatContext';
import { win } from './combatOutcome';
import type { GameEvent } from './events';
import type { GameState } from './state';

/** Race breath: fixed damage, no roll, no energy, ignores evasion and immunities; once per player per monster. */
export function breath(state: GameState, cartridge: Cartridge): Outcome {
  const who = actorOf(state, cartridge);
  if (isRejected(who)) return who;
  const { player, fight } = who;
  const own = breathOf(player, cartridge);
  if (!fight || !own) return reject('notAllowedNow');
  if (fight.monster.breathUsedBy.includes(player.id)) return reject('breathUsed');
  const health = Math.max(0, fight.monster.health - own.damage);
  const monster = {
    ...participate(fight.monster, player.id),
    health,
    lastAttackerId: player.id,
    breathUsedBy: [...fight.monster.breathUsedBy, player.id],
  };
  const events: GameEvent[] = [
    { type: 'breathUsed', playerId: player.id, damage: own.damage, health },
    { type: 'monsterDamaged', amount: own.damage, health },
  ];
  const next = withMonster(state, fight, monster);
  if (health === 0) {
    const won = win(next, { ...fight, monster });
    return { state: won.state, events: [...events, ...won.events] };
  }
  return completeAction(next, cartridge, true, player.id, events);
}

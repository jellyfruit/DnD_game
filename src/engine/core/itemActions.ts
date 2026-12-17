import type { Cartridge } from '../cartridge/types';
import { applyPlayerEffects } from '../systems/playerEffects';
import { actorOf, completeAction, isRejected, patchPlayer, tileTarget } from './actor';
import { type Outcome, participate, reject, withMonster } from './combatContext';
import { win } from './combatOutcome';
import type { GameEvent } from './events';
import type { GameState } from './state';

/** Consumable the actor can use: in the bag, a consumable, not a reroll item. */
export const isUsableConsumable = (cartridge: Cartridge, itemId: string): boolean => {
  const item = cartridge.byId.items[itemId];
  return item?.kind === 'consumable' && item.reroll !== true;
};

/** Use a consumable on self or a conscious ally on the tile; `damageMonster` hits the current monster. */
export function useItem(
  state: GameState,
  cartridge: Cartridge,
  itemId: string,
  targetId: string | undefined,
): Outcome {
  const who = actorOf(state, cartridge);
  if (isRejected(who)) return who;
  const { player, fight } = who;
  const at = player.bag.indexOf(itemId);
  if (at < 0) return reject('noItem');
  if (!isUsableConsumable(cartridge, itemId)) return reject('notUsable');
  const target = tileTarget(state, player, targetId, true);
  if (isRejected(target)) return target;
  const spent = patchPlayer(state, player.id, (p) => ({
    ...p,
    bag: p.bag.filter((_, i) => i !== at),
  }));
  const effects = cartridge.byId.items[itemId]?.use ?? [];
  const out = applyPlayerEffects(spent, target.id, effects, fight !== null);
  const events: GameEvent[] = [
    { type: 'itemUsed', playerId: player.id, targetId: target.id, itemId },
    ...out.events,
  ];
  if (out.state.phase === 'DEFEAT') return { state: { ...out.state, encounter: null }, events };
  const hit = out.events.flatMap((e) => (e.type === 'effectsApplied' ? e.events : []));
  const damage = hit.reduce((sum, e) => sum + (e.type === 'monsterDamage' ? e.amount : 0), 0);
  if (!fight || damage === 0)
    return completeAction(out.state, cartridge, fight !== null, player.id, events);
  const health = Math.max(0, fight.monster.health - damage);
  const monster = {
    ...participate(fight.monster, player.id),
    health,
    lastAttackerId: player.id,
  };
  events.push({ type: 'monsterDamaged', amount: damage, health });
  const next = withMonster(out.state, fight, monster);
  if (health === 0) {
    const won = win(next, { ...fight, monster });
    return { state: won.state, events: [...events, ...won.events] };
  }
  return completeAction(next, cartridge, true, player.id, events);
}

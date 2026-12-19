import type { Cartridge } from '../cartridge/types';
import { GEAR_SLOTS, gearChange, slotOf } from '../systems/gear';
import { kinds } from '../systems/stash';
import { BAG_MAX } from '../systems/traits';
import type { AvailableAction } from './available';
import type { GameState, Player } from './state';

/** Wear gear from the bag (one entry per kind) or take off what is worn (C4). */
function gearActions(p: Player, cartridge: Cartridge): AvailableAction[] {
  const wear = kinds(p.bag).flatMap((itemId): AvailableAction[] => {
    const item = cartridge.byId.items[itemId];
    if (!item || !slotOf(item)) return [];
    return [{ type: 'equip', enabled: true, itemId, gear: gearChange(p, item, cartridge) }];
  });
  const off = GEAR_SLOTS.flatMap((slot): AvailableAction[] => {
    const itemId = p.equipment[slot];
    if (!itemId) return [];
    return p.bag.length >= BAG_MAX
      ? [{ type: 'unequip', enabled: false, slot, itemId, reason: 'bagFull' }]
      : [{ type: 'unequip', enabled: true, slot, itemId }];
  });
  return [...wear, ...off];
}

/** Give one item (one entry per kind) or one gold to each conscious player on the tile (C7). */
function giveActions(state: GameState, p: Player): AvailableAction[] {
  const others = state.players.filter(
    (o) =>
      o.id !== p.id &&
      !o.ko &&
      o.position.row === p.position.row &&
      o.position.col === p.position.col,
  );
  return others.flatMap((o): AvailableAction[] => [
    ...kinds(p.bag).map(
      (itemId): AvailableAction =>
        o.bag.length >= BAG_MAX
          ? { type: 'give', enabled: false, targetId: o.id, itemId, reason: 'bagFull' }
          : { type: 'give', enabled: true, targetId: o.id, itemId },
    ),
    ...(p.gold > 0 ? [{ type: 'give', enabled: true, targetId: o.id } as AvailableAction] : []),
  ]);
}

/** What the player whose turn it is can do with their bag outside fights: gear and giving. */
export function bagActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  const p = state.players[state.turn.current];
  if (!p || p.ko) return [];
  return [...gearActions(p, cartridge), ...giveActions(state, p)];
}

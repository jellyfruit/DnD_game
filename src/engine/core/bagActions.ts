import type { Cartridge } from '../cartridge/types';
import { slotOf } from '../systems/gear';
import { withoutOne } from '../systems/stash';
import { BAG_MAX } from '../systems/traits';
import type { Action } from './actions';
import { isRejected, patchPlayer, tileTarget } from './actor';
import { liveBossTile, type Outcome } from './combatContext';
import type { GameState, Player } from './state';

const reject = (code: string): Outcome => ({ rejected: { code } });

/** Give one item or one gold to a conscious player on the tile (C7). */
function give(
  state: GameState,
  player: Player,
  targetId: string,
  itemId: string | undefined,
): Outcome {
  const target = tileTarget(state, player, targetId, false);
  if (isRejected(target)) return target;
  let s: GameState;
  if (itemId === undefined) {
    if (player.gold < 1) return reject('notEnoughGold');
    s = patchPlayer(state, player.id, (p) => ({ ...p, gold: p.gold - 1 }));
    s = patchPlayer(s, target.id, (p) => ({ ...p, gold: p.gold + 1 }));
  } else {
    if (!player.bag.includes(itemId)) return reject('notInBag');
    if (target.bag.length >= BAG_MAX) return reject('bagFull');
    s = patchPlayer(state, player.id, (p) => ({ ...p, bag: withoutOne(p.bag, itemId) }));
    s = patchPlayer(s, target.id, (p) => ({ ...p, bag: [...p.bag, itemId] }));
  }
  const event = { type: 'gave' as const, playerId: player.id, targetId: target.id };
  return { state: s, events: [itemId === undefined ? event : { ...event, itemId }] };
}

/** Wear gear, take it off, or give (C4, C7): free, outside fights. Null when not one. */
export function applyBagAction(
  state: GameState,
  action: Action,
  cartridge: Cartridge,
): Outcome | null {
  if (action.type !== 'equip' && action.type !== 'unequip' && action.type !== 'give') return null;
  if (state.turn.koNotice) return reject('acknowledgeFirst');
  const player = state.players[state.turn.current];
  if (!player || player.ko) return reject('notAllowedNow');
  if (liveBossTile(state, cartridge)) return reject('notAllowedNow');
  if (action.type === 'give') return give(state, player, action.targetId, action.itemId);
  let next = player;
  if (action.type === 'equip') {
    const item = cartridge.byId.items[action.itemId];
    if (!item || !player.bag.includes(action.itemId)) return reject('notInBag');
    const slot = slotOf(item);
    if (!slot) return reject('notWearable');
    const old = player.equipment[slot];
    const bag = withoutOne(player.bag, item.id);
    next = {
      ...player,
      bag: old ? [...bag, old] : bag,
      equipment: { ...player.equipment, [slot]: item.id },
    };
  } else {
    const old = player.equipment[action.slot];
    if (!old) return reject('nothingWorn');
    if (player.bag.length >= BAG_MAX) return reject('bagFull');
    next = {
      ...player,
      bag: [...player.bag, old],
      equipment: { ...player.equipment, [action.slot]: null },
    };
  }
  const itemId = action.type === 'equip' ? action.itemId : (player.equipment[action.slot] ?? '');
  return {
    state: {
      ...state,
      players: state.players.map((p, i) => (i === state.turn.current ? next : p)),
    },
    events: [
      action.type === 'equip'
        ? { type: 'equipped', playerId: player.id, itemId }
        : { type: 'unequipped', playerId: player.id, itemId },
    ],
  };
}

import type { Cartridge } from '../cartridge/types';
import { slotOf } from '../systems/gear';
import { withoutOne } from '../systems/stash';
import { BAG_MAX } from '../systems/traits';
import type { Action } from './actions';
import { liveBossTile, type Outcome } from './combatContext';
import type { GameState } from './state';

const reject = (code: string): Outcome => ({ rejected: { code } });

/** Wear gear from the bag or take it off (C4): free, outside fights. Null when not one. */
export function applyGearAction(
  state: GameState,
  action: Action,
  cartridge: Cartridge,
): Outcome | null {
  if (action.type !== 'equip' && action.type !== 'unequip') return null;
  if (state.turn.koNotice) return reject('acknowledgeFirst');
  const player = state.players[state.turn.current];
  if (!player || player.ko) return reject('notAllowedNow');
  if (liveBossTile(state, cartridge)) return reject('notAllowedNow');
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

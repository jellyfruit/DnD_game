import type { Cartridge } from '../cartridge/types';
import { onCamp, restBlock, restCost, restedHealth } from '../systems/camp';
import { buyBlock, shopItems, shopPrice } from '../systems/shop';
import type { Action } from './actions';
import type { Outcome } from './combatContext';
import type { GameState } from './state';
import { passTurn } from './turnActions';

const reject = (code: string): Outcome => ({ rejected: { code } });

/** Camp (ENGINE section 7, C1/C2/C8): open the camp screen on a camp tile, rest, shop, go back. Null when not one. */
export function applyCampAction(
  state: GameState,
  action: Action,
  cartridge: Cartridge,
): Outcome | null {
  const player = state.players[state.turn.current];
  switch (action.type) {
    case 'openCamp':
      if (state.turn.koNotice) return reject('acknowledgeFirst');
      if (!player || player.ko || !onCamp(state, player)) return reject('notOnCamp');
      return {
        state: { ...state, phase: 'CAMP' },
        events: [{ type: 'phaseChanged', from: 'EXPLORE', to: 'CAMP' }],
      };
    case 'closeCamp':
      return {
        state: { ...state, phase: 'EXPLORE' },
        events: [{ type: 'phaseChanged', from: 'CAMP', to: 'EXPLORE' }],
      };
    case 'rest': {
      if (!player) return reject('notAllowedNow');
      const block = restBlock(action.kind, player, cartridge);
      if (block) return reject(block);
      const cost = restCost(action.kind, player, cartridge);
      const rested = {
        ...player,
        health: restedHealth(action.kind, player),
        energy: player.maxEnergy,
        gold: player.gold - cost,
      };
      const next: GameState = {
        ...state,
        players: state.players.map((p, i) => (i === state.turn.current ? rested : p)),
      };
      const events = [
        {
          type: 'rested' as const,
          playerId: player.id,
          kind: action.kind,
          health: rested.health - player.health,
          energy: rested.energy - player.energy,
          gold: cost,
        },
      ];
      if (action.kind === 'feast') return { state: next, events };
      // a nap takes the rest of the turn: back to the map, next player
      const passed = passTurn({ ...next, phase: 'EXPLORE' }, cartridge);
      if ('rejected' in passed) return passed;
      return { state: passed.state, events: [...events, ...passed.events] };
    }
    case 'buy': {
      const item = cartridge.byId.items[action.itemId];
      if (!player) return reject('notAllowedNow');
      if (!item || !shopItems(cartridge).includes(item)) return reject('notForSale');
      const block = buyBlock(item, player);
      if (block) return reject(block);
      const gold = shopPrice(item, player);
      const bought = { ...player, gold: player.gold - gold, bag: [...player.bag, item.id] };
      return {
        state: {
          ...state,
          players: state.players.map((p, i) => (i === state.turn.current ? bought : p)),
        },
        events: [{ type: 'bought', playerId: player.id, itemId: item.id, gold }],
      };
    }
    default:
      return null;
  }
}

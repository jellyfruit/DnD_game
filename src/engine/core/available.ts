import type { Cartridge } from '../cartridge/types';
import { onCamp, type RestKind, restBlock, restCost } from '../systems/camp';
import { GEAR_SLOTS, type GearChange, type GearSlot, gearChange, slotOf } from '../systems/gear';
import type { Dir } from '../systems/grid';
import { firstIncompleteSlot } from '../systems/party';
import { buyBlock, shopItems, shopPrice } from '../systems/shop';
import { kinds } from '../systems/stash';
import { BAG_MAX } from '../systems/traits';
import type { Action } from './actions';
import { combatActions, engageActions } from './availableCombat';
import { mapExploreActions, previewActionsList } from './availableMap';
import { itemEntries, skillEntries } from './availablePlay';
import { liveBossTile } from './combatContext';
import { LEGAL_ACTIONS } from './fsm';
import type { Cell, GameState, RerollSource } from './state';

export type AvailableAction = {
  type: Action['type'];
  enabled: boolean;
  reason?: string;
  targetId?: string;
  playerId?: string;
  need?: number;
  moveId?: string;
  /** Hit damage before crit, immunity and flanking. */
  damage?: number;
  targetCell?: Cell;
  dir?: Dir;
  itemId?: string;
  source?: RerollSource;
  restKind?: RestKind;
  slot?: GearSlot;
  /** What wearing this item changes (equip only). */
  gear?: GearChange[];
  /** Gold this action costs. */
  cost?: number;
};

function exploreActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  const active = state.players[state.turn.current];
  const list: AvailableAction[] = [{ type: 'setDiceMode', enabled: true }];
  if (state.turn.koNotice) {
    return [
      { type: 'endTurn', enabled: false, reason: 'acknowledgeFirst' },
      { type: 'acknowledgeKo', enabled: true },
      ...list,
    ];
  }
  const rescues = state.players
    .filter(
      (p) =>
        active &&
        p.id !== active.id &&
        p.ko &&
        p.position.row === active.position.row &&
        p.position.col === active.position.col,
    )
    .map(
      (p): AvailableAction => ({
        type: 'rescue',
        enabled: true,
        targetId: p.id,
      }),
    );
  const onBoss = liveBossTile(state, cartridge) !== null;
  const free = active
    ? [
        ...skillEntries(state, cartridge, active, null),
        ...itemEntries(state, cartridge, active, false),
      ]
    : [];
  // on a live boss tile only fighting, retreat and rendezvous actions (ENGINE section 2)
  const gear = onBoss ? [] : gearActions(state, cartridge);
  const camp: AvailableAction[] =
    active && !active.ko && onCamp(state, active) ? [{ type: 'openCamp', enabled: true }] : [];
  return [
    { type: 'endTurn', enabled: true },
    ...camp,
    ...rescues,
    ...free,
    ...gear,
    ...(onBoss ? engageActions() : mapExploreActions(state, cartridge)),
    ...list,
  ];
}

/** Wear gear from the bag (one entry per kind) or take off what is worn (C4); outside fights. */
function gearActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  const p = state.players[state.turn.current];
  if (!p || p.ko) return [];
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

/** In the camp screen: the two rests and the shop (with their gold cost), the stash moves, and Back. */
function campActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  const active = state.players[state.turn.current];
  const rests = active
    ? (['nap', 'feast'] as const).map((restKind): AvailableAction => {
        const reason = restBlock(restKind, active, cartridge);
        const cost = restCost(restKind, active, cartridge);
        return {
          type: 'rest',
          enabled: reason === null,
          restKind,
          ...(cost > 0 ? { cost } : {}),
          ...(reason ? { reason } : {}),
        };
      })
    : [];
  const shop = active
    ? shopItems(cartridge).map((item): AvailableAction => {
        const reason = buyBlock(item, active);
        return {
          type: 'buy',
          enabled: reason === null,
          itemId: item.id,
          cost: shopPrice(item, active),
          ...(reason ? { reason } : {}),
        };
      })
    : [];
  const stash: AvailableAction[] = active
    ? [
        ...kinds(active.bag).map(
          (itemId): AvailableAction => ({
            type: 'toStash',
            enabled: true,
            itemId,
          }),
        ),
        ...kinds(state.campStash).map(
          (itemId): AvailableAction =>
            active.bag.length >= BAG_MAX
              ? { type: 'fromStash', enabled: false, itemId, reason: 'bagFull' }
              : { type: 'fromStash', enabled: true, itemId },
        ),
      ]
    : [];
  return [
    ...rests,
    ...shop,
    ...stash,
    ...gearActions(state, cartridge),
    { type: 'closeCamp', enabled: true },
    { type: 'setDiceMode', enabled: true },
  ];
}

/** While a reroll is offered nothing else is legal. */
function rerollActions(state: GameState): AvailableAction[] {
  const offer = state.rerollOffer;
  if (!offer) return [];
  return [
    ...offer.sources.map(
      (source): AvailableAction => ({
        type: 'reroll',
        enabled: true,
        source,
        playerId: offer.playerId,
      }),
    ),
    { type: 'declineReroll', enabled: true, playerId: offer.playerId },
  ];
}

export function getAvailableActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  if (state.rerollOffer) return rerollActions(state);
  if (state.phase === 'EXPLORE') return exploreActions(state, cartridge);
  if (state.phase === 'TILE_PREVIEW') {
    return [...previewActionsList(state), { type: 'setDiceMode', enabled: true }];
  }
  if (state.phase === 'ENCOUNTER') return combatActions(state, cartridge);
  if (state.phase === 'CAMP') return campActions(state, cartridge);
  return LEGAL_ACTIONS[state.phase].map((type): AvailableAction => {
    if (type === 'startAdventure' && firstIncompleteSlot(state.setup ?? []) >= 0) {
      return { type, enabled: false, reason: 'setupIncomplete' };
    }
    return { type, enabled: true };
  });
}

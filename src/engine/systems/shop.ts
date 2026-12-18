import type { Cartridge, ItemData } from '../cartridge/types';
import type { Player } from '../core/state';
import { BAG_MAX } from './traits';

/** Stat slot (0-based) whose value gives the shop discount, and the value it needs. */
export const DISCOUNT_STAT = 3;
export const DISCOUNT_AT = 3;

/** Everything the camp shop sells (C2): every priced item marked `shop`, always in stock. */
export const shopItems = (cartridge: Cartridge): ItemData[] =>
  cartridge.items.filter((i) => i.shop && i.price !== undefined);

/** What the player pays: 1 gold off when stat slot 4 is 3 or more, never below 1. */
export function shopPrice(item: ItemData, player: Player): number {
  const price = item.price ?? 0;
  const off = (player.stats[DISCOUNT_STAT] ?? 0) >= DISCOUNT_AT ? 1 : 0;
  return Math.max(1, price - off);
}

/** Why the player cannot buy this now, or null when they can. */
export function buyBlock(item: ItemData, player: Player): string | null {
  if (player.bag.length >= BAG_MAX) return 'bagFull';
  if (player.gold < shopPrice(item, player)) return 'notEnoughGold';
  return null;
}

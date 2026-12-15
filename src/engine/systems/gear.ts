import type { Cartridge, ItemData } from '../cartridge/types';
import type { Player } from '../core/state';

export const BASIC_DAMAGE = 2;

export type WeaponStats = { stat: number; damage: number; damageType: string | undefined };

export function equippedItems(player: Player, cartridge: Cartridge): ItemData[] {
  return Object.values(player.equipment).flatMap((id) => {
    const item = id ? cartridge.byId.items[id] : undefined;
    return item ? [item] : [];
  });
}

/** Equipped weapon's stat slot and damage; bare hands use slot 0 and basic damage. */
export function weaponStats(player: Player, cartridge: Cartridge): WeaponStats {
  const weapon = player.equipment.weapon
    ? cartridge.byId.items[player.equipment.weapon]?.weapon
    : undefined;
  if (!weapon) return { stat: 0, damage: BASIC_DAMAGE, damageType: undefined };
  return { stat: weapon.stat, damage: weapon.damage, damageType: weapon.damageType };
}

/** Sum of `statBonus` on `slot` over all equipped items. */
export const gearStatBonus = (player: Player, slot: number, cartridge: Cartridge): number =>
  equippedItems(player, cartridge).reduce((sum, i) => sum + (i.statBonus?.[slot] ?? 0), 0);

export const gearDodgeBonus = (player: Player, cartridge: Cartridge): number =>
  equippedItems(player, cartridge).reduce((sum, i) => sum + (i.dodgeBonus ?? 0), 0);

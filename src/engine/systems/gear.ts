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

export type GearSlot = 'weapon' | 'armor' | 'trinket';
export const GEAR_SLOTS: readonly GearSlot[] = ['weapon', 'armor', 'trinket'];

/** The gear slot an item goes into, or null for things that are used, not worn. */
export const slotOf = (item: ItemData): GearSlot | null =>
  item.kind === 'consumable' ? null : item.kind;

export type GearChange =
  { what: 'hit' | 'damage' | 'dodge'; by: number } | { what: 'stat'; stat: number; by: number };

type Numbers = { hit: number; damage: number; dodge: number; stats: number[]; weaponStat: number };

function numbers(player: Player, cartridge: Cartridge): Numbers {
  const w = weaponStats(player, cartridge);
  const stats = [0, 1, 2, 3].map((slot) => gearStatBonus(player, slot, cartridge));
  return {
    hit: (player.stats[w.stat as 0 | 1 | 2 | 3] ?? 0) + (stats[w.stat] ?? 0),
    damage: w.damage,
    dodge: gearDodgeBonus(player, cartridge),
    stats,
    weaponStat: w.stat,
  };
}

/**
 * What wearing `item` (in place of what is in its slot now) changes, for the card (C4): to-hit,
 * damage, dodge, and stat bonuses on stats the weapon does not use (those show as to-hit).
 */
export function gearChange(player: Player, item: ItemData, cartridge: Cartridge): GearChange[] {
  const slot = slotOf(item);
  if (!slot) return [];
  const now = numbers(player, cartridge);
  const then = numbers(
    { ...player, equipment: { ...player.equipment, [slot]: item.id } },
    cartridge,
  );
  const out: GearChange[] = [];
  for (const what of ['hit', 'damage', 'dodge'] as const) {
    if (then[what] !== now[what]) out.push({ what, by: then[what] - now[what] });
  }
  then.stats.forEach((v, stat) => {
    const by = v - (now.stats[stat] ?? 0);
    if (by !== 0 && stat !== then.weaponStat) out.push({ what: 'stat', stat, by });
  });
  return out;
}

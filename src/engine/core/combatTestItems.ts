import type { ItemData } from '../cartridge/types';

const base = { icon: 'x', name: 'item.stick' } as const;

export const fireStick: ItemData = {
  ...base,
  id: 'fire-stick',
  kind: 'weapon',
  weapon: { stat: 0, damage: 3, damageType: 'blunt' },
};
export const keenBlade: ItemData = {
  ...base,
  id: 'keen-blade',
  kind: 'weapon',
  statBonus: [1, 0, 0, 0],
  weapon: { stat: 1, damage: 4 },
};
export const ring: ItemData = { ...base, id: 'ring', kind: 'trinket', statBonus: [1, 0, 0, 0] };
export const heavyVest: ItemData = { ...base, id: 'heavy-vest', kind: 'armor', dodgeBonus: 2 };

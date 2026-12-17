import type { EffectData } from '../cartridge/types';

export type EffectTarget = {
  health: number;
  maxHealth: number;
  energy: number;
  maxEnergy: number;
  gold: number;
  stars: number;
  bag: string[];
  flags: string[];
  tileCleared: boolean;
  won: boolean;
};

export type EffectEvent =
  | { type: 'healthChanged'; from: number; to: number }
  | { type: 'healthZero' }
  | { type: 'energyChanged'; from: number; to: number }
  | { type: 'goldChanged'; from: number; to: number }
  | { type: 'starsGained'; amount: number }
  | { type: 'itemGained'; item: string }
  | { type: 'bagFull'; item: string }
  | { type: 'itemRemoved'; item: string }
  | { type: 'itemMissing'; item: string }
  | { type: 'flagSet'; flag: string }
  | { type: 'tileCleared' }
  | { type: 'monsterDamage'; amount: number }
  | { type: 'noTarget' }
  | { type: 'gameWon' };

export const BAG_SIZE = 6;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function applyOne(
  e: EffectData,
  t: EffectTarget,
  inFight: boolean,
): { target: EffectTarget; events: EffectEvent[] } {
  switch (e.type) {
    case 'modifyHealth': {
      const to = clamp(t.health + e.amount, 0, t.maxHealth);
      if (to === t.health) return { target: t, events: [] };
      const events: EffectEvent[] = [{ type: 'healthChanged', from: t.health, to }];
      if (to === 0) events.push({ type: 'healthZero' });
      return { target: { ...t, health: to }, events };
    }
    case 'modifyEnergy': {
      const to = clamp(t.energy + e.amount, 0, t.maxEnergy);
      if (to === t.energy) return { target: t, events: [] };
      return {
        target: { ...t, energy: to },
        events: [{ type: 'energyChanged', from: t.energy, to }],
      };
    }
    case 'modifyGold': {
      const to = Math.max(0, t.gold + e.amount);
      if (to === t.gold) return { target: t, events: [] };
      return {
        target: { ...t, gold: to },
        events: [{ type: 'goldChanged', from: t.gold, to }],
      };
    }
    case 'grantStars':
      return {
        target: { ...t, stars: t.stars + e.amount },
        events: [{ type: 'starsGained', amount: e.amount }],
      };
    case 'grantItem':
      if (t.bag.length >= BAG_SIZE) {
        return { target: t, events: [{ type: 'bagFull', item: e.item }] };
      }
      return {
        target: { ...t, bag: [...t.bag, e.item] },
        events: [{ type: 'itemGained', item: e.item }],
      };
    case 'removeItem': {
      const i = t.bag.indexOf(e.item);
      if (i < 0) return { target: t, events: [{ type: 'itemMissing', item: e.item }] };
      return {
        target: { ...t, bag: t.bag.filter((_, j) => j !== i) },
        events: [{ type: 'itemRemoved', item: e.item }],
      };
    }
    case 'setFlag':
      if (t.flags.includes(e.flag)) return { target: t, events: [] };
      return {
        target: { ...t, flags: [...t.flags, e.flag] },
        events: [{ type: 'flagSet', flag: e.flag }],
      };
    case 'clearTile':
      return {
        target: { ...t, tileCleared: true },
        events: [{ type: 'tileCleared' }],
      };
    case 'damageMonster':
      return {
        target: t,
        events: [inFight ? { type: 'monsterDamage', amount: e.amount } : { type: 'noTarget' }],
      };
    case 'winGame':
      return { target: { ...t, won: true }, events: [{ type: 'gameWon' }] };
  }
}

/** `inFight`: a monster is there to take `damageMonster`; otherwise that effect reports `noTarget`. */
export function applyEffects(
  effects: EffectData[],
  target: EffectTarget,
  inFight = false,
): { target: EffectTarget; events: EffectEvent[] } {
  let current: EffectTarget = {
    ...target,
    bag: [...target.bag],
    flags: [...target.flags],
  };
  const events: EffectEvent[] = [];
  for (const e of effects) {
    const r = applyOne(e, current, inFight);
    current = r.target;
    events.push(...r.events);
  }
  return { target: current, events };
}

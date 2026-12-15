import type * as v from 'valibot';
import type { Stats } from '../cartridge/schema/common';
import type { ConditionData } from '../cartridge/types';

export type ConditionContext = {
  flags: string[];
  items: string[];
  stats: v.InferOutput<typeof Stats>;
  race: string;
};

export function checkCondition(c: ConditionData, ctx: ConditionContext): boolean {
  switch (c.type) {
    case 'hasFlag':
      return ctx.flags.includes(c.flag);
    case 'notFlag':
      return !ctx.flags.includes(c.flag);
    case 'hasItem':
      return ctx.items.includes(c.item);
    case 'statAtLeast':
      return (ctx.stats[c.stat] ?? 0) >= c.value;
    case 'raceIs':
      return ctx.race === c.race;
  }
}

export function checkAll(cs: ConditionData[] | undefined, ctx: ConditionContext): boolean {
  return (cs ?? []).every((c) => checkCondition(c, ctx));
}

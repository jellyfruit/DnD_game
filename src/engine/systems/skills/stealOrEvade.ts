import type { MonsterState } from '../../core/state';
import { BAG_SIZE } from '../../rules/effects';

export type Theft = {
  monster: MonsterState;
  gold: number;
  item: string | null;
  /** The item went to the camp stash because the bag was full. */
  stashed: boolean;
};

/** Take 1 gold, else the first loot item; the monster's next action is negated either way. */
export function steal(monster: MonsterState, bagSize: number): Theft {
  const negated = { ...monster, negated: true };
  if (monster.goldLeft > 0) {
    return {
      monster: { ...negated, goldLeft: monster.goldLeft - 1 },
      gold: 1,
      item: null,
      stashed: false,
    };
  }
  const [item, ...rest] = monster.lootLeft;
  if (item === undefined) return { monster: negated, gold: 0, item: null, stashed: false };
  return {
    monster: { ...negated, lootLeft: rest },
    gold: 0,
    item,
    stashed: bagSize >= BAG_SIZE,
  };
}

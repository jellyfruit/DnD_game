import type { Cell, GameState, MonsterState, Player } from '../core/state';
import { nextInt, type RngState } from '../rules/rng';
import { FIGHT_RANGE, within } from './room/near';

export const MERCY_LIMIT = 2;

/** Conscious players in the fight at `cell`: on it (tile map) or within 2 steps (room map, M6). */
export const candidatesOn = (state: GameState, cell: Cell): Player[] =>
  state.players.filter((p) => !p.ko && within(state, p.position, cell, FIGHT_RANGE));

/** First candidate after `lastId` in player order, wrapping; the first candidate if none. */
function rotateAfter(state: GameState, cands: Player[], lastId: string | undefined): Player {
  const first = cands[0] as Player;
  const last = state.players.findIndex((p) => p.id === lastId);
  if (last < 0) return first;
  const n = state.players.length;
  for (let i = 1; i <= n; i++) {
    const p = state.players[(last + i) % n] as Player;
    const hit = cands.find((c) => c.id === p.id);
    if (hit) return hit;
  }
  return first;
}

const weakest = (cands: Player[]): Player =>
  cands.reduce((best, p) => (p.health < best.health ? p : best), cands[0] as Player);

export type TargetPick = { targetId: string | null; monster: MonsterState; rng: RngState };

/** Choose the monster's target by `rule`, then apply the mercy rule. Pure. */
export function pickTarget(
  state: GameState,
  monster: MonsterState,
  rule: string,
  cell: Cell,
): TargetPick {
  const cands = candidatesOn(state, cell);
  if (cands.length === 0) return { targetId: null, monster, rng: state.rng };
  let rng = state.rng;
  let next = monster;
  const rotate = () => rotateAfter(state, cands, monster.recentTargets.at(-1));
  let pick: Player;
  switch (rule) {
    case 'focus': {
      const kept = cands.find((p) => p.id === monster.focusId);
      pick = kept ?? weakest(cands);
      if (!kept) next = { ...monster, focusId: pick.id };
      break;
    }
    case 'weakest':
      pick = weakest(cands);
      break;
    case 'revenge':
      pick = cands.find((p) => p.id === monster.lastAttackerId) ?? rotate();
      break;
    case 'random': {
      const [i, after] = nextInt(rng, 0, cands.length - 1);
      rng = after;
      pick = cands[i] as Player;
      break;
    }
    default:
      pick = rotate();
  }
  const recent = monster.recentTargets;
  if (
    cands.length > 1 &&
    recent.length >= MERCY_LIMIT &&
    recent.slice(-MERCY_LIMIT).every((id) => id === pick.id)
  ) {
    pick = rotateAfter(state, cands, pick.id);
  }
  return { targetId: pick.id, monster: next, rng };
}

import type { Cartridge, PuzzleData } from '../../cartridge/types';
import type { GameState, Player } from '../../core/state';
import type { CheckInput } from '../../rules/check';
import { buildCheck } from '../checkPipeline';
import { DEFAULT_PUZZLE_DC } from '.';

/** The puzzle stat: the highest among conscious players on the active player's tile (joint puzzle). */
export function puzzleStat(state: GameState, player: Player, slot: 0 | 1 | 2 | 3): number {
  const here = state.players.filter(
    (p) =>
      !p.ko && p.position.row === player.position.row && p.position.col === player.position.col,
  );
  return Math.max(player.stats[slot], ...here.map((p) => p.stats[slot]));
}

/** The clue check on entering a puzzle (P1): the puzzle's stat against its DC. */
export function clueInput(
  state: GameState,
  player: Player,
  puzzle: PuzzleData,
  cartridge: Cartridge,
): CheckInput {
  const slot = puzzle.stat as 0 | 1 | 2 | 3;
  return buildCheck(
    player,
    {
      dc: puzzle.dc ?? DEFAULT_PUZZLE_DC,
      stat: puzzleStat(state, player, slot),
      statSlot: slot,
      gear: { slot },
      trait: 'puzzle',
    },
    cartridge,
  );
}

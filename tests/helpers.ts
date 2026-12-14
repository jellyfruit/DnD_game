import { createRegistry, discoverCartridges } from '../src/modules';
import type { RawCartridgeFiles } from '../src/engine/moduleLoader';
import type { StoryCartridge, TileBoardDefinition, TileBoardSave } from '../src/types/engine';
import { cellsOf, routesFrom, stepsPerTurnOf } from '../src/engine/mapEngine';

export function demoRaw(): RawCartridgeFiles {
  return structuredClone(discoverCartridges()['demo-trial']);
}

export function demoCartridge(): StoryCartridge {
  const c = createRegistry().get('demo-trial');
  if (!c) throw new Error('demo-trial failed to load');
  return c;
}

export function stageCartridge(): StoryCartridge {
  const c = createRegistry().get('stage-trial');
  if (!c) throw new Error('stage-trial failed to load');
  return c;
}

export function starbellCartridge(): StoryCartridge {
  const c = createRegistry().get('fantasy-starbell');
  if (!c) throw new Error('fantasy-starbell failed to load');
  return c;
}

/**
 * A kid tapping the glowing tile that is closest to where the hidden story beat feels to be. The bot cheats only by knowing
 * the anchor; the fallback flips make sure it never needs more than a few taps. Returns null when nothing glows.
 */
export function nextTileToFlip(cart: StoryCartridge, map: TileBoardSave): string | null {
  const board = cart.tileBoards.find((b) => b.id === map.boardId)!;
  const open = cellsOf(board, map).filter((c) => map.tileStatus[c.id] === 'available');
  if (open.length === 0) return null;
  const goal = map.anchor ?? open[0];
  const dist = (c: { row: number; col: number }) => Math.abs(c.row - goal.row) + Math.abs(c.col - goal.col);
  return stepToward(board, map, open.sort((a, b) => dist(a) - dist(b))[0].id);
}

/** DESIGN §14.10: the target itself when it is within one move, else as far along the way as one move goes. */
export function stepToward(board: TileBoardDefinition, map: TileBoardSave, targetId: string): string {
  const route = routesFrom(board, map).get(targetId);
  if (!route) return targetId;
  const budget = stepsPerTurnOf(board);
  return route.steps <= budget ? targetId : route.path[budget - 1];
}

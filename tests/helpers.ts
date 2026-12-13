import { createRegistry, discoverCartridges } from '../src/modules';
import type { RawCartridgeFiles } from '../src/engine/moduleLoader';
import type { StoryCartridge, TileBoardSave } from '../src/types/engine';
import { cellsOf } from '../src/engine/mapEngine';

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
 * A kid tapping the glowing tile that gets closest to the next story tile (path tiles in between are flipped on the way).
 * Returns null when nothing glows.
 */
export function nextTileToFlip(cart: StoryCartridge, map: TileBoardSave): string | null {
  const board = cart.tileBoards.find((b) => b.id === map.boardId)!;
  const target = board.tiles.find((t) => map.tileStatus[t.id] !== 'cleared' && t.kind !== 'start') ?? board.tiles[0];
  const open = cellsOf(board).filter((c) => map.tileStatus[c.id] === 'available');
  if (open.length === 0) return null;
  const dist = (c: { row: number; col: number }) => Math.abs(c.row - target.row) + Math.abs(c.col - target.col);
  return open.sort((a, b) => dist(a) - dist(b))[0].id;
}

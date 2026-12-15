import type { Cartridge } from '../cartridge/types';
import { drawTile, insertStory } from '../systems/deck';
import { cellKey, type Dir, dirBetween, inBounds, opposite, rotateBy } from '../systems/grid';
import type { Action } from './actions';
import { enterTile } from './entry';
import type { GameEvent } from './events';
import type { Rejection } from './setup';
import type { Cell, GameState, PlacedTile, PreviewState } from './state';
import type { TurnOutcome } from './turnActions';

const reject = (code: string): { rejected: Rejection } => ({ rejected: { code } });

/** Side of the previewed tile that faces the player. */
export const facingOf = (p: PreviewState): Dir => opposite(dirBetween(p.from, p.tile.cell) as Dir);

export const connects = (p: PreviewState, rotation: number): boolean =>
  rotateBy(p.tile.exits, rotation)[facingOf(p)];

/** First clockwise rotation with an exit facing the player, or 0 if none. */
export function autoRotation(tile: PlacedTile, facing: Dir): Dir {
  const found = [0, 1, 2, 3].find((r) => rotateBy(tile.exits, r)[facing]);
  return (found ?? 0) as Dir;
}

const anyRotationConnects = (p: PreviewState): boolean => [0, 1, 2, 3].some((r) => connects(p, r));

/** Draw the top tile for `target` into a new preview and enter TILE_PREVIEW. */
export function openPreview(
  state: GameState,
  cartridge: Cartridge,
  from: Cell,
  target: Cell,
): { state: GameState; events: GameEvent[] } {
  const drawn = drawTile(state.map.deck, cartridge, target, state.rng);
  const facing = opposite(dirBetween(from, target) as Dir);
  return {
    state: {
      ...state,
      rng: drawn.rng,
      map: { ...state.map, deck: drawn.deck },
      phase: 'TILE_PREVIEW',
      preview: {
        from,
        tile: drawn.tile,
        rotation: autoRotation(drawn.tile, facing),
        redrawUsed: false,
        deckEntry: drawn.entry,
      },
    },
    events: [
      { type: 'tileRevealed', cell: target },
      { type: 'phaseChanged', from: state.phase, to: 'TILE_PREVIEW' },
    ],
  };
}

function revealTile(state: GameState, cartridge: Cartridge, to: Cell): TurnOutcome {
  const player = state.players[state.turn.current];
  if (!player) return reject('notAllowedNow');
  if (!inBounds(to, cartridge)) return reject('outOfBounds');
  const dir = dirBetween(player.position, to);
  if (dir === null) return reject('notAdjacent');
  if (state.map.tiles[cellKey(to)]) return reject('alreadyRevealed');
  if (!state.map.tiles[cellKey(player.position)]?.exits[dir]) return reject('noExitThatWay');
  if (state.turn.movesLeft < 1) return reject('noMovesLeft');
  return openPreview(state, cartridge, player.position, to);
}

function redrawPreview(state: GameState, cartridge: Cartridge, p: PreviewState): TurnOutcome {
  if (p.redrawUsed) return reject('redrawUsed');
  if (anyRotationConnects(p)) return reject('alreadyConnectable');
  const deck = [...state.map.deck, p.deckEntry];
  const drawn = drawTile(deck, cartridge, p.tile.cell, state.rng);
  const next: PreviewState = {
    ...p,
    tile: drawn.tile,
    rotation: 0,
    redrawUsed: true,
    deckEntry: drawn.entry,
  };
  if (!anyRotationConnects(next)) {
    const exits = [...drawn.tile.exits] as PlacedTile['exits'];
    exits[facingOf(next)] = true;
    next.tile = { ...drawn.tile, exits };
  }
  next.rotation = autoRotation(next.tile, facingOf(next));
  return {
    state: { ...state, rng: drawn.rng, map: { ...state.map, deck: drawn.deck }, preview: next },
    events: [{ type: 'tileRedrawn' }],
  };
}

function placeTile(state: GameState, cartridge: Cartridge, p: PreviewState): TurnOutcome {
  if (!connects(p, p.rotation)) return reject('noConnection');
  const placed: PlacedTile = { ...p.tile, exits: rotateBy(p.tile.exits, p.rotation) };
  let map = {
    ...state.map,
    tiles: { ...state.map.tiles, [cellKey(placed.cell)]: placed },
    reveals: state.map.reveals + 1,
  };
  const story = insertStory(map, placed, cartridge, state.rng);
  map = story.map;
  const entered = enterTile(
    { ...state, map, rng: story.rng, preview: null },
    'TILE_PREVIEW',
    placed,
    p.from,
    0,
    cartridge,
  );
  const player = state.players[state.turn.current];
  return {
    state: entered.state,
    events: [
      { type: 'tilePlaced', cell: placed.cell },
      { type: 'moved', playerId: player?.id ?? '', path: [placed.cell] },
      ...entered.events,
    ],
  };
}

export function applyPreviewAction(
  state: GameState,
  action: Action,
  cartridge: Cartridge,
): TurnOutcome | null {
  switch (action.type) {
    case 'revealTile':
      return revealTile(state, cartridge, action.to);
    case 'rotatePreview': {
      const p = state.preview;
      if (!p) return reject('notAllowedNow');
      const rotation = ((p.rotation + 1) % 4) as Dir;
      return {
        state: { ...state, preview: { ...p, rotation } },
        events: [{ type: 'tileRotated', rotation }],
      };
    }
    case 'redrawPreview':
      return state.preview
        ? redrawPreview(state, cartridge, state.preview)
        : reject('notAllowedNow');
    case 'placeTile':
      return state.preview ? placeTile(state, cartridge, state.preview) : reject('notAllowedNow');
    case 'cancelPreview':
      return reject('mustPlace');
    default:
      return null;
  }
}

import type { Cartridge } from '../cartridge/types';
import type { Cell, MapState, PlacedTile } from '../core/state';
import { nextInt, type RngState } from '../rules/rng';
import { drawEncounter, pickOne } from './encounters';
import { campCell, cellKey, type Exits } from './grid';

export const CAMP_ENTRY = 'camp';
const STORY_PREFIX = 'story:';

/** Fisher-Yates with the state RNG. */
export function shuffle<T>(items: readonly T[], rng: RngState): [T[], RngState] {
  const out = [...items];
  let r = rng;
  for (let i = out.length - 1; i > 0; i--) {
    const [j, next] = nextInt(r, 0, i);
    r = next;
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return [out, r];
}

export function campTile(cartridge: Cartridge, cell: Cell): PlacedTile {
  return {
    cell,
    kind: 'camp',
    exits: [...cartridge.tiles.camp.exits] as Exits,
    shapeId: null,
    encounterId: null,
    storyIndex: null,
    resolved: true,
    narration: null,
    monster: null,
  };
}

/** Start-of-adventure map: camp placed, deck shuffled. */
export function initMap(cartridge: Cartridge, rng: RngState): { map: MapState; rng: RngState } {
  const entries: string[] = [];
  for (const shape of cartridge.tiles.shapes) {
    for (let i = 0; i < shape.count; i++) entries.push(shape.id);
  }
  for (let i = 0; i < cartridge.manifest.map.campTiles; i++) entries.push(CAMP_ENTRY);
  const [deck, next] = shuffle(entries, rng);
  const camp = campCell(cartridge);
  return {
    map: {
      tiles: { [cellKey(camp)]: campTile(cartridge, camp) },
      deck,
      reveals: 0,
      nextStory: 0,
    },
    rng: next,
  };
}

function insertAt(deck: string[], index: number, entry: string): string[] {
  return [...deck.slice(0, index), entry, ...deck.slice(index)];
}

/** Put the next story tile into the deck when its time has come. */
export function insertStory(
  map: MapState,
  placed: PlacedTile,
  cartridge: Cartridge,
  rng: RngState,
): { map: MapState; rng: RngState } {
  const total = cartridge.tiles.story.length;
  if (placed.storyIndex !== null && placed.storyIndex + 1 < total) {
    const next = placed.storyIndex + 1;
    const len = map.deck.length;
    let at = len;
    let r = rng;
    if (len >= 2) [at, r] = nextInt(rng, 2, Math.min(5, len));
    return {
      map: { ...map, deck: insertAt(map.deck, at, `${STORY_PREFIX}${next}`), nextStory: next + 1 },
      rng: r,
    };
  }
  if (map.nextStory === 0 && map.reveals >= cartridge.manifest.map.storyAfterReveals) {
    const [at, r] = nextInt(rng, 0, Math.min(2, map.deck.length));
    return {
      map: { ...map, deck: insertAt(map.deck, at, `${STORY_PREFIX}0`), nextStory: 1 },
      rng: r,
    };
  }
  return { map, rng };
}

export type DrawnTile = { tile: PlacedTile; entry: string; deck: string[]; rng: RngState };

const blank = (cell: Cell): PlacedTile => ({
  cell,
  kind: 'corridor',
  exits: [true, true, true, true],
  shapeId: null,
  encounterId: null,
  storyIndex: null,
  resolved: true,
  narration: null,
  monster: null,
});

/** Draw the top deck entry as a tile for `cell`. An empty deck gives an empty crossroads. */
export function drawTile(
  deck: readonly string[],
  cartridge: Cartridge,
  cell: Cell,
  rng: RngState,
): DrawnTile {
  const [entry, ...rest] = deck;
  if (entry === undefined) return { tile: blank(cell), entry: '', deck: [], rng };
  if (entry === CAMP_ENTRY) return { tile: campTile(cartridge, cell), entry, deck: rest, rng };
  if (entry.startsWith(STORY_PREFIX)) {
    const index = Number(entry.slice(STORY_PREFIX.length));
    const story = cartridge.tiles.story[index];
    if (story) {
      const [narration, next] = pickOne(
        cartridge.byId.encounters[story.encounter]?.narration ?? [],
        rng,
      );
      const tile: PlacedTile = {
        cell,
        kind: 'story',
        exits: [...story.exits] as Exits,
        shapeId: null,
        encounterId: story.encounter,
        storyIndex: index,
        resolved: false,
        narration,
        monster: null,
      };
      return { tile, entry, deck: rest, rng: next };
    }
  }
  const shape = cartridge.tiles.shapes.find((s) => s.id === entry);
  if (!shape) return { tile: blank(cell), entry, deck: rest, rng };
  const drawn = drawEncounter(cartridge, cell, rng);
  const tile: PlacedTile = {
    cell,
    kind: shape.kind,
    exits: [...shape.exits] as Exits,
    shapeId: shape.id,
    encounterId: drawn.encounterId,
    storyIndex: null,
    resolved: drawn.resolved,
    narration: drawn.narration,
    monster: null,
  };
  return { tile, entry, deck: rest, rng: drawn.rng };
}

import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { cell, code, F, started, T, tile, withDeck, withMoves, withTiles } from './mapTestHelpers';
import { reduce } from './reduce';
import { mini, run } from './testHelpers';

let base: Cartridge;
let cart: Cartridge;
let sealed: Cartridge;
beforeAll(async () => {
  base = await mini();
  // Only empty encounters, so placed tiles never start an encounter.
  cart = { ...base, encounters: base.encounters.filter((e) => e.kind === 'empty') };
  sealed = { ...cart, tiles: { ...cart.tiles, camp: { exits: [F, F, F, F] } } };
});

const reveal = (to = cell(3, 4)) => ({ type: 'revealTile', to }) as const;
const open = (deck: string[], c = cart) => run(withDeck(started(cart), deck), c, reveal());

describe('revealTile', () => {
  it('draws the top entry into a preview with the first connecting rotation', () => {
    const r = reduce(withDeck(started(cart), ['corner', 'hall']), reveal(), cart);
    expect(r.rejected).toBeUndefined();
    expect(r.state.phase).toBe('TILE_PREVIEW');
    expect(r.state.map.deck).toEqual(['hall']);
    expect(r.state.preview).toMatchObject({
      from: cell(3, 3),
      rotation: 2,
      redrawUsed: false,
      deckEntry: 'corner',
      tile: { cell: cell(3, 4), kind: 'corridor', shapeId: 'corner', exits: [T, T, F, F] },
    });
    expect(r.events).toEqual([
      { type: 'tileRevealed', cell: cell(3, 4) },
      { type: 'phaseChanged', from: 'EXPLORE', to: 'TILE_PREVIEW' },
    ]);
  });
  it('draws the encounter and narration now', () => {
    const p = open(['hall']).preview;
    expect(p?.tile).toMatchObject({ encounterId: 'enc-empty', resolved: true });
    expect(p?.tile.narration).toBe('narration.enc.empty');
  });
  it('rejects bad targets', () => {
    const s = withDeck(started(cart), ['hall']);
    expect(code(s, reveal(cell(3, 5)), cart)).toBe('notAdjacent');
    expect(code(s, reveal(cell(3, 3)), cart)).toBe('notAdjacent');
    expect(code(withTiles(s, tile(3, 4, [T, T, T, T])), reveal(), cart)).toBe('alreadyRevealed');
    expect(code(withMoves(s, 0), reveal(), cart)).toBe('noMovesLeft');
    const closed = withTiles(s, tile(3, 3, [T, F, T, T], { kind: 'camp' }));
    expect(code(closed, reveal(), cart)).toBe('noExitThatWay');
    const edge = withTiles(s, tile(0, 0, [T, T, T, T]));
    const atEdge = { ...edge, players: edge.players.map((p) => ({ ...p, position: cell(0, 0) })) };
    expect(code(atEdge, reveal(cell(-1, 0)), cart)).toBe('outOfBounds');
  });
  it('an empty deck gives an empty crossroads', () => {
    const p = open([]).preview;
    expect(p).toMatchObject({
      rotation: 0,
      tile: {
        kind: 'corridor',
        exits: [T, T, T, T],
        encounterId: null,
        resolved: true,
        shapeId: null,
      },
    });
  });
  it('camp entries never get an encounter', () => {
    expect(open(['camp']).preview?.tile).toMatchObject({
      kind: 'camp',
      encounterId: null,
      resolved: true,
    });
  });
});

describe('rotate and place', () => {
  it('rotates, rejects noConnection, then places and moves the player', () => {
    let s = open(['corner']);
    expect(s.preview?.rotation).toBe(2);
    const r = reduce(s, { type: 'rotatePreview' }, cart);
    expect(r.events).toEqual([{ type: 'tileRotated', rotation: 3 }]);
    s = r.state;
    s = run(s, cart, { type: 'rotatePreview' });
    expect(s.preview?.rotation).toBe(0);
    expect(code(s, { type: 'placeTile' }, cart)).toBe('noConnection');
    s = run(s, cart, { type: 'rotatePreview' }, { type: 'rotatePreview' });
    const placed = reduce(s, { type: 'placeTile' }, cart);
    expect(placed.rejected).toBeUndefined();
    const out = placed.state;
    expect(out.map.tiles['3,4']).toMatchObject({ exits: [F, F, T, T], shapeId: 'corner' });
    expect(out.map.reveals).toBe(1);
    expect(out.preview).toBeNull();
    expect(out.phase).toBe('EXPLORE');
    expect(out.players[0]?.position).toEqual(cell(3, 4));
    expect(out.turn.movesLeft).toBe(0);
    expect(out.players[0]?.lastCell).toEqual(cell(3, 3));
    expect(placed.events).toEqual([
      { type: 'tilePlaced', cell: cell(3, 4) },
      { type: 'moved', playerId: 'p1', path: [cell(3, 4)] },
      { type: 'phaseChanged', from: 'TILE_PREVIEW', to: 'EXPLORE' },
    ]);
  });
  it('placing a tile with an encounter starts it', () => {
    const s = run(withDeck(started(base, 1), ['story:0']), base, reveal());
    expect(s.preview?.tile).toMatchObject({ kind: 'story', storyIndex: 0, resolved: false });
    const r = reduce(s, { type: 'placeTile' }, base);
    expect(r.state.phase).toBe('ENCOUNTER');
    expect(r.state.encounter).toEqual({
      cell: cell(3, 4),
      encounterId: 'enc-gate',
      queue: [],
      pending: null,
      summary: null,
      event: { eventId: 'gate' },
    });
    expect(r.events.map((e) => e.type)).toEqual([
      'tilePlaced',
      'moved',
      'encounterStarted',
      'phaseChanged',
    ]);
  });
  it('placing inserts the first story tile once the threshold is reached', () => {
    const c: Cartridge = {
      ...cart,
      manifest: { ...cart.manifest, map: { ...cart.manifest.map, storyAfterReveals: 1 } },
    };
    const s = run(withDeck(started(c), ['hall', 'hall', 'hall']), c, reveal(), {
      type: 'placeTile',
    });
    expect(s.map.nextStory).toBe(1);
    expect(s.map.deck).toHaveLength(3);
    const at = s.map.deck.indexOf('story:0');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThanOrEqual(2);
  });
  it('cancelPreview is never allowed', () => {
    expect(code(open(['hall']), { type: 'cancelPreview' }, cart)).toBe('mustPlace');
  });
  it('map actions are not legal outside their phase', () => {
    const s = started(cart);
    for (const type of ['rotatePreview', 'redrawPreview', 'placeTile', 'cancelPreview'] as const) {
      expect(code(s, { type }, cart)).toBe('notAllowedNow');
    }
    expect(code(open(['hall']), { type: 'move', to: cell(3, 3) }, cart)).toBe('notAllowedNow');
  });
});

describe('redrawPreview', () => {
  it('is refused when a rotation connects', () => {
    expect(code(open(['hall']), { type: 'redrawPreview' }, cart)).toBe('alreadyConnectable');
  });
  it('puts the entry at the bottom and draws again, once', () => {
    let s = open(['camp', 'straight', 'hall'], sealed);
    expect(s.preview?.rotation).toBe(0);
    expect(code(s, { type: 'placeTile' }, sealed)).toBe('noConnection');
    const r = reduce(s, { type: 'redrawPreview' }, sealed);
    expect(r.events).toEqual([{ type: 'tileRedrawn' }]);
    s = r.state;
    expect(s.preview).toMatchObject({
      redrawUsed: true,
      deckEntry: 'straight',
      tile: { shapeId: 'straight' },
    });
    expect(s.map.deck).toEqual(['hall', 'camp']);
    expect(code(s, { type: 'redrawPreview' }, sealed)).toBe('redrawUsed');
  });
  it('a second unconnectable tile gets the exit facing the player', () => {
    const s = run(open(['camp', 'camp'], sealed), sealed, { type: 'redrawPreview' });
    expect(s.preview?.tile.kind).toBe('camp');
    expect(s.preview?.tile.exits).toEqual([F, F, F, T]);
    expect(s.preview?.rotation).toBe(0);
    const out = run(s, sealed, { type: 'placeTile' });
    expect(out.map.tiles['3,4']?.exits).toEqual([F, F, F, T]);
  });
});

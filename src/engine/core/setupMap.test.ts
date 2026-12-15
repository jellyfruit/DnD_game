import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { createRng } from '../rules/rng';
import { insertStory } from '../systems/deck';
import { started, tile, withDeck } from './mapTestHelpers';
import { mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

describe('start of adventure map', () => {
  it('places the resolved camp at the centre and builds the deck', () => {
    const s = started(cart, 7);
    expect(s.map.tiles['3,3']).toMatchObject({
      kind: 'camp',
      exits: [true, true, true, true],
      resolved: true,
      encounterId: null,
    });
    expect(Object.keys(s.map.tiles)).toEqual(['3,3']);
    const counts = cart.tiles.shapes.reduce((n, sh) => n + sh.count, 0);
    expect(s.map.deck).toHaveLength(counts + cart.manifest.map.campTiles);
    expect(s.map.deck.filter((e) => e === 'camp')).toHaveLength(1);
    expect(s.map.deck.filter((e) => e === 'straight')).toHaveLength(4);
    expect(s.map).toMatchObject({ reveals: 0, nextStory: 0 });
    expect(s.preview).toBeNull();
    expect(s.encounter).toBeNull();
    expect(s.turn.lastCell).toBeNull();
  });
  it('is deterministic for a seed and differs between seeds', () => {
    expect(started(cart, 7).map.deck).toEqual(started(cart, 7).map.deck);
    expect(started(cart, 7).map.deck).not.toEqual(started(cart, 8).map.deck);
  });
});

describe('story insertion', () => {
  const deck = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  it('inserts story:0 within the top 3 once the threshold is reached', () => {
    for (let seed = 0; seed < 60; seed++) {
      const s = withDeck(started(cart, 1), deck);
      const map = { ...s.map, deck, reveals: 12 };
      const out = insertStory(map, tile(0, 0, [true, true, true, true]), cart, createRng(seed));
      expect(out.map.nextStory).toBe(1);
      const at = out.map.deck.indexOf('story:0');
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThanOrEqual(2);
      expect(out.map.deck).toHaveLength(9);
    }
  });
  it('does nothing before the threshold or once started', () => {
    const base = { ...started(cart, 1).map, deck, reveals: 11 };
    const t = tile(0, 0, [true, true, true, true]);
    expect(insertStory(base, t, cart, createRng(1)).map).toEqual(base);
    const begun = { ...base, reveals: 20, nextStory: 1 };
    expect(insertStory(begun, t, cart, createRng(1)).map).toEqual(begun);
  });
  it('placing story tile i inserts story i+1 two to five deep', () => {
    for (let seed = 0; seed < 60; seed++) {
      const map = { ...started(cart, 1).map, deck, reveals: 13, nextStory: 1 };
      const placed = tile(0, 0, [true, true, true, true], { kind: 'story', storyIndex: 0 });
      const out = insertStory(map, placed, cart, createRng(seed));
      const at = out.map.deck.indexOf('story:1');
      expect(at).toBeGreaterThanOrEqual(2);
      expect(at).toBeLessThanOrEqual(5);
      expect(out.map.nextStory).toBe(2);
    }
  });
  it('a short deck puts the next story at the end; the last story inserts nothing', () => {
    const map = { ...started(cart, 1).map, deck: ['a'], reveals: 13, nextStory: 1 };
    const first = tile(0, 0, [true, true, true, true], { kind: 'story', storyIndex: 0 });
    expect(insertStory(map, first, cart, createRng(1)).map.deck).toEqual(['a', 'story:1']);
    const last = tile(0, 0, [true, true, true, true], { kind: 'story', storyIndex: 1 });
    expect(insertStory(map, last, cart, createRng(1)).map).toEqual(map);
  });
});

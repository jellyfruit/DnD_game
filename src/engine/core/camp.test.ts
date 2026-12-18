import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { campCell } from '../systems/map';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import { cell, F, started, T, tile, withMoves, withPos, withTiles } from './mapTestHelpers';
import { codeOf, stat, typesOf, withTrait } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const open: Action = { type: 'openCamp' };
const nap: Action = { type: 'rest', kind: 'nap' };
const feast: Action = { type: 'rest', kind: 'feast' };
const offered = (s: GameState, c = cart) => getAvailableActions(s, c);
const find = (s: GameState, type: string, kind?: string, c = cart) =>
  offered(s, c).find((a) => a.type === type && (kind === undefined || a.restKind === kind));

/** One player at the camp, hurt and tired, with 3 gold. */
const tired = (count: 1 | 2 = 1, c = cart) =>
  stat(started(c, 1, count), 0, { health: 2, energy: 0, gold: 3 });

describe('camp: where', () => {
  it('offers the camp on the start camp tile', () => {
    expect(find(tired(), 'openCamp')?.enabled).toBe(true);
  });

  it('offers the camp on any camp tile from the deck', () => {
    const s = withPos(withTiles(tired(), tile(0, 0, [T, T, T, T], { kind: 'camp' })), cell(0, 0));
    expect(find(s, 'openCamp')?.enabled).toBe(true);
  });

  it('does not offer the camp off a camp tile, and refuses it', () => {
    const s = withPos(withTiles(tired(), tile(0, 0, [F, T, F, T])), cell(0, 0));
    expect(find(s, 'openCamp')).toBeUndefined();
    expect(codeOf(s, open, cart)).toBe('notOnCamp');
  });

  it('opens the camp screen and keeps the steps left; Back returns to the map', () => {
    const s = run(withMoves(tired(), 2), cart, open);
    expect(s.phase).toBe('CAMP');
    const back = run(s, cart, { type: 'closeCamp' });
    expect(back.phase).toBe('EXPLORE');
    expect(back.turn.movesLeft).toBe(2);
  });

  it('in the camp offers the two rests and Back, nothing else to do', () => {
    const s = run(tired(), cart, open);
    const types = offered(s).map((a) => `${a.type}${a.restKind ? `:${a.restKind}` : ''}`);
    expect(types).toEqual(expect.arrayContaining(['rest:nap', 'rest:feast', 'closeCamp']));
    expect(types).not.toContain('endTurn');
    expect(types).not.toContain('move');
  });
});

describe('camp: nap', () => {
  it('restores half max health (rounded up) and full energy, then ends the turn', () => {
    const s = run(tired(2), cart, open);
    const p = s.players[0];
    if (!p) throw new Error('no player');
    const out = reduce(s, nap, cart);
    const after = out.state.players[0];
    expect(after?.health).toBe(Math.min(p.maxHealth, 2 + Math.ceil(p.maxHealth / 2)));
    expect(after?.energy).toBe(p.maxEnergy);
    expect(after?.gold).toBe(3);
    expect(out.state.phase).toBe('EXPLORE');
    expect(out.state.turn.current).toBe(1);
    expect(typesOf(out.events).slice(0, 2)).toEqual(['rested', 'turnEnded']);
  });

  it('never goes above max health', () => {
    const s = run(tired(), cart, open);
    const max = s.players[0]?.maxHealth ?? 0;
    const near = stat(s, 0, { health: max - 1 });
    expect(run(near, cart, nap).players[0]?.health).toBe(max);
  });
});

describe('camp: feast', () => {
  it('costs 2 gold, restores full health and energy, and keeps the turn', () => {
    const s = run(tired(2), cart, open);
    const out = reduce(s, feast, cart);
    const p = out.state.players[0];
    expect(p?.health).toBe(p?.maxHealth);
    expect(p?.energy).toBe(p?.maxEnergy);
    expect(p?.gold).toBe(1);
    expect(out.state.phase).toBe('CAMP');
    expect(out.state.turn.current).toBe(0);
    expect(find(s, 'rest', 'feast')?.cost).toBe(2);
  });

  it('is disabled without enough gold, and refused', () => {
    const s = stat(run(tired(), cart, open), 0, { gold: 1 });
    expect(find(s, 'rest', 'feast')).toMatchObject({ enabled: false, reason: 'notEnoughGold' });
    expect(codeOf(s, feast, cart)).toBe('notEnoughGold');
  });

  it('costs less when a race trait sets feastCost', () => {
    const cheap = withTrait(cart, 'dragon_flame', { feastCost: 1 });
    const s = stat(run(tired(1, cheap), cheap, open), 0, { gold: 1 });
    expect(find(s, 'rest', 'feast', cheap)).toMatchObject({ enabled: true, cost: 1 });
    expect(run(s, cheap, feast).players[0]?.gold).toBe(0);
  });
});

describe('camp: already rested', () => {
  it('disables both rests at full health and energy', () => {
    const s = run(started(cart), cart, open);
    expect(find(s, 'rest', 'nap')).toMatchObject({ enabled: false, reason: 'alreadyRested' });
    expect(find(s, 'rest', 'feast')).toMatchObject({ enabled: false, reason: 'alreadyRested' });
    expect(codeOf(s, nap, cart)).toBe('alreadyRested');
  });

  it('allows a rest when only energy is missing', () => {
    const s = run(stat(started(cart), 0, { energy: 0 }), cart, open);
    expect(find(s, 'rest', 'nap')?.enabled).toBe(true);
  });
});

it('the start camp cell is a camp tile (sanity)', () => {
  const s = started(cart);
  const c = campCell(cart);
  expect(s.map.tiles[`${c.row},${c.col}`]?.kind).toBe('camp');
});

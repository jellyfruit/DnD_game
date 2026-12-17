import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { addItems, mapPlayer } from '../core/combatTestHelpers';
import { ring } from '../core/combatTestItems';
import { started } from '../core/mapTestHelpers';
import { withTrait } from '../core/playTestHelpers';
import type { GameState, Player } from '../core/state';
import { mini } from '../core/testHelpers';
import { buildCheck, rollPlayerCheck } from './checkPipeline';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const first = (s: GameState): Player => s.players[0] as Player;
const spec = { dc: 7, stat: 2, gear: { slot: 0 } } as const;

describe('buildCheck', () => {
  it('adds gear, momentum and inspired (advantage plus bonus)', () => {
    const c = addItems(cart, ring);
    let s = started(c);
    s = mapPlayer(s, 0, (p) => ({
      ...p,
      momentum: 2,
      inspired: { bonus: 1 },
      equipment: { weapon: null, armor: null, trinket: 'ring' },
    }));
    const input = buildCheck(first(s), spec, c);
    expect(input.modifiers).toEqual([
      { source: 'gear', bonus: 1 },
      { source: 'momentum', bonus: 2 },
      { source: 'inspired', bonus: 1, advantage: true },
    ]);
    expect(input.canReroll).toBe(true);
  });
  it('adds trait modifiers only for their context', () => {
    const lucky = withTrait(cart, 'lucky_step');
    const p = first(started(lucky));
    const sources = (trait?: 'trap' | 'breach' | 'puzzle') =>
      buildCheck(p, { ...spec, ...(trait ? { trait } : {}) }, lucky).modifiers.map((m) => m.source);
    expect(sources('trap')).toContain('lucky_step');
    expect(sources('breach')).not.toContain('lucky_step');
    expect(sources()).not.toContain('lucky_step');
  });
});

describe('rollPlayerCheck', () => {
  it('spends inspiration and advances the rng for a digital roll', () => {
    const s = mapPlayer(started(cart), 0, (p) => ({ ...p, inspired: { bonus: 0 } }));
    const input = buildCheck(first(s), spec, cart);
    const out = rollPlayerCheck(s, 'p1', input, undefined);
    if ('error' in out) throw new Error(out.error);
    expect(out.state.players[0]?.inspired).toBeNull();
    expect(out.state.rng).not.toEqual(s.rng);
    expect(out.result.mode).toBe('advantage');
  });
  it('reports a missing manual roll and leaves the state alone', () => {
    const s = { ...started(cart), diceMode: 'manual' as const };
    const input = buildCheck(first(s), spec, cart);
    expect(rollPlayerCheck(s, 'p1', input, [])).toEqual({ error: 'needManualRoll' });
  });
});

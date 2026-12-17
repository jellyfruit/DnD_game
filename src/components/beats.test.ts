import { expect, it, describe as suite } from 'vitest';
import type { GameEvent } from '../engine/core';
import type { CheckResult } from '../engine/rules/check';
import type { Ctx } from './actions';
import { toBeats } from './beats';

const result = (success: boolean): CheckResult => ({
  rolls: [6],
  natural: 6,
  mode: 'normal',
  bonus: 2,
  total: 8,
  dc: 6,
  success,
  crit: false,
  rerolled: false,
  breakdown: [
    { source: 'die', value: 6 },
    { source: 'stat', value: 2 },
  ],
});

function ctx(diceMode: 'digital' | 'manual' = 'digital'): Ctx {
  const players = [
    { id: 'a', archetypeId: 'hero', name: 'Ann', color: '#e6194b', health: 6, maxHealth: 10 },
    { id: 'b', name: 'Bo', color: '#3cb44b', health: 10, maxHealth: 10 },
  ];
  return {
    cart: {
      labels: {
        health: { name: 'h', icon: '+' },
        stats: [{ name: 'stat.str', icon: 'S' }],
      },
      text: {
        en: {
          'stat.str': 'Strength',
          'move.big': 'Big Hit',
          'intent.x': 'The thing lunges.',
          'msg.fail': 'Whoops.',
        },
      },
      byId: {
        encounters: { e1: { ref: 'm1' } },
        monsters: { m1: { name: 'mon.name', icon: 'M', health: 8 } },
        items: {},
        events: {},
        archetypes: {
          hero: { moves: [{ id: 'big', name: 'move.big', icon: 'B', tier: 'heavy' }] },
        },
      },
    },
    state: {
      diceMode,
      players,
      turn: { current: 0 },
      encounter: { encounterId: 'e1', cell: { row: 0, col: 0 }, event: null },
      map: { tiles: { '0,0': { monster: { maxHealth: 8 } } } },
    },
    name: (id: string | null | undefined) => players.find((p) => p.id === id)?.name ?? '',
  } as unknown as Ctx;
}

suite('toBeats', () => {
  it('names the move and the stat on an attack roll beat', () => {
    const beats = toBeats(
      [{ type: 'attackRolled', playerId: 'a', result: result(true), damage: 4, moveId: 'big' }],
      ctx(),
    );
    expect(beats[0]).toMatchObject({ kind: 'roll', moveName: 'Big Hit', stats: ['S Strength'] });
    const plain = toBeats(
      [{ type: 'attackRolled', playerId: 'a', result: result(true), damage: 2 }],
      ctx(),
    );
    expect(plain[0]).toMatchObject({ moveName: null });
  });

  it('orders a roll before its damage and counts health down', () => {
    const events: GameEvent[] = [
      { type: 'attackRolled', playerId: 'a', result: result(true), damage: 3 },
      { type: 'monsterDamaged', amount: 3, health: 5 },
    ];
    const beats = toBeats(events, ctx());
    expect(beats.map((b) => b.kind)).toEqual(['roll', 'damage']);
    expect(beats[1]).toMatchObject({ onMonster: true, before: 8, after: 5, amount: 3, max: 8 });
  });

  it('puts old value = new + amount for a hurt player', () => {
    const beats = toBeats([{ type: 'playerDamaged', playerId: 'a', amount: 2 }], ctx());
    expect(beats[0]).toMatchObject({ kind: 'damage', onMonster: false, before: 8, after: 6 });
  });

  it('has no dodge prompt beat; tapped or typed rolls skip the tumble', () => {
    const events: GameEvent[] = [
      { type: 'monsterActed', intent: { type: 'attack', text: 'intent.x' }, targetId: 'a' },
      { type: 'dodgeRolled', playerId: 'a', result: result(false) },
      { type: 'playerDamaged', playerId: 'a', amount: 1 },
    ];
    expect(toBeats(events, ctx('digital')).map((b) => b.kind)).toEqual(['acts', 'roll', 'damage']);
    const manual = toBeats(events, ctx('manual'));
    expect(manual.map((b) => b.kind)).toEqual(['acts', 'roll', 'damage']);
    expect(manual[1]).toMatchObject({ kind: 'roll', tumble: false });
  });

  it('tumbles digital rolls', () => {
    const beats = toBeats([{ type: 'dodgeRolled', playerId: 'b', result: result(true) }], ctx());
    expect(beats).toEqual([
      expect.objectContaining({ kind: 'roll', rollKind: 'dodge', tumble: true }),
    ]);
  });

  it('gives no beats for a map-only batch', () => {
    const events: GameEvent[] = [
      { type: 'moved', playerId: 'a', path: [] },
      { type: 'tileRevealed', cell: { row: 0, col: 1 } },
      { type: 'tilePlaced', cell: { row: 0, col: 1 } },
      { type: 'tileRotated', rotation: 1 },
      { type: 'phaseChanged', from: 'EXPLORE', to: 'EXPLORE' },
      { type: 'turnEnded', playerId: 'a' },
      { type: 'turnStarted', playerId: 'b', round: 1 },
    ];
    expect(toBeats(events, ctx())).toEqual([]);
  });

  it('merges consecutive plain text into one beat', () => {
    const events: GameEvent[] = [
      { type: 'attackMissed', playerId: 'a', text: 'msg.fail' },
      { type: 'monsterStunned' },
      { type: 'passed', playerId: 'b' },
    ];
    const beats = toBeats(events, ctx());
    expect(beats).toHaveLength(1);
    expect(beats[0]).toMatchObject({ kind: 'text' });
    expect((beats[0] as { lines: string[] }).lines).toHaveLength(3);
  });

  it('splits text around a roll', () => {
    const events: GameEvent[] = [
      { type: 'attackRolled', playerId: 'a', result: result(false), damage: 0 },
      { type: 'attackMissed', playerId: 'a', text: 'msg.fail' },
    ];
    expect(toBeats(events, ctx()).map((b) => b.kind)).toEqual(['roll', 'text']);
  });
});

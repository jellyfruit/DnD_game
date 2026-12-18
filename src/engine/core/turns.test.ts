import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { KO_RETURN_HEALTH, KO_TURNS, knockOut, RESCUE_HEALTH } from '../systems/turns';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import { createGame, reduce } from './reduce';
import type { Cell, GameState } from './state';
import { deepFreeze, mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const NAMES = ['Ann', 'Bo', 'Cy', 'Di'];
const COLORS = ['#e6194b', '#3cb44b', '#4363d8', '#f58231'];

function party(count: 1 | 2 | 3 | 4): GameState {
  const acts: Action[] = [{ type: 'setPlayerCount', count }];
  for (let i = 0; i < count; i++) {
    acts.push(
      {
        type: 'setSlot',
        index: i,
        name: NAMES[i] as string,
        color: COLORS[i] as string,
        raceId: 'traveler',
      },
      { type: 'setSlot', index: i, archetypeId: 'scout' },
    );
  }
  acts.push({ type: 'startAdventure' });
  return run(createGame(cart, { seed: 1 }), cart, ...acts);
}

const code = (s: GameState, a: Action) => reduce(s, a, cart).rejected?.code;
const endTurn: Action = { type: 'endTurn' };
const ack: Action = { type: 'acknowledgeKo' };

describe('start of game', () => {
  it('positions at the camp cell and turn state set', () => {
    const s = party(2);
    for (const p of s.players) expect(p.position).toEqual({ row: 3, col: 3 });
    expect(s.turn).toEqual({
      current: 0,
      round: 1,
      movesLeft: 3,
      koNotice: false,
    });
  });
});

describe('endTurn', () => {
  it('cycles players and bumps the round on wrap', () => {
    let s = party(2);
    const r = reduce(s, endTurn, cart);
    expect(r.events).toEqual([
      { type: 'turnEnded', playerId: 'p1' },
      { type: 'turnStarted', playerId: 'p2', round: 1 },
    ]);
    s = r.state;
    expect(s.turn).toMatchObject({ current: 1, round: 1, movesLeft: 3 });
    s = run(s, cart, endTurn);
    expect(s.turn).toMatchObject({ current: 0, round: 2 });
  });
  it('a 1-player game increments the round every turn', () => {
    const s = run(party(1), cart, endTurn, endTurn);
    expect(s.turn).toMatchObject({ current: 0, round: 3, movesLeft: 3 });
  });
  it('acknowledgeKo rejects when nothing to acknowledge', () => {
    expect(code(party(2), ack)).toBe('nothingToAcknowledge');
  });
});

describe('knock-out lifecycle', () => {
  it('skips the 1st turn with a notice, returns on the 2nd and plays', () => {
    let s = party(2);
    const k = knockOut(s, 'p2');
    expect(k.events).toEqual([{ type: 'knockedOut', playerId: 'p2' }]);
    s = k.state;
    expect(s.players[1]).toMatchObject({ health: 0, ko: { turnsRemaining: KO_TURNS } });
    expect(s.phase).toBe('EXPLORE');
    const moved = {
      ...s,
      players: s.players.map((p, i) => (i === 1 ? { ...p, position: { row: 0, col: 0 } } : p)),
    };
    // p1 ends: p2's 1st turn is skipped with a notice
    const r1 = reduce(moved, endTurn, cart);
    expect(r1.events).toEqual([
      { type: 'turnEnded', playerId: 'p1' },
      { type: 'turnStarted', playerId: 'p2', round: 1 },
      { type: 'koTurnSkipped', playerId: 'p2', turnsRemaining: 1 },
    ]);
    s = r1.state;
    expect(s.turn).toMatchObject({ current: 1, movesLeft: 0, koNotice: true });
    expect(s.players[1]?.ko).toEqual({ turnsRemaining: 1 });
    s = run(s, cart, ack);
    // p2's 2nd turn
    const r2 = reduce(s, endTurn, cart);
    expect(r2.events.map((e) => e.type)).toEqual(['turnEnded', 'turnStarted', 'returnedToCamp']);
    s = r2.state;
    expect(s.turn).toMatchObject({ current: 1, round: 2, movesLeft: 3, koNotice: false });
    expect(s.players[1]).toMatchObject({
      ko: null,
      health: Math.min(KO_RETURN_HEALTH, 6),
      position: { row: 3, col: 3 },
    });
    expect(code(s, endTurn)).toBeUndefined();
  });
  it('health on return is capped at max', () => {
    let s = party(2);
    s = { ...s, players: s.players.map((p, i) => (i === 1 ? { ...p, maxHealth: 4 } : p)) };
    s = run(knockOut(s, 'p2').state, cart, endTurn, ack, endTurn);
    s = run(s, cart, endTurn);
    expect(s.players[1]?.health).toBe(4);
  });
  it('a knocked-out solo player is defeat', () => {
    const s = knockOut(party(1), 'p1').state;
    expect(s.phase).toBe('DEFEAT');
  });
});

describe('defeat', () => {
  it('only when all players are knocked out', () => {
    const s0 = party(2);
    const a = knockOut(s0, 'p1');
    expect(a.state.phase).toBe('EXPLORE');
    const b = knockOut(a.state, 'p2');
    expect(b.state.phase).toBe('DEFEAT');
    expect(b.events).toEqual([
      { type: 'knockedOut', playerId: 'p2' },
      { type: 'phaseChanged', from: 'EXPLORE', to: 'DEFEAT' },
    ]);
    expect(getAvailableActions(b.state, cart)).toEqual([{ type: 'setDiceMode', enabled: true }]);
    expect(code(b.state, endTurn)).toBe('notAllowedNow');
  });
});

describe('rescue', () => {
  const down = (s: GameState) => knockOut(s, 'p2').state;
  it('revives a same-cell ally to 4 health', () => {
    const s = down(party(2));
    const r = reduce(s, { type: 'rescue', targetId: 'p2' }, cart);
    expect(r.events).toEqual([{ type: 'rescued', playerId: 'p1', targetId: 'p2' }]);
    expect(r.state.players[1]).toMatchObject({ ko: null, health: RESCUE_HEALTH });
    expect(r.state.turn).toEqual(s.turn);
  });
  it('health is capped at max', () => {
    let s = down(party(2));
    s = { ...s, players: s.players.map((p, i) => (i === 1 ? { ...p, maxHealth: 3 } : p)) };
    expect(run(s, cart, { type: 'rescue', targetId: 'p2' }).players[1]?.health).toBe(3);
  });
  it('rejects bad targets', () => {
    const s = down(party(2));
    expect(code(s, { type: 'rescue', targetId: 'zz' })).toBe('targetNotFound');
    expect(code(s, { type: 'rescue', targetId: 'p1' })).toBe('targetNotFound');
    expect(code(party(2), { type: 'rescue', targetId: 'p2' })).toBe('targetNotKnockedOut');
    const far = {
      ...s,
      players: s.players.map((p, i) => (i === 1 ? { ...p, position: { row: 0, col: 0 } } : p)),
    };
    expect(code(far, { type: 'rescue', targetId: 'p2' })).toBe('notSameCell');
  });
  it('acknowledgeFirst gates endTurn and rescue during a notice', () => {
    let s = knockOut(party(3), 'p2').state;
    s = run(s, cart, endTurn);
    expect(s.turn.koNotice).toBe(true);
    expect(code(s, endTurn)).toBe('acknowledgeFirst');
    expect(code(s, { type: 'rescue', targetId: 'p2' })).toBe('acknowledgeFirst');
  });
});

describe('available actions', () => {
  const same = (s: GameState) => {
    for (const av of getAvailableActions(s, cart)) {
      const a: Action =
        av.type === 'rescue'
          ? { type: 'rescue', targetId: av.targetId ?? '' }
          : av.type === 'setDiceMode'
            ? { type: 'setDiceMode', mode: 'manual' }
            : av.type === 'revealTile'
              ? { type: 'revealTile', to: av.targetCell as Cell }
              : av.type === 'unequip'
                ? { type: 'unequip', slot: av.slot ?? 'weapon' }
                : av.type === 'give'
                  ? { type: 'give', targetId: av.targetId ?? '' }
                  : ({ type: av.type } as Action);
      const rej = reduce(s, a, cart).rejected;
      if (av.enabled) expect(rej).toBeUndefined();
      else expect(rej?.code).toBe(av.reason);
    }
  };
  it('normal turn lists endTurn and rescues; agrees with reduce', () => {
    const s = knockOut(party(3), 'p3').state;
    const list = getAvailableActions(s, cart);
    expect(list.map((a) => a.type)).toEqual([
      'endTurn',
      'openCamp',
      'rescue',
      'unequip',
      'give',
      'revealTile',
      'revealTile',
      'revealTile',
      'revealTile',
      'setDiceMode',
    ]);
    expect(list[2]).toEqual({ type: 'rescue', enabled: true, targetId: 'p3' });
    same(s);
  });
  it('no rescue entry for allies on another cell', () => {
    let s = knockOut(party(2), 'p2').state;
    s = {
      ...s,
      players: s.players.map((p, i) => (i === 1 ? { ...p, position: { row: 0, col: 0 } } : p)),
    };
    expect(getAvailableActions(s, cart).map((a) => a.type)).not.toContain('rescue');
  });
  it('koNotice lists acknowledgeKo, disabled endTurn, no rescue; agrees with reduce', () => {
    const s = run(knockOut(party(2), 'p2').state, cart, endTurn);
    expect(getAvailableActions(s, cart)).toEqual([
      { type: 'endTurn', enabled: false, reason: 'acknowledgeFirst' },
      { type: 'acknowledgeKo', enabled: true },
      { type: 'setDiceMode', enabled: true },
    ]);
    same(s);
  });
});

describe('purity', () => {
  it('does not mutate frozen input', () => {
    const s = deepFreeze(knockOut(party(2), 'p2').state);
    expect(() => {
      reduce(s, { type: 'rescue', targetId: 'p2' }, cart);
      reduce(s, endTurn, cart);
      knockOut(s, 'p1');
    }).not.toThrow();
  });
});

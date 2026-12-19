import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { levelFor, nextLevelUp } from '../systems/level';
import type { Action, LevelPick } from './actions';
import { getAvailableActions } from './available';
import { fightState, mapPlayer } from './combatTestHelpers';
import { started } from './mapTestHelpers';
import { codeOf, typesOf } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState, Player } from './state';
import { mini, run } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const pick = (p: LevelPick, playerId = 'p1'): Action => ({ type: 'levelUp', playerId, pick: p });
const set = (s: GameState, i: number, patch: Partial<Player>) =>
  mapPlayer(s, i, (p) => ({ ...p, ...patch }));
const hurt = { health: 1, energy: 0 };

/** A fight just won: the summary shows; player 1 has `stars`. */
function afterFight(stars: number, count: 1 | 2 = 1): GameState {
  const s = fightState(cart, { count });
  const enc = s.encounter;
  if (!enc) throw new Error('no fight');
  const summary = { outcome: 'won' as const, stars: {}, gold: {}, items: [], stashed: [] };
  return set({ ...s, encounter: { ...enc, summary } }, 0, { stars, ...hurt });
}

describe('levelFor', () => {
  it('gives a level every 3 stars, up to level 5', () => {
    expect([0, 2, 3, 5, 6, 9, 12, 30].map(levelFor)).toEqual([1, 1, 2, 2, 3, 4, 5, 5]);
  });
});

describe('level up: when', () => {
  it('3 stars -> the summary waits for a level-up choice for that player', () => {
    const s = afterFight(3);
    expect(nextLevelUp(s)?.id).toBe('p1');
    const list = getAvailableActions(s, cart);
    expect(list.map((a) => a.type)).toEqual([
      'levelUp',
      'levelUp',
      'levelUp',
      'levelUp',
      'levelUp',
    ]);
    expect(list.every((a) => a.playerId === 'p1')).toBe(true);
    expect(codeOf(s, { type: 'closeSummary' }, cart)).toBe('levelUpFirst');
  });

  it('2 stars -> nothing to choose', () => {
    expect(nextLevelUp(afterFight(2))).toBeNull();
    expect(getAvailableActions(afterFight(2), cart).map((a) => a.type)).toEqual(['closeSummary']);
  });

  it('6 stars in one reward -> two level-ups in a row, then the summary can close', () => {
    let s = run(afterFight(6), cart, pick('health'));
    expect(s.players[0]?.level).toBe(2);
    expect(nextLevelUp(s)?.id).toBe('p1');
    s = run(s, cart, pick(0));
    expect(s.players[0]?.level).toBe(3);
    expect(nextLevelUp(s)).toBeNull();
    expect(reduce(s, { type: 'closeSummary' }, cart).rejected).toBeUndefined();
  });

  it('no level past 5', () => {
    const s = set(afterFight(30), 0, { level: 5 });
    expect(nextLevelUp(s)).toBeNull();
  });

  it('play waits while exploring too (stars from an item or event)', () => {
    const s = set(started(cart), 0, { stars: 3 });
    expect(getAvailableActions(s, cart).map((a) => a.type)).toEqual([
      'levelUp',
      'levelUp',
      'levelUp',
      'levelUp',
      'levelUp',
    ]);
    expect(codeOf(s, { type: 'endTurn' }, cart)).toBe('levelUpFirst');
  });

  it('a knocked-out player levels up once conscious again; others go first', () => {
    let s = afterFight(0, 2);
    s = set(s, 1, { stars: 3, ko: { turnsRemaining: 2 }, health: 0 });
    expect(nextLevelUp(s)).toBeNull();
    s = set(s, 1, { ko: null, health: 2 });
    expect(nextLevelUp(s)?.id).toBe('p2');
  });

  it('only the player whose level-up it is can choose', () => {
    const s = afterFight(3, 2);
    expect(codeOf(s, pick('health', 'p2'), cart)).toBe('notAllowedNow');
  });
});

describe('level up: the choice', () => {
  it('+2 max health, then full health and energy; turn kept', () => {
    const s = afterFight(3);
    const p = s.players[0] as Player;
    const out = reduce(s, pick('health'), cart);
    const q = out.state.players[0] as Player;
    expect(q.level).toBe(2);
    expect(q.maxHealth).toBe(p.maxHealth + 2);
    expect(q.health).toBe(q.maxHealth);
    expect(q.energy).toBe(q.maxEnergy);
    expect(q.stats).toEqual(p.stats);
    expect(out.state.turn).toEqual(s.turn);
    expect(typesOf(out.events)).toEqual(['leveledUp']);
  });

  it('+1 to one stat, up to 4', () => {
    const s = set(afterFight(3), 0, { stats: [4, 2, 1, 1] });
    const q = run(s, cart, pick(1)).players[0] as Player;
    expect(q.stats).toEqual([4, 3, 1, 1]);
    expect(q.health).toBe(q.maxHealth);
  });

  it('a stat at 4 cannot be picked', () => {
    const s = set(afterFight(3), 0, { stats: [4, 2, 1, 1] });
    const offer = getAvailableActions(s, cart).find((a) => a.type === 'levelUp' && a.pick === 0);
    expect(offer).toMatchObject({ enabled: false, reason: 'statMax' });
    expect(codeOf(s, pick(0), cart)).toBe('statMax');
  });
});
